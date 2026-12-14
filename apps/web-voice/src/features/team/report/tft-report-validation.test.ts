import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pickStory } from '../home/tft-story';
import { TFT_PATHS, backLinkLabel, backTarget, formActivity } from '../tft-routes';
import {
  MINIMUM_REPORTING_LEVEL,
  TFT_LEVELS,
  TftReportForbiddenError,
  isSimulatedRole,
  meetsLevel,
  simulatedPermissions,
} from './tft-authorization';
import {
  findExact,
  nameKey,
  normalizeName,
  rankQuickTopics,
  searchCatalog,
  withPending,
} from './tft-catalog';
import { displayDateToIso, isoToDisplayDate, localToday, maskDate } from './tft-datetime';
import {
  MASTER_CANTEENS,
  MASTER_LOCATIONS,
  groupPlaces,
  masterLocationCatalog,
  placeLabel,
  placeOptions,
  type TftLocationCatalog,
} from './tft-locations';
import { SAMPLE_UNITS, TFT_TOPIC_CATEGORIES } from './tft-report-options';
import { createMockTftReportService } from './tft-report-service';
import {
  locationLabel,
  type TftCatalogEntry,
  type TftFeedItem,
  type TftReportInput,
} from './tft-report-types';
import {
  acceptPhotos,
  catalogNameProblem,
  emptyDraft,
  isDraftDirty,
  submittedFields,
  validateDetails,
  validatePhotos,
  type TftReportDraft,
} from './tft-report-validation';
import { OFFICIAL_SHIFT_HOURS, SHIFT_SUGGESTION, needsShift, suggestShift } from './tft-shift';

const TODAY = '2026-11-25';
const NOW = new Date(2026, 10, 25, 14, 7);
const file = (name: string, type: string, size = 1000) =>
  new File([new Uint8Array(size)], name, { type });
const CATALOG = masterLocationCatalog();

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => 'blob:photo');
});

function complete(activityId: TftReportDraft['activityId']): TftReportDraft {
  return {
    ...emptyDraft(activityId, NOW),
    unit: SAMPLE_UNITS[activityId][0]!,
    area: { id: 'krw3', name: 'Karawang 3' },
    place: { id: 'p1', name: 'Tempat 1' },
    topics: TFT_TOPIC_CATEGORIES[activityId].length ? [{ id: 't1', name: 'Apresiasi' }] : [],
  };
}

describe('report options', () => {
  it('keeps eight approved topics for the talk and the clean-up, none for the lunch', () => {
    expect(TFT_TOPIC_CATEGORIES['manager-lunch']).toEqual([]);
    expect(TFT_TOPIC_CATEGORIES['casual-talk']).toHaveLength(8);
    expect(TFT_TOPIC_CATEGORIES['jumat-bersih']).toHaveLength(8);
  });

  it('offers sample units at each activity’s level, all marked as samples', () => {
    expect(SAMPLE_UNITS['manager-lunch'].every((u) => u.level === 'Department')).toBe(true);
    expect(SAMPLE_UNITS['casual-talk'].every((u) => u.level === 'Section')).toBe(true);
    // Refinement V2: Jum’at Bersih is accounted per Department, not per Group.
    expect(SAMPLE_UNITS['jumat-bersih'].every((u) => u.level === 'Department')).toBe(true);
    expect(
      Object.values(SAMPLE_UNITS)
        .flat()
        .every((u) => /contoh/i.test(u.name)),
    ).toBe(true);
  });
});

describe('location catalog', () => {
  it('lists the four official areas', () => {
    expect(CATALOG.areas.map((area) => area.name)).toEqual([
      'Karawang 1 & 2',
      'Karawang 3',
      'Sunter 1',
      'Sunter 2',
    ]);
  });

  it('holds Master Data V1.0: 16 canteens and 20 base locations with unique ids', () => {
    expect(MASTER_CANTEENS).toHaveLength(16);
    expect(MASTER_LOCATIONS).toHaveLength(20);
    const ids = [...MASTER_CANTEENS, ...MASTER_LOCATIONS].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Common Area is a conditional option, not a base location.
    expect(MASTER_LOCATIONS.some((item) => item.name === 'Common Area')).toBe(false);
    // Every list is confirmed data; no temporary labels remain.
    for (const kind of ['kantin', 'lokasi'] as const)
      for (const area of CATALOG.areas)
        expect(CATALOG.lists[kind][area.id]!.source).toBe('official');
  });

  it('offers canteens for Manager Lunch and locations for the others, per area', () => {
    const names = (activityId: Parameters<typeof placeOptions>[1], areaId: string) => {
      const found = placeOptions(CATALOG, activityId, areaId, 'div-pcd');
      return found.status === 'ready' ? found.places.map((place) => place.name) : [];
    };
    expect(names('manager-lunch', 'krw12')).toHaveLength(10);
    expect(names('manager-lunch', 'krw3')).toEqual(['Staff']);
    expect(names('manager-lunch', 'str1')).toEqual(['Staff', 'CEVD', 'TR']);
    expect(names('manager-lunch', 'str2')).toEqual(['Casting', 'Stamping']);
    expect(names('casual-talk', 'krw12')).toEqual([
      'Press',
      'Welding 1',
      'Welding 2',
      'Toso 1',
      'Toso 2',
      'Assy 1',
      'Assy 2',
      'Logistic',
      'PAD Office',
      'PE Office',
    ]);
    // CMK is one location, not split.
    expect(names('casual-talk', 'krw3')).toEqual(['CMK', 'Logistic', 'PAD Office']);
    expect(names('casual-talk', 'str2')).toEqual(['Press', 'Casting', 'PAD Office', 'PE Office']);
    expect(placeOptions(CATALOG, 'manager-lunch', null, null)).toEqual({ status: 'missing' });
  });

  it('keeps plants apart in Karawang 1 & 2 and same-named canteens apart by id', () => {
    const lunch = placeOptions(CATALOG, 'manager-lunch', 'krw12', null);
    const groups = groupPlaces(lunch.status === 'ready' ? lunch.places : []);
    expect(groups.map((group) => [group.name, group.places.length])).toEqual([
      ['Karawang 1', 7],
      ['Karawang 2', 3],
    ]);
    // A single-plant area shows a flat list.
    const str1 = placeOptions(CATALOG, 'manager-lunch', 'str1', null);
    expect(groupPlaces(str1.status === 'ready' ? str1.places : [])).toHaveLength(1);
    const staff = MASTER_CANTEENS.filter((item) => item.name === 'Staff');
    expect(staff.map((item) => item.id)).toEqual([
      'canteen-krw1-staff',
      'canteen-krw3-staff',
      'canteen-str1-staff',
    ]);
    // Reports name a canteen as "Kantin <name>".
    expect(placeLabel({ id: 'canteen-krw1-staff', name: 'Staff', label: 'Kantin Staff' })).toBe(
      'Kantin Staff',
    );
    expect(placeLabel({ id: 'location-krw3-cmk', name: 'CMK' })).toBe('CMK');
  });

  it('handles an area without data', () => {
    const empty: TftLocationCatalog = { ...CATALOG, lists: { kantin: {}, lokasi: {} } };
    expect(placeOptions(empty, 'casual-talk', 'krw3', null).status).toBe('missing');
    expect(placeOptions(CATALOG, 'casual-talk', 'unknown', null).status).toBe('missing');
  });

  it('restricts Jum’at Bersih to PAD Office and Common Area for PAD units only', () => {
    for (const area of CATALOG.areas) {
      const pad = placeOptions(CATALOG, 'jumat-bersih', area.id, 'div-pad');
      expect(pad).toMatchObject({ status: 'ready', source: 'official', restrictedToPad: true });
      expect(pad.status === 'ready' && pad.places.map((place) => place.name)).toEqual([
        'PAD Office',
        'Common Area',
      ]);
      const other = placeOptions(CATALOG, 'jumat-bersih', area.id, 'div-lcd');
      expect(other).toMatchObject({ status: 'ready', restrictedToPad: false });
      const otherNames = other.status === 'ready' ? other.places.map((place) => place.name) : [];
      expect(otherNames).not.toContain('PAD Office');
      expect(otherNames).not.toContain('Common Area');
      expect(otherNames.length).toBeGreaterThan(0);
    }
    // The PAD rule is for Jum’at Bersih only; Casual Talk keeps the full list.
    const talk = placeOptions(CATALOG, 'casual-talk', 'str1', 'div-pad');
    expect(talk).toMatchObject({ restrictedToPad: false });
    expect(talk.status === 'ready' && talk.places.map((place) => place.name)).toEqual([
      'CMK',
      'Logistic',
      'PAD Office',
    ]);
  });

  it('labels a location with its area when known', () => {
    expect(locationLabel({ areaName: 'Karawang 3', locationName: 'Kantin 1' })).toBe(
      'Kantin 1, Karawang 3',
    );
    expect(locationLabel({ areaName: null, locationName: 'Kantin Staff' })).toBe('Kantin Staff');
  });
});

describe('shift', () => {
  it('suggests a shift by the midpoints between official shifts (INT-11)', () => {
    expect(SHIFT_SUGGESTION).toEqual({ siangFrom: '06:30', malamFrom: '18:30' });
    expect(OFFICIAL_SHIFT_HOURS).toEqual({
      siang: { from: '07:15', to: '16:00' },
      malam: { from: '21:00', to: '05:45' },
    });
    expect(suggestShift(new Date(2026, 10, 25, 6, 29))).toBe('malam');
    expect(suggestShift(new Date(2026, 10, 25, 6, 30))).toBe('siang');
    expect(suggestShift(new Date(2026, 10, 25, 18, 29))).toBe('siang');
    expect(suggestShift(new Date(2026, 10, 25, 18, 30))).toBe('malam');
    expect(suggestShift(new Date(2026, 10, 25, 2, 30))).toBe('malam');
  });

  it('dates an early-morning shift report on the night shift start day', () => {
    expect(emptyDraft('casual-talk', new Date(2026, 10, 25, 6, 29)).date).toBe('24/11/2026');
    expect(emptyDraft('casual-talk', new Date(2026, 10, 25, 6, 30)).date).toBe('25/11/2026');
    expect(emptyDraft('jumat-bersih', new Date(2026, 10, 25, 0, 0)).date).toBe('24/11/2026');
    expect(emptyDraft('manager-lunch', new Date(2026, 10, 25, 2, 0)).date).toBe('25/11/2026');
  });

  it('applies to the talk and the clean-up, not the lunch', () => {
    expect(needsShift('manager-lunch')).toBe(false);
    expect(emptyDraft('manager-lunch', NOW).shift).toBeNull();
    expect(emptyDraft('casual-talk', NOW).shift).toBe('siang');
    expect(emptyDraft('jumat-bersih', new Date(2026, 10, 25, 22, 0)).shift).toBe('malam');
  });
});

describe('authorization (minimum level, simulated)', () => {
  it('applies the minimum levels: Manager Up, Section Head Up, Manager Up', () => {
    expect(MINIMUM_REPORTING_LEVEL).toEqual({
      'manager-lunch': 'manager',
      'casual-talk': 'section-head',
      'jumat-bersih': 'manager',
    });
    for (const role of ['manager', 'division-head', 'director'] as const) {
      const permissions = simulatedPermissions(role);
      expect(permissions['manager-lunch']).toEqual({ allowed: true });
      expect(permissions['casual-talk']).toEqual({ allowed: true });
      expect(permissions['jumat-bersih']).toEqual({ allowed: true });
    }
    for (const role of ['section-head', 'group-leader', 'member'] as const) {
      const permissions = simulatedPermissions(role);
      expect(permissions['manager-lunch']).toEqual({ allowed: false, requiredLevel: 'Manager' });
      expect(permissions['jumat-bersih']).toEqual({ allowed: false, requiredLevel: 'Manager' });
    }
    // Casual 5 Minute Talk: Section Head and above.
    expect(simulatedPermissions('section-head')['casual-talk']).toEqual({ allowed: true });
    for (const role of ['group-leader', 'member'] as const)
      expect(simulatedPermissions(role)['casual-talk']).toEqual({
        allowed: false,
        requiredLevel: 'Section Head',
      });
    expect(simulatedPermissions('section-head').simulatedRole).toBe('Section Head');
  });

  it('compares levels in organizational order', () => {
    expect(TFT_LEVELS[0]).toBe('member');
    expect(meetsLevel('section-head', 'section-head')).toBe(true);
    expect(meetsLevel('manager', 'section-head')).toBe(true);
    expect(meetsLevel('group-leader', 'section-head')).toBe(false);
    expect(meetsLevel('member', null)).toBe(true);
    expect(isSimulatedRole('director')).toBe(true);
    expect(isSimulatedRole('admin')).toBe(false);
    expect(isSimulatedRole(null)).toBe(false);
  });
});

describe('date', () => {
  it('converts DD/MM/YYYY and rejects impossible dates', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(isoToDisplayDate('2026-02-03')).toBe('03/02/2026');
    expect(displayDateToIso('03/02/2026')).toBe('2026-02-03');
    expect(displayDateToIso('29/02/2028')).toBe('2028-02-29');
    expect(displayDateToIso('29/02/2026')).toBeNull();
    expect(displayDateToIso('31/04/2026')).toBeNull();
    expect(maskDate('25112026')).toBe('25/11/2026');
  });
});

describe('validateDetails', () => {
  it('accepts a complete Manager Lunch without shift or topics', () => {
    expect(validateDetails(complete('manager-lunch'), TODAY)).toEqual({});
    expect(submittedFields(complete('manager-lunch'))).toEqual({
      date: TODAY,
      shift: null,
      location: {
        areaId: 'krw3',
        areaName: 'Karawang 3',
        placeId: 'p1',
        placeName: 'Tempat 1',
      },
      topics: [],
    });
  });

  it('reports every missing required field', () => {
    const blank = { ...emptyDraft('casual-talk', NOW), date: '', shift: null };
    expect(Object.keys(validateDetails(blank, TODAY)).sort()).toEqual(
      ['area', 'date', 'place', 'shift', 'topics', 'unit'].sort(),
    );
    const lunch = validateDetails(emptyDraft('manager-lunch', NOW), TODAY);
    expect(lunch.place).toBe('Pilih kantin.');
    expect(lunch.shift).toBeUndefined();
    expect(validateDetails(emptyDraft('jumat-bersih', NOW), TODAY).place).toBe('Pilih lokasi.');
  });

  it('rejects an invalid or future date', () => {
    expect(
      validateDetails({ ...complete('manager-lunch'), date: '31/02/2026' }, TODAY).date,
    ).toMatch(/^Tanggal tidak valid/);
    expect(validateDetails({ ...complete('manager-lunch'), date: '26/11/2026' }, TODAY).date).toBe(
      'Tanggal tidak boleh di masa depan.',
    );
  });

  it('needs at least one topic for the talk, with no upper limit', () => {
    const draft = { ...complete('jumat-bersih'), topics: [] };
    expect(validateDetails(draft, TODAY).topics).toBe('Pilih minimal 1 kategori topik.');
    const many = Array.from({ length: 7 }, (_, i) => ({ id: null, name: `Topik ${i}` }));
    expect(validateDetails({ ...draft, topics: many }, TODAY)).toEqual({});
  });

  it('limits the summary to 300 characters', () => {
    const draft = { ...complete('manager-lunch'), summary: 'a'.repeat(301) };
    expect(validateDetails(draft, TODAY).summary).toBe('Ringkasan maksimal 300 karakter.');
  });
});

describe('topic catalog search', () => {
  const entries: TftCatalogEntry[] = [
    { id: 'a', name: 'Kerja Sama' },
    { id: 'b', name: 'Keselamatan' },
    { id: 'c', name: 'Kerja Bakti' },
  ];

  it('normalizes case and whitespace for comparison', () => {
    expect(normalizeName('  Budaya   Bertanya  ')).toBe('Budaya Bertanya');
    expect(nameKey(' KERJA  sama')).toBe('kerja sama');
    expect(findExact(entries, ' kerja   SAMA ')?.id).toBe('a');
    expect(catalogNameProblem('   ')).toBe('Nama tidak boleh kosong.');
    expect(catalogNameProblem('a'.repeat(51))).toBe('Maksimal 50 karakter.');
  });

  it('filters by substring and lists similar names before creating', () => {
    expect(searchCatalog(entries, 'kerja').matches.map((item) => item.id)).toEqual(['a', 'c']);
    const typo = searchCatalog(entries, 'Keselamatann');
    expect(typo.matches).toEqual([]);
    expect(typo.similar.map((item) => item.id)).toContain('b');
    expect(searchCatalog(entries, 'KESELAMATAN').exact?.id).toBe('b');
  });

  it('adds pending names without duplicating catalog entries', () => {
    const options = withPending(entries, [
      { id: null, name: 'keselamatan' },
      { id: null, name: 'Gotong Royong' },
    ]);
    expect(options.map((item) => item.name)).toEqual([
      'Kerja Sama',
      'Keselamatan',
      'Kerja Bakti',
      'Gotong Royong',
    ]);
  });

  it('ranks quick topics by own usage, then approved defaults, five at most', () => {
    const catalog: TftCatalogEntry[] = [
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ id: name, name, approved: true })),
      { id: 'X', name: 'X', approved: false },
    ];
    expect(rankQuickTopics(catalog, {}).map((item) => item.id)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(rankQuickTopics(catalog, { F: 1, X: 3, C: 1 }).map((item) => item.id)).toEqual([
      'X',
      'C',
      'F',
      'A',
      'B',
    ]);
  });
});

describe('mock service', () => {
  const input = (patch: Partial<TftReportInput> = {}): TftReportInput => ({
    activityId: 'casual-talk',
    unit: SAMPLE_UNITS['casual-talk'][0]!,
    date: TODAY,
    shift: 'siang',
    location: {
      areaId: 'krw3',
      areaName: 'Karawang 3',
      placeId: 'location-krw3-logistic',
      placeName: 'Logistic',
    },
    topics: [
      { id: null, name: 'Ide Baru' },
      { id: null, name: 'ide  baru' },
      { id: 'topic-casual-talk-1', name: 'Apresiasi' },
    ],
    summary: 'Ringkas',
    showSummaryInFeed: false,
    photos: [file('p.jpg', 'image/jpeg')],
    ...patch,
  });

  it('publishes new topics only with an accepted report, once', async () => {
    const service = createMockTftReportService({ delayMs: 0 });
    service.failNextSubmit();
    await expect(service.submit(input())).rejects.toThrow();
    expect(service.topics['casual-talk']).toHaveLength(8);
    await service.submit(input());
    await service.submit(input());
    expect(service.topics['casual-talk'].map((item) => item.name)).toEqual([
      ...TFT_TOPIC_CATEGORIES['casual-talk'],
      'Ide Baru',
    ]);
    expect(service.topics['jumat-bersih']).toHaveLength(8);
    const { usage, entries } = await service.listTopics('casual-talk');
    expect(usage[entries.find((item) => item.name === 'Ide Baru')!.id]).toBe(2);
  });

  it('refuses free-text or out-of-area places and the PAD rule bypass', async () => {
    const service = createMockTftReportService({ delayMs: 0 });
    await expect(
      service.submit(
        input({
          location: { areaId: 'krw3', areaName: 'Karawang 3', placeId: 'x', placeName: 'X' },
        }),
      ),
    ).rejects.toThrow('Location is not in the catalog');
    await expect(
      service.submit(
        input({
          activityId: 'jumat-bersih',
          unit: SAMPLE_UNITS['jumat-bersih'][0]!, // a PAD department
          topics: [],
        }),
      ),
    ).rejects.toThrow('Location is not in the catalog');
    // A place from another area is refused too.
    await expect(
      service.submit(
        input({
          location: {
            areaId: 'krw3',
            areaName: 'Karawang 3',
            placeId: 'location-str1-cmk',
            placeName: 'CMK',
          },
        }),
      ),
    ).rejects.toThrow('Location is not in the catalog');
    await expect(
      service.submit(
        input({
          activityId: 'jumat-bersih',
          unit: SAMPLE_UNITS['jumat-bersih'][0]!,
          topics: [],
          location: {
            areaId: 'krw3',
            areaName: 'Karawang 3',
            placeId: 'location-krw3-pad-office',
            placeName: 'PAD Office',
          },
        }),
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED' });
    await expect(
      service.submit(
        input({
          activityId: 'jumat-bersih',
          unit: SAMPLE_UNITS['jumat-bersih'][0]!,
          topics: [],
          location: {
            areaId: 'str2',
            areaName: 'Sunter 2',
            placeId: 'common-area',
            placeName: 'Common Area',
          },
        }),
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED' });
    // A non-PAD department cannot pick PAD Office or Common Area.
    for (const placeId of ['location-krw3-pad-office', 'common-area'])
      await expect(
        service.submit(
          input({
            activityId: 'jumat-bersih',
            unit: SAMPLE_UNITS['jumat-bersih'][1]!,
            topics: [],
            location: { areaId: 'krw3', areaName: 'Karawang 3', placeId, placeName: 'PAD Office' },
          }),
        ),
      ).rejects.toThrow('Location is not in the catalog');
  });

  it('refuses a unit that does not carry out the activity, and a wrong photo count', async () => {
    const service = createMockTftReportService({ delayMs: 0 });
    await expect(
      service.submit(input({ unit: SAMPLE_UNITS['manager-lunch'][0]! })),
    ).rejects.toThrow('Unit cannot report this activity');
    await expect(service.submit(input({ photos: [] }))).rejects.toThrow('Photo count');
    const four = Array.from({ length: 4 }, (_, i) => file(`p${i}.jpg`, 'image/jpeg'));
    await expect(service.submit(input({ photos: four }))).rejects.toThrow('Photo count');
    expect(service.reports).toHaveLength(0);
  });

  it('enforces permissions on submit, not only in the interface', async () => {
    const service = createMockTftReportService({ delayMs: 0, role: 'section-head' });
    expect((await service.getReportingPermissions())['manager-lunch'].allowed).toBe(false);
    await expect(
      service.submit(
        input({
          activityId: 'manager-lunch',
          unit: SAMPLE_UNITS['manager-lunch'][0]!,
          shift: null,
          topics: [],
          location: {
            areaId: 'krw3',
            areaName: 'Karawang 3',
            placeId: 'canteen-krw3-staff',
            placeName: 'Kantin Staff',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(TftReportForbiddenError);
    await expect(service.submit(input())).resolves.toMatchObject({ status: 'COMPLETED' });
    // A higher level may report a Manager-level activity.
    const director = createMockTftReportService({ delayMs: 0, role: 'director' });
    await expect(
      director.submit(
        input({
          activityId: 'jumat-bersih',
          unit: SAMPLE_UNITS['jumat-bersih'][1]!,
          topics: [],
        }),
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED' });
    // Below Section Head, Casual 5 Minute Talk is refused on submit as well.
    const leader = createMockTftReportService({ delayMs: 0, role: 'group-leader' });
    await expect(leader.submit(input())).rejects.toBeInstanceOf(TftReportForbiddenError);
    expect(leader.reports).toHaveLength(0);
  });

  it('feeds accepted reports with shift and area, hiding the summary unless allowed', async () => {
    const service = createMockTftReportService({ delayMs: 0 });
    expect(await service.listFeed()).toEqual([]);
    await service.submit(input());
    const [item] = await service.listFeed();
    expect(item).toMatchObject({
      shift: 'siang',
      areaName: 'Karawang 3',
      locationName: 'Logistic',
      summary: null,
      origin: 'simulated',
    });
    expect(item).not.toHaveProperty('startTime');
  });
});

describe('story selection', () => {
  const item = (id: string, submittedAt: string, date = '2026-11-01'): TftFeedItem => ({
    id,
    activityId: 'manager-lunch',
    unitName: 'Unit',
    date,
    shift: null,
    areaName: 'Karawang 3',
    locationName: 'Kantin 1',
    topics: [],
    summary: null,
    photos: [],
    reporter: null,
    submittedAt,
    origin: 'simulated',
  });

  it('prefers the latest report submitted today', () => {
    const today = new Date(2026, 10, 25, 15, 0);
    const picked = pickStory(
      [
        item('old', new Date(2026, 10, 20, 9).toISOString()),
        item('today-early', new Date(2026, 10, 25, 8).toISOString()),
        item('today-late', new Date(2026, 10, 25, 11).toISOString()),
      ],
      today,
    );
    expect(picked?.id).toBe('today-late');
  });

  it('falls back to the latest earlier report, or none', () => {
    const today = new Date(2026, 10, 25, 15, 0);
    const earlier = [
      item('a', new Date(2026, 10, 18, 9).toISOString(), '2026-11-18'),
      item('b', new Date(2026, 10, 21, 9).toISOString(), '2026-11-14'),
    ];
    expect(pickStory(earlier, today)?.date).toBe('2026-11-14');
    expect(pickStory([], today)).toBeNull();
  });
});

describe('drafts and photos', () => {
  it('is clean until something beyond the captured defaults is entered', () => {
    const blank = emptyDraft('casual-talk', NOW);
    expect(blank.showSummaryInFeed).toBe(false);
    expect(isDraftDirty(blank)).toBe(false);
    expect(isDraftDirty({ ...blank, summary: 'x' })).toBe(true);
    expect(isDraftDirty({ ...blank, shift: 'malam' })).toBe(true);
    expect(isDraftDirty({ ...blank, area: { id: 'sunter-1', name: 'Sunter 1' } })).toBe(true);
  });

  it('accepts JPG, PNG and WebP up to 10 MB and at most three photos', () => {
    const ok = acceptPhotos(0, [file('a.jpg', 'image/jpeg'), file('b.png', 'image/png')]);
    expect(ok.accepted).toHaveLength(2);
    expect(ok.problems).toEqual([]);
    const refused = acceptPhotos(2, [
      file('c.gif', 'image/gif'),
      file('d.webp', 'image/webp', 10 * 1024 * 1024 + 1),
      file('e.webp', 'image/webp'),
      file('f.webp', 'image/webp'),
    ]);
    expect(refused.accepted.map((f) => f.name)).toEqual(['e.webp']);
    expect(refused.problems).toEqual([
      'Foto harus berformat JPG, PNG, atau WebP.',
      'Ukuran foto maksimal 10 MB.',
      'Maksimal 3 foto.',
    ]);
  });

  it('requires between one and three photos', () => {
    expect(validatePhotos(0)).toBe('Tambahkan minimal 1 foto.');
    expect(validatePhotos(1)).toBeUndefined();
    expect(validatePhotos(3)).toBeUndefined();
    expect(validatePhotos(4)).toBe('Maksimal 3 foto.');
  });
});

describe('TFT routes', () => {
  it('recognises both form steps of a real activity only', () => {
    expect(formActivity('/time-for-team/lapor/casual-talk')).toBe('casual-talk');
    expect(formActivity('/time-for-team/lapor/casual-talk/dokumentasi')).toBe('casual-talk');
    expect(formActivity(TFT_PATHS.success)).toBeNull();
    expect(formActivity(TFT_PATHS.select)).toBeNull();
  });

  it('sends the back arrow to the right parent', () => {
    expect(backTarget(TFT_PATHS.home)).toBe('/');
    expect(backTarget(TFT_PATHS.select)).toBe(TFT_PATHS.home);
    expect(backTarget(TFT_PATHS.details('manager-lunch'))).toBe(TFT_PATHS.home);
    expect(backTarget(TFT_PATHS.details('manager-lunch'), 'select')).toBe(TFT_PATHS.select);
    expect(backTarget(TFT_PATHS.photos('manager-lunch'))).toBe(TFT_PATHS.details('manager-lunch'));
    expect(backTarget(TFT_PATHS.success)).toBe(TFT_PATHS.home);
  });

  it('names the desktop back link after its destination (Detail V0.2)', () => {
    expect(backLinkLabel('/')).toBe('Kembali ke CARE');
    expect(backLinkLabel(`${TFT_PATHS.activities}?kegiatan=jumat-bersih`)).toBe(
      'Kembali ke Aktivitas',
    );
    expect(backLinkLabel(TFT_PATHS.activity('r-1'))).toBe('Kembali ke Detail Aktivitas');
    expect(backLinkLabel(`${TFT_PATHS.monitoring}?periode=2026-11`)).toBe('Kembali ke Monitoring');
    expect(backLinkLabel(TFT_PATHS.leaderboard)).toBe('Kembali ke Leaderboard');
    expect(backLinkLabel(TFT_PATHS.home)).toBe('Kembali ke Beranda');
  });
});
