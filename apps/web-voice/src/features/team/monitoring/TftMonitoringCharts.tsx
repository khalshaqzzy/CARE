import { useState } from 'react';
import { formatMonth } from '../aktivitas/tft-feed';
import { formatRate } from './tft-monitoring-params';
import type { TftTrendResult } from './tft-monitoring-types';

/** The headline rate as a ring with the value in the middle (one series). */
export function CompletionRing({ rate }: { rate: number | null }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const filled = rate === null ? 0 : Math.max(0, Math.min(1, rate)) * circumference;
  return (
    <div className="tft-v2-ring">
      <svg viewBox="0 0 128 128" aria-hidden="true" focusable="false">
        <circle className="tft-v2-ring__track" cx="64" cy="64" r={radius} />
        {filled > 0 ? (
          <circle
            className="tft-v2-ring__value"
            cx="64"
            cy="64"
            r={radius}
            strokeDasharray={`${filled} ${circumference}`}
            transform="rotate(-90 64 64)"
          />
        ) : null}
      </svg>
      <span className="tft-v2-ring__label">{formatRate(rate)}</span>
    </div>
  );
}

/** Thin horizontal bar for one unit's rate. */
export function RateBar({ rate }: { rate: number | null }) {
  return (
    <span className="tft-v2-bar" aria-hidden="true">
      <span style={{ width: `${Math.round((rate ?? 0) * 100)}%` }} />
    </span>
  );
}

const W = 320;
const H = 180;
const PAD = { top: 26, right: 14, bottom: 26, left: 34 };

/**
 * Monthly completion as one line (single series: the title names it). Hover or
 * focus a month to read its value; the Rincian per Bulan table below is the
 * accessible view of the same numbers.
 */
export function TrendChart({ trend }: { trend: TftTrendResult }) {
  const points = trend.months;
  const [active, setActive] = useState<number | null>(null);
  if (!points.length) return null;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length === 1 ? plotW / 2 : (index / (points.length - 1)) * plotW);
  const y = (rate: number) => PAD.top + (1 - rate) * plotH;
  const known = points
    .map((point, index) => ({ index, rate: point.rate }))
    .filter((point): point is { index: number; rate: number } => point.rate !== null);
  const path = known
    .map((point, n) => `${n ? 'L' : 'M'}${x(point.index)},${y(point.rate)}`)
    .join(' ');
  const last = known[known.length - 1];
  const shown = active !== null ? known.find((point) => point.index === active) : last;
  const short = (month: string) => formatMonth(month).slice(0, 3);
  return (
    <figure className="tft-v2-trend">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Grafik completion rate ${trend.year}. Rincian tersedia di tabel.`}
        onMouseLeave={() => setActive(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick} className="tft-v2-trend__grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text x={PAD.left - 6} y={y(tick) + 3} textAnchor="end">
              {tick * 100}%
            </text>
          </g>
        ))}
        {points.map((point, index) => (
          <text
            key={point.month}
            className="tft-v2-trend__axis"
            x={x(index)}
            y={H - 8}
            textAnchor="middle"
          >
            {short(point.month)}
          </text>
        ))}
        <path className="tft-v2-trend__line" d={path} />
        {known.map((point) => (
          <circle
            key={point.index}
            className="tft-v2-trend__dot"
            data-active={point.index === shown?.index || undefined}
            cx={x(point.index)}
            cy={y(point.rate)}
            r={point.index === shown?.index ? 5 : 4}
          />
        ))}
        {shown ? (
          <g className="tft-v2-trend__tip">
            <line x1={x(shown.index)} x2={x(shown.index)} y1={PAD.top} y2={H - PAD.bottom} />
            <text x={x(shown.index)} y={Math.max(14, y(shown.rate) - 10)} textAnchor="middle">
              {formatRate(shown.rate)}
            </text>
          </g>
        ) : null}
        {/* Wide hit areas, one per month. */}
        {points.map((point, index) => (
          <rect
            key={point.month}
            className="tft-v2-trend__hit"
            x={x(index) - plotW / Math.max(1, points.length - 1) / 2}
            y={PAD.top}
            width={plotW / Math.max(1, points.length - 1)}
            height={plotH}
            onMouseEnter={() => setActive(index)}
          />
        ))}
      </svg>
    </figure>
  );
}
