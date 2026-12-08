import type { TftActivityId } from '../home/tft-activities';

export type TftShift = 'siang' | 'malam';

export const SHIFT_LABELS: Record<TftShift, string> = {
  siang: 'Shift Siang',
  malam: 'Shift Malam',
};

/** Casual 5 Minute Talk and Jum'at Bersih record a shift; Manager Lunch does not. */
export const needsShift = (activityId: TftActivityId) => activityId !== 'manager-lunch';

/** Confirmed official working hours (30 November 2026), for reference only. */
export const OFFICIAL_SHIFT_HOURS = {
  siang: { from: '07:15', to: '16:00' },
  malam: { from: '21:00', to: '05:45' },
} as const;

/**
 * The automatic suggestion (INT-11, approved 4 December 2026): the gaps
 * between the official shifts split at their midpoints, so 06:30–18:29
 * suggests Shift Siang and 18:30–06:29 Shift Malam. The form applies it once,
 * from the device's local time when it opens; a manual choice is never
 * overwritten.
 */
export const SHIFT_SUGGESTION = { siangFrom: '06:30', malamFrom: '18:30' } as const;

const clock = (now: Date) =>
  `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

/** The shift suggested for the device's local time. */
export function suggestShift(now = new Date()): TftShift {
  const time = clock(now);
  return time >= SHIFT_SUGGESTION.siangFrom && time < SHIFT_SUGGESTION.malamFrom
    ? 'siang'
    : 'malam';
}

/**
 * True from 00:00 to 06:29: a night shift still running started the day
 * before, so the suggested activity date is yesterday (INT-11).
 */
export const isNightShiftCarryOver = (now = new Date()) => clock(now) < SHIFT_SUGGESTION.siangFrom;
