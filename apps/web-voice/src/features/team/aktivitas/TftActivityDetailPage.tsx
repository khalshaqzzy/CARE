import { Button, Lightbox } from '@care/ui';
import {
  Building2,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Images,
  MapPin,
  MessageSquareText,
  Moon,
  Sun,
  Tag,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useTftGo, useTftIntent } from '../home/TftLayout';
import { PageHeading } from '../report/TftReportChrome';
import { TFT_PATHS } from '../tft-routes';
import { ASSESSMENT_LABELS } from '../report/tft-records';
import { ActivityHead, ExceptionStatus, photoAlt } from './TftFeedParts';
import { TftRecordMenu } from './TftRecordActions';
import { locationLabel } from '../report/tft-report-types';
import { SHIFT_LABELS } from '../report/tft-shift';
import { formatLongDate, formatSubmitted } from './tft-feed';
import { useFeedItem } from './useFeedItem';

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="tft-v2-facts__row">
      <dt>
        <span aria-hidden="true">{icon}</span>
        <span className="tft-v2-sr-only">{label}</span>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Shown for an unknown id, e.g. a preview report lost after a reload. */
export function NotFound() {
  const dispatch = useTftIntent();
  return (
    <div className="tft-v2-page tft-v2-feed__empty">
      <PageHeading>Aktivitas tidak ditemukan</PageHeading>
      <p>Aktivitas ini tidak tersedia atau sudah tidak dapat dilihat.</p>
      <Button variant="ghost" onClick={() => dispatch({ kind: 'activities' })}>
        Kembali ke Aktivitas
      </Button>
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');

/** Detail Aktivitas (3-2). */
export function TftActivityDetailPage() {
  const { reportId } = useParams();
  const item = useFeedItem(reportId);
  const go = useTftGo();
  const location = useLocation();
  const [viewer, setViewer] = useState<number | null>(null);

  if (item === undefined)
    return (
      <div
        className="tft-v2-feed__loading"
        role="status"
        aria-busy="true"
        aria-label="Memuat aktivitas"
      />
    );
  if (item === null) return <NotFound />;

  const images = item.photos.map((src, index) => ({
    src,
    alt: photoAlt(index, item.photos.length),
  }));
  return (
    <div className="tft-v2-page tft-v2-detail">
      <ActivityHead
        item={item}
        heading={(label) => <PageHeading id="tft-v2-detail-title">{label}</PageHeading>}
        action={
          <TftRecordMenu
            item={item}
            onDeleted={() => go(`${TFT_PATHS.activities}?tab=saya`, { replace: true })}
          />
        }
      />
      {item.exception ? (
        <p className="tft-v2-detail__kind">
          Tidak Ada Kegiatan <ExceptionStatus status={item.exception.status} />
        </p>
      ) : null}
      <dl className="tft-v2-facts">
        <Row icon={<CalendarDays size={20} />} label="Tanggal">
          {formatLongDate(item.date)}
        </Row>
        {item.shift ? (
          <Row icon={item.shift === 'siang' ? <Sun size={20} /> : <Moon size={20} />} label="Shift">
            {SHIFT_LABELS[item.shift]}
          </Row>
        ) : null}
        {item.exception ? null : (
          <Row icon={<MapPin size={20} />} label="Lokasi">
            {locationLabel(item)}
          </Row>
        )}
        <Row icon={<Building2 size={20} />} label="Unit pelaksanaan">
          {item.unitName}
        </Row>
        {item.topics.length ? (
          <Row icon={<Tag size={20} />} label="Kategori topik">
            <ul className="tft-v2-topic-list">
              {item.topics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
          </Row>
        ) : null}
      </dl>

      {item.exception ? (
        <section
          className="tft-v2-detail__section tft-v2-detail__desc"
          aria-labelledby="tft-v2-reason"
        >
          <h3 id="tft-v2-reason">Alasan</h3>
          <p>{item.exception.reason}</p>
        </section>
      ) : null}
      {item.exception?.assessment ? (
        <section
          className="tft-v2-detail__section tft-v2-detail__desc"
          aria-labelledby="tft-v2-review"
        >
          <h3 id="tft-v2-review">
            <ClipboardCheck size={18} aria-hidden="true" /> Hasil peninjauan Admin
          </h3>
          <p>
            <strong>{ASSESSMENT_LABELS[item.exception.assessment.outcome]}</strong>
          </p>
          <p>
            <MessageSquareText size={16} aria-hidden="true" /> {item.exception.assessment.reason}
          </p>
          <small>{formatSubmitted(item.exception.assessment.at)}</small>
        </section>
      ) : null}

      {item.summary ? (
        <section
          className="tft-v2-detail__section tft-v2-detail__desc"
          aria-labelledby="tft-v2-desc"
        >
          <h3 id="tft-v2-desc">Deskripsi</h3>
          <p>{item.summary}</p>
        </section>
      ) : null}

      {item.photos.length ? (
        <section
          className="tft-v2-detail__section tft-v2-detail__photos"
          aria-labelledby="tft-v2-photos-title"
        >
          <div className="tft-v2-detail__photos-head">
            <h3 id="tft-v2-photos-title">Foto Dokumentasi</h3>
            <span>{item.photos.length} foto</span>
          </div>
          <ul className="tft-v2-thumbs">
            {item.photos.slice(0, 3).map((src, index) => (
              <li key={src}>
                <button
                  type="button"
                  aria-label={`Buka ${photoAlt(index, item.photos.length).toLowerCase()}`}
                  onClick={() => setViewer(index)}
                >
                  <img src={src} alt="" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="tft-v2-gallery-link"
            onClick={() => go(TFT_PATHS.gallery(item.id), { state: location.state })}
          >
            <Images size={20} aria-hidden="true" />
            <span>Lihat Dokumentasi Lengkap</span>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </section>
      ) : null}

      {item.reporter ? (
        <section className="tft-v2-detail__section tft-v2-detail__by" aria-labelledby="tft-v2-by">
          <h3 id="tft-v2-by">Dibuat oleh</h3>
          <div className="tft-v2-byline">
            <span className="tft-v2-byline__avatar" aria-hidden="true">
              {initials(item.reporter.name)}
            </span>
            <span>
              <strong>{item.reporter.name}</strong>
              {item.reporter.unitName ? <small>{item.reporter.unitName}</small> : null}
              <small>{formatSubmitted(item.submittedAt)}</small>
              {item.editedAt ? <small>Diubah {formatSubmitted(item.editedAt)}</small> : null}
            </span>
          </div>
        </section>
      ) : null}

      <Lightbox
        open={viewer !== null}
        onOpenChange={(open) => setViewer(open ? (viewer ?? 0) : null)}
        images={images}
        index={viewer ?? 0}
        onIndexChange={setViewer}
      />
    </div>
  );
}
