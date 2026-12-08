// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { completion, leaderboardResult, type DoneCheck } from '../monitoring/tft-completion';
import type { TftOrgUnit } from '../monitoring/tft-monitoring-types';
import { createMockTftReportService } from '../report/tft-report-service';
import { TFT_PATHS } from '../tft-routes';

const NOW = new Date(2026, 10, 26, 9, 0);
const TODAY = '2026-11-26';

const tree: TftOrgUnit[] = [
  { id: 'd1', name: 'Div 1', level: 'Divisi', parentId: null },
  { id: 'a', name: 'Alpha Dept', level: 'Department', parentId: 'd1' },
  { id: 'b', name: 'Beta Dept', level: 'Department', parentId: 'd1' },
  { id: 'c', name: 'Charlie Dept', level: 'Department', parentId: 'd1' },
  { id: 'd2', name: 'Div 2', level: 'Divisi', parentId: null },
  { id: 'e', name: 'Echo Dept', level: 'Department', parentId: 'd2' },
];

describe('leaderboard ranking', () => {
  // Manager Lunch in November 2026: 4, 11, 18, 25 (all past on the 26th).
  const done: Record<string, string[]> = {
    a: ['2026-11-04', '2026-11-11', '2026-11-18', '2026-11-25'],
    b: ['2026-11-04', '2026-11-11', '2026-11-18', '2026-11-25'],
    c: ['2026-11-04', '2026-11-11'],
    e: ['2026-11-04'],
  };
  const isDone: DoneCheck = (unit, _activity, date) => (done[unit] ?? []).includes(date);
  const inputs = {
    units: tree,
    period: { kind: 'month', month: '2026-11' } as const,
    today: TODAY,
    activities: ['manager-lunch'] as const,
    isDone,
  };

  it('ranks by the same rate Monitoring shows, sharing ranks on ties', () => {
    const board = leaderboardResult(inputs, 'Department');
    expect(board.entries.map(({ unit, rank, rate }) => [unit.id, rank, rate])).toEqual([
      ['a', 1, 1],
      ['b', 1, 1],
      ['c', 3, 0.5],
      ['e', 4, 0.25],
    ]);
    for (const entry of board.entries)
      expect(entry.rate).toBe(completion(inputs, entry.unit.id).rate);
  });

  it('ranks Divisions by default, over their whole subtree', () => {
    const board = leaderboardResult(inputs);
    expect(board.level).toBe('Divisi');
    // Div 1: 4 + 4 + 2 of 12; Div 2: 1 of 4.
    expect(
      board.entries.map(({ unit, rank, done, applicable }) => [unit.id, rank, done, applicable]),
    ).toEqual([
      ['d1', 1, 10, 12],
      ['d2', 2, 1, 4],
    ]);
    for (const entry of board.entries)
      expect(entry.rate).toBe(completion(inputs, entry.unit.id).rate);
  });

  it('leaves out units with nothing applicable', () => {
    const december = leaderboardResult({ ...inputs, period: { kind: 'month', month: '2026-12' } });
    expect(december.entries).toEqual([]);
    expect(december.unranked).toBe(2);
  });
});

function renderTft(path: string) {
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
          element: createElement(TftApp, { service: createMockTftReportService({ delayMs: 0 }) }),
        }),
      ),
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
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

describe('Leaderboard page', () => {
  it('opens from the nav on Division rankings with a podium and the rest', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.home);
    await user.click(screen.getByRole('button', { name: 'Leaderboard' }));
    const podium = await screen.findByRole('list', { name: 'Tiga teratas' });
    // No level tabs any more: Divisions only.
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    // Refinement V3: no "Peringkat Divisi" heading; the page is named Leaderboard.
    expect(screen.queryByText('Peringkat Divisi')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Leaderboard' })).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Navigasi Time for Team' });
    expect(
      within(nav).getByRole('button', { name: 'Leaderboard' }).getAttribute('aria-current'),
    ).toBe('page');

    const cards = within(podium).getAllByRole('button');
    expect(cards).toHaveLength(3);
    expect(cards[0]!.getAttribute('aria-label')).toMatch(/^Peringkat 1: .* Div/);
    const rest = screen.getByRole('list', { name: 'Peringkat berikutnya' });
    // 5 sample divisions: 3 on the podium, 2 below.
    expect(within(rest).getAllByRole('button')).toHaveLength(2);
  });

  it('filters by month, year and activity only, and opens a Division in Monitoring', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.leaderboard);
    await screen.findByRole('list', { name: 'Tiga teratas' });
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filter Leaderboard' });
    // No organization filter and no date range here.
    expect(within(sheet).queryByRole('combobox', { name: 'Divisi' })).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'Rentang Tanggal' })).toBeNull();
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Bulan' }), 'Oktober');
    await user.click(within(sheet).getByRole('checkbox', { name: 'Casual 5 Minute Talk' }));
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '10'),
    );
    expect(screen.getByRole('button', { name: 'Filter (2)' })).toBeTruthy();

    const podium = await screen.findByRole('list', { name: 'Tiga teratas' });
    const first = within(podium).getAllByRole('button')[0]!;
    const name = /^Peringkat 1: (.*?), /.exec(first.getAttribute('aria-label') ?? '')![1]!;
    await user.click(first);
    expect(await screen.findByRole('heading', { name: 'Completion Rate' })).toBeTruthy();
    expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByText(/Partisipasi Departemen di bawah/)).toBeTruthy();
    // Monitoring opens with the same period and activities.
    expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '10');
    expect(
      within(screen.getByRole('list', { name: /Completion per aktivitas/ })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(2);
  });

  it('ranks a whole year with "Semua" and resets to the current month', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.leaderboard);
    await screen.findByRole('list', { name: 'Tiga teratas' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Bulan' }), 'Semua');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', ''),
    );
    expect(await screen.findByRole('list', { name: 'Tiga teratas' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filter Leaderboard' });
    await user.click(within(sheet).getByRole('button', { name: 'Reset' }));
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '11'),
    );
    expect(screen.getByRole('combobox', { name: 'Tahun' })).toHaveProperty('value', '2026');
  });
});
