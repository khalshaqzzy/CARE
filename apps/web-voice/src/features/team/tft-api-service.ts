import type { TftActivityId } from './home/tft-activities';
import type { TftMonitoringQuery, TftPeriod } from './monitoring/tft-monitoring-types';
import { TftReportForbiddenError, type TftReportingPermissions } from './report/tft-authorization';
import type { TftLocationCatalog } from './report/tft-locations';
import { TftAccessError, TftObligationTakenError } from './report/tft-records';
import type {
  TftCatalogRef,
  TftReportLocation,
  TftReportReceipt,
  TftReportService,
  TftServerDraft,
} from './report/tft-report-types';

const BASE = '/api/v1/tft';

type ApiFailure = { code?: string; message?: string; meta?: { activityId?: TftActivityId } };

/** A request the CARE API refused; `status` is the HTTP status. */
export class TftApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'TftApiError';
  }
}

function failure(status: number, body: ApiFailure, activityId?: TftActivityId): Error {
  const message = body.message ?? 'Permintaan gagal. Coba lagi.';
  // Reporting before the effective start date shows the same popup, worded for it.
  if (body.code === 'TFT_REPORT_FORBIDDEN' || body.code === 'TFT_REPORTING_NOT_STARTED')
    return new TftReportForbiddenError(body.meta?.activityId ?? activityId ?? 'manager-lunch');
  if (body.code === 'TFT_ACCESS_DENIED') return new TftAccessError(message);
  if (body.code === 'TFT_OBLIGATION_TAKEN') return new TftObligationTakenError(message);
  return new TftApiError(message, status, body.code);
}

const periodParams = (period: TftPeriod): Record<string, string> =>
  period.kind === 'month'
    ? { period: 'month', month: period.month }
    : period.kind === 'year'
      ? { period: 'year', year: String(period.year) }
      : { period: 'range', from: period.from, to: period.to };

const query = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
};

const activitiesParam = (activities?: readonly TftActivityId[]) =>
  activities?.length ? activities.join(',') : undefined;
const place = (location: TftReportLocation) => ({
  areaId: location.areaId,
  placeId: location.placeId,
});
const topics = (refs: TftCatalogRef[]) => refs.map(({ id, name }) => ({ id, name }));

/**
 * TFT on the CARE API (`/api/v1/tft`). The server decides every rule again;
 * this client only carries the request and maps refusals to the errors the
 * screens already handle. TFT Administration lives in CARE Admin, so the
 * Admin methods refuse here.
 */
export function createTftApiService(): TftReportService {
  const listeners = new Set<() => void>();
  let csrf: Promise<string> | null = null;
  const emit = () => {
    for (const listener of [...listeners]) listener();
  };
  const token = () =>
    (csrf ??= fetch('/api/v1/auth/csrf', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new TftApiError('Sesi tidak valid.', response.status);
        return ((await response.json()) as { token: string }).token;
      })
      .catch((error: unknown) => {
        csrf = null;
        throw error;
      }));

  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
    options: { activityId?: TftActivityId; idempotent?: boolean; retried?: boolean } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (method !== 'GET') headers['X-CSRF-Token'] = await token();
    if (options.idempotent) headers['Idempotency-Key'] = crypto.randomUUID();
    let payload: BodyInit | null = null;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: payload,
      credentials: 'same-origin',
    });
    // A stale CSRF token (new session) answers 401: fetch a fresh one once.
    if (response.status === 401 && method !== 'GET' && !options.retried) {
      csrf = null;
      return call<T>(method, path, body, { ...options, retried: true });
    }
    if (!response.ok) {
      const parsed = (await response.json().catch(() => ({}))) as ApiFailure;
      throw failure(response.status, parsed, options.activityId);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  const orNull = async <T>(request: Promise<T>) => {
    try {
      return await request;
    } catch (error) {
      if (error instanceof TftApiError && error.status === 404) return null;
      throw error;
    }
  };
  const adminOnly = () => Promise.reject(new TftAccessError('Administrasi TFT ada di CARE Admin.'));

  return {
    getReportingPermissions: () => call<TftReportingPermissions>('GET', '/permissions'),
    listUnits: (activityId) => call('GET', `/units${query({ activity: activityId })}`),
    getLocationCatalog: () => call<TftLocationCatalog>('GET', '/locations'),
    listTopics: (activityId) => call('GET', `/topics${query({ activity: activityId })}`),
    listFeed: (q = {}) =>
      call(
        'GET',
        `/feed${query({
          month: q.month,
          year: q.year,
          from: q.from,
          to: q.to,
          activities: activitiesParam(q.activities),
          scope: q.scope,
        })}`,
      ),
    getFeedItem: (id) => orNull(call('GET', `/feed/${encodeURIComponent(id)}`)),
    getOrganization: () => call('GET', '/organization'),
    getMonitoring: ({ period, unitId, activities }: TftMonitoringQuery) =>
      call(
        'GET',
        `/monitoring${query({ ...periodParams(period), unitId, activities: activitiesParam(activities) })}`,
      ),
    getTrend: ({ year, unitId, activities }) =>
      call('GET', `/trend${query({ year, unitId, activities: activitiesParam(activities) })}`),
    getLeaderboard: ({ period, activities }) =>
      call(
        'GET',
        `/leaderboard${query({ ...periodParams(period), activities: activitiesParam(activities) })}`,
      ),
    async submit(input) {
      const form = new FormData();
      form.append(
        'data',
        JSON.stringify({
          activityId: input.activityId,
          unitId: input.unit.id,
          date: input.date,
          shift: input.shift,
          location: place(input.location),
          topics: topics(input.topics),
          summary: input.summary,
          showSummaryInFeed: input.showSummaryInFeed,
          draftPhotos: input.draftPhotos ?? [],
        }),
      );
      for (const photo of input.photos) form.append('photos', photo, photo.name);
      const receipt = await call<TftReportReceipt>('POST', '/reports', form, {
        activityId: input.activityId,
        idempotent: true,
      });
      emit();
      return receipt;
    },
    getEditable: (id) => orNull(call('GET', `/records/${encodeURIComponent(id)}`)),
    async updateReport(id, update) {
      const form = new FormData();
      form.append(
        'data',
        JSON.stringify({
          unitId: update.unit.id,
          date: update.date,
          shift: update.shift,
          location: place(update.location),
          topics: topics(update.topics),
          summary: update.summary,
          showSummaryInFeed: update.showSummaryInFeed,
          keptPhotos: update.keptPhotos,
          draftPhotos: update.draftPhotos ?? [],
        }),
      );
      for (const photo of update.newPhotos) form.append('photos', photo, photo.name);
      const receipt = await call<TftReportReceipt>(
        'PATCH',
        `/reports/${encodeURIComponent(id)}`,
        form,
      );
      emit();
      return receipt;
    },
    async deleteRecord(id) {
      await call('DELETE', `/records/${encodeURIComponent(id)}`);
      emit();
    },
    async submitException(input) {
      const receipt = await call<TftReportReceipt>(
        'POST',
        '/explanations',
        {
          activityId: input.activityId,
          unitId: input.unit.id,
          date: input.date,
          reason: input.reason,
        },
        { activityId: input.activityId, idempotent: true },
      );
      emit();
      return receipt;
    },
    async updateException(id, input) {
      const receipt = await call<TftReportReceipt>(
        'PATCH',
        `/explanations/${encodeURIComponent(id)}`,
        {
          unitId: input.unit.id,
          date: input.date,
          reason: input.reason,
        },
      );
      emit();
      return receipt;
    },
    listRecords: adminOnly,
    getRecord: adminOnly,
    assessException: adminOnly,
    listNotifications: () => call('GET', '/notifications'),
    async setNotificationRead(id, read) {
      await call('POST', `/notifications/${encodeURIComponent(id)}/read`, { read });
      emit();
    },
    async markAllNotificationsRead() {
      await call('POST', '/notifications/read-all');
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    drafts: {
      load: (key) => orNull(call<TftServerDraft>('GET', draftPath(key))),
      async save(key, payload) {
        await call('PUT', draftPath(key), { payload });
      },
      async discard(key) {
        await call('DELETE', draftPath(key));
      },
      addPhoto(key, photo) {
        const form = new FormData();
        form.append('photo', photo, photo.name);
        return call<{ id: string; url: string }>('POST', `${draftPath(key)}/photos`, form);
      },
      async removePhoto(key, photoId) {
        await call('DELETE', `${draftPath(key)}/photos/${encodeURIComponent(photoId)}`);
      },
    },
  };
}

const draftPath = (key: string) => `/drafts/${encodeURIComponent(key)}`;
