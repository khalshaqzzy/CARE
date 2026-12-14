import { TFT_ACTIVITIES, type TftActivityId } from '../home/tft-activities';
import { isActivityId } from '../tft-routes';

const pad = (value: number) => String(value).padStart(2, '0');

/** The local month of `now` as YYYY-MM. */
export function monthOf(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

export function isMonthKey(value: string | null): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

/** "2026-10" → "Oktober 2026". */
export function formatMonth(key: string) {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
    new Date(year ?? 1970, (month ?? 1) - 1, 1),
  );
}

/** "2026-10-28" → "28 Oktober 2026". */
export function formatLongDate(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

/** A submission time as "28 Okt 2026 · 08:15" (local). */
export function formatSubmitted(iso: string) {
  const at = new Date(iso);
  const date = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(at);
  return `${date} · ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** Activity types from a `kegiatan` search parameter; all when absent or invalid. */
export function parseActivities(value: string | null): TftActivityId[] {
  const picked = (value ?? '').split(',').filter(isActivityId);
  return picked.length
    ? TFT_ACTIVITIES.map(({ id }) => id).filter((id) => picked.includes(id))
    : [];
}
