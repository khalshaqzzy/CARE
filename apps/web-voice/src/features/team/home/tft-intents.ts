import type { TftActivityId } from './tft-activities';

/**
 * Everything a person can ask for from TFT, independent of whether the
 * destination exists yet.
 *
 * - `report` with an activity: the reporting flow with that activity preselected.
 * - `report` without one: the reporting flow, starting at activity selection.
 *   `from` records where a preselected report started, for the back arrow.
 * - `activities`: the Aktivitas feed (bottom nav, "Lihat Semua", and "Lihat
 *   Aktivitas" after a report, which passes `highlight` with the new report).
 * - `activity`: one report's detail (Home story card, feed cards); `from`
 *   sends the back arrow home or to the feed, `feedSearch` keeps the feed's
 *   month and filter for that return.
 * - `monitoring`: Monitoring for all of TMMIN.
 * - `leaderboard`: the Leaderboard (Departemen by default).
 * - `notifications`: the CARE notification center, on its Time for Team tab.
 */
export type TftIntent =
  | { kind: 'report'; activity?: TftActivityId; from?: 'home' | 'select' }
  | { kind: 'activities'; highlight?: string }
  | { kind: 'activity'; reportId: string; from?: 'home' | 'feed'; feedSearch?: string }
  | { kind: 'monitoring' | 'leaderboard' }
  | { kind: 'notifications' };

export type TftNavItem = {
  id: 'home' | 'activities' | 'report' | 'monitoring' | 'leaderboard';
  label: string;
  /** The central action shows only its icon; `label` is its accessible name. */
  iconOnly?: boolean;
  intent?: TftIntent;
};

/** TFT's own bottom navigation, left to right, as in the locked Home design. */
export const TFT_NAV_ITEMS: readonly TftNavItem[] = [
  { id: 'home', label: 'Beranda' },
  { id: 'activities', label: 'Aktivitas', intent: { kind: 'activities' } },
  { id: 'report', label: 'Laporkan kegiatan', iconOnly: true, intent: { kind: 'report' } },
  { id: 'monitoring', label: 'Monitoring', intent: { kind: 'monitoring' } },
  { id: 'leaderboard', label: 'Leaderboard', intent: { kind: 'leaderboard' } },
];
