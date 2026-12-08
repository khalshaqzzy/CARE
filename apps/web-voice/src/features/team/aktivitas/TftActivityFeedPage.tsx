import { Button } from '@care/ui';
import { ListFilter } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useTftIntent } from '../home/TftLayout';
import { tftActivity, type TftActivityId } from '../home/tft-activities';
import { TftFilterDialog } from '../monitoring/TftMonitoringFilter';
import { TftPeriodSelect } from '../monitoring/TftPeriodSelect';
import {
  formatPeriod,
  parsePeriod,
  periodKey,
  periodParam,
} from '../monitoring/tft-monitoring-params';
import type { TftPeriod } from '../monitoring/tft-monitoring-types';
import { PageHeading } from '../report/TftReportChrome';
import { formatStoryDate } from '../report/tft-datetime';
import { useTftReportService } from '../report/tft-report-service';
import type { TftFeedItem } from '../report/tft-report-types';
import { ActivityHead, ExceptionStatus, ReportMeta, originLabel } from './TftFeedParts';
import { TftRecordMenu } from './TftRecordActions';
import { monthOf, parseActivities } from './tft-feed';

/** Up to three photos: one wide, then two side by side; "+N" on the last. */
function FeedPhotos({ photos }: { photos: string[] }) {
  if (!photos.length) return null;
  const shown = photos.slice(0, 3);
  const more = photos.length - shown.length;
  return (
    <div className="tft-v2-feed-photos" data-count={shown.length} aria-hidden="true">
      {shown.map((src, index) => (
        <span key={src} className="tft-v2-feed-photos__item">
          <img src={src} alt="" loading="lazy" />
          {more > 0 && index === shown.length - 1 ? (
            <span className="tft-v2-feed-photos__more">+{more}</span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

function FeedCard({
  item,
  fresh,
  search,
  onChanged,
}: {
  item: TftFeedItem;
  fresh: boolean;
  search: string;
  onChanged: () => void;
}) {
  const dispatch = useTftIntent();
  const label = tftActivity(item.activityId).label;
  const date = formatStoryDate(item.date);
  const chip = originLabel(item.origin);
  const exception = item.exception;
  return (
    <li>
      <article
        className="tft-v2-feed-card"
        data-fresh={fresh || undefined}
        data-kind={item.kind ?? 'report'}
        aria-label={`${chip ? `${chip}: ` : ''}${exception ? 'Tidak Ada Kegiatan, ' : ''}${label}, ${item.unitName}`}
      >
        <ActivityHead
          item={item}
          heading={(text) => <h3 className="tft-v2-act-head__title">{text}</h3>}
          action={<TftRecordMenu item={item} onDeleted={onChanged} />}
        >
          {exception ? (
            <p className="tft-v2-feed-card__meta">Tidak Ada Kegiatan · {date}</p>
          ) : (
            <ReportMeta item={item} />
          )}
        </ActivityHead>
        {fresh ? <p className="tft-v2-feed-card__fresh">Baru saja dikirim</p> : null}
        {exception ? (
          <>
            <p className="tft-v2-feed-card__summary">{exception.reason}</p>
            <ExceptionStatus status={exception.status} />
          </>
        ) : null}
        {item.summary ? <p className="tft-v2-feed-card__summary">{item.summary}</p> : null}
        <FeedPhotos photos={item.photos} />
        <button
          type="button"
          className="tft-v2-card-open"
          aria-label={`Lihat detail ${label}, ${item.unitName}, ${date}`}
          onClick={() =>
            dispatch({ kind: 'activity', reportId: item.id, from: 'feed', feedSearch: search })
          }
        />
      </article>
    </li>
  );
}

type FeedTab = 'semua' | 'saya';
const TABS: { id: FeedTab; label: string }[] = [
  { id: 'semua', label: 'Semua Aktivitas' },
  { id: 'saya', label: 'Aktivitas Saya' },
];

/**
 * Aktivitas (3-1): accepted reports for a month, a year or a date range,
 * newest first. "Aktivitas Saya" lists the person's own reports and
 * explanations with the same period and filters.
 */
export function TftActivityFeedPage() {
  const service = useTftReportService();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const highlight = (location.state as { highlight?: string } | null)?.highlight;
  const [items, setItems] = useState<TftFeedItem[] | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const requested = params.get('periode');
  // Aktivitas accepts a custom date range, matched by each report's activity date.
  const period = parsePeriod(requested, { allowRange: true });
  const key = periodKey(period);
  const activities = parseActivities(params.get('kegiatan'));
  const activityKey = activities.join(',');
  const tab: FeedTab = params.get('tab') === 'saya' ? 'saya' : 'semua';
  const [version, setVersion] = useState(0);
  useEffect(() => service.subscribe(() => setVersion((value) => value + 1)), [service]);

  // A just-sent report may be dated in an earlier month: open that month.
  useEffect(() => {
    if (!highlight || requested) return;
    let active = true;
    void service.getFeedItem(highlight).then((item) => {
      if (active && item && item.date.slice(0, 7) !== monthOf())
        setParams({ periode: item.date.slice(0, 7) }, { replace: true, state: location.state });
    });
    return () => {
      active = false;
    };
  }, [highlight, location.state, requested, service, setParams]);

  useEffect(() => {
    let active = true;
    setItems(null);
    const picked = activityKey ? (activityKey.split(',') as TftActivityId[]) : undefined;
    const shown = parsePeriod(key, { allowRange: true });
    service
      .listFeed({
        ...(shown.kind === 'year' ? { year: shown.year } : {}),
        ...(shown.kind === 'month' ? { month: shown.month } : {}),
        ...(shown.kind === 'range' ? { from: shown.from, to: shown.to } : {}),
        ...(picked ? { activities: picked } : {}),
        scope: tab === 'saya' ? 'mine' : 'all',
      })
      .then(
        (found) => active && setItems(found),
        () => active && setItems([]),
      );
    return () => {
      active = false;
    };
  }, [activityKey, key, service, tab, version]);

  const update = (next: { period?: TftPeriod; kegiatan?: TftActivityId[]; tab?: FeedTab }) => {
    const periode = periodParam(next.period ?? period);
    const kegiatan = next.kegiatan ?? activities;
    const shownTab = next.tab ?? tab;
    setParams(
      {
        ...(shownTab === 'saya' ? { tab: 'saya' } : {}),
        ...(periode ? { periode } : {}),
        ...(kegiatan.length ? { kegiatan: kegiatan.join(',') } : {}),
      },
      { replace: true },
    );
  };

  const periodLabel = formatPeriod(period);
  return (
    <div className="tft-v2-page tft-v2-feed">
      <div className="tft-v2-toolbar">
        <PageHeading hidden desktop>
          Aktivitas
        </PageHeading>
        <div className="tft-v2-feed__bar">
          <TftPeriodSelect period={period} onChange={(next) => update({ period: next })} />
          <button
            type="button"
            className="tft-v2-filter-button"
            aria-haspopup="dialog"
            data-active={activities.length > 0 || period.kind === 'range' || undefined}
            onClick={() => setFilterOpen(true)}
          >
            <ListFilter size={18} aria-hidden="true" />
            Filter{activities.length ? ` (${activities.length})` : ''}
          </button>
        </div>
      </div>
      <div className="tft-v2-feed-tabs" role="tablist" aria-label="Pilihan Aktivitas">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`tft-feed-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="tft-feed-panel"
            tabIndex={tab === item.id ? 0 : -1}
            className="tft-v2-feed-tabs__item"
            onClick={() => update({ tab: item.id })}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
              const next = tab === 'semua' ? 'saya' : 'semua';
              update({ tab: next });
              requestAnimationFrame(() => document.getElementById(`tft-feed-tab-${next}`)?.focus());
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <TftFilterDialog
        title="Filter Aktivitas"
        open={filterOpen}
        onOpenChange={setFilterOpen}
        value={{ period, unitId: null, activities }}
        onApply={(next) => update({ period: next.period, kegiatan: next.activities })}
        dateRange
      />

      <div id="tft-feed-panel" role="tabpanel" aria-labelledby={`tft-feed-tab-${tab}`}>
        {items === null ? (
          <div
            className="tft-v2-feed__loading"
            role="status"
            aria-busy="true"
            aria-label="Memuat aktivitas"
          />
        ) : items.length === 0 ? (
          <div className="tft-v2-feed__empty">
            <p>
              {tab === 'saya' && !activities.length
                ? period.kind === 'year'
                  ? `Anda belum mengirim laporan di tahun ${period.year}.`
                  : `Anda belum mengirim laporan pada ${periodLabel}.`
                : activities.length
                  ? 'Tidak ada aktivitas yang sesuai filter.'
                  : period.kind === 'year'
                    ? `Belum ada aktivitas di tahun ${period.year}.`
                    : period.kind === 'range'
                      ? `Belum ada aktivitas pada ${periodLabel}.`
                      : `Belum ada aktivitas di ${periodLabel}.`}
            </p>
            {activities.length ? (
              <Button variant="ghost" onClick={() => update({ kegiatan: [] })}>
                Reset filter
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="tft-v2-feed__list" aria-label={`Aktivitas ${periodLabel}`}>
            {items.map((item) => (
              <FeedCard
                key={item.id}
                item={item}
                fresh={item.id === highlight}
                search={location.search}
                onChanged={() => setVersion((value) => value + 1)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
