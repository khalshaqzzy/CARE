import { scheduledDates } from '../monitoring/tft-completion';
import { localToday } from '../report/tft-datetime';
import { shiftDays } from '../report/tft-records';
import { SAMPLE_UNITS } from '../report/tft-report-options';
import type { TftSeedRecord } from '../report/tft-report-service';
import type { TftReporter } from '../report/tft-report-types';

const OTHER = { id: 'sample-account-rekan', name: 'Rekan Kerja (contoh)', unitName: null };

/** The latest scheduled date of an activity on or before `today`. */
const lastScheduled = (activity: Parameters<typeof scheduledDates>[0], today: string) =>
  scheduledDates(activity, { kind: 'range', from: shiftDays(today, -6), to: today })[0] ??
  shiftDays(today, -7);

/**
 * Demo records for the local preview, so every V4 journey can be tried at
 * once: an own report past its 24-hour window (Edit Laporan unavailable),
 * another person's report (Bagikan Aktivitas only), and explanations awaiting
 * and after Admin review. All are marked "Contoh"; none is real data.
 */
export function previewRecords(
  owner: (TftReporter & { id: string }) | null,
  now = new Date(),
): TftSeedRecord[] {
  const today = localToday(now);
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const lunch = lastScheduled('manager-lunch', shiftDays(today, -7));
  const talk = lastScheduled('casual-talk', shiftDays(today, -7));
  const clean = lastScheduled('jumat-bersih', shiftDays(today, -7));
  const [dept1, dept2] = SAMPLE_UNITS['manager-lunch'];
  const [section1] = SAMPLE_UNITS['casual-talk'];
  const records: TftSeedRecord[] = [
    {
      id: 'contoh-laporan-rekan',
      kind: 'report',
      activityId: 'jumat-bersih',
      unit: dept2!,
      date: clean,
      submittedAt: hoursAgo(60),
      owner: OTHER,
      shift: 'siang',
      location: {
        areaId: 'krw12',
        areaName: 'Karawang 1 & 2',
        placeId: 'location-krw12-logistic',
        placeName: 'Logistic',
      },
      topics: ['Area Kerja'],
      summary: 'Membersihkan area logistik bersama seluruh anggota tim.',
    },
    {
      id: 'contoh-keterangan-rekan',
      kind: 'exception',
      activityId: 'casual-talk',
      unit: section1!,
      date: talk,
      submittedAt: hoursAgo(40),
      owner: OTHER,
      reason: 'Seluruh anggota section mengikuti pelatihan K3 di luar plant sepanjang hari.',
    },
  ];
  if (owner)
    records.push(
      {
        id: 'contoh-laporan-saya',
        kind: 'report',
        activityId: 'manager-lunch',
        unit: dept1!,
        date: lunch,
        submittedAt: hoursAgo(30),
        owner,
        location: {
          areaId: 'krw12',
          areaName: 'Karawang 1 & 2',
          placeId: 'canteen-krw1-staff',
          placeName: 'Kantin Staff',
        },
        summary: 'Makan siang bersama tim membahas rencana kerja bulan depan.',
      },
      {
        id: 'contoh-keterangan-saya',
        kind: 'exception',
        activityId: 'jumat-bersih',
        unit: dept1!,
        date: clean,
        submittedAt: hoursAgo(50),
        owner,
        reason: 'Area kerja ditutup untuk perbaikan atap sehingga kegiatan tidak dapat dilakukan.',
        assessment: {
          outcome: 'pengecualian',
          reason: 'Penutupan area terkonfirmasi oleh Plant GA.',
          by: 'Admin CARE (contoh)',
          at: hoursAgo(20),
        },
      },
    );
  return records;
}
