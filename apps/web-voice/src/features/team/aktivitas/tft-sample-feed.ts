import type { TftActivityId } from '../home/tft-activities';
import { localToday } from '../report/tft-datetime';
import type { TftFeedItem } from '../report/tft-report-types';

const TONES: Record<TftActivityId, { bg: string; fg: string }> = {
  'manager-lunch': { bg: '#fdecd9', fg: '#9a4a06' },
  'casual-talk': { bg: '#e3edfc', fg: '#1e3a8a' },
  'jumat-bersih': { bg: '#f1e4fc', fg: '#6b21a8' },
};

/**
 * A neutral stand-in photo. The supplied stock pictures carry a stock-agency
 * watermark and are not cleared for use, so samples show a labelled frame.
 */
function samplePhoto(activity: TftActivityId, index: number) {
  const { bg, fg } = TONES[activity];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">` +
    `<rect width="640" height="400" fill="${bg}"/>` +
    `<rect x="270" y="140" width="100" height="72" rx="12" fill="none" stroke="${fg}" stroke-width="8"/>` +
    `<circle cx="320" cy="176" r="18" fill="none" stroke="${fg}" stroke-width="8"/>` +
    `<text x="320" y="262" font-family="sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="${fg}">Foto contoh ${index}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const photos = (activity: TftActivityId, count: number) =>
  Array.from({ length: count }, (_, index) => samplePhoto(activity, index + 1));

/** `daysAgo` days before `now`, kept inside the current month. */
function sampleDay(now: Date, daysAgo: number) {
  const day = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - daysAgo));
  return localToday(day);
}

const submittedAt = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();

/**
 * Demonstration reports for the preview, dated in the current month so the
 * Aktivitas feed is not empty on first open. They are not employee reports:
 * units and text follow the design mockups, the reporter is a placeholder, and
 * every card is labelled "Contoh". They predate shifts and areas, so those
 * stay empty rather than invented.
 */
export function sampleFeed(now = new Date()): TftFeedItem[] {
  const lunch = sampleDay(now, 1);
  const talk = sampleDay(now, 2);
  const clean = sampleDay(now, 3);
  return [
    {
      id: 'sample-manager-lunch',
      activityId: 'manager-lunch',
      unitName: 'Plant GA & S-HE Dept',
      date: lunch,
      shift: null,
      areaName: null,
      locationName: 'Kantin Staff',
      topics: [],
      summary:
        'Makan siang bersama tim, berdiskusi santai untuk mempererat kolaborasi dan semangat kerja.',
      photos: photos('manager-lunch', 3),
      reporter: { name: 'Pelapor contoh', unitName: 'Plant GA & S-HE Dept' },
      submittedAt: submittedAt(lunch, '13:30'),
      origin: 'sample',
    },
    {
      id: 'sample-casual-talk',
      activityId: 'casual-talk',
      unitName: 'Production Control Dept',
      date: talk,
      shift: null,
      areaName: null,
      locationName: 'Main Office',
      topics: ['Keselamatan'],
      summary: 'Sharing singkat terkait keselamatan kerja di area produksi.',
      photos: photos('casual-talk', 1),
      reporter: { name: 'Pelapor contoh', unitName: 'Production Control Dept' },
      submittedAt: submittedAt(talk, '08:15'),
      origin: 'sample',
    },
    {
      id: 'sample-jumat-bersih',
      activityId: 'jumat-bersih',
      unitName: 'Plant Operation Vehicle Dept',
      date: clean,
      shift: null,
      areaName: null,
      locationName: 'Kantin Toyota Forest',
      topics: ['Kebersihan', '5R'],
      // The reporter kept the summary out of the feed.
      summary: null,
      photos: photos('jumat-bersih', 3),
      reporter: { name: 'Pelapor contoh', unitName: 'Plant Operation Vehicle Dept' },
      submittedAt: submittedAt(clean, '10:20'),
      origin: 'sample',
    },
  ];
}
