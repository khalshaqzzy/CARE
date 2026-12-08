/*
 * Date helpers for the report form. The form shows DD/MM/YYYY whatever the
 * device locale; the report carries ISO YYYY-MM-DD in the device's local time.
 */

const pad = (value: number) => String(value).padStart(2, '0');

/** Today's local date as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** YYYY-MM-DD → DD/MM/YYYY. */
export function isoToDisplayDate(iso: string) {
  const [year, month, day] = iso.split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

/** DD/MM/YYYY → YYYY-MM-DD, or null when it is not a real calendar date. */
export function displayDateToIso(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [, day, month, year] = match.map(Number) as [number, number, number, number];
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day)
    return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Inserts the slashes while typing: "250" → "25/0", "25112026" → "25/11/2026". */
export function maskDate(raw: string) {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

/** "2024-11-12" → "12 Nov 2024", as the story card shows dates. */
export function formatStoryDate(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}
