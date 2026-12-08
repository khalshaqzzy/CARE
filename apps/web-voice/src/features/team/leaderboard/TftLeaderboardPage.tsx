import { ChevronRight, Crown, ListFilter } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseActivities } from '../aktivitas/tft-feed';
import { useTftGo } from '../home/TftLayout';
import type { TftActivityId } from '../home/tft-activities';
import { RateBar } from '../monitoring/TftMonitoringCharts';
import { TftFilterDialog } from '../monitoring/TftMonitoringFilter';
import { TftPeriodSelect } from '../monitoring/TftPeriodSelect';
import {
  formatRate,
  parsePeriod,
  periodKey as keyOf,
  periodParam,
} from '../monitoring/tft-monitoring-params';
import type {
  TftLeaderboardEntry,
  TftLeaderboardResult,
  TftPeriod,
} from '../monitoring/tft-monitoring-types';
import { searchFor } from '../monitoring/useMonitoringParams';
import { PageHeading } from '../report/TftReportChrome';
import { useTftReportService } from '../report/tft-report-service';
import { TFT_PATHS } from '../tft-routes';
import { TFT_LIVE_DATA } from '../tft-data-mode';

const TOP = 10;

/** Leaderboard URL state: `periode` (month or year) and `kegiatan`. */
function useLeaderboardParams() {
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get('periode'));
  const activities = parseActivities(params.get('kegiatan'));
  const write = (next: { period?: TftPeriod; activities?: TftActivityId[] }) => {
    const out = new URLSearchParams();
    const value = periodParam(next.period ?? period);
    if (value) out.set('periode', value);
    const picked = next.activities ?? activities;
    if (picked.length) out.set('kegiatan', picked.join(','));
    setParams(out, { replace: true });
  };
  return { period, activities, write };
}

function Podium({
  entries,
  onOpen,
}: {
  entries: TftLeaderboardEntry[];
  onOpen: (id: string) => void;
}) {
  return (
    <ol className="tft-v2-podium" aria-label="Tiga teratas">
      {entries.map((entry, index) => (
        <li key={entry.unit.id} data-place={index + 1}>
          <button
            type="button"
            className="tft-v2-podium__card"
            aria-label={`Peringkat ${entry.rank}: ${entry.unit.name}, ${formatRate(entry.rate)}, ${entry.done} dari ${entry.applicable}. Buka monitoring`}
            onClick={() => onOpen(entry.unit.id)}
          >
            <Crown className="tft-v2-podium__crown" size={26} aria-hidden="true" />
            <span className="tft-v2-podium__rank" aria-hidden="true">
              {entry.rank}
            </span>
            <span className="tft-v2-podium__name">{entry.unit.name}</span>
            <strong className="tft-v2-podium__rate">{formatRate(entry.rate)}</strong>
            <span className="tft-v2-podium__count">
              {entry.done} / {entry.applicable}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Leaderboard: Divisions ranked by completion (same rules as Monitoring). */
export function TftLeaderboardPage() {
  const service = useTftReportService();
  const go = useTftGo();
  const { period, activities, write } = useLeaderboardParams();
  const [result, setResult] = useState<TftLeaderboardResult | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [all, setAll] = useState(false);
  const periodKey = keyOf(period);
  const activityKey = activities.join(',');

  useEffect(() => {
    let active = true;
    setResult(null);
    setAll(false);
    const picked = activityKey ? (activityKey.split(',') as TftActivityId[]) : [];
    void service
      .getLeaderboard({
        period: parsePeriod(periodKey),
        ...(picked.length ? { activities: picked } : {}),
      })
      .then((found) => active && setResult(found));
    return () => {
      active = false;
    };
  }, [activityKey, periodKey, service]);

  const open = (id: string) => go(TFT_PATHS.monitoringUnit(id) + searchFor(period, activities));
  const entries = result?.entries ?? [];
  const podium = entries.slice(0, 3);
  const rest = entries.slice(3, all ? undefined : TOP);

  return (
    <div className="tft-v2-page tft-v2-board">
      <div className="tft-v2-toolbar">
        <PageHeading hidden desktop>
          Leaderboard
        </PageHeading>
        <div className="tft-v2-feed__bar">
          <TftPeriodSelect period={period} onChange={(next) => write({ period: next })} />
          <button
            type="button"
            className="tft-v2-filter-button"
            aria-haspopup="dialog"
            data-active={activities.length > 0 || undefined}
            onClick={() => setFilterOpen(true)}
          >
            <ListFilter size={18} aria-hidden="true" />
            Filter{activities.length ? ` (${activities.length})` : ''}
          </button>
        </div>
      </div>
      <TftFilterDialog
        title="Filter Leaderboard"
        open={filterOpen}
        onOpenChange={setFilterOpen}
        value={{ period, unitId: null, activities }}
        onApply={(next) => write({ period: next.period, activities: next.activities })}
      />

      {TFT_LIVE_DATA ? null : (
        <div className="tft-v2-monitor__title tft-v2-board__badge">
          <span className="tft-v2-origin">Data contoh</span>
        </div>
      )}

      {result === null ? (
        <div
          className="tft-v2-feed__loading"
          role="status"
          aria-busy="true"
          aria-label="Memuat leaderboard"
        />
      ) : entries.length === 0 ? (
        <div className="tft-v2-feed__empty">
          <p>Belum ada Divisi yang dapat diperingkat pada periode ini.</p>
        </div>
      ) : (
        <>
          <Podium entries={podium} onOpen={open} />
          {rest.length ? (
            <ol
              className="tft-v2-rank tft-v2-board__list"
              start={4}
              aria-label="Peringkat berikutnya"
            >
              {rest.map((entry) => (
                <li key={entry.unit.id}>
                  <button
                    type="button"
                    className="tft-v2-rank__row tft-v2-board__row"
                    aria-label={`Peringkat ${entry.rank}: ${entry.unit.name}, ${formatRate(entry.rate)}, ${entry.done} dari ${entry.applicable}. Buka monitoring`}
                    onClick={() => open(entry.unit.id)}
                  >
                    <span className="tft-v2-rank__pos" aria-hidden="true">
                      {entry.rank}
                    </span>
                    <span className="tft-v2-rank__name">{entry.unit.name}</span>
                    <RateBar rate={entry.rate} />
                    <span className="tft-v2-board__score">
                      <strong>{formatRate(entry.rate)}</strong>
                      <small>
                        {entry.done} / {entry.applicable}
                      </small>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          ) : null}
          {entries.length > TOP ? (
            <button
              type="button"
              className="tft-v2-link tft-v2-rank__more"
              aria-expanded={all}
              onClick={() => setAll(!all)}
            >
              {all ? 'Tampilkan 10 teratas' : `Lihat Semua Divisi (${entries.length})`}
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : null}
        </>
      )}
      {result && result.unranked > 0 ? (
        <p className="tft-v2-board__note">
          {result.unranked} Divisi belum memiliki kewajiban yang berlaku dan belum diperingkat.
        </p>
      ) : null}
    </div>
  );
}
