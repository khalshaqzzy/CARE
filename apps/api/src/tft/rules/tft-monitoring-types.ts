// Server copy of apps/web-voice/src/features/team/monitoring/tft-monitoring-types.ts; keep the rules in step.
import type { TftActivityId, TftOrganizationLevel } from './tft-activities';

/** Organization levels TFT monitors, top down. */
export type TftOrgLevel = 'Divisi' | TftOrganizationLevel;

export type TftOrgUnit = { id: string; name: string; level: TftOrgLevel; parentId: string | null };

/**
 * A calendar month (YYYY-MM), a whole year, or (Monitoring only) an inclusive
 * date range (YYYY-MM-DD).
 */
export type TftPeriod =
  | { kind: 'month'; month: string }
  | { kind: 'year'; year: number }
  | { kind: 'range'; from: string; to: string };

export type TftMonitoringQuery = {
  period: TftPeriod;
  /** The organization scope; null or absent is all of TMMIN. */
  unitId?: string | null;
  /** Activity types to include; absent means all three. */
  activities?: readonly TftActivityId[];
};

/**
 * Obligations of one activity in a scope: one per unit and scheduled week.
 * Completed and overdue ones are applicable; due-today and not-yet-due ones
 * are shown but never lower the rate.
 */
export type TftActivityCompletion = {
  activityId: TftActivityId;
  done: number;
  overdue: number;
  dueToday: number;
  upcoming: number;
  /** done + overdue. */
  applicable: number;
  /** done ÷ applicable (0–1), or null when nothing is applicable. */
  rate: number | null;
};

export type TftObligationTotals = Pick<
  TftActivityCompletion,
  'done' | 'overdue' | 'dueToday' | 'upcoming'
>;

export type TftMonitoringResult = {
  /** The scope unit, or null for TMMIN. */
  scope: TftOrgUnit | null;
  /** 0–1: all completed ÷ all applicable obligations of the included activities. */
  rate: number | null;
  /** The same rate for the previous month (month periods only). */
  previousRate: number | null;
  activities: TftActivityCompletion[];
  totals: TftObligationTotals;
  /** The next level down, highest rate first. */
  children: { unit: TftOrgUnit; rate: number | null }[];
};

export type TftTrendResult = {
  year: number;
  months: {
    month: string;
    rate: number | null;
    activities: Partial<Record<TftActivityId, number | null>>;
  }[];
};

/** Leaderboard ranks Divisions only (Refinement V2). */
export type TftLeaderboardQuery = {
  period: TftPeriod;
  activities?: readonly TftActivityId[];
};

export type TftLeaderboardEntry = {
  unit: TftOrgUnit;
  /** 1-based; equal rate and completed count share a rank. */
  rank: number;
  rate: number;
  done: number;
  applicable: number;
};

export type TftLeaderboardResult = {
  level: TftOrgLevel;
  entries: TftLeaderboardEntry[];
  /** Units of the level with no applicable obligation yet. */
  unranked: number;
};
