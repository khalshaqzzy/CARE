import { createContext, useContext } from 'react';
import { TFT_ACTIVITIES, tftActivity, type TftActivityId } from '../home/tft-activities';
import {
  ALL_ACTIVITIES,
  leaderboardResult,
  monitoringResult,
  trendResult,
  weekStart,
  type DoneCheck,
} from '../monitoring/tft-completion';
import { sampleOrganization } from '../monitoring/tft-sample-org';
import { findExact, normalizeName } from './tft-catalog';
import { isoToDisplayDate, localToday } from './tft-datetime';
import {
  TftReportForbiddenError,
  simulatedPermissions,
  type TftSimulatedRole,
} from './tft-authorization';
import {
  masterLocationCatalog,
  placeLabel,
  placeOptions,
  type TftLocationCatalog,
} from './tft-locations';
import {
  ASSESSMENT_LABELS,
  EXCEPTION_STATUS_LABELS,
  REMINDER_OFFSET,
  TFT_REMINDER_CONFIG,
  TftAccessError,
  TftObligationTakenError,
  adminReasonProblem,
  exceptionDateProblem,
  exceptionReasonProblem,
  exceptionStatus,
  isScheduledDate,
  obligationState,
  recordAccess,
  shiftDays,
  type TftAssessment,
  type TftFieldChange,
  type TftHistoryEntry,
  type TftRecordKind,
  type TftReminderConfig,
  type TftReminderStage,
  type TftViewer,
} from './tft-records';
import { SAMPLE_UNITS, TFT_TOPIC_CATEGORIES } from './tft-report-options';
import { validatePhotos } from './tft-report-validation';
import { SHIFT_LABELS } from './tft-shift';
import type {
  TftAdminRecord,
  TftCatalogEntry,
  TftCatalogRef,
  TftEditableRecord,
  TftFeedItem,
  TftNotification,
  TftRecordOrigin,
  TftReportInput,
  TftReportLocation,
  TftReportService,
  TftReporter,
  TftUnitOption,
} from './tft-report-types';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Small stable string hash (FNV-1a) for repeatable sample data. */
function hash(text: string) {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** The fields a report carries, as stored (photos already uploaded). */
type ReportFields = Omit<TftReportInput, 'photos'> & { photos: (File | string)[] };

/**
 * One stored record: an activity report or a "Tidak Ada Kegiatan"
 * explanation. Identity, kind, activity, owner and `submittedAt` never change.
 */
export type StoredRecord = {
  id: string;
  kind: TftRecordKind;
  activityId: TftActivityId;
  origin: TftRecordOrigin;
  ownerId: string | null;
  owner: TftReporter | null;
  submittedAt: string;
  editedAt: string | null;
  /** The current report fields (explanations: unit and date only matter). */
  input: ReportFields;
  topicEntries: TftCatalogEntry[];
  areaName: string | null;
  placeName: string | null;
  photoUrls: string[];
  /** Explanations only. */
  reason: string;
  assessment: TftAssessment | null;
  deleted: { at: string; by: string; reason: string | null } | null;
  history: TftHistoryEntry[];
};

/** A demo record the preview seeds (owned by the current account or another person). */
export type TftSeedRecord = {
  id: string;
  kind: TftRecordKind;
  activityId: TftActivityId;
  unit: TftUnitOption;
  date: string;
  submittedAt: string;
  owner: (TftReporter & { id: string }) | null;
  shift?: TftReportInput['shift'];
  location?: TftReportLocation;
  topics?: string[];
  summary?: string;
  photos?: string[];
  reason?: string;
  assessment?: TftAssessment | null;
};

type StoredNotification = TftNotification & {
  /** An account id, or `admin` for everyone with (simulated) Admin access. */
  recipient: string;
  /** Deduplication key: one notification per event. */
  key: string;
};

const ADMIN = 'admin';
const FIELD_LABELS = {
  unit: 'Unit',
  date: 'Tanggal',
  shift: 'Shift',
  location: 'Lokasi',
  topics: 'Topik',
  summary: 'Ringkasan',
  showSummaryInFeed: 'Tampilkan ringkasan',
  photos: 'Foto',
  reason: 'Alasan',
} as const;

const STAGE_TEXT: Record<TftReminderStage, (label: string) => { title: string; body: string }> = {
  'h-1': (label) => ({
    title: `Besok: ${label}`,
    body: 'Siapkan kegiatan bersama tim Anda.',
  }),
  'hari-h': (label) => ({
    title: `Hari ini: ${label}`,
    body: 'Laksanakan kegiatan dan kirim laporannya.',
  }),
  'h+1': (label) => ({
    title: `${label} belum dilaporkan`,
    body: 'Kirim laporan atau keterangan bila kegiatan tidak dilaksanakan.',
  }),
};

/**
 * Preview-only service: sample options and an in-memory store shared by the
 * report form, the Home story, Aktivitas, Monitoring, Leaderboard, TFT
 * Administration and TFT notifications. Nothing is sent to the CARE API and a
 * reload starts over.
 *
 * - Every record sent here is `simulated`; `seed` adds demo feed items (no
 *   owner, never editable) and `records` demo records with an owner.
 * - Records carry an owner (`viewer().id`), the original submission time and
 *   an audit history. The 24-hour window, ownership and the SIMULATED Admin
 *   flag (`viewer().admin`) are checked here on every change, whatever the
 *   screen allowed.
 * - Deletion is soft. Deleted records leave Aktivitas and completion but stay
 *   in Administration with their history.
 * - Completion: records first (`obligationState`), then the fixed sample
 *   participation for past weeks ("Data contoh").
 * - Locations come from the standardized catalog only; a place that is not
 *   offered for the report's activity, unit and area is refused.
 * - New topics join their catalog only when a report is accepted, resolved by
 *   normalized name so they are never duplicated.
 * - Permissions follow a SIMULATED level (`role`), checked again on every
 *   submission and correction, as is the photo count (1–3) and the unit.
 * - Notifications are kept per recipient and deduplicated by event; reminders
 *   are created when the list is read (no scheduler).
 * - `delayMs` simulates the network; `failNextSubmit` exercises the error state.
 */
export function createMockTftReportService({
  delayMs = 600,
  seed = [],
  records: seedRecords = [],
  reporter = () => null,
  viewer = () => null,
  role = 'manager',
  locationCatalog = masterLocationCatalog(),
  now = () => new Date(),
  reminders = TFT_REMINDER_CONFIG,
  sampleParticipation = true,
}: {
  delayMs?: number;
  seed?: TftFeedItem[];
  records?: TftSeedRecord[];
  /** The signed-in person; a real API takes this from the session. */
  reporter?: () => TftReporter | null;
  /** The signed-in account and the SIMULATED Admin flag. */
  viewer?: () => TftViewer | null;
  /** Simulated role for reporting permissions (preview only). */
  role?: TftSimulatedRole;
  locationCatalog?: TftLocationCatalog;
  now?: () => Date;
  reminders?: TftReminderConfig;
  /** Fixed "Data contoh" participation for past weeks; off for exact rule checks. */
  sampleParticipation?: boolean;
} = {}) {
  const permissions = simulatedPermissions(role);
  const records: StoredRecord[] = [];
  const samples: TftFeedItem[] = [...seed];
  const notifications: StoredNotification[] = [];
  const listeners = new Set<() => void>();
  const topics = Object.fromEntries(
    TFT_ACTIVITIES.map(({ id }) => [
      id,
      TFT_TOPIC_CATEGORIES[id].map((name, index) => ({
        id: `topic-${id}-${index + 1}`,
        name,
        approved: true,
      })),
    ]),
  ) as Record<TftActivityId, TftCatalogEntry[]>;
  const organization = sampleOrganization();
  let failNext = false;
  let sequence = 0;
  let entrySequence = 0;
  let notificationSequence = 0;

  const today = () => localToday(now());
  const stamp = () => now().toISOString();
  const emit = () => {
    for (const listener of [...listeners]) listener();
  };
  const actor = () => {
    const current = viewer();
    return {
      id: current?.id ?? 'anonim',
      name: reporter()?.name ?? 'Pengguna',
      admin: Boolean(current?.admin),
    };
  };
  const requireAdmin = () => {
    if (!viewer()?.admin) throw new TftAccessError('Hanya Admin yang dapat membuka bagian ini.');
  };

  /** Sample participation: fixed per unit (55–99 %) and per week, past weeks only. */
  const sampleDone = (unitId: string, activityId: TftActivityId, scheduled: string) =>
    sampleParticipation &&
    scheduled < today() &&
    hash(`${unitId}|${activityId}|${scheduled}`) % 100 < 55 + (hash(unitId) % 45);
  const obligationRecords = () =>
    records.map((record) => ({
      kind: record.kind,
      unitId: record.input.unit.id,
      activityId: record.activityId,
      date: record.input.date,
      deleted: record.deleted !== null,
      assessment: record.assessment,
    }));
  const stateOf = (unitId: string, activityId: TftActivityId, scheduled: string) =>
    obligationState(obligationRecords(), unitId, activityId, scheduled);
  const isDone: DoneCheck = (unitId, activityId, scheduled) => {
    const state = stateOf(unitId, activityId, scheduled);
    if (state && state !== 'pending') return state;
    return sampleDone(unitId, activityId, scheduled);
  };
  const monitoringInputs = (activities?: readonly TftActivityId[]) => ({
    units: organization,
    today: today(),
    activities: activities?.length ? activities : ALL_ACTIVITIES,
    isDone,
  });

  /** The catalog entry a reference points to; a new name is prepared, not added. */
  const resolve = (catalog: TftCatalogEntry[], ref: TftCatalogRef, prefix: string) => {
    if (ref.id !== null) {
      const entry = catalog.find((item) => item.id === ref.id);
      if (!entry) throw new Error(`Unknown catalog entry ${ref.id}`);
      return { entry, added: false };
    }
    const existing = findExact(catalog, ref.name);
    if (existing) return { entry: existing, added: false };
    entrySequence += 1;
    return {
      entry: {
        id: `${prefix}-new-${entrySequence}`,
        name: normalizeName(ref.name),
        approved: false,
      },
      added: true,
    };
  };

  /** Checks a report's place, unit and topics; returns what to store. Changes nothing. */
  const checkReport = (
    activityId: TftActivityId,
    input: Omit<TftReportInput, 'activityId' | 'photos'>,
  ) => {
    const offered = placeOptions(
      locationCatalog,
      activityId,
      input.location.areaId,
      input.unit.divisionId,
    );
    const area = locationCatalog.areas.find((item) => item.id === input.location.areaId);
    const place =
      offered.status === 'ready'
        ? offered.places.find((item) => item.id === input.location.placeId)
        : undefined;
    if (!area || !place) throw new Error('Location is not in the catalog');
    if (!SAMPLE_UNITS[activityId].some((unit) => unit.id === input.unit.id))
      throw new Error('Unit cannot report this activity');
    const catalog = topics[activityId];
    const working = [...catalog];
    const topicEntries: TftCatalogEntry[] = [];
    for (const ref of input.topics) {
      const { entry, added } = resolve(working, ref, `topic-${activityId}`);
      if (added) working.push(entry);
      if (!topicEntries.includes(entry)) topicEntries.push(entry);
    }
    return {
      areaName: area.name,
      placeName: placeLabel(place),
      topicEntries,
      commit: () => catalog.push(...working.slice(catalog.length)),
    };
  };

  const checkException = (
    activityId: TftActivityId,
    unit: TftUnitOption,
    date: string,
    reason: string,
  ) => {
    const problem = exceptionReasonProblem(reason);
    if (problem) throw new Error(problem);
    if (!SAMPLE_UNITS[activityId].some((item) => item.id === unit.id))
      throw new Error('Unit cannot report this activity');
    const dateProblem = exceptionDateProblem(activityId, date, today());
    if (dateProblem) throw new Error(dateProblem);
  };

  /** True when another live record already answers the unit's obligation that week. */
  const obligationTaken = (
    activityId: TftActivityId,
    unitId: string,
    date: string,
    except: string | null,
    kinds: readonly TftRecordKind[],
  ) =>
    records.some(
      (record) =>
        record.id !== except &&
        !record.deleted &&
        kinds.includes(record.kind) &&
        record.activityId === activityId &&
        record.input.unit.id === unitId &&
        weekStart(record.input.date) === weekStart(date),
    );

  /** Live explanations for the same unit, activity and week (assessed or not). */
  const relatedExceptions = (activityId: TftActivityId, unitId: string, date: string) =>
    records.filter(
      (record) =>
        record.kind === 'exception' &&
        !record.deleted &&
        record.activityId === activityId &&
        record.input.unit.id === unitId &&
        weekStart(record.input.date) === weekStart(date),
    );

  const notify = (
    recipient: string,
    key: string,
    content: Omit<TftNotification, 'id' | 'readAt' | 'createdAt'> & { createdAt?: string },
  ) => {
    if (notifications.some((item) => item.recipient === recipient && item.key === key)) return;
    notificationSequence += 1;
    notifications.push({
      createdAt: stamp(),
      ...content,
      id: `tft-notification-${notificationSequence}`,
      readAt: null,
      recipient,
      key,
    });
  };

  /**
   * Admin hears when a report or explanation changes an obligation Admin has
   * assessed (or is reviewing): the report now decides it, or the assessment
   * applies again after a deletion.
   */
  const notifyAssessmentAffected = (
    record: StoredRecord,
    weeks: { unitId: string; date: string }[],
    what: string,
  ) => {
    if (actor().admin) return;
    const seen = new Set<string>();
    for (const { unitId, date } of weeks)
      for (const exception of relatedExceptions(record.activityId, unitId, date)) {
        if (exception.id === record.id || seen.has(exception.id)) continue;
        seen.add(exception.id);
        notify(ADMIN, `affected|${exception.id}|${record.id}|${record.history.length}`, {
          category: 'peninjauan',
          title: exception.assessment
            ? 'Perubahan memengaruhi penilaian'
            : 'Perubahan pada kegiatan yang sedang ditinjau',
          body: `${what} · ${tftActivity(record.activityId).label}, ${exception.input.unit.name}, ${isoToDisplayDate(exception.input.date)}.`,
          link: `/time-for-team/admin/${exception.id}`,
        });
      }
  };

  const feedItem = (record: StoredRecord): TftFeedItem => ({
    id: record.id,
    activityId: record.activityId,
    unitName: record.input.unit.name,
    date: record.input.date,
    shift: record.kind === 'report' ? record.input.shift : null,
    areaName: record.kind === 'report' ? record.areaName : null,
    locationName: record.placeName ?? '',
    topics: record.topicEntries.map((entry) => entry.name),
    summary:
      record.kind === 'report' && record.input.showSummaryInFeed && record.input.summary
        ? record.input.summary
        : null,
    photos: record.photoUrls,
    reporter: record.owner,
    submittedAt: record.submittedAt,
    origin: record.origin,
    kind: record.kind,
    ownerId: record.ownerId,
    editedAt: record.editedAt,
    ...(record.kind === 'exception'
      ? {
          exception: {
            reason: record.reason,
            status: exceptionStatus(record.assessment),
            assessment: record.assessment,
          },
        }
      : {}),
  });

  const adminRecord = (record: StoredRecord): TftAdminRecord => ({
    id: record.id,
    kind: record.kind,
    activityId: record.activityId,
    unitName: record.input.unit.name,
    date: record.input.date,
    submittedAt: record.submittedAt,
    editedAt: record.editedAt,
    origin: record.origin,
    owner: record.owner ? { ...record.owner, id: record.ownerId } : null,
    deleted: record.deleted,
    locationName:
      record.kind === 'report' && record.placeName
        ? record.areaName
          ? `${record.placeName}, ${record.areaName}`
          : record.placeName
        : null,
    reason: record.kind === 'exception' ? record.reason : null,
    status: record.kind === 'exception' ? exceptionStatus(record.assessment) : null,
    assessment: record.assessment,
    history: record.history.map((entry) => ({ ...entry })),
  });

  /** Visible in Aktivitas: live reports for everyone, explanations for their owner and Admin. */
  const visible = (record: StoredRecord) => {
    if (record.deleted) return false;
    if (record.kind === 'report') return true;
    const current = viewer();
    return Boolean(current && (current.admin || current.id === record.ownerId));
  };

  /**
   * Who acts on a record: the owner within the window, or Admin (who must
   * give a reason when acting on someone else's record or after the window).
   */
  const authorize = (record: StoredRecord, action: 'edit' | 'delete', reason?: string) => {
    const current = viewer();
    const subject = { ...record, deleted: record.deleted !== null };
    const asOwner = recordAccess(action, subject, current && { ...current, admin: false }, now());
    if (asOwner.allowed) return { admin: false };
    const asAdmin = recordAccess(action, subject, current, now());
    if (!asAdmin.allowed || !current?.admin) throw new TftAccessError(asOwner.reason);
    const problem = adminReasonProblem(reason);
    if (problem) throw new TftAccessError(problem);
    return { admin: true };
  };

  const findLive = (id: string) => {
    const record = records.find((item) => item.id === id);
    if (!record || !visible(record)) throw new TftAccessError('Laporan tidak ditemukan.');
    return record;
  };

  const describe = {
    unit: (fields: ReportFields) => fields.unit.name,
    date: (fields: ReportFields) => isoToDisplayDate(fields.date),
    shift: (fields: ReportFields) => (fields.shift ? SHIFT_LABELS[fields.shift] : '–'),
    location: (fields: ReportFields) => fields.location.placeName || '–',
    topics: (fields: ReportFields) => fields.topics.map((topic) => topic.name).join(', ') || '–',
    summary: (fields: ReportFields) => fields.summary || '–',
    showSummaryInFeed: (fields: ReportFields) => (fields.showSummaryInFeed ? 'Ya' : 'Tidak'),
  };
  const diff = (before: ReportFields, after: ReportFields): TftFieldChange[] => {
    const changes: TftFieldChange[] = [];
    for (const key of Object.keys(describe) as (keyof typeof describe)[]) {
      const from = describe[key](before);
      const to = describe[key](after);
      if (from !== to) changes.push({ field: FIELD_LABELS[key], from, to });
    }
    return changes;
  };

  const addRecord = (record: Omit<StoredRecord, 'history' | 'deleted' | 'editedAt'>) => {
    const stored: StoredRecord = {
      ...record,
      editedAt: null,
      deleted: null,
      history: [
        {
          at: record.submittedAt,
          actor: {
            id: record.ownerId ?? 'anonim',
            name: record.owner?.name ?? 'Pengguna',
            admin: false,
          },
          action: 'dikirim',
          ...(record.kind === 'exception' ? { next: EXCEPTION_STATUS_LABELS.menunggu } : {}),
        },
      ],
    };
    records.push(stored);
    return stored;
  };

  for (const item of seedRecords) {
    const location = item.location ?? { areaId: '', areaName: '', placeId: '', placeName: '' };
    const stored = addRecord({
      id: item.id,
      kind: item.kind,
      activityId: item.activityId,
      origin: 'sample',
      ownerId: item.owner?.id ?? null,
      owner: item.owner ? { name: item.owner.name, unitName: item.owner.unitName } : null,
      submittedAt: item.submittedAt,
      input: {
        activityId: item.activityId,
        unit: item.unit,
        date: item.date,
        shift: item.shift ?? null,
        location,
        topics: (item.topics ?? []).map((name) => ({ id: null, name })),
        summary: item.summary ?? '',
        showSummaryInFeed: Boolean(item.summary),
        photos: item.photos ?? [],
      },
      topicEntries: (item.topics ?? []).map((name, index) => ({ id: `${item.id}-${index}`, name })),
      areaName: item.location?.areaName ?? null,
      placeName: item.location?.placeName ?? null,
      photoUrls: item.photos ?? [],
      reason: item.reason ?? '',
      assessment: item.assessment ?? null,
    });
    if (stored.assessment)
      stored.history.push({
        at: stored.assessment.at,
        actor: { id: ADMIN, name: stored.assessment.by, admin: true },
        action: 'dinilai',
        previous: EXCEPTION_STATUS_LABELS.menunggu,
        next: ASSESSMENT_LABELS[stored.assessment.outcome],
        reason: stored.assessment.reason,
      });
  }

  /**
   * Creates due reporting reminders for the current person: units they may
   * report, scheduled dates whose reminder time has passed within the
   * lookback, and only while the obligation has no report or explanation.
   */
  const materializeReminders = () => {
    const current = viewer();
    if (!current) return;
    const at = now();
    const earliest = new Date(at.getTime() - reminders.lookbackDays * 86_400_000);
    const from = localToday(earliest);
    for (const activity of TFT_ACTIVITIES) {
      if (!permissions[activity.id].allowed) continue;
      for (const unit of SAMPLE_UNITS[activity.id]) {
        for (let offset = -1; offset <= reminders.lookbackDays + 1; offset += 1) {
          const scheduled = shiftDays(from, offset);
          if (!isScheduledDate(activity.id, scheduled)) continue;
          for (const stage of reminders.stages) {
            const day = shiftDays(scheduled, REMINDER_OFFSET[stage]);
            const [y, m, d] = day.split('-').map(Number);
            const due = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, reminders.deliveryHour);
            if (due > at || due < earliest) continue;
            const state = stateOf(unit.id, activity.id, scheduled);
            if (state !== null || sampleDone(unit.id, activity.id, scheduled)) continue;
            const text = STAGE_TEXT[stage](activity.label);
            notify(current.id, `reminder|${stage}|${activity.id}|${unit.id}|${scheduled}`, {
              category: 'pengingat',
              title: text.title,
              body: `${unit.name} · ${activity.day}, ${isoToDisplayDate(scheduled)}. ${text.body}`,
              createdAt: due.toISOString(),
              link: `/time-for-team/lapor/${activity.id}`,
            });
          }
        }
      }
    }
  };

  const mine = () => {
    const current = viewer();
    return notifications.filter(
      (item) => item.recipient === current?.id || (current?.admin && item.recipient === ADMIN),
    );
  };

  const service: TftReportService & {
    records: StoredRecord[];
    readonly reports: StoredRecord[];
    notifications: StoredNotification[];
    topics: Record<TftActivityId, TftCatalogEntry[]>;
    failNextSubmit: () => void;
  } = {
    records,
    get reports() {
      return records.filter((record) => record.kind === 'report' && !record.deleted);
    },
    notifications,
    topics,
    failNextSubmit: () => {
      failNext = true;
    },
    async listUnits(activityId) {
      await wait(delayMs / 3);
      return SAMPLE_UNITS[activityId];
    },
    async getReportingPermissions() {
      await wait(delayMs / 3);
      return { ...permissions };
    },
    async getLocationCatalog() {
      await wait(delayMs / 3);
      return locationCatalog;
    },
    async listTopics(activityId) {
      await wait(delayMs / 3);
      const usage: Record<string, number> = {};
      for (const record of records)
        if (record.activityId === activityId && record.kind === 'report' && !record.deleted)
          for (const topic of record.topicEntries) usage[topic.id] = (usage[topic.id] ?? 0) + 1;
      return { entries: topics[activityId].map((entry) => ({ ...entry })), usage };
    },
    async listFeed(query = {}) {
      await wait(delayMs / 3);
      const current = viewer();
      const items =
        query.scope === 'mine'
          ? records
              .filter((record) => !record.deleted && current && record.ownerId === current.id)
              .map(feedItem)
          : [
              ...samples,
              ...records
                .filter((record) => record.kind === 'report' && !record.deleted)
                .map(feedItem),
            ];
      return items
        .filter(
          (item) =>
            (!query.month || item.date.startsWith(`${query.month}-`)) &&
            (query.year === undefined || item.date.startsWith(`${query.year}-`)) &&
            (!query.from || item.date >= query.from) &&
            (!query.to || item.date <= query.to) &&
            (!query.activities || query.activities.includes(item.activityId)),
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    },
    async getOrganization() {
      await wait(delayMs / 3);
      return organization.map((unit) => ({ ...unit }));
    },
    async getMonitoring({ period, unitId = null, activities }) {
      await wait(delayMs / 3);
      return monitoringResult({ ...monitoringInputs(activities), period }, unitId);
    },
    async getTrend({ year, unitId = null, activities }) {
      await wait(delayMs / 3);
      return trendResult(monitoringInputs(activities), unitId, year);
    },
    async getLeaderboard({ period, activities }) {
      await wait(delayMs / 3);
      return leaderboardResult({ ...monitoringInputs(activities), period }, 'Divisi');
    },
    async getFeedItem(id) {
      await wait(delayMs / 3);
      const record = records.find((item) => item.id === id);
      if (record) return visible(record) ? feedItem(record) : null;
      return samples.find((item) => item.id === id) ?? null;
    },
    async submit(input) {
      await wait(delayMs);
      if (failNext) {
        failNext = false;
        throw new Error('Simulated submission failure');
      }
      if (!permissions[input.activityId].allowed)
        throw new TftReportForbiddenError(input.activityId);
      if (validatePhotos(input.photos.length)) throw new Error('Photo count out of range');
      const checked = checkReport(input.activityId, input);
      checked.commit();

      sequence += 1;
      const current = viewer();
      const record = addRecord({
        id: `simulated-report-${sequence}`,
        kind: 'report',
        activityId: input.activityId,
        origin: 'simulated',
        ownerId: current?.id ?? null,
        owner: reporter(),
        submittedAt: stamp(),
        input,
        topicEntries: checked.topicEntries,
        areaName: checked.areaName,
        placeName: checked.placeName,
        photoUrls: input.photos.map((photo) => URL.createObjectURL(photo)),
        reason: '',
        assessment: null,
      });
      notifyAssessmentAffected(
        record,
        [{ unitId: input.unit.id, date: input.date }],
        'Laporan baru dikirim',
      );
      emit();
      return {
        id: record.id,
        status: 'COMPLETED',
        submittedAt: record.submittedAt,
        activityId: record.activityId,
        kind: 'report',
      };
    },
    async getEditable(id) {
      await wait(delayMs / 3);
      const record = records.find((item) => item.id === id);
      if (!record || !visible(record)) return null;
      return {
        id: record.id,
        kind: record.kind,
        activityId: record.activityId,
        ownerId: record.ownerId,
        submittedAt: record.submittedAt,
        unit: record.input.unit,
        date: record.input.date,
        shift: record.input.shift,
        location: record.kind === 'report' ? record.input.location : null,
        topics: record.topicEntries.map((entry) => ({ id: entry.id, name: entry.name })),
        summary: record.input.summary,
        showSummaryInFeed: record.input.showSummaryInFeed,
        photos: [...record.photoUrls],
        reason: record.reason,
        assessment: record.assessment,
      } satisfies TftEditableRecord;
    },
    async updateReport(id, update) {
      await wait(delayMs);
      const record = findLive(id);
      if (record.kind !== 'report') throw new Error('Not a report');
      const { admin } = authorize(record, 'edit', update.reason);
      if (!admin && !permissions[record.activityId].allowed)
        throw new TftReportForbiddenError(record.activityId);
      if (update.keptPhotos.some((url) => !record.photoUrls.includes(url)))
        throw new Error('Unknown photo');
      if (validatePhotos(update.keptPhotos.length + update.newPhotos.length))
        throw new Error('Photo count out of range');
      const { keptPhotos, newPhotos, reason, ...fields } = update;
      const checked = checkReport(record.activityId, fields);
      checked.commit();
      const before = record.input;
      const after: ReportFields = {
        ...fields,
        activityId: record.activityId,
        photos: [...keptPhotos, ...newPhotos],
      };
      const changes = diff(before, after);
      const photosChanged =
        newPhotos.length > 0 ||
        keptPhotos.length !== record.photoUrls.length ||
        keptPhotos.some((url, index) => record.photoUrls[index] !== url);
      if (photosChanged)
        changes.push({
          field: FIELD_LABELS.photos,
          from: `${record.photoUrls.length} foto`,
          to: `${keptPhotos.length + newPhotos.length} foto`,
        });
      const weeks = [
        { unitId: before.unit.id, date: before.date },
        { unitId: after.unit.id, date: after.date },
      ];
      record.input = after;
      record.topicEntries = checked.topicEntries;
      record.areaName = checked.areaName;
      record.placeName = checked.placeName;
      record.photoUrls = [...keptPhotos, ...newPhotos.map((photo) => URL.createObjectURL(photo))];
      record.editedAt = stamp();
      record.history.push({
        at: record.editedAt,
        actor: actor(),
        action: 'diubah',
        changes,
        ...(admin && reason ? { reason: reason.trim() } : {}),
      });
      if (changes.some((change) => change.field === 'Unit' || change.field === 'Tanggal'))
        notifyAssessmentAffected(record, weeks, 'Laporan diubah');
      emit();
      return {
        id: record.id,
        status: 'COMPLETED',
        submittedAt: record.submittedAt,
        activityId: record.activityId,
        kind: 'report',
        edited: true,
      };
    },
    async deleteRecord(id, reason) {
      await wait(delayMs);
      const record = findLive(id);
      const { admin } = authorize(record, 'delete', reason);
      const by = actor();
      record.deleted = { at: stamp(), by: by.name, reason: admin && reason ? reason.trim() : null };
      record.history.push({
        at: record.deleted.at,
        actor: by,
        action: 'dihapus',
        ...(record.deleted.reason ? { reason: record.deleted.reason } : {}),
      });
      if (record.kind === 'report')
        notifyAssessmentAffected(
          record,
          [{ unitId: record.input.unit.id, date: record.input.date }],
          'Laporan dihapus',
        );
      else if (record.assessment && !by.admin)
        notify(ADMIN, `affected|${record.id}|deleted`, {
          category: 'peninjauan',
          title: 'Keterangan yang sudah dinilai dihapus',
          body: `${tftActivity(record.activityId).label}, ${record.input.unit.name}, ${isoToDisplayDate(record.input.date)}.`,
          link: `/time-for-team/admin/${record.id}`,
        });
      emit();
    },
    async submitException(input) {
      await wait(delayMs);
      if (!permissions[input.activityId].allowed)
        throw new TftReportForbiddenError(input.activityId);
      checkException(input.activityId, input.unit, input.date, input.reason);
      if (
        obligationTaken(input.activityId, input.unit.id, input.date, null, ['report', 'exception'])
      )
        throw new TftObligationTakenError();
      sequence += 1;
      const current = viewer();
      const record = addRecord({
        id: `simulated-exception-${sequence}`,
        kind: 'exception',
        activityId: input.activityId,
        origin: 'simulated',
        ownerId: current?.id ?? null,
        owner: reporter(),
        submittedAt: stamp(),
        input: {
          activityId: input.activityId,
          unit: input.unit,
          date: input.date,
          shift: null,
          location: { areaId: '', areaName: '', placeId: '', placeName: '' },
          topics: [],
          summary: '',
          showSummaryInFeed: false,
          photos: [],
        },
        topicEntries: [],
        areaName: null,
        placeName: null,
        photoUrls: [],
        reason: input.reason.trim(),
        assessment: null,
      });
      notify(ADMIN, `exception|${record.id}`, {
        category: 'peninjauan',
        title: 'Keterangan baru menunggu peninjauan',
        body: `${tftActivity(record.activityId).label}, ${input.unit.name}, ${isoToDisplayDate(input.date)}.`,
        link: `/time-for-team/admin/${record.id}`,
      });
      emit();
      return {
        id: record.id,
        status: 'PENDING_REVIEW',
        submittedAt: record.submittedAt,
        activityId: record.activityId,
        kind: 'exception',
      };
    },
    async updateException(id, input) {
      await wait(delayMs);
      const record = findLive(id);
      if (record.kind !== 'exception') throw new Error('Not an explanation');
      const { admin } = authorize(record, 'edit', input.adminReason);
      if (!admin && !permissions[record.activityId].allowed)
        throw new TftReportForbiddenError(record.activityId);
      checkException(record.activityId, input.unit, input.date, input.reason);
      if (obligationTaken(record.activityId, input.unit.id, input.date, record.id, ['exception']))
        throw new TftObligationTakenError();
      if (
        weekStart(input.date) !== weekStart(record.input.date) &&
        obligationTaken(record.activityId, input.unit.id, input.date, record.id, ['report'])
      )
        throw new TftObligationTakenError();
      const before = { ...record.input };
      const changes = diff(before, { ...before, unit: input.unit, date: input.date });
      if (input.reason.trim() !== record.reason)
        changes.push({ field: FIELD_LABELS.reason, from: record.reason, to: input.reason.trim() });
      // BL-02: an assessment belongs to one obligation. Moving an assessed
      // explanation to another unit or date never carries the assessment
      // along: it goes back to review, and the old one stays in the history.
      const moved = input.unit.id !== before.unit.id || input.date !== before.date;
      const voided = moved ? record.assessment : null;
      record.input = { ...record.input, unit: input.unit, date: input.date };
      record.reason = input.reason.trim();
      record.editedAt = stamp();
      if (voided) record.assessment = null;
      const by = actor();
      record.history.push({
        at: record.editedAt,
        actor: by,
        action: 'diubah',
        changes,
        ...(voided
          ? {
              previous: ASSESSMENT_LABELS[voided.outcome],
              next: EXCEPTION_STATUS_LABELS.menunggu,
            }
          : {}),
        ...(admin && input.adminReason ? { reason: input.adminReason.trim() } : {}),
      });
      if (voided && !by.admin)
        notify(ADMIN, `reassess|${record.id}|${record.history.length}`, {
          category: 'peninjauan',
          title: 'Keterangan perlu dinilai ulang',
          body: `${tftActivity(record.activityId).label}, ${input.unit.name}, ${isoToDisplayDate(input.date)}.`,
          link: `/time-for-team/admin/${record.id}`,
        });
      emit();
      return {
        id: record.id,
        status: record.assessment ? 'COMPLETED' : 'PENDING_REVIEW',
        submittedAt: record.submittedAt,
        activityId: record.activityId,
        kind: 'exception',
        edited: true,
      };
    },
    async listRecords(query = {}) {
      await wait(delayMs / 3);
      requireAdmin();
      return records
        .filter(
          (record) =>
            (query.includeDeleted || !record.deleted) &&
            (!query.kind || record.kind === query.kind) &&
            (!query.review ||
              (record.kind === 'exception' &&
                (query.review === 'menunggu') === (record.assessment === null))),
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
        .map(adminRecord);
    },
    async getRecord(id) {
      await wait(delayMs / 3);
      requireAdmin();
      const record = records.find((item) => item.id === id);
      return record ? adminRecord(record) : null;
    },
    async assessException(id, { outcome, reason }) {
      await wait(delayMs);
      requireAdmin();
      const record = records.find((item) => item.id === id);
      if (!record || record.kind !== 'exception') throw new Error('Not an explanation');
      if (record.deleted) throw new TftAccessError('Keterangan ini sudah dihapus.');
      const problem = adminReasonProblem(reason);
      if (problem) throw new TftAccessError(problem);
      const by = actor();
      const previous = EXCEPTION_STATUS_LABELS[exceptionStatus(record.assessment)];
      record.assessment = { outcome, reason: reason.trim(), by: by.name, at: stamp() };
      record.history.push({
        at: record.assessment.at,
        actor: by,
        action: 'dinilai',
        previous,
        next: ASSESSMENT_LABELS[outcome],
        reason: record.assessment.reason,
      });
      if (record.ownerId)
        notify(record.ownerId, `assessed|${record.id}|${record.history.length}`, {
          category: 'peninjauan',
          title: `Keterangan Anda ditinjau: ${ASSESSMENT_LABELS[outcome]}`,
          body: `${tftActivity(record.activityId).label}, ${record.input.unit.name}, ${isoToDisplayDate(record.input.date)}. Alasan Admin: ${record.assessment.reason}`,
          link: `/time-for-team/aktivitas/${record.id}`,
        });
      emit();
    },
    async listNotifications() {
      await wait(delayMs / 3);
      materializeReminders();
      return mine()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item): TftNotification => ({
          id: item.id,
          category: item.category,
          title: item.title,
          body: item.body,
          createdAt: item.createdAt,
          readAt: item.readAt,
          link: item.link,
        }));
    },
    async setNotificationRead(id, read) {
      await wait(delayMs / 3);
      const item = mine().find((notification) => notification.id === id);
      if (!item) return;
      item.readAt = read ? (item.readAt ?? stamp()) : null;
      emit();
    },
    async markAllNotificationsRead() {
      await wait(delayMs / 3);
      const at = stamp();
      for (const item of mine()) item.readAt ??= at;
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return service;
}

export type MockTftReportService = ReturnType<typeof createMockTftReportService>;

const ServiceContext = createContext<TftReportService | null>(null);
export const TftReportServiceProvider = ServiceContext.Provider;

export function useTftReportService() {
  const service = useContext(ServiceContext);
  if (!service) throw new Error('TftReportServiceProvider is missing');
  return service;
}
