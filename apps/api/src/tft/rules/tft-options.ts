// Server copy of the report options in apps/web-voice/src/features/team/report
// (tft-report-options.ts, tft-catalog.ts, tft-shift.ts); keep the rules in step.
import type { TftActivityId } from './tft-activities';

/** Approved default topics per activity, in their set order (Manager Lunch has none). */
export const TFT_TOPIC_CATEGORIES: Record<TftActivityId, readonly string[]> = {
  'manager-lunch': [],
  'casual-talk': [
    'Apresiasi',
    'Kebersamaan',
    'Kolaborasi',
    'Keselamatan',
    'Kesehatan',
    'Refleksi',
    'Inspirasi',
    'Motivasi',
  ],
  'jumat-bersih': [
    'Kebersihan',
    '5R',
    'Pemilahan',
    'Perawatan',
    'Keselamatan',
    'Sampah',
    'Standardisasi',
    'Perbaikan',
  ],
};

export const CATALOG_NAME_MAX = 50;
export const SUMMARY_MAX = 300;
export const PHOTO_MIN = 1;
export const PHOTO_MAX = 3;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

export const needsCategory = (activityId: TftActivityId) =>
  TFT_TOPIC_CATEGORIES[activityId].length > 0;
export const needsShift = (activityId: TftActivityId) => activityId !== 'manager-lunch';

export type TftShiftId = 'siang' | 'malam';
export const SHIFT_LABELS: Record<TftShiftId, string> = {
  siang: 'Shift Siang',
  malam: 'Shift Malam',
};

/** Trims and collapses inner whitespace; the casing typed is kept. */
export const normalizeName = (value: string) => value.replace(/\s+/g, ' ').trim();
/** Comparison key: normalized and case-insensitive (Indonesian locale). */
export const nameKey = (value: string) => normalizeName(value).toLocaleLowerCase('id-ID');
