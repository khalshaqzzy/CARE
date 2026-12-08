// Server copy of apps/web-voice/src/features/team/report/tft-records.ts; keep the rules in step.
import { tftActivity, type TftActivityId } from './tft-activities';
import { scheduledDates, weekStart, type ObligationOutcome } from './tft-completion';
import { localToday } from './tft-datetime';

/*
 * Report records, ownership and their correction rules (PRD §49.12).
 *
 * - A record is an activity report or a "Tidak Ada Kegiatan" explanation
 *   (exception). Both keep their identity, activity type, owner and original
 *   submission time for good; edits never change those.
 * - The owner may edit or delete a record within 24 hours of its ORIGINAL
 *   submission; editing does not restart the window. Afterwards only Admin can.
 *   An explanation Admin has already assessed is closed to its owner.
 * - Deletion is soft: the record stays, with an audit entry, but no longer
 *   shows in Aktivitas or counts toward completion.
 * - One obligation per unit, activity and week (shared with tft-completion).
 *   A valid report completes it, whatever any explanation says. Otherwise the
 *   explanation's assessment decides: Terlaksana completes it, Tidak Terlaksana
 *   counts it as applicable but not completed, Pengecualian removes it.
 *   Awaiting assessment, the scheduled-date rule still applies.
 */

export const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

export type TftRecordKind = 'report' | 'exception';

/** Who is looking: the signed-in account plus the SIMULATED Admin flag. */
export type TftViewer = { id: string; admin: boolean };

export type TftAssessmentOutcome = 'terlaksana' | 'tidak-terlaksana' | 'pengecualian';

export const ASSESSMENT_OUTCOMES: readonly TftAssessmentOutcome[] = [
  'terlaksana',
  'tidak-terlaksana',
  'pengecualian',
];

export const ASSESSMENT_LABELS: Record<TftAssessmentOutcome, string> = {
  terlaksana: 'Terlaksana',
  'tidak-terlaksana': 'Tidak Terlaksana',
  pengecualian: 'Pengecualian',
};

/** What each outcome does to the Completion Rate, as Admin sees it. */
export const ASSESSMENT_EFFECTS: Record<TftAssessmentOutcome, string> = {
  terlaksana: 'Dihitung selesai (pembilang +1, penyebut +1).',
  'tidak-terlaksana': 'Dihitung tidak selesai (penyebut +1).',
  pengecualian: 'Tidak dihitung (dikeluarkan dari target).',
};

export type TftAssessment = {
  outcome: TftAssessmentOutcome;
  reason: string;
  by: string;
  at: string;
};

export type TftExceptionStatus = 'menunggu' | TftAssessmentOutcome;

export const EXCEPTION_STATUS_LABELS: Record<TftExceptionStatus, string> = {
  menunggu: 'Menunggu Peninjauan',
  ...ASSESSMENT_LABELS,
};

export const exceptionStatus = (assessment: TftAssessment | null): TftExceptionStatus =>
  assessment ? assessment.outcome : 'menunggu';

export type TftHistoryAction = 'dikirim' | 'diubah' | 'dihapus' | 'dinilai';

export const HISTORY_LABELS: Record<TftHistoryAction, string> = {
  dikirim: 'Dikirim',
  diubah: 'Diubah',
  dihapus: 'Dihapus',
  dinilai: 'Dinilai',
};

/** One audit entry: who did what, when, why, and what changed. */
export type TftHistoryEntry = {
  at: string;
  actor: { id: string; name: string; admin: boolean };
  action: TftHistoryAction;
  /** Fields that changed, with their previous and new values. */
  changes?: TftFieldChange[];
  /** Previous and new state for status changes (assessment). */
  previous?: string;
  next?: string;
  reason?: string;
};

export type TftFieldChange = { field: string; from: string; to: string };

export type TftAccess = { allowed: true } | { allowed: false; reason: string };

export const ACCESS_MESSAGES = {
  editWindow:
    'Laporan hanya dapat diubah dalam waktu 24 jam setelah dikirim. Hubungi Admin untuk melakukan perubahan.',
  deleteWindow:
    'Laporan hanya dapat dihapus dalam waktu 24 jam setelah dikirim. Hubungi Admin untuk menghapusnya.',
  notOwner: 'Hanya pelapor atau Admin yang dapat mengubah laporan ini.',
  assessed: 'Keterangan ini sudah ditinjau Admin. Hubungi Admin untuk melakukan perubahan.',
  deleted: 'Laporan ini sudah dihapus.',
} as const;

/** A refused edit, delete or assessment; `message` is shown as is. */
export class TftAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TftAccessError';
  }
}

/** A second report-or-explanation record for one obligation, refused. */
export class TftObligationTakenError extends Error {
  constructor(
    message = 'Kegiatan ini sudah memiliki laporan atau keterangan untuk minggu tersebut.',
  ) {
    super(message);
    this.name = 'TftObligationTakenError';
  }
}

/** The part of a record the access rules look at. */
export type TftAccessSubject = {
  ownerId: string | null;
  submittedAt: string;
  kind: TftRecordKind;
  assessment?: TftAssessment | null;
  deleted?: boolean;
};

/**
 * Whether `viewer` may edit or delete `record` at `now`. The service checks
 * this again on every change, so a direct route or a stale screen cannot
 * get around it.
 */
export function recordAccess(
  action: 'edit' | 'delete',
  record: TftAccessSubject,
  viewer: TftViewer | null,
  now = new Date(),
): TftAccess {
  if (record.deleted) return { allowed: false, reason: ACCESS_MESSAGES.deleted };
  if (viewer?.admin) return { allowed: true };
  if (!viewer || record.ownerId !== viewer.id)
    return { allowed: false, reason: ACCESS_MESSAGES.notOwner };
  if (record.kind === 'exception' && record.assessment)
    return { allowed: false, reason: ACCESS_MESSAGES.assessed };
  if (now.getTime() - new Date(record.submittedAt).getTime() >= EDIT_WINDOW_MS)
    return {
      allowed: false,
      reason: action === 'edit' ? ACCESS_MESSAGES.editWindow : ACCESS_MESSAGES.deleteWindow,
    };
  return { allowed: true };
}

/** "Sisa 23 jam" style countdown for the owner's remaining window, or null. */
export function windowLeft(submittedAt: string, now = new Date()) {
  const left = EDIT_WINDOW_MS - (now.getTime() - new Date(submittedAt).getTime());
  if (left <= 0) return null;
  const hours = Math.floor(left / 3_600_000);
  return hours >= 1 ? `${hours} jam` : `${Math.max(1, Math.ceil(left / 60_000))} menit`;
}

/** The fields the obligation rules look at. */
export type TftObligationRecord = {
  kind: TftRecordKind;
  unitId: string;
  activityId: TftActivityId;
  /** Activity date (report) or the obligation's scheduled date (exception). */
  date: string;
  deleted: boolean;
  assessment: TftAssessment | null;
};

/** How records decide one obligation; null when no record applies. */
export type TftObligationState = ObligationOutcome | 'pending' | null;

export function obligationState(
  records: readonly TftObligationRecord[],
  unitId: string,
  activityId: TftActivityId,
  scheduled: string,
): TftObligationState {
  const week = weekStart(scheduled);
  const live = records.filter(
    (record) =>
      !record.deleted &&
      record.unitId === unitId &&
      record.activityId === activityId &&
      weekStart(record.date) === week,
  );
  if (live.some((record) => record.kind === 'report')) return 'done';
  const exception = live.find((record) => record.kind === 'exception');
  if (!exception) return null;
  if (!exception.assessment) return 'pending';
  return OUTCOME_STATE[exception.assessment.outcome];
}

const OUTCOME_STATE: Record<TftAssessmentOutcome, ObligationOutcome> = {
  terlaksana: 'done',
  'tidak-terlaksana': 'missed',
  pengecualian: 'exempt',
};

/** True when reporting reminders should stop: a report or any explanation exists. */
export const obligationAnswered = (state: TftObligationState) => state !== null;

export const EXCEPTION_REASON_MAX = 300;
export const ASSESSMENT_REASON_MIN = 5;

/**
 * Problem with a "Tidak Ada Kegiatan" explanation, or null when it is fine.
 * Required and at most 300 characters; no minimum length (BL-06).
 */
export function exceptionReasonProblem(reason: string) {
  const text = reason.trim();
  if (!text) return 'Tuliskan alasan kegiatan tidak dilaksanakan.';
  if (text.length > EXCEPTION_REASON_MAX)
    return `Alasan maksimal ${EXCEPTION_REASON_MAX} karakter.`;
  return null;
}

/** Problem with Admin's reason (assessment, correction, deletion), or null. */
export function adminReasonProblem(reason: string | undefined) {
  const text = (reason ?? '').trim();
  if (!text) return 'Alasan wajib diisi.';
  if (text.length < ASSESSMENT_REASON_MIN)
    return `Alasan minimal ${ASSESSMENT_REASON_MIN} karakter.`;
  if (text.length > EXCEPTION_REASON_MAX)
    return `Alasan maksimal ${EXCEPTION_REASON_MAX} karakter.`;
  return null;
}

/** `iso` moved by whole days. */
export const shiftDays = (iso: string, days: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return localToday(new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
};

/** True when `iso` is the activity's weekday (Rabu, Kamis or Jum'at). */
export const isScheduledDate = (activityId: TftActivityId, iso: string) =>
  scheduledDates(activityId, { kind: 'range', from: iso, to: iso }).length === 1;

/** The latest scheduled date an explanation may name: this week's, or next week's once passed. */
export const latestExceptionDate = (activityId: TftActivityId, today: string) =>
  scheduledDates(activityId, { kind: 'range', from: today, to: shiftDays(today, 6) })[0] ?? today;

/**
 * Problem with an explanation's date, or null when it is fine. Any past
 * scheduled date of the activity is accepted: there is no reporting deadline
 * and no lookback limit (BL-05). The latest is the next scheduled date
 * (advance explanation, BL-03). `date` is ISO, or null when not a valid date.
 */
export function exceptionDateProblem(
  activityId: TftActivityId,
  date: string | null,
  today: string,
): string | null {
  if (!date) return 'Tanggal tidak valid. Gunakan format DD/MM/YYYY.';
  if (!isScheduledDate(activityId, date))
    return `Pilih tanggal hari ${tftActivity(activityId).day}.`;
  if (date > latestExceptionDate(activityId, today))
    return 'Keterangan hanya dapat dikirim sampai jadwal berikutnya.';
  return null;
}

/*
 * Reporting reminders (PRD §49.12): H-1, Hari H and H+1 at 07:00 WIB (BL-09),
 * nothing after H+1 (BL-11). Holiday delivery is PENDING (INT-07). The
 * preview creates due reminders when the notification list is read; there is
 * no scheduler.
 */
export type TftReminderStage = 'h-1' | 'hari-h' | 'h+1';

export type TftReminderConfig = {
  stages: readonly TftReminderStage[];
  /** Local hour reminders are delivered: 07:00 WIB (BL-09). */
  deliveryHour: number;
  /** How far back due reminders are still created (preview catch-up). */
  lookbackDays: number;
  /** Holidays are not modelled yet (PENDING). */
  skipHolidays: false;
};

export const TFT_REMINDER_CONFIG: TftReminderConfig = {
  stages: ['h-1', 'hari-h', 'h+1'],
  deliveryHour: 7,
  lookbackDays: 7,
  skipHolidays: false,
};

export const REMINDER_OFFSET: Record<TftReminderStage, number> = {
  'h-1': -1,
  'hari-h': 0,
  'h+1': 1,
};
