import { useSearchParams } from 'react-router-dom';
import { parseActivities } from '../aktivitas/tft-feed';
import type { TftActivityId } from '../home/tft-activities';
import { parsePeriod, periodParam } from './tft-monitoring-params';
import type { TftPeriod } from './tft-monitoring-types';

/**
 * Monitoring's period (month, year or date range) and activity filter, kept in
 * the URL (`periode`, `kegiatan`) so drill-down pages share them.
 */
export function useMonitoringParams() {
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get('periode'), { allowRange: true });
  const activities = parseActivities(params.get('kegiatan'));
  return {
    period,
    activities,
    /** Search string for links to other Monitoring pages ("" or "?…"). */
    search: searchFor(period, activities),
    setPeriod: (next: TftPeriod) =>
      setParams(new URLSearchParams(searchFor(next, activities)), { replace: true }),
  };
}

export function searchFor(period: TftPeriod, activities: readonly TftActivityId[]) {
  const params = new URLSearchParams();
  const value = periodParam(period);
  if (value) params.set('periode', value);
  if (activities.length) params.set('kegiatan', activities.join(','));
  const text = params.toString();
  return text ? `?${text}` : '';
}
