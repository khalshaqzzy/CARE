// Server copy of the date helpers in apps/web-voice/src/features/team/report/tft-datetime.ts.
import { jakartaDateKey } from '../../escalation/working-time';

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * A calendar Date as YYYY-MM-DD. The rule modules build calendar dates with
 * `new Date(y, m, d)`, so reading them back in the same local time is exact
 * whatever the server's time zone. "Today" itself comes from `jakartaToday`.
 */
export function localToday(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's WIB calendar date (TFT dates are WIB, INT-16). */
export const jakartaToday = (now = new Date()) => jakartaDateKey(now);

/** YYYY-MM-DD → DD/MM/YYYY. */
export function isoToDisplayDate(iso: string) {
  const [year, month, day] = iso.split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

/** A real calendar date in YYYY-MM-DD form. */
export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** YYYY-MM-DD → the Date Prisma stores in a `@db.Date` column. */
export const dbDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** A `@db.Date` value → YYYY-MM-DD. */
export const isoOf = (date: Date) => date.toISOString().slice(0, 10);

/** WIB instant at `hour`:00 on the calendar date `iso`. */
export const jakartaInstant = (iso: string, hour: number) =>
  new Date(`${iso}T${pad(hour)}:00:00.000+07:00`);
