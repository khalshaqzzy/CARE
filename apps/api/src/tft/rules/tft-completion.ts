// Server copy of apps/web-voice/src/features/team/monitoring/tft-completion.ts; keep the rules in step.
import { TFT_ACTIVITIES, tftActivity, type TftActivityId } from './tft-activities';
import { localToday } from './tft-datetime';
import type {
  TftActivityCompletion,
  TftLeaderboardResult,
  TftMonitoringResult,
  TftOrgLevel,
  TftOrgUnit,
  TftPeriod,
  TftTrendResult,
} from './tft-monitoring-types';

/*
 * Completion rules shared by Monitoring and Leaderboard (PRD §49.6):
 * - Each unit at the activity's level has one obligation per scheduled week:
 *   Department → Manager Lunch (Rabu), Section → Casual Talk (Kamis),
 *   Department → Jum'at Bersih (Jum'at). Shift and location never add one.
 * - One completion per unit, activity and week, however many reports.
 *   Provisional: a report filed on any day of that Monday–Sunday week counts.
 * - Every obligation is completed, overdue (its day has passed), due today, or
 *   not yet due. Only completed and overdue ones are applicable, so future and
 *   same-day schedules never lower the rate; an early report still counts.
 * - Rate = completed ÷ applicable, also for the overall rate across activities.
 * - A record can decide an obligation (PRD §49.12): a valid report completes
 *   it; an assessed "Tidak Ada Kegiatan" explanation completes it
 *   (Terlaksana), counts it as applicable but not completed whatever the date
 *   (Tidak Terlaksana), or removes it from the target (Pengecualian). With
 *   nothing applicable the rate is N/A and a unit is not ranked.
 * - Holidays are not modelled.
 * - Period attribution (PROVISIONAL for date ranges, pending confirmation): a
 *   weekly obligation belongs to a period when its SCHEDULED date (Rabu, Kamis
 *   or Jum'at) falls inside it, inclusive. Months, years and custom ranges all
 *   use this one rule, in `scheduledDates`.
 */

const WEEKDAY: Record<TftActivityId, number> = {
  'manager-lunch': 3,
  'casual-talk': 4,
  'jumat-bersih': 5,
};

const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};

/** The Monday (YYYY-MM-DD) of the week containing `iso`. */
export function weekStart(iso: string) {
  const date = parse(iso);
  const back = (date.getDay() + 6) % 7;
  return localToday(new Date(date.getFullYear(), date.getMonth(), date.getDate() - back));
}

function periodBounds(period: TftPeriod): [Date, Date] {
  if (period.kind === 'year') return [new Date(period.year, 0, 1), new Date(period.year, 11, 31)];
  if (period.kind === 'range') return [parse(period.from), parse(period.to)];
  const [y, m] = period.month.split('-').map(Number);
  return [new Date(y ?? 1970, (m ?? 1) - 1, 1), new Date(y ?? 1970, m ?? 1, 0)];
}

/** Every scheduled date of an activity in a period (inclusive bounds). */
export function scheduledDates(activityId: TftActivityId, period: TftPeriod) {
  const [start, end] = periodBounds(period);
  const dates: string[] = [];
  const day = new Date(start);
  day.setDate(day.getDate() + ((WEEKDAY[activityId] - day.getDay() + 7) % 7));
  for (; day <= end; day.setDate(day.getDate() + 7)) {
    dates.push(localToday(day));
  }
  return dates;
}

/** A decided obligation: completed, counted as not completed, or removed. */
export type ObligationOutcome = 'done' | 'missed' | 'exempt';

/**
 * How `unitId`'s obligation for `activityId` in the week of `scheduled`
 * stands. `true` = completed; `false`/`null` = undecided, so the scheduled
 * date decides (overdue, due today or not yet due).
 */
export type DoneCheck = (
  unitId: string,
  activityId: TftActivityId,
  scheduled: string,
) => boolean | ObligationOutcome | null;

export function previousMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** The unit and everything below it (or all units for TMMIN). */
export function subtree(units: readonly TftOrgUnit[], rootId: string | null) {
  if (rootId === null) return [...units];
  const result: TftOrgUnit[] = [];
  const queue = units.filter((unit) => unit.id === rootId);
  while (queue.length) {
    const unit = queue.shift()!;
    result.push(unit);
    queue.push(...units.filter((child) => child.parentId === unit.id));
  }
  return result;
}

export type ObligationCounts = {
  done: number;
  overdue: number;
  dueToday: number;
  upcoming: number;
};

/** Completed ÷ applicable (completed + overdue); null when none is applicable. */
export const rateOf = ({ done, overdue }: ObligationCounts) =>
  done + overdue ? done / (done + overdue) : null;

const add = (a: ObligationCounts, b: ObligationCounts): ObligationCounts => ({
  done: a.done + b.done,
  overdue: a.overdue + b.overdue,
  dueToday: a.dueToday + b.dueToday,
  upcoming: a.upcoming + b.upcoming,
});
const EMPTY: ObligationCounts = { done: 0, overdue: 0, dueToday: 0, upcoming: 0 };

type Inputs = {
  units: readonly TftOrgUnit[];
  period: TftPeriod;
  today: string;
  activities: readonly TftActivityId[];
  isDone: DoneCheck;
};

/** Obligations per activity and in total for one scope, with their rates. */
export function completion(
  { units, period, today, activities, isDone }: Inputs,
  rootId: string | null,
) {
  const scope = subtree(units, rootId);
  const perActivity: TftActivityCompletion[] = activities.map((activityId) => {
    const level = tftActivity(activityId).level;
    const dates = scheduledDates(activityId, period);
    const counts = { ...EMPTY };
    for (const unit of scope) {
      if (unit.level !== level) continue;
      for (const date of dates) {
        const outcome = isDone(unit.id, activityId, date);
        if (outcome === true || outcome === 'done') counts.done += 1;
        else if (outcome === 'exempt') continue;
        else if (outcome === 'missed' || date < today) counts.overdue += 1;
        else if (date === today) counts.dueToday += 1;
        else counts.upcoming += 1;
      }
    }
    return {
      activityId,
      ...counts,
      applicable: counts.done + counts.overdue,
      rate: rateOf(counts),
    };
  });
  const totals = perActivity.reduce<ObligationCounts>(add, EMPTY);
  return { activities: perActivity, totals, rate: rateOf(totals) };
}

export function monitoringResult(inputs: Inputs, rootId: string | null): TftMonitoringResult {
  const scope = inputs.units.find((unit) => unit.id === rootId) ?? null;
  const own = completion(inputs, scope?.id ?? null);
  const previousRate =
    inputs.period.kind === 'month'
      ? completion(
          { ...inputs, period: { kind: 'month', month: previousMonth(inputs.period.month) } },
          scope?.id ?? null,
        ).rate
      : null;
  const children = inputs.units
    .filter((unit) => unit.parentId === (scope?.id ?? null))
    .map((unit) => ({ unit, rate: completion(inputs, unit.id).rate }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.unit.name.localeCompare(b.unit.name));
  return {
    scope,
    rate: own.rate,
    previousRate,
    activities: own.activities,
    totals: own.totals,
    children,
  };
}

/** Monthly rates from January to the current month (or December of a past year). */
export function trendResult(
  inputs: Omit<Inputs, 'period'>,
  rootId: string | null,
  year: number,
): TftTrendResult {
  const [nowYear, nowMonth] = inputs.today.split('-').map(Number);
  const last = year === nowYear ? (nowMonth ?? 12) : year < (nowYear ?? year) ? 12 : 0;
  const months = Array.from({ length: last }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, '0')}`;
    const result = completion({ ...inputs, period: { kind: 'month', month } }, rootId);
    return {
      month,
      rate: result.rate,
      activities: Object.fromEntries(result.activities.map((item) => [item.activityId, item.rate])),
    };
  });
  return { year, months };
}

/**
 * Units of one level ranked by their completion rate (same `completion` as
 * Monitoring, over each unit's whole subtree). Ties: more completed
 * obligations first, then name; equal rate and count share a rank. Units with
 * nothing applicable yet are left out and counted in `unranked`. The
 * Leaderboard page ranks Divisions only.
 */
export function leaderboardResult(
  inputs: Inputs,
  level: TftOrgLevel = 'Divisi',
): TftLeaderboardResult {
  const candidates = inputs.units.filter((unit) => unit.level === level);
  const scored = candidates.map((unit) => {
    const { totals, rate } = completion(inputs, unit.id);
    return { unit, rate, done: totals.done, applicable: totals.done + totals.overdue };
  });
  const ranked = scored
    .filter((entry): entry is typeof entry & { rate: number } => entry.rate !== null)
    .sort((a, b) => b.rate - a.rate || b.done - a.done || a.unit.name.localeCompare(b.unit.name));
  const entries = ranked.map((entry, index) => {
    const tiedWith = ranked.findIndex(
      (other) => other.rate === entry.rate && other.done === entry.done,
    );
    return { ...entry, rank: (tiedWith === -1 ? index : tiedWith) + 1 };
  });
  return {
    level,
    entries,
    unranked: scored.length - ranked.length,
  };
}

export const ALL_ACTIVITIES: readonly TftActivityId[] = TFT_ACTIVITIES.map(({ id }) => id);
