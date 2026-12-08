import type { ReactNode } from 'react';
import { ActivityIcon } from '../home/TftActivityCard';
import { tftActivity } from '../home/tft-activities';
import { formatStoryDate } from '../report/tft-datetime';
import { EXCEPTION_STATUS_LABELS, type TftExceptionStatus } from '../report/tft-records';
import { locationLabel, type TftFeedItem, type TftRecordOrigin } from '../report/tft-report-types';
import { SHIFT_LABELS } from '../report/tft-shift';

const ORIGIN_LABELS: Record<TftRecordOrigin, string | null> = {
  sample: 'Contoh',
  simulated: 'Simulasi',
  live: null,
};

/** "Contoh" / "Simulasi" for demo and preview reports; nothing for real ones. */
export function originLabel(origin: TftRecordOrigin) {
  return ORIGIN_LABELS[origin];
}

export function OriginChip({ origin }: { origin: TftRecordOrigin }) {
  const label = ORIGIN_LABELS[origin];
  return label ? <span className="tft-v2-origin">{label}</span> : null;
}

/** "27 Nov 2026 · Shift Siang · Kantin 1, Karawang 3"; parts a report lacks are left out. */
export function ReportMeta({ item }: { item: TftFeedItem }) {
  const parts = [
    formatStoryDate(item.date),
    item.shift ? SHIFT_LABELS[item.shift] : null,
    locationLabel(item),
  ].filter((part): part is string => Boolean(part));
  return (
    <p className="tft-v2-feed-card__meta">
      {parts.map((part, index) => (
        <span key={part}>
          {index ? (
            <>
              <span aria-hidden="true"> · </span>
              <span className="tft-v2-sr-only">, </span>
            </>
          ) : null}
          {part}
        </span>
      ))}
    </p>
  );
}

export const photoAlt = (index: number, total: number) =>
  `Foto dokumentasi ${index + 1} dari ${total}`;

/** Activity icon, name and unit, as at the top of feed cards and the detail. */
export function ActivityHead({
  item,
  heading,
  children,
  action,
}: {
  item: TftFeedItem;
  /** The element that names the activity (a heading level fitting the page). */
  heading: (label: string) => ReactNode;
  children?: ReactNode;
  /** The ellipsis menu, after the origin chip. */
  action?: ReactNode;
}) {
  const activity = tftActivity(item.activityId);
  return (
    <div className="tft-v2-act-head">
      <span className="tft-v2-act-head__icon" data-tone={activity.tone} aria-hidden="true">
        <ActivityIcon id={item.activityId} size={26} />
      </span>
      <div className="tft-v2-act-head__text">
        {heading(activity.label)}
        <p className="tft-v2-act-head__unit">{item.unitName}</p>
        {children}
      </div>
      <span className="tft-v2-act-head__side">
        <OriginChip origin={item.origin} />
        {action}
      </span>
    </div>
  );
}

const STATUS_TONES: Record<TftExceptionStatus, string> = {
  menunggu: 'pending',
  terlaksana: 'done',
  'tidak-terlaksana': 'missed',
  pengecualian: 'exempt',
};

/** "Menunggu Peninjauan" or Admin's outcome, for an explanation. */
export function ExceptionStatus({ status }: { status: TftExceptionStatus }) {
  return (
    <span className="tft-v2-status" data-tone={STATUS_TONES[status]}>
      {EXCEPTION_STATUS_LABELS[status]}
    </span>
  );
}
