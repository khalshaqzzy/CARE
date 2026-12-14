import { ChevronRight, UsersRound } from 'lucide-react';
import heroBanner from '../assets/TFT_Hero_Banner.png';
import { useEffect, useState } from 'react';
import { TftAdminEntry } from '../admin/TftAdminPages';
import { formatStoryDate } from '../report/tft-datetime';
import { useTftReportService } from '../report/tft-report-service';
import { locationLabel, type TftFeedItem } from '../report/tft-report-types';
import { ACTIVITY_ICONS, TftActivityCard } from './TftActivityCard';
import { useTftIntent } from './TftLayout';
import { TFT_ACTIVITIES, tftActivity } from './tft-activities';
import { pickStory } from './tft-story';

/** Hero area: the official TFT banner, used as supplied (it includes the CARE label). */
function TftHero() {
  return (
    <section className="tft-v2-hero" aria-label="CARE Time for Team">
      <img className="tft-v2-hero__art" src={heroBanner} alt="" width={832} height={270} />
    </section>
  );
}

const ORIGIN_CHIPS = { sample: 'Contoh', simulated: 'Simulasi', live: null } as const;

/**
 * The latest report as a story card. Demo and preview-only reports carry a
 * "Contoh" or "Simulasi" chip, so they are never mistaken for real records.
 * The whole card opens that report's detail.
 */
function StoryCard({ story }: { story: TftFeedItem }) {
  const dispatch = useTftIntent();
  const activity = tftActivity(story.activityId);
  const Icon = ACTIVITY_ICONS[story.activityId];
  const chip = ORIGIN_CHIPS[story.origin];
  const date = formatStoryDate(story.date);
  return (
    <article
      className="tft-v2-story"
      aria-label={chip ? `${chip}: ${activity.label}` : activity.label}
    >
      <div
        className="tft-v2-story__photo"
        data-placeholder={story.photos[0] ? undefined : 'story-photo'}
      >
        {story.photos[0] ? (
          // Decorative here; the detail names each photo.
          <img src={story.photos[0]} alt="" />
        ) : (
          <span className="tft-v2-placeholder-note" aria-hidden="true">
            Foto contoh menunggu file resmi
          </span>
        )}
        {chip ? <span className="tft-v2-sample-chip">{chip}</span> : null}
      </div>
      <p className="tft-v2-story__meta">
        <span className="tft-v2-story__category" data-tone={activity.tone}>
          <Icon size={18} strokeWidth={2} aria-hidden="true" />
          {activity.label}
        </span>
        <span className="tft-v2-story__where">
          {story.unitName}
          <span aria-hidden="true"> • </span>
          <span className="tft-v2-sr-only">, </span>
          {date}
        </span>
      </p>
      <p className="tft-v2-story__text">{story.summary ?? locationLabel(story)}</p>
      <button
        type="button"
        className="tft-v2-story__open"
        aria-label={`Lihat detail ${activity.label}, ${story.unitName}, ${date}`}
        onClick={() => dispatch({ kind: 'activity', reportId: story.id, from: 'home' })}
      />
    </article>
  );
}

/** Latest story from the shared feed, or an honest empty state. */
function LatestStory() {
  const service = useTftReportService();
  const [story, setStory] = useState<TftFeedItem | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    service.listFeed().then(
      (items) => active && setStory(pickStory(items)),
      () => active && setStory(null),
    );
    return () => {
      active = false;
    };
  }, [service]);
  if (story === undefined)
    return (
      <div
        className="tft-v2-story tft-v2-story--loading"
        role="status"
        aria-busy="true"
        aria-label="Memuat cerita"
      />
    );
  if (story === null)
    return (
      <div className="tft-v2-story tft-v2-story--empty">
        <p>Belum ada kegiatan yang dilaporkan.</p>
      </div>
    );
  return <StoryCard story={story} />;
}

/** TFT Home (locked V2 layout); rendered inside `TftLayout` by `TftApp`. */
export function TftHomePage() {
  const dispatch = useTftIntent();
  return (
    <>
      <TftHero />
      <div className="tft-v2-sheet">
        <section className="tft-v2-section" aria-labelledby="tft-v2-pick">
          <h2 id="tft-v2-pick" className="tft-v2-heading">
            Pilih Kegiatan
          </h2>
          <p className="tft-v2-subheading">Sampaikan kegiatan tim kamu.</p>
          <ul className="tft-v2-activities">
            {TFT_ACTIVITIES.map((activity) => (
              <TftActivityCard key={activity.id} activity={activity} from="home" />
            ))}
          </ul>
        </section>
        <section className="tft-v2-section" aria-labelledby="tft-v2-stories">
          <div className="tft-v2-stories__head">
            <h2 id="tft-v2-stories" className="tft-v2-stories__title">
              <UsersRound size={34} strokeWidth={2} aria-hidden="true" />
              Cerita dari TMMIN
            </h2>
            <button
              type="button"
              className="tft-v2-link"
              onClick={() => dispatch({ kind: 'activities' })}
            >
              Lihat Semua
              <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
          <LatestStory />
        </section>
        <TftAdminEntry />
      </div>
    </>
  );
}
