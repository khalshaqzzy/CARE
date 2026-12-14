import { formatMonth, isMonthKey, monthOf } from '../aktivitas/tft-feed';
import { formatStoryDate } from '../report/tft-datetime';
import type { TftPeriod } from './tft-monitoring-types';

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * `periode` search parameter: YYYY-MM (a month), YYYY (the whole year), or,
 * when `allowRange`, YYYY-MM-DD..YYYY-MM-DD (an inclusive date range).
 * Anything else is the current month.
 */
export function parsePeriod(
  value: string | null,
  { now = new Date(), allowRange = false }: { now?: Date; allowRange?: boolean } = {},
): TftPeriod {
  if (isMonthKey(value)) return { kind: 'month', month: value };
  if (value && /^\d{4}$/.test(value)) return { kind: 'year', year: Number(value) };
  const [from, to, extra] = (value ?? '').split('..');
  const validRange =
    allowRange && extra === undefined && ISO_DATE.test(from ?? '') && ISO_DATE.test(to ?? '');
  if (validRange && from! <= to!) return { kind: 'range', from: from!, to: to! };
  return { kind: 'month', month: monthOf(now) };
}

/** The `periode` value, or null for the default (current month). */
export function periodParam(period: TftPeriod, now = new Date()) {
  if (period.kind === 'year') return String(period.year);
  if (period.kind === 'range') return `${period.from}..${period.to}`;
  return period.month === monthOf(now) ? null : period.month;
}

/** A stable key for effects and comparisons. */
export const periodKey = (period: TftPeriod) => periodParam(period, new Date(0)) ?? '';

export const periodYear = (period: TftPeriod) =>
  period.kind === 'year'
    ? period.year
    : Number((period.kind === 'range' ? period.from : period.month).slice(0, 4));

export function formatPeriod(period: TftPeriod) {
  if (period.kind === 'year') return `Tahun ${period.year}`;
  if (period.kind === 'range')
    return period.from === period.to
      ? formatStoryDate(period.from)
      : `${formatStoryDate(period.from)} – ${formatStoryDate(period.to)}`;
  return formatMonth(period.month);
}

const PERCENT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/** 0.9166 → "91,7%"; null (nothing due) → "–". */
export function formatRate(rate: number | null) {
  return rate === null ? '–' : `${PERCENT.format(Math.round(rate * 1000) / 10)}%`;
}

/** Change in percentage points, rounded to one decimal. */
export function rateChange(rate: number | null, previous: number | null) {
  if (rate === null || previous === null) return null;
  return Math.round((rate - previous) * 1000) / 10;
}

export const formatPoints = (points: number) => `${PERCENT.format(Math.abs(points))}%`;
