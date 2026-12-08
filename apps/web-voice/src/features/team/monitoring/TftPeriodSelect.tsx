import { CalendarDays } from 'lucide-react';
import { formatPeriod } from './tft-monitoring-params';
import type { TftPeriod } from './tft-monitoring-types';

/*
 * One period pattern for Aktivitas, Monitoring and Leaderboard: a Bulan
 * dropdown (all twelve months, plus a bold "Semua" for the whole year) and a
 * Tahun dropdown.
 */

export const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/** Bulan (1–12, or null for "Semua") and Tahun. */
export type PeriodParts = { month: number | null; year: number };

/** The years offered: this year and last year. */
export const yearOptions = (now = new Date()) => [now.getFullYear(), now.getFullYear() - 1];

/** All twelve months are offered for every year (a future month shows N/A). */
export const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

export function partsOf(period: TftPeriod): PeriodParts {
  if (period.kind === 'year') return { month: null, year: period.year };
  const key = period.kind === 'range' ? period.from : period.month;
  return { month: Number(key.slice(5, 7)), year: Number(key.slice(0, 4)) };
}

export function periodOf({ month, year }: PeriodParts): TftPeriod {
  return month === null
    ? { kind: 'year', year }
    : { kind: 'month', month: `${year}-${String(month).padStart(2, '0')}` };
}

/** The Bulan and Tahun dropdowns. Labels are visible in filters, hidden in bars. */
export function TftPeriodFields({
  value,
  onChange,
  disabled = false,
  compact = false,
}: {
  value: PeriodParts;
  onChange: (next: PeriodParts) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const now = new Date();
  const years = yearOptions(now);
  if (!years.includes(value.year)) years.push(value.year);
  const labelClass = compact ? 'tft-v2-sr-only' : undefined;
  const fieldClass = compact ? 'tft-v2-month' : 'tft-v2-mfilter__select';
  return (
    <div className="tft-v2-period" data-compact={compact || undefined}>
      <label className={`${fieldClass} tft-v2-period__month`}>
        <span className={labelClass}>Bulan</span>
        {compact ? <CalendarDays size={18} aria-hidden="true" /> : null}
        <select
          className={compact ? undefined : 'care-native-select'}
          // "Semua" (whole year) is bold, closed and open, to set it apart from months.
          data-all={value.month === null || undefined}
          value={value.month ?? ''}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...value,
              month: event.target.value ? Number(event.target.value) : null,
            })
          }
        >
          <option value="" className="tft-v2-period__all">
            Semua
          </option>
          {MONTHS.map((month) => (
            <option key={month} value={month}>
              {MONTH_NAMES[month - 1]}
            </option>
          ))}
        </select>
      </label>
      <label className={`${fieldClass} tft-v2-period__year`}>
        <span className={labelClass}>Tahun</span>
        <select
          className={compact ? undefined : 'care-native-select'}
          value={value.year}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, year: Number(event.target.value) })}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * The period above Aktivitas, Monitoring and Leaderboard: the same Bulan and
 * Tahun dropdowns, applied at once. A custom date range (Monitoring, Aktivitas) is shown
 * as text; it is changed or cleared in the filter.
 */
export function TftPeriodSelect({
  period,
  onChange,
}: {
  period: TftPeriod;
  onChange: (next: TftPeriod) => void;
}) {
  if (period.kind === 'range')
    return (
      <p className="tft-v2-month tft-v2-period__range">
        <CalendarDays size={18} aria-hidden="true" />
        <span className="tft-v2-sr-only">Rentang tanggal: </span>
        {formatPeriod(period)}
      </p>
    );
  return (
    <TftPeriodFields
      compact
      value={partsOf(period)}
      onChange={(next) => onChange(periodOf(next))}
    />
  );
}
