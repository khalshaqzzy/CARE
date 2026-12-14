import { Lightbox } from '@care/ui';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { PageHeading } from '../report/TftReportChrome';
import { NotFound } from './TftActivityDetailPage';
import { ActivityHead, ReportMeta, photoAlt } from './TftFeedParts';
import { useFeedItem } from './useFeedItem';

/**
 * Dokumentasi (3-3): every photo of one report; a tap opens the shared CARE
 * viewer (3-4: swipe, arrows, keyboard). Download and share wait for the backend.
 */
export function TftActivityGalleryPage() {
  const { reportId } = useParams();
  const item = useFeedItem(reportId);
  const [viewer, setViewer] = useState<number | null>(null);

  if (item === undefined)
    return (
      <div
        className="tft-v2-feed__loading"
        role="status"
        aria-busy="true"
        aria-label="Memuat foto"
      />
    );
  if (item === null) return <NotFound />;

  const total = item.photos.length;
  return (
    <div className="tft-v2-page tft-v2-gallery">
      <ActivityHead item={item} heading={(label) => <PageHeading>{label}</PageHeading>}>
        <ReportMeta item={item} />
      </ActivityHead>
      <p className="tft-v2-gallery__count">{total} foto dokumentasi</p>
      <ul className="tft-v2-gallery__grid">
        {item.photos.map((src, index) => (
          <li key={src}>
            <button
              type="button"
              aria-label={`Buka ${photoAlt(index, total).toLowerCase()}`}
              onClick={() => setViewer(index)}
            >
              <img src={src} alt="" />
            </button>
          </li>
        ))}
      </ul>
      <Lightbox
        open={viewer !== null}
        onOpenChange={(open) => setViewer(open ? (viewer ?? 0) : null)}
        images={item.photos.map((src, index) => ({ src, alt: photoAlt(index, total) }))}
        index={viewer ?? 0}
        onIndexChange={setViewer}
      />
    </div>
  );
}
