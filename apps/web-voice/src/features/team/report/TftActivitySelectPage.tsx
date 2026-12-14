import { Info } from 'lucide-react';
import { TftActivityCard } from '../home/TftActivityCard';
import { TFT_ACTIVITIES } from '../home/tft-activities';
import { PageHeading } from './TftReportChrome';

/** Opened from the central `+`: choose which activity to report. */
export function TftActivitySelectPage() {
  return (
    <div className="tft-v2-page tft-v2-page--form">
      <section aria-labelledby="tft-v2-select">
        <PageHeading id="tft-v2-select">Pilih Kegiatan</PageHeading>
        <ul className="tft-v2-activities tft-v2-select__list">
          {TFT_ACTIVITIES.map((activity) => (
            <TftActivityCard key={activity.id} activity={activity} from="select" />
          ))}
        </ul>
        <p className="tft-v2-note">
          <Info size={20} aria-hidden="true" />
          Pilih kegiatan sesuai dengan jadwal yang telah ditentukan.
        </p>
      </section>
    </div>
  );
}
