import { useQuery } from '@tanstack/react-query';
import { careQueryKey, useAuth } from '@care/frontend-core';

/* Time for Team administration on the CARE API (`/api/v1/admin/tft`). */

export type TftActivityId = 'manager-lunch' | 'casual-talk' | 'jumat-bersih';
export type TftOutcome = 'terlaksana' | 'tidak-terlaksana' | 'pengecualian';
export type TftStatus = 'menunggu' | TftOutcome;

export type TftHistoryEntry = {
  at: string;
  actor: { id: string; name: string; admin: boolean };
  action: 'dikirim' | 'diubah' | 'dihapus' | 'dinilai';
  changes?: { field: string; from: string; to: string }[];
  previous?: string;
  next?: string;
  reason?: string;
};

export type TftUnitOption = { id: string; name: string; level: string; divisionId: string };

export type TftAdminRecord = {
  id: string;
  kind: 'report' | 'exception';
  activityId: TftActivityId;
  unitName: string;
  divisionName: string;
  date: string;
  shift: 'siang' | 'malam' | null;
  submittedAt: string;
  editedAt: string | null;
  owner: { id: string; name: string; unitName: string | null };
  deleted: { at: string; by: string; reason: string | null } | null;
  locationName: string | null;
  topics: string[];
  summary: string | null;
  showSummaryInFeed: boolean;
  photos: string[];
  unit: TftUnitOption;
  reason: string | null;
  status: TftStatus | null;
  assessment: { outcome: TftOutcome; reason: string; by: string; at: string } | null;
  history: TftHistoryEntry[];
};

export type TftLaunchAction = 'TFT_ACCESS_OPENED' | 'TFT_ACCESS_CLOSED' | 'TFT_START_DATE_CHANGED';

/**
 * Launch controls (INT-04): employee access and the effective start date,
 * set independently.
 */
export type TftLaunchSettings = {
  open: boolean;
  startDate: string | null;
  /** The start date has arrived (Open or not): obligations count, the date is locked. */
  launched: boolean;
  /** Open and the start date has arrived: employees may report. */
  reportingActive: boolean;
  version: number;
  updatedAt: string;
  canEdit: boolean;
  startChangePhrase: string;
  history: {
    id: string;
    action: TftLaunchAction;
    at: string;
    by: string;
    summary: { from?: string | null; to?: string | null; startDate?: string | null };
    reason: string | null;
  }[];
};

export type TftLaunchUpdate = {
  expectedVersion: number;
  open: boolean;
  startDate: string | null;
  reason?: string;
  confirmation?: string;
};

export type TftAdminQuery = {
  kind?: 'report' | 'exception';
  review?: 'menunggu' | 'dinilai';
  includeDeleted?: boolean;
};

export const ACTIVITY_LABELS: Record<TftActivityId, string> = {
  'manager-lunch': 'Manager Lunch with Team',
  'casual-talk': 'Casual 5 Minute Talk',
  'jumat-bersih': 'Jum’at Bersih',
};
export const STATUS_LABELS: Record<TftStatus, string> = {
  menunggu: 'Menunggu Peninjauan',
  terlaksana: 'Terlaksana',
  'tidak-terlaksana': 'Tidak Terlaksana',
  pengecualian: 'Pengecualian',
};
export const OUTCOME_EFFECTS: Record<TftOutcome, string> = {
  terlaksana: 'Dihitung selesai.',
  'tidak-terlaksana': 'Dihitung tidak selesai.',
  pengecualian: 'Tidak dihitung (dikeluarkan dari target).',
};
export const HISTORY_LABELS: Record<TftHistoryEntry['action'], string> = {
  dikirim: 'Dikirim',
  diubah: 'Diubah',
  dihapus: 'Dihapus',
  dinilai: 'Dinilai',
};

/** A refused request; `message` is the server's text, shown as is. */
export class TftAdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'TftAdminError';
  }
}

let csrf: Promise<string> | null = null;
const token = () =>
  (csrf ??= fetch('/api/v1/auth/csrf', { credentials: 'same-origin' })
    .then(async (response) => {
      if (!response.ok) throw new TftAdminError('Sesi tidak valid.', response.status);
      return ((await response.json()) as { token: string }).token;
    })
    .catch((error: unknown) => {
      csrf = null;
      throw error;
    }));

async function call<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = await token();
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/v1/admin/tft${path}`, {
    method,
    headers,
    body: body === undefined ? null : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (response.status === 401 && method !== 'GET' && !retried) {
    csrf = null;
    return call<T>(method, path, body, true);
  }
  if (!response.ok) {
    const parsed = (await response.json().catch(() => ({}))) as { message?: string };
    throw new TftAdminError(parsed.message ?? 'Permintaan gagal.', response.status);
  }
  return (await response.json()) as T;
}

const search = (query: TftAdminQuery) => {
  const params = new URLSearchParams();
  if (query.kind) params.set('kind', query.kind);
  if (query.review) params.set('review', query.review);
  if (query.includeDeleted) params.set('includeDeleted', 'true');
  const text = params.toString();
  return text ? `?${text}` : '';
};

export const tftAdminApi = {
  summary: () => call<{ waiting: number; unreadNotifications: number }>('GET', '/summary'),
  launch: () => call<TftLaunchSettings>('GET', '/launch'),
  updateLaunch: (body: TftLaunchUpdate) => call<TftLaunchSettings>('PUT', '/launch', body),
  records: (query: TftAdminQuery = {}) => call<TftAdminRecord[]>('GET', `/records${search(query)}`),
  record: (id: string) => call<TftAdminRecord>('GET', `/records/${encodeURIComponent(id)}`),
  units: (activityId: TftActivityId) =>
    call<TftUnitOption[]>('GET', `/units?activity=${activityId}`),
  assess: (id: string, outcome: TftOutcome, reason: string) =>
    call<TftAdminRecord>('POST', `/records/${encodeURIComponent(id)}/assessment`, {
      outcome,
      reason,
    }),
  correctReport: (
    id: string,
    body: {
      unitId: string;
      date: string;
      shift: 'siang' | 'malam' | null;
      summary: string;
      showSummaryInFeed: boolean;
      reason: string;
    },
  ) => call<TftAdminRecord>('PATCH', `/reports/${encodeURIComponent(id)}`, body),
  correctExplanation: (
    id: string,
    body: { unitId: string; date: string; reason: string; adminReason: string },
  ) => call<TftAdminRecord>('PATCH', `/explanations/${encodeURIComponent(id)}`, body),
  remove: (id: string, reason: string) =>
    call<TftAdminRecord>('POST', `/records/${encodeURIComponent(id)}/delete`, { reason }),
};

/**
 * Waiting explanations, or null while loading or unavailable. CARE Admin always
 * gets an answer (it prepares the launch); a Division Admin only while TFT is
 * open. The menu shows Time for Team only when this is known.
 */
export function useTftAdminSummary() {
  const { session } = useAuth();
  const q = useQuery({
    queryKey: careQueryKey(session?.sessionId ?? 'anon', 'tft', 'summary'),
    queryFn: tftAdminApi.summary,
    enabled: !!session,
    retry: false,
    staleTime: 60_000,
  });
  return q.data ?? null;
}

export const formatDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
export const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
