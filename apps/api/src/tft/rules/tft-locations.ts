// Server copy of apps/web-voice/src/features/team/report/tft-locations.ts; keep the rules in step.
import type { TftActivityId } from './tft-activities';

/*
 * Standardized location master data for TFT reporting (PRD §49.9, §49.11).
 * Every report picks an Area, then a place from that Area's list; there is no
 * free-text location. Manager Lunch picks a Kantin; Casual 5 Minute Talk and
 * Jum'at Bersih pick a Lokasi.
 *
 * Source: TFT Master Data V1.0 (2 December 2026), confirmed business data:
 * 16 canteens across five plants and 20 base activity locations across the
 * four areas. Common Area is a separate conditional option for PAD units on
 * Jum'at Bersih, not one of the 20 base records. The master IDs are used as
 * they are; the JSON is a business reference, not a production schema.
 *
 * Reports keep the area and place NAMES they were sent with (`areaName`,
 * `locationName` on feed items), so a later catalog change never rewrites a
 * historical report.
 */

export type TftLocationSource = 'official' | 'development';
export type TftArea = { id: string; name: string };
/**
 * One selectable place. `group` is the plant a canteen belongs to, kept so
 * an area spanning two plants (Karawang 1 & 2) can show and keep both.
 * `label` is how a report names the place afterwards (e.g. "Kantin Staff").
 */
export type TftPlace = { id: string; name: string; group?: string; label?: string };
export type TftPlaceList = { source: TftLocationSource; places: TftPlace[] };
export type TftPlaceKind = 'kantin' | 'lokasi';

export type TftLocationCatalog = {
  areas: TftArea[];
  /** Per kind and area id; an area without an entry has no data yet. */
  lists: Record<TftPlaceKind, Partial<Record<string, TftPlaceList>>>;
  /** Jum'at Bersih places reserved for PAD units (matched by name). */
  padOnlyNames: string[];
  /** Jum'at Bersih's extra option for PAD units, in every area. */
  commonArea: TftPlace;
};

/** The division whose units report Jum'at Bersih only at PAD places. */
export const PAD_DIVISION_ID = 'div-pad';

export const placeKind = (activityId: TftActivityId): TftPlaceKind =>
  activityId === 'manager-lunch' ? 'kantin' : 'lokasi';

export const PLACE_LABEL: Record<TftPlaceKind, string> = { kantin: 'Kantin', lokasi: 'Lokasi' };

/** How a report names its place afterwards: canteens read "Kantin <name>". */
export const placeLabel = (place: TftPlace) => place.label ?? place.name;

export type TftPlaceOptions =
  | { status: 'ready'; source: TftLocationSource; places: TftPlace[]; restrictedToPad: boolean }
  | { status: 'missing' };

/**
 * The places a report of this activity, unit and area may choose from.
 * - Manager Lunch: the area's canteens.
 * - Casual 5 Minute Talk: the area's complete location list.
 * - Jum'at Bersih, PAD unit: the area's PAD Office plus Common Area.
 * - Jum'at Bersih, other units: the area's list without PAD Office / Common Area.
 */
export function placeOptions(
  catalog: TftLocationCatalog,
  activityId: TftActivityId,
  areaId: string | null,
  unitDivisionId: string | null,
): TftPlaceOptions {
  if (!areaId) return { status: 'missing' };
  const list = catalog.lists[placeKind(activityId)][areaId];
  if (!list || !list.places.length) return { status: 'missing' };
  if (activityId !== 'jumat-bersih') return { status: 'ready', ...list, restrictedToPad: false };
  const padOnly = (place: TftPlace) => catalog.padOnlyNames.includes(place.name);
  if (unitDivisionId === PAD_DIVISION_ID)
    return {
      status: 'ready',
      source: list.source,
      places: [...list.places.filter(padOnly), catalog.commonArea],
      restrictedToPad: true,
    };
  return {
    status: 'ready',
    source: list.source,
    places: list.places.filter((place) => !padOnly(place)),
    restrictedToPad: false,
  };
}

/** Places grouped for display: one unnamed group, or one per plant. */
export function groupPlaces(places: TftPlace[]) {
  const groups: { name: string | null; places: TftPlace[] }[] = [];
  const named = new Set(places.map((place) => place.group ?? null));
  if (named.size <= 1) return [{ name: null, places }];
  for (const place of places) {
    const name = place.group ?? null;
    const group = groups.find((item) => item.name === name);
    if (group) group.places.push(place);
    else groups.push({ name, places: [place] });
  }
  return groups;
}

/* ---- Master Data V1.0 ------------------------------------------------- */

const AREAS: TftArea[] = [
  { id: 'krw12', name: 'Karawang 1 & 2' },
  { id: 'krw3', name: 'Karawang 3' },
  { id: 'str1', name: 'Sunter 1' },
  { id: 'str2', name: 'Sunter 2' },
];

type CanteenRecord = { id: string; areaId: string; plantName: string; name: string };
/** master_canteens.json: 16 canteens; Karawang 1 & 2 spans two plants. */
export const MASTER_CANTEENS: CanteenRecord[] = [
  { id: 'canteen-krw1-common-yard', areaId: 'krw12', plantName: 'Karawang 1', name: 'Common Yard' },
  { id: 'canteen-krw1-assy-barat', areaId: 'krw12', plantName: 'Karawang 1', name: 'Assy Barat' },
  { id: 'canteen-krw1-staff', areaId: 'krw12', plantName: 'Karawang 1', name: 'Staff' },
  { id: 'canteen-krw1-assy-timur', areaId: 'krw12', plantName: 'Karawang 1', name: 'Assy Timur' },
  {
    id: 'canteen-krw1-welding-utara',
    areaId: 'krw12',
    plantName: 'Karawang 1',
    name: 'Welding Utara',
  },
  { id: 'canteen-krw1-toso', areaId: 'krw12', plantName: 'Karawang 1', name: 'Toso' },
  {
    id: 'canteen-krw1-welding-selatan-atas',
    areaId: 'krw12',
    plantName: 'Karawang 1',
    name: 'Welding Selatan Atas',
  },
  {
    id: 'canteen-krw2-welding-selatan-bawah',
    areaId: 'krw12',
    plantName: 'Karawang 2',
    name: 'Welding Selatan Bawah',
  },
  {
    id: 'canteen-krw2-toyota-forest',
    areaId: 'krw12',
    plantName: 'Karawang 2',
    name: 'Toyota Forest',
  },
  { id: 'canteen-krw2-assy-toso', areaId: 'krw12', plantName: 'Karawang 2', name: 'Assy Toso' },
  { id: 'canteen-krw3-staff', areaId: 'krw3', plantName: 'Karawang 3', name: 'Staff' },
  { id: 'canteen-str1-staff', areaId: 'str1', plantName: 'Sunter 1', name: 'Staff' },
  { id: 'canteen-str1-cevd', areaId: 'str1', plantName: 'Sunter 1', name: 'CEVD' },
  { id: 'canteen-str1-tr', areaId: 'str1', plantName: 'Sunter 1', name: 'TR' },
  { id: 'canteen-str2-casting', areaId: 'str2', plantName: 'Sunter 2', name: 'Casting' },
  { id: 'canteen-str2-stamping', areaId: 'str2', plantName: 'Sunter 2', name: 'Stamping' },
];

/** master_activity_locations.json: 20 base locations (CMK is one location). */
export const MASTER_LOCATIONS: { id: string; areaId: string; name: string }[] = [
  ...['Press', 'Welding 1', 'Welding 2', 'Toso 1', 'Toso 2', 'Assy 1', 'Assy 2'].map((name) => ({
    id: `location-krw12-${name.toLowerCase().replace(/\s+/g, '-')}`,
    areaId: 'krw12',
    name,
  })),
  { id: 'location-krw12-logistic', areaId: 'krw12', name: 'Logistic' },
  { id: 'location-krw12-pad-office', areaId: 'krw12', name: 'PAD Office' },
  { id: 'location-krw12-pe-office', areaId: 'krw12', name: 'PE Office' },
  { id: 'location-krw3-cmk', areaId: 'krw3', name: 'CMK' },
  { id: 'location-krw3-logistic', areaId: 'krw3', name: 'Logistic' },
  { id: 'location-krw3-pad-office', areaId: 'krw3', name: 'PAD Office' },
  { id: 'location-str1-cmk', areaId: 'str1', name: 'CMK' },
  { id: 'location-str1-logistic', areaId: 'str1', name: 'Logistic' },
  { id: 'location-str1-pad-office', areaId: 'str1', name: 'PAD Office' },
  { id: 'location-str2-press', areaId: 'str2', name: 'Press' },
  { id: 'location-str2-casting', areaId: 'str2', name: 'Casting' },
  { id: 'location-str2-pad-office', areaId: 'str2', name: 'PAD Office' },
  { id: 'location-str2-pe-office', areaId: 'str2', name: 'PE Office' },
];

/** The confirmed catalog (Master Data V1.0). */
export function masterLocationCatalog(): TftLocationCatalog {
  const lists: TftLocationCatalog['lists'] = { kantin: {}, lokasi: {} };
  for (const area of AREAS) {
    lists.kantin[area.id] = {
      source: 'official',
      places: MASTER_CANTEENS.filter((item) => item.areaId === area.id).map((item) => ({
        id: item.id,
        name: item.name,
        group: item.plantName,
        label: `Kantin ${item.name}`,
      })),
    };
    lists.lokasi[area.id] = {
      source: 'official',
      places: MASTER_LOCATIONS.filter((item) => item.areaId === area.id).map(({ id, name }) => ({
        id,
        name,
      })),
    };
  }
  return {
    areas: AREAS,
    lists,
    padOnlyNames: ['PAD Office', 'Common Area'],
    commonArea: { id: 'common-area', name: 'Common Area' },
  };
}
