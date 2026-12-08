import type { TftActivityId } from '../home/tft-activities';
import { nameKey } from './tft-catalog';
import { displayDateToIso, isoToDisplayDate, localToday } from './tft-datetime';
import { PLACE_LABEL, placeKind, placeLabel } from './tft-locations';
import {
  CATALOG_NAME_MAX,
  PHOTO_MAX,
  PHOTO_MAX_BYTES,
  PHOTO_MIN,
  PHOTO_TYPES,
  SUMMARY_MAX,
  needsCategory,
} from './tft-report-options';
import type {
  TftCatalogRef,
  TftEditableRecord,
  TftReportLocation,
  TftUnitOption,
} from './tft-report-types';
import { isNightShiftCarryOver, needsShift, suggestShift, type TftShift } from './tft-shift';

/** Everything the two form steps collect before submission. */
export type TftReportDraft = {
  activityId: TftActivityId;
  unit: TftUnitOption | null;
  /** As shown and typed: DD/MM/YYYY. */
  date: string;
  /** Casual 5 Minute Talk and Jum'at Bersih only; null for Manager Lunch. */
  shift: TftShift | null;
  area: { id: string; name: string } | null;
  /** The chosen Kantin or Lokasi; cleared whenever the area changes. */
  place: { id: string; name: string } | null;
  topics: TftCatalogRef[];
  summary: string;
  showSummaryInFeed: boolean;
  /**
   * New photos carry their `File`; photos already stored with the report have
   * none. Photos uploaded to the server draft carry its `draftId` instead.
   */
  photos: { id: string; file: File | null; url: string; draftId?: string }[];
  /** The report being corrected (Edit Laporan), or null for a new report. */
  recordId: string | null;
  /**
   * The defaults captured when the report was opened, for the dirty check.
   * A correction compares against the stored report (`snapshot`) instead.
   */
  defaults: { date: string; shift: TftShift | null; snapshot?: string };
};

/** The key a draft belongs to; matches `formKey` in tft-routes. */
export const draftKey = (draft: Pick<TftReportDraft, 'activityId' | 'recordId'>) =>
  draft.recordId ? `edit:${draft.recordId}` : `new:${draft.activityId}`;

const snapshotOf = (draft: TftReportDraft) =>
  JSON.stringify([
    draft.unit?.id ?? null,
    draft.date,
    draft.shift,
    draft.area?.id ?? null,
    draft.place?.id ?? null,
    draft.topics.map((topic) => topic.name),
    draft.summary,
    draft.showSummaryInFeed,
    draft.photos.map((photo) => photo.url),
  ]);

/** A correction starts from the stored report, every field prefilled. */
export function draftFromRecord(record: TftEditableRecord): TftReportDraft {
  const draft: TftReportDraft = {
    activityId: record.activityId,
    unit: record.unit,
    date: isoToDisplayDate(record.date),
    shift: record.shift,
    area: record.location ? { id: record.location.areaId, name: record.location.areaName } : null,
    place: record.location
      ? { id: record.location.placeId, name: record.location.placeName }
      : null,
    topics: record.topics,
    summary: record.summary,
    showSummaryInFeed: record.showSummaryInFeed,
    photos: record.photos.map((url, index) => ({ id: `stored-${index}`, file: null, url })),
    recordId: record.id,
    defaults: { date: isoToDisplayDate(record.date), shift: record.shift },
  };
  draft.defaults.snapshot = snapshotOf(draft);
  return draft;
}

export type DetailField = 'unit' | 'date' | 'shift' | 'area' | 'place' | 'topics' | 'summary';
export type DetailErrors = Partial<Record<DetailField, string>>;

/**
 * A new report: Tanggal is today and, where the activity has one, the shift
 * is suggested from the device's local time. Between 00:00 and 06:29 a shift
 * activity suggests yesterday, the night shift's start date (INT-11). Both
 * are captured once here and never refreshed, so a manual choice is kept.
 */
export function emptyDraft(activityId: TftActivityId, now = new Date()): TftReportDraft {
  const shifted = needsShift(activityId);
  const day =
    shifted && isNightShiftCarryOver(now)
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12)
      : now;
  const defaults = {
    date: isoToDisplayDate(localToday(day)),
    shift: shifted ? suggestShift(now) : null,
  };
  return {
    activityId,
    unit: null,
    date: defaults.date,
    shift: defaults.shift,
    area: null,
    place: null,
    topics: [],
    summary: '',
    showSummaryInFeed: false,
    photos: [],
    recordId: null,
    defaults,
  };
}

/** True once the person has entered anything beyond the defaults. */
export function isDraftDirty(draft: TftReportDraft) {
  if (draft.defaults.snapshot !== undefined) return snapshotOf(draft) !== draft.defaults.snapshot;
  return (
    draft.unit !== null ||
    draft.date !== draft.defaults.date ||
    draft.shift !== draft.defaults.shift ||
    draft.area !== null ||
    draft.place !== null ||
    draft.topics.length > 0 ||
    draft.summary !== '' ||
    draft.showSummaryInFeed ||
    draft.photos.length > 0
  );
}

const DATE_FORMAT = 'Gunakan format DD/MM/YYYY.';

/** Step 1 (Jenis Kegiatan) checks; an empty object means the step is valid. */
export function validateDetails(draft: TftReportDraft, today = localToday()): DetailErrors {
  const errors: DetailErrors = {};
  if (!draft.unit) errors.unit = 'Pilih unit pelaksanaan.';

  const date = displayDateToIso(draft.date);
  if (!draft.date.trim()) errors.date = 'Isi tanggal kegiatan.';
  else if (!date) errors.date = `Tanggal tidak valid. ${DATE_FORMAT}`;
  else if (date > today) errors.date = 'Tanggal tidak boleh di masa depan.';

  if (needsShift(draft.activityId) && !draft.shift) errors.shift = 'Pilih shift.';
  if (!draft.area) errors.area = 'Pilih area.';
  if (!draft.place)
    errors.place = `Pilih ${PLACE_LABEL[placeKind(draft.activityId)].toLowerCase()}.`;
  if (needsCategory(draft.activityId) && draft.topics.length === 0)
    errors.topics = 'Pilih minimal 1 kategori topik.';
  if (draft.summary.length > SUMMARY_MAX)
    errors.summary = `Ringkasan maksimal ${SUMMARY_MAX} karakter.`;
  return errors;
}

/** Why a typed catalog name cannot be added, or undefined when it can. */
export function catalogNameProblem(name: string) {
  if (!nameKey(name)) return 'Nama tidak boleh kosong.';
  if (name.trim().length > CATALOG_NAME_MAX) return `Maksimal ${CATALOG_NAME_MAX} karakter.`;
  return undefined;
}

/** Splits picked files into accepted ones and the reasons others were refused. */
export function acceptPhotos(current: number, files: File[]) {
  const accepted: File[] = [];
  const problems = new Set<string>();
  for (const file of files) {
    if (!(PHOTO_TYPES as readonly string[]).includes(file.type))
      problems.add('Foto harus berformat JPG, PNG, atau WebP.');
    else if (file.size > PHOTO_MAX_BYTES) problems.add('Ukuran foto maksimal 10 MB.');
    else if (current + accepted.length >= PHOTO_MAX) problems.add(`Maksimal ${PHOTO_MAX} foto.`);
    else accepted.push(file);
  }
  return { accepted, problems: [...problems] };
}

/** Step 2 (Dokumentasi) check. */
export function validatePhotos(count: number) {
  if (count < PHOTO_MIN) return 'Tambahkan minimal 1 foto.';
  if (count > PHOTO_MAX) return `Maksimal ${PHOTO_MAX} foto.`;
  return undefined;
}

/** The report fields in their submitted form (ISO date; shift and topics only when used). */
export function submittedFields(draft: TftReportDraft) {
  const location: TftReportLocation | null =
    draft.area && draft.place
      ? {
          areaId: draft.area.id,
          areaName: draft.area.name,
          placeId: draft.place.id,
          placeName: placeLabel(draft.place),
        }
      : null;
  return {
    date: displayDateToIso(draft.date) ?? '',
    shift: needsShift(draft.activityId) ? draft.shift : null,
    location,
    topics: needsCategory(draft.activityId) ? draft.topics : [],
  };
}
