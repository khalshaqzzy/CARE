import { localToday } from '../report/tft-datetime';
import type { TftFeedItem } from '../report/tft-report-types';

/**
 * The "Cerita dari TMMIN" preview: the latest report submitted today (local
 * date), otherwise the latest earlier one, otherwise none. `items` is the same
 * accessible feed the Aktivitas tab shows, so access rules apply already.
 */
export function pickStory(items: readonly TftFeedItem[], now = new Date()) {
  const newest = [...items].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const today = localToday(now);
  return (
    newest.find((item) => localToday(new Date(item.submittedAt)) === today) ?? newest[0] ?? null
  );
}
