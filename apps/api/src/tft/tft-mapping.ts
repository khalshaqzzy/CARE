import {
  TftActivity,
  TftAssessmentOutcome,
  TftHistoryAction,
  TftRecordKind,
  TftShift,
} from '@prisma/client';
import type { TftActivityId } from './rules/tft-activities';
import type {
  TftAssessmentOutcome as OutcomeId,
  TftHistoryAction as HistoryId,
  TftRecordKind as KindId,
} from './rules/tft-records';
import type { TftShiftId } from './rules/tft-options';

/* The API speaks the TFT client's ids; the database keeps Prisma enums. */

const invert = <K extends string, V extends string>(map: Record<K, V>) =>
  Object.fromEntries(Object.entries(map).map(([key, value]) => [value, key])) as Record<V, K>;

const ACTIVITY: Record<TftActivityId, TftActivity> = {
  'manager-lunch': TftActivity.MANAGER_LUNCH,
  'casual-talk': TftActivity.CASUAL_TALK,
  'jumat-bersih': TftActivity.JUMAT_BERSIH,
};
const ACTIVITY_ID = invert(ACTIVITY);
export const activityToDb = (id: TftActivityId) => ACTIVITY[id];
export const activityFromDb = (value: TftActivity) => ACTIVITY_ID[value];
export const ACTIVITY_IDS = Object.keys(ACTIVITY) as TftActivityId[];

const KIND: Record<KindId, TftRecordKind> = {
  report: TftRecordKind.REPORT,
  exception: TftRecordKind.EXPLANATION,
};
const KIND_ID = invert(KIND);
export const kindToDb = (id: KindId) => KIND[id];
export const kindFromDb = (value: TftRecordKind) => KIND_ID[value];

const OUTCOME: Record<OutcomeId, TftAssessmentOutcome> = {
  terlaksana: TftAssessmentOutcome.TERLAKSANA,
  'tidak-terlaksana': TftAssessmentOutcome.TIDAK_TERLAKSANA,
  pengecualian: TftAssessmentOutcome.PENGECUALIAN,
};
const OUTCOME_ID = invert(OUTCOME);
export const outcomeToDb = (id: OutcomeId) => OUTCOME[id];
export const outcomeFromDb = (value: TftAssessmentOutcome) => OUTCOME_ID[value];

const SHIFT: Record<TftShiftId, TftShift> = { siang: TftShift.SIANG, malam: TftShift.MALAM };
const SHIFT_ID = invert(SHIFT);
export const shiftToDb = (id: TftShiftId | null) => (id ? SHIFT[id] : null);
export const shiftFromDb = (value: TftShift | null) => (value ? SHIFT_ID[value] : null);

const HISTORY: Record<HistoryId, TftHistoryAction> = {
  dikirim: TftHistoryAction.SUBMITTED,
  diubah: TftHistoryAction.EDITED,
  dihapus: TftHistoryAction.DELETED,
  dinilai: TftHistoryAction.ASSESSED,
};
const HISTORY_ID = invert(HISTORY);
export const historyToDb = (id: HistoryId) => HISTORY[id];
export const historyFromDb = (value: TftHistoryAction) => HISTORY_ID[value];
