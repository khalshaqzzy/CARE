import { Button } from '@care/ui';
import { ArrowDown, ArrowUp, ChevronRight, ListFilter, Minus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ActivityIcon } from '../home/TftActivityCard';
import { useTftBack, useTftGo } from '../home/TftLayout';
import { tftActivity } from '../home/tft-activities';
import { PageHeading } from '../report/TftReportChrome';
import { useTftReportService } from '../report/tft-report-service';
import { TFT_PATHS } from '../tft-routes';
import { CompletionRing, RateBar } from './TftMonitoringCharts';
import { TftFilterDialog } from './TftMonitoringFilter';
import { TftPeriodSelect } from './TftPeriodSelect';
import {
  formatPeriod,
  formatPoints,
  formatRate,
  parsePeriod,
  periodKey as keyOf,
  periodYear,
  rateChange,
} from './tft-monitoring-params';
import type { TftMonitoringResult, TftOrgLevel, TftOrgUnit } from './tft-monitoring-types';
import { searchFor, useMonitoringParams } from './useMonitoringParams';
import { TFT_LIVE_DATA } from '../tft-data-mode';

const CHILD_LEVEL: Record<'TMMIN' | TftOrgLevel, string> = {
  TMMIN: 'Divisi',
  Divisi: 'Departemen',
  Department: 'Section',
  Section: '',
};
const TOP = 5;

function ChangeBadge({ result, onOpen }: { result: TftMonitoringResult; onOpen: () => void }) {
  const points = rateChange(result.rate, result.previousRate);
  const Icon = points === null || points === 0 ? Minus : points > 0 ? ArrowUp : ArrowDown;
  const direction = points === null ? 'none' : points > 0 ? 'up' : points < 0 ? 'down' : 'flat';
  const spoken =
    points === null
      ? 'Lihat tren completion rate'
      : `${points > 0 ? 'Naik' : points < 0 ? 'Turun' : 'Tetap'} ${formatPoints(points)} dari bulan lalu. Lihat tren`;
  return (
    <button
      type="button"
      className="tft-v2-change"
      data-direction={direction}
      aria-label={spoken}
      onClick={onOpen}
    >
      {points === null ? (
        <span className="tft-v2-change__value">Lihat tren</span>
      ) : (
        <>
          <span className="tft-v2-change__value">
            <Icon size={22} strokeWidth={2.75} aria-hidden="true" />
            {formatPoints(points)}
          </span>
          <span className="tft-v2-change__note">dari bulan lalu</span>
        </>
      )}
      <ChevronRight className="tft-v2-change__chevron" size={18} aria-hidden="true" />
    </button>
  );
}

function Ranking({
  scope,
  rows,
  search,
}: {
  scope: TftOrgUnit | null;
  rows: TftMonitoringResult['children'];
  search: string;
}) {
  const go = useTftGo();
  const [all, setAll] = useState(false);
  const childLevel = CHILD_LEVEL[scope?.level ?? 'TMMIN'];
  if (!rows.length || !childLevel) return null;
  const title = scope
    ? `Partisipasi ${childLevel} di bawah ${scope.name} (${rows.length})`
    : `Performa per Divisi (${rows.length})`;
  const shown = all ? rows : rows.slice(0, TOP);
  return (
    <section className="tft-v2-rank" aria-labelledby="tft-v2-rank-title">
      <h3 id="tft-v2-rank-title">{title}</h3>
      <ol>
        {shown.map(({ unit, rate }, index) => {
          const body = (
            <>
              <span className="tft-v2-rank__pos" aria-hidden="true">
                {index + 1}
              </span>
              <span className="tft-v2-rank__name">{unit.name}</span>
              <RateBar rate={rate} />
              <span className="tft-v2-rank__rate">{formatRate(rate)}</span>
              <ChevronRight size={18} aria-hidden="true" />
            </>
          );
          return (
            <li key={unit.id}>
              <button
                type="button"
                className="tft-v2-rank__row"
                aria-label={`${index + 1}. ${unit.name}, ${formatRate(rate)}`}
                onClick={() => go(TFT_PATHS.monitoringUnit(unit.id) + search)}
              >
                {body}
              </button>
            </li>
          );
        })}
      </ol>
      {rows.length > TOP ? (
        <button
          type="button"
          className="tft-v2-link tft-v2-rank__more"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? 'Tampilkan lebih sedikit' : `Lihat Semua ${childLevel}`}
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}

/** Monitoring (4-1) for TMMIN, and the same view for one unit (4-2, 4-6). */
export function TftMonitoringPage() {
  const { unitId } = useParams();
  const service = useTftReportService();
  const go = useTftGo();
  const { period, activities, search, setPeriod } = useMonitoringParams();
  const [units, setUnits] = useState<TftOrgUnit[] | null>(null);
  const [result, setResult] = useState<TftMonitoringResult | null | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const periodKey = keyOf(period);
  const activityKey = activities.join(',');

  useEffect(() => {
    let active = true;
    void service.getOrganization().then((found) => active && setUnits(found));
    return () => {
      active = false;
    };
  }, [service]);

  useEffect(() => {
    let active = true;
    setResult(undefined);
    const picked = activityKey ? (activityKey.split(',') as typeof activities) : [];
    void service
      .getMonitoring({
        period: parsePeriod(periodKey, { allowRange: true }),
        unitId: unitId ?? null,
        ...(picked.length ? { activities: picked } : {}),
      })
      .then(
        (found) => active && setResult(unitId && !found.scope ? null : found),
        () => active && setResult(null),
      );
    return () => {
      active = false;
    };
  }, [activityKey, periodKey, service, unitId]);

  const scope = result?.scope ?? null;
  useTftBack(
    unitId && result !== undefined
      ? (scope?.parentId ? TFT_PATHS.monitoringUnit(scope.parentId) : TFT_PATHS.monitoring) + search
      : null,
  );

  const trendSearch = () => {
    // `periode` rides along so the back arrow returns to the same view.
    const params = new URLSearchParams(search.slice(1));
    params.set('tahun', String(periodYear(period)));
    if (unitId) params.set('unit', unitId);
    return `?${params.toString()}`;
  };

  return (
    <div className="tft-v2-page tft-v2-monitor">
      <div className="tft-v2-toolbar">
        {/* Desktop page title; on mobile the card heading below names the page. */}
        <p className="tft-v2-desktop-only tft-v2-desktop-title" aria-hidden="true">
          Monitoring
        </p>
        <div className="tft-v2-feed__bar">
          <TftPeriodSelect period={period} onChange={setPeriod} />
          <button
            type="button"
            className="tft-v2-filter-button"
            aria-haspopup="dialog"
            data-active={activities.length > 0 || period.kind === 'range' || undefined}
            disabled={!units}
            onClick={() => setFilterOpen(true)}
          >
            <ListFilter size={18} aria-hidden="true" />
            Filter{activities.length ? ` (${activities.length})` : ''}
          </button>
        </div>
      </div>
      {units ? (
        <TftFilterDialog
          title="Filter Monitoring"
          dateRange
          open={filterOpen}
          onOpenChange={setFilterOpen}
          units={units}
          value={{ period, unitId: unitId ?? null, activities }}
          onApply={(next) => {
            const target = next.unitId
              ? TFT_PATHS.monitoringUnit(next.unitId)
              : TFT_PATHS.monitoring;
            go(target + searchFor(next.period, next.activities), { replace: true });
          }}
        />
      ) : null}

      {result === undefined ? (
        <div
          className="tft-v2-feed__loading"
          role="status"
          aria-busy="true"
          aria-label="Memuat monitoring"
        />
      ) : result === null ? (
        <div className="tft-v2-feed__empty">
          <PageHeading>Unit tidak ditemukan</PageHeading>
          <Button variant="ghost" onClick={() => go(TFT_PATHS.monitoring + search)}>
            Kembali ke Monitoring TMMIN
          </Button>
        </div>
      ) : (
        <div className="tft-v2-monitor__layout">
          <section className="tft-v2-monitor__summary" aria-labelledby="tft-v2-rate-title">
            <div className="tft-v2-monitor__title">
              <div>
                <PageHeading id="tft-v2-rate-title">Completion Rate</PageHeading>
                <p className="tft-v2-monitor__scope">{scope?.name ?? 'TMMIN'}</p>
              </div>
              {TFT_LIVE_DATA ? null : (
                <span className="tft-v2-origin" title="Angka berasal dari data contoh">
                  Data contoh
                </span>
              )}
            </div>
            <div className="tft-v2-monitor__hero">
              <CompletionRing rate={result.rate} />
              <ChangeBadge result={result} onOpen={() => go(TFT_PATHS.trend + trendSearch())} />
            </div>
            <ul
              className="tft-v2-tiles"
              aria-label={`Completion per aktivitas, ${formatPeriod(period)}`}
            >
              {result.activities.map((item) => {
                const activity = tftActivity(item.activityId);
                return (
                  <li key={item.activityId} className="tft-v2-tile" data-tone={activity.tone}>
                    <span className="tft-v2-tile__icon" aria-hidden="true">
                      <ActivityIcon id={item.activityId} size={24} />
                    </span>
                    <span className="tft-v2-tile__label">{activity.label}</span>
                    <strong className="tft-v2-tile__rate">{formatRate(item.rate)}</strong>
                    <span className="tft-v2-tile__count">
                      {item.applicable
                        ? `${item.done} / ${item.applicable}`
                        : item.dueToday || item.upcoming
                          ? 'Belum jatuh tempo'
                          : 'Tidak ada jadwal'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
          <Ranking
            key={scope?.id ?? 'tmmin'}
            scope={scope}
            rows={result.children}
            search={search}
          />
        </div>
      )}
    </div>
  );
}
