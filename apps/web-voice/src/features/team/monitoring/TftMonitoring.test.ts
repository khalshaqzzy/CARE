// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { createMockTftReportService } from '../report/tft-report-service';
import { TFT_PATHS } from '../tft-routes';
import {
  completion,
  monitoringResult,
  previousMonth,
  rateOf,
  scheduledDates,
  trendResult,
  weekStart,
  type DoneCheck,
} from './tft-completion';
import {
  formatPeriod,
  formatRate,
  parsePeriod,
  periodParam,
  rateChange,
} from './tft-monitoring-params';
import type { TftOrgUnit } from './tft-monitoring-types';
import { sampleOrganization } from './tft-sample-org';

const NOW = new Date(2026, 10, 26, 9, 0); // Thursday 26 November 2026
const TODAY = '2026-11-26';

const tree: TftOrgUnit[] = [
  { id: 'd1', name: 'Div 1', level: 'Divisi', parentId: null },
  { id: 'dep1', name: 'Dept 1', level: 'Department', parentId: 'd1' },
  { id: 's1', name: 'Section 1', level: 'Section', parentId: 'dep1' },
  { id: 'd2', name: 'Div 2', level: 'Divisi', parentId: null },
  { id: 'dep2', name: 'Dept 2', level: 'Department', parentId: 'd2' },
];

describe('completion rules', () => {
  it('lists every scheduled weekday of a period', () => {
    expect(weekStart('2026-11-26')).toBe('2026-11-23');
    expect(weekStart('2026-11-23')).toBe('2026-11-23');
    expect(weekStart('2026-11-29')).toBe('2026-11-23');
    const nov = { kind: 'month', month: '2026-11' } as const;
    expect(scheduledDates('manager-lunch', nov)).toEqual([
      '2026-11-04',
      '2026-11-11',
      '2026-11-18',
      '2026-11-25',
    ]);
    expect(scheduledDates('jumat-bersih', nov)).toEqual([
      '2026-11-06',
      '2026-11-13',
      '2026-11-20',
      '2026-11-27',
    ]);
    expect(scheduledDates('casual-talk', { kind: 'month', month: '2026-12' })).toHaveLength(5);
    expect(previousMonth('2026-01')).toBe('2025-12');
  });

  it('assigns weekly obligations to a date range by their scheduled date, inclusive', () => {
    const range = { kind: 'range', from: '2026-11-04', to: '2026-11-13' } as const;
    expect(scheduledDates('manager-lunch', range)).toEqual(['2026-11-04', '2026-11-11']);
    expect(scheduledDates('casual-talk', range)).toEqual(['2026-11-05', '2026-11-12']);
    expect(scheduledDates('jumat-bersih', range)).toEqual(['2026-11-06', '2026-11-13']);
    // A one-day range holds only that day's activity.
    const day = { kind: 'range', from: '2026-11-06', to: '2026-11-06' } as const;
    expect(scheduledDates('jumat-bersih', day)).toEqual(['2026-11-06']);
    expect(scheduledDates('manager-lunch', day)).toEqual([]);
  });

  it('rates completed ÷ applicable, keeping due-today and future obligations out', () => {
    // Thursday 26 November: Casual Talk is due today, Friday's Jum'at Bersih is not yet due.
    // Jum’at Bersih is owed per Department (Refinement V2), like Manager Lunch.
    const done = new Set([
      'dep1|2026-11-04',
      'dep1|2026-11-11',
      'dep1|2026-11-06',
      's1|2026-11-05',
    ]);
    const isDone: DoneCheck = (unit, _activity, date) => done.has(`${unit}|${date}`);
    const inputs = {
      units: tree,
      period: { kind: 'month', month: '2026-11' } as const,
      today: TODAY,
      activities: ['manager-lunch', 'casual-talk', 'jumat-bersih'] as const,
      isDone,
    };
    const tmmin = completion(inputs, null);
    expect(
      tmmin.activities.map(
        ({ done, overdue, dueToday, upcoming, applicable }) =>
          `${done}/${applicable} (late ${overdue}, today ${dueToday}, later ${upcoming})`,
      ),
    ).toEqual([
      '2/8 (late 6, today 0, later 0)',
      '1/3 (late 2, today 1, later 0)',
      '1/6 (late 5, today 0, later 2)',
    ]);
    // Overall = all completed ÷ all applicable (4/17), not the average of 1/4, 1/3, 1/6.
    expect(tmmin.totals).toEqual({ done: 4, overdue: 13, dueToday: 1, upcoming: 2 });
    expect(tmmin.rate).toBeCloseTo(4 / 17);
    expect(rateOf({ done: 0, overdue: 0, dueToday: 3, upcoming: 9 })).toBeNull();

    const result = monitoringResult(inputs, null);
    expect(result.children.map(({ unit, rate }) => [unit.id, rate])).toEqual([
      ['d1', 4 / 10],
      ['d2', 0],
    ]);
    // Dept 2 has no sections: Manager Lunch and Jum’at Bersih apply, Casual Talk does not.
    expect(completion(inputs, 'd2').activities.map((item) => item.rate)).toEqual([0, null, 0]);
    expect(monitoringResult(inputs, 'dep1').children.map(({ unit }) => unit.id)).toEqual(['s1']);
    // Section is the lowest level: nothing below it to rank.
    expect(monitoringResult(inputs, 's1').children).toEqual([]);
  });

  it('counts one completion per Department and week, and an early report for a future day', () => {
    const reports = [
      { unit: 'dep1', date: '2026-11-23' }, // Monday, before Friday's schedule
      { unit: 'dep1', date: '2026-11-24' }, // a second report the same week
    ];
    const isDone: DoneCheck = (unit, _activity, date) =>
      reports.some((report) => report.unit === unit && weekStart(report.date) === weekStart(date));
    const week = completion(
      {
        units: tree,
        period: { kind: 'month', month: '2026-11' },
        today: TODAY,
        activities: ['jumat-bersih'],
        isDone,
      },
      'dep1',
    );
    expect(week.activities[0]).toMatchObject({ done: 1, overdue: 3, upcoming: 0, applicable: 4 });
  });

  it('builds a trend up to the current month', () => {
    const trend = trendResult(
      { units: tree, today: TODAY, activities: ['manager-lunch'], isDone: () => true },
      null,
      2026,
    );
    expect(trend.months).toHaveLength(11);
    expect(trend.months[0]).toEqual({
      month: '2026-01',
      rate: 1,
      activities: { 'manager-lunch': 1 },
    });
  });

  it('formats periods and rates', () => {
    expect(parsePeriod(null, { now: NOW })).toEqual({ kind: 'month', month: '2026-11' });
    expect(parsePeriod('2025', { now: NOW })).toEqual({ kind: 'year', year: 2025 });
    expect(periodParam({ kind: 'month', month: '2026-11' }, NOW)).toBeNull();
    // Ranges only where allowed (Monitoring), and never reversed.
    const range = '2026-11-04..2026-11-13';
    expect(parsePeriod(range, { now: NOW, allowRange: true })).toEqual({
      kind: 'range',
      from: '2026-11-04',
      to: '2026-11-13',
    });
    expect(parsePeriod(range, { now: NOW })).toEqual({ kind: 'month', month: '2026-11' });
    expect(parsePeriod('2026-11-13..2026-11-04', { now: NOW, allowRange: true }).kind).toBe(
      'month',
    );
    expect(periodParam({ kind: 'range', from: '2026-11-04', to: '2026-11-13' })).toBe(range);
    expect(formatPeriod({ kind: 'range', from: '2026-11-04', to: '2026-11-13' })).toBe(
      '4 Nov 2026 – 13 Nov 2026',
    );
    expect(formatRate(0.91666)).toBe('91,7%');
    expect(formatRate(1)).toBe('100%');
    expect(formatRate(null)).toBe('–');
    expect(rateChange(0.9, 0.82)).toBe(8);
    expect(rateChange(0.9, null)).toBeNull();
  });

  it('places the report form’s sample units in the sample organization', () => {
    const units = sampleOrganization();
    for (const id of ['sample-dept-1', 'sample-dept-2', 'sample-section-1', 'sample-section-2'])
      expect(units.some((unit) => unit.id === id)).toBe(true);
    expect(units.filter((unit) => unit.level === 'Divisi')).toHaveLength(5);
    // No TFT activity is owed below Section.
    expect(new Set(units.map((unit) => unit.level))).toEqual(
      new Set(['Divisi', 'Department', 'Section']),
    );
  });
});

function renderTft(path: string, service = createMockTftReportService({ delayMs: 0 })) {
  render(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/', element: createElement('p', null, 'CARE Home') }),
        createElement(Route, {
          path: '/time-for-team/*',
          element: createElement(TftApp, { service }),
        }),
      ),
    ),
  );
  return service;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Monitoring pages', () => {
  it('opens from the nav and drills down Divisi → Departemen → Section, back up', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.home);
    await user.click(screen.getByRole('button', { name: 'Monitoring' }));
    expect(await screen.findByRole('heading', { name: 'Completion Rate' })).toBeTruthy();
    expect(screen.getByText('TMMIN')).toBeTruthy();
    expect(screen.getByText('Data contoh')).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Navigasi Time for Team' });
    expect(
      within(nav).getByRole('button', { name: 'Monitoring' }).getAttribute('aria-current'),
    ).toBe('page');
    const tiles = within(screen.getByRole('list', { name: /Completion per aktivitas/ }))
      .getAllByRole('listitem')
      .map((tile) => tile.textContent);
    expect(tiles).toHaveLength(3);
    expect(tiles[0]).toMatch(/Manager Lunch with Team.*\d+ \/ 40$/);

    const ranking = screen.getByRole('heading', { name: 'Performa per Divisi (5)' });
    expect(ranking).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Plant Administration Div \(PAD\)/ }));
    expect(
      await screen.findByRole('heading', {
        name: 'Partisipasi Departemen di bawah Plant Administration Div (PAD) (2)',
      }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Plant GA & S-HE Dept \(contoh\)/ }));
    await user.click(await screen.findByRole('button', { name: /Section contoh A/ }));
    // Section is the last level: its page has no ranking below it.
    expect(await screen.findByText('Section contoh A')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Partisipasi/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    expect(
      await screen.findByRole('heading', { name: /Partisipasi Section di bawah Plant GA/ }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    await user.click(await screen.findByRole('button', { name: 'Kembali' }));
    expect(await screen.findByRole('heading', { name: 'Performa per Divisi (5)' })).toBeTruthy();
  });

  it('counts simulated reports toward their Department once per week', async () => {
    const service = createMockTftReportService({ delayMs: 0 });
    const before = await service.getMonitoring({
      period: { kind: 'month', month: '2026-11' },
      unitId: 'sample-dept-1',
      activities: ['manager-lunch'],
    });
    const report = (activityId: 'manager-lunch' | 'jumat-bersih', date: string) =>
      service.submit({
        activityId,
        unit: {
          id: 'sample-dept-1',
          name: 'Plant GA & S-HE Dept (contoh)',
          level: 'Department',
          divisionId: 'div-pad',
        },
        date,
        shift: activityId === 'jumat-bersih' ? 'siang' : null,
        location:
          activityId === 'jumat-bersih'
            ? {
                areaId: 'krw3',
                areaName: 'Karawang 3',
                placeId: 'location-krw3-pad-office',
                placeName: 'PAD Office',
              }
            : {
                areaId: 'krw3',
                areaName: 'Karawang 3',
                placeId: 'canteen-krw3-staff',
                placeName: 'Kantin Staff',
              },
        topics:
          activityId === 'jumat-bersih' ? [{ id: 'topic-jumat-bersih-1', name: 'Kebersihan' }] : [],
        summary: '',
        showSummaryInFeed: false,
        photos: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })],
      });
    // Two reports in the same week count as one completion.
    await report('manager-lunch', '2026-11-26');
    await report('manager-lunch', '2026-11-24');
    const after = await service.getMonitoring({
      period: { kind: 'month', month: '2026-11' },
      unitId: 'sample-dept-1',
      activities: ['manager-lunch'],
    });
    // Wednesday 25 November is in the same week as the report.
    expect(after.activities[0]!.done).toBe(
      before.activities[0]!.done +
        (before.activities[0]!.done === before.activities[0]!.applicable ? 0 : 1),
    );
    expect(after.activities[0]!.applicable).toBe(4);

    // Jum’at Bersih: Friday 27 November is not yet due; an early report completes it.
    const jumat = { period: { kind: 'month', month: '2026-11' }, unitId: 'sample-dept-1' } as const;
    const jumatBefore = await service.getMonitoring({ ...jumat, activities: ['jumat-bersih'] });
    expect(jumatBefore.activities[0]).toMatchObject({ applicable: 3, upcoming: 1 });
    await report('jumat-bersih', '2026-11-26');
    await report('jumat-bersih', '2026-11-26');
    const jumatAfter = await service.getMonitoring({ ...jumat, activities: ['jumat-bersih'] });
    expect(jumatAfter.activities[0]).toMatchObject({
      done: jumatBefore.activities[0]!.done + 1,
      applicable: 4,
      upcoming: 0,
    });
  });

  it('filters by year and activity, then opens the trend and returns', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.monitoring);
    await screen.findByRole('heading', { name: 'Completion Rate' });
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filter Monitoring' });
    // Bulan "Semua" + Tahun 2026 is the whole year.
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Bulan' }), 'Semua');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Divisi' }), 'div-pcd');
    await user.click(within(sheet).getByRole('checkbox', { name: 'Jum’at Bersih' }));
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));

    expect(await screen.findByText('Production Control Div')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', ''),
    );
    expect(screen.getByRole('combobox', { name: 'Tahun' })).toHaveProperty('value', '2026');
    expect(screen.getByRole('button', { name: 'Filter (2)' })).toBeTruthy();
    expect(
      within(screen.getByRole('list', { name: /Completion per aktivitas/ })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Lihat tren completion rate' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tren Completion Rate' }),
    ).toBeTruthy();
    const table = await screen.findByRole('table');
    // Header: Bulan, two activities, Total; 11 months, newest first.
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(11);
    expect(within(rows[0]!).getByRole('rowheader').textContent).toBe('November');
    expect(screen.getByText('Production Control Div')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    expect(await screen.findByRole('heading', { name: 'Completion Rate' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '');
  });

  it('validates, applies and cancels a custom date range, then resets', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.monitoring);
    await screen.findByRole('heading', { name: 'Completion Rate' });
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    let sheet = await screen.findByRole('dialog', { name: 'Filter Monitoring' });
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Bulan' }), 'Oktober');
    await user.click(within(sheet).getByRole('button', { name: 'Rentang Tanggal' }));
    // The month and year step aside while a range is set.
    expect(within(sheet).getByRole('combobox', { name: 'Bulan' })).toHaveProperty('disabled', true);
    expect(within(sheet).getByRole('combobox', { name: 'Tahun' })).toHaveProperty('disabled', true);
    const from = within(sheet).getByRole('textbox', { name: 'Tanggal Mulai' });
    const to = within(sheet).getByRole('textbox', { name: 'Tanggal Akhir' });
    expect(from).toHaveProperty('value', '01/10/2026');
    expect(to).toHaveProperty('value', '31/10/2026');

    await user.clear(from);
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));
    expect(within(sheet).getByText('Isi tanggal mulai.')).toBeTruthy();
    await user.type(from, '13112026');
    await user.clear(to);
    await user.type(to, '04112026');
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));
    expect(
      within(sheet).getByText('Tanggal mulai tidak boleh setelah tanggal akhir.'),
    ).toBeTruthy();

    // Cancelling returns to the month and year chosen before.
    await user.click(within(sheet).getByRole('button', { name: 'Batalkan Rentang Tanggal' }));
    expect(within(sheet).queryByRole('textbox', { name: 'Tanggal Mulai' })).toBeNull();
    const month = within(sheet).getByRole('combobox', { name: 'Bulan' });
    expect(month).toHaveProperty('value', '10');
    expect(month).toHaveProperty('disabled', false);

    await user.click(within(sheet).getByRole('button', { name: 'Rentang Tanggal' }));
    const start = within(sheet).getByRole('textbox', { name: 'Tanggal Mulai' });
    const end = within(sheet).getByRole('textbox', { name: 'Tanggal Akhir' });
    await user.clear(start);
    await user.type(start, '04112026');
    await user.clear(end);
    await user.type(end, '13112026');
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));

    // Wednesdays 4 and 11 November, inclusive, for 10 Departments.
    expect(await screen.findByText('4 Nov 2026 – 13 Nov 2026')).toBeTruthy();
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: /Completion per aktivitas/ })).getAllByRole(
          'listitem',
        )[0]!.textContent,
      ).toMatch(/\d+ \/ 20$/),
    );
    expect(screen.queryByRole('combobox', { name: 'Bulan' })).toBeNull();
    // The range carries into drill-down.
    await user.click(screen.getByRole('button', { name: /Plant Administration Div \(PAD\)/ }));
    expect(
      await screen.findByRole('heading', { name: /Partisipasi Departemen di bawah Plant/ }),
    ).toBeTruthy();
    expect(screen.getByText('4 Nov 2026 – 13 Nov 2026')).toBeTruthy();

    // Reset: current month and year, all of TMMIN, every activity, no range.
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    sheet = await screen.findByRole('dialog', { name: 'Filter Monitoring' });
    expect(within(sheet).getByRole('textbox', { name: 'Tanggal Mulai' })).toHaveProperty(
      'value',
      '04/11/2026',
    );
    await user.click(within(sheet).getByRole('button', { name: 'Reset' }));
    expect(await screen.findByRole('heading', { name: 'Performa per Divisi (5)' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '11');
    expect(screen.getByRole('combobox', { name: 'Tahun' })).toHaveProperty('value', '2026');
    expect(screen.getByRole('button', { name: 'Filter' })).toBeTruthy();
  });

  it('explains an unknown unit', async () => {
    renderTft(TFT_PATHS.monitoringUnit('nope'));
    expect(await screen.findByRole('heading', { name: 'Unit tidak ditemukan' })).toBeTruthy();
  });
});
