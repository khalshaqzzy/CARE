import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatMonth, parseActivities } from '../aktivitas/tft-feed';
import { ActivityIcon } from '../home/TftActivityCard';
import { useTftBack } from '../home/TftLayout';
import { TFT_ACTIVITIES, tftActivity } from '../home/tft-activities';
import { PageHeading } from '../report/TftReportChrome';
import { useTftReportService } from '../report/tft-report-service';
import { TFT_PATHS } from '../tft-routes';
import { TrendChart } from './TftMonitoringCharts';
import { formatRate } from './tft-monitoring-params';
import type { TftOrgUnit, TftTrendResult } from './tft-monitoring-types';
import { TFT_LIVE_DATA } from '../tft-data-mode';

/** Tren Completion Rate (4-3): one year, month by month, with the table view. */
export function TftTrendPage() {
  const service = useTftReportService();
  const [params, setParams] = useSearchParams();
  const now = new Date();
  const requested = Number(params.get('tahun'));
  const year = requested >= 2000 && requested <= now.getFullYear() ? requested : now.getFullYear();
  const unitId = params.get('unit');
  const activities = parseActivities(params.get('kegiatan'));
  const activityKey = activities.join(',');
  const [trend, setTrend] = useState<TftTrendResult | null>(null);
  const [scope, setScope] = useState<TftOrgUnit | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void service
      .getOrganization()
      .then((units) => active && setScope(units.find((unit) => unit.id === unitId) ?? null));
    return () => {
      active = false;
    };
  }, [service, unitId]);

  useEffect(() => {
    let active = true;
    setTrend(null);
    const picked = activityKey ? (activityKey.split(',') as typeof activities) : [];
    void service
      .getTrend({ year, unitId, ...(picked.length ? { activities: picked } : {}) })
      .then((found) => active && setTrend(found));
    return () => {
      active = false;
    };
  }, [activityKey, service, unitId, year]);

  // Back to the Monitoring page this trend was opened from.
  const back = new URLSearchParams();
  const origin = params.get('periode');
  if (origin) back.set('periode', origin);
  if (activityKey) back.set('kegiatan', activityKey);
  const backSearch = back.toString() ? `?${back.toString()}` : '';
  useTftBack((unitId ? TFT_PATHS.monitoringUnit(unitId) : TFT_PATHS.monitoring) + backSearch);

  const shown = activities.length
    ? TFT_ACTIVITIES.filter((activity) => activities.includes(activity.id))
    : TFT_ACTIVITIES;
  const years = [now.getFullYear(), now.getFullYear() - 1];

  return (
    <div className="tft-v2-page tft-v2-monitor tft-v2-trend">
      <div className="tft-v2-monitor__title">
        <div>
          <PageHeading>Completion Rate</PageHeading>
          <p className="tft-v2-monitor__scope">{scope?.name ?? 'TMMIN'}</p>
        </div>
        {TFT_LIVE_DATA ? null : <span className="tft-v2-origin">Data contoh</span>}
      </div>
      <label className="tft-v2-month">
        <span className="tft-v2-sr-only">Tahun</span>
        <select
          value={year}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            next.set('tahun', event.target.value);
            setParams(next, { replace: true });
          }}
        >
          {years.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>

      {trend === null ? (
        <div
          className="tft-v2-feed__loading"
          role="status"
          aria-busy="true"
          aria-label="Memuat tren"
        />
      ) : (
        <>
          <TrendChart trend={trend} />
          <section className="tft-v2-rank" aria-labelledby="tft-v2-trend-table">
            <h3 id="tft-v2-trend-table">Rincian per Bulan</h3>
            <div className="tft-v2-table-wrap">
              <table className="tft-v2-table">
                <thead>
                  <tr>
                    <th scope="col">Bulan</th>
                    {shown.map((activity) => (
                      <th key={activity.id} scope="col" data-tone={activity.tone}>
                        <span aria-hidden="true">
                          <ActivityIcon id={activity.id} size={18} />
                        </span>
                        <span className="tft-v2-sr-only">{tftActivity(activity.id).label}</span>
                      </th>
                    ))}
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {[...trend.months].reverse().map((month) => (
                    <tr key={month.month}>
                      <th scope="row">{formatMonth(month.month).replace(/ \d{4}$/, '')}</th>
                      {shown.map((activity) => (
                        <td key={activity.id}>
                          {formatRate(month.activities[activity.id] ?? null)}
                        </td>
                      ))}
                      <td>
                        <strong>{formatRate(month.rate)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
