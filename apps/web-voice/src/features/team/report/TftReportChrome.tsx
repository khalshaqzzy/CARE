import { Check } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIcon } from '../home/TftActivityCard';
import type { TftActivity } from '../home/tft-activities';

/** Page heading that takes focus on arrival, so a route change is announced. */
export function PageHeading({
  children,
  id,
  hidden = false,
  desktop = false,
}: {
  children: ReactNode;
  id?: string;
  /** Kept for assistive technology where the design shows no title. */
  hidden?: boolean;
  /** With `hidden`: still shown as the page title on desktop. */
  desktop?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h2
      ref={ref}
      id={id}
      className={
        hidden
          ? desktop
            ? 'tft-v2-desktop-title tft-v2-page-heading'
            : 'tft-v2-sr-only'
          : 'tft-v2-heading tft-v2-page-heading'
      }
      tabIndex={-1}
    >
      {children}
    </h2>
  );
}

const STEPS = ['Jenis Kegiatan', 'Dokumentasi'] as const;

/** Two-step progress: 1 Jenis Kegiatan, 2 Dokumentasi. */
export function ReportStepper({ step }: { step: 1 | 2 }) {
  return (
    <ol className="tft-v2-steps" aria-label="Langkah laporan">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const state = number < step ? 'done' : number === step ? 'current' : 'todo';
        return (
          <li
            key={label}
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="tft-v2-steps__dot" aria-hidden="true">
              {state === 'done' ? <Check size={16} strokeWidth={3} /> : number}
            </span>
            <span className="tft-v2-steps__label">
              {label}
              {state === 'done' ? <span className="tft-v2-sr-only"> (selesai)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The chosen activity at the top of the form. */
export function ActivityBanner({ activity }: { activity: TftActivity }) {
  return (
    <div className="tft-v2-banner" data-tone={activity.tone}>
      <span className="tft-v2-banner__icon" aria-hidden="true">
        <ActivityIcon id={activity.id} size={30} />
      </span>
      <span>
        <strong>{activity.label}</strong>
        <small>
          Setiap {activity.day} ({activity.level})
        </small>
      </span>
    </div>
  );
}
