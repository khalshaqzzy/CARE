import type { TftActivityId } from '../home/tft-activities';
import type { TftUnitOption } from './tft-report-types';

/**
 * Approved default topic categories per activity, in their set order
 * (Manager Lunch has no topic field). People can add more while reporting.
 */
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

/** Longest topic name a reporter can add. */
export const CATALOG_NAME_MAX = 50;
/** Quick-access topic bubbles shown before "Kategori Lainnya". */
export const QUICK_TOPIC_COUNT = 5;
export const SUMMARY_MAX = 300;
export const PHOTO_MIN = 1;
export const PHOTO_MAX = 3;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export function needsCategory(activityId: TftActivityId) {
  return TFT_TOPIC_CATEGORIES[activityId].length > 0;
}

/*
 * Sample units for the preview only: Departments for Manager Lunch and
 * Jum'at Bersih, Sections for Casual 5 Minute Talk. CARE's organization data
 * does not yet map these units for TFT; units will come from the CARE API. Locations come from the standardized catalog (tft-locations.ts).
 */
export const SAMPLE_UNITS: Record<TftActivityId, TftUnitOption[]> = {
  'manager-lunch': [
    {
      id: 'sample-dept-1',
      name: 'Plant GA & S-HE Dept (contoh)',
      level: 'Department',
      divisionId: 'div-pad',
    },
    {
      id: 'sample-dept-2',
      name: 'Production Control Dept (contoh)',
      level: 'Department',
      divisionId: 'div-pcd',
    },
  ],
  'casual-talk': [
    { id: 'sample-section-1', name: 'Section contoh A', level: 'Section', divisionId: 'div-pad' },
    { id: 'sample-section-2', name: 'Section contoh B', level: 'Section', divisionId: 'div-pad' },
  ],
  'jumat-bersih': [
    {
      id: 'sample-dept-1',
      name: 'Plant GA & S-HE Dept (contoh)',
      level: 'Department',
      divisionId: 'div-pad',
    },
    {
      id: 'sample-dept-2',
      name: 'Production Control Dept (contoh)',
      level: 'Department',
      divisionId: 'div-pcd',
    },
  ],
};
