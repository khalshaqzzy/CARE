// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { createMockTftReportService } from '../report/tft-report-service';
import type { TftReportInput } from '../report/tft-report-types';
import { TFT_PATHS, backTarget, feedRoute, headerTitle } from '../tft-routes';
import { MONTHS, partsOf, periodOf } from '../monitoring/TftPeriodSelect';
import { formatMonth, isMonthKey, parseActivities } from './tft-feed';
import { sampleFeed } from './tft-sample-feed';

const NOW = new Date(2026, 10, 26, 9, 0);

function renderTft(
  entry: string | { pathname: string; state?: unknown } = TFT_PATHS.activities,
  service = createMockTftReportService({ delayMs: 0, seed: sampleFeed(NOW) }),
) {
  render(
    createElement(
      MemoryRouter,
      { initialEntries: [entry] },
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

const cards = async () =>
  within(await screen.findByRole('list', { name: /^Aktivitas / })).getAllByRole('article');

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
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Aktivitas helpers', () => {
  it('formats months, durations and filters', () => {
    expect(formatMonth('2026-10')).toBe('Oktober 2026');
    // Bulan + Tahun: "Semua" is the whole year; all twelve months are offered.
    expect(periodOf({ month: null, year: 2026 })).toEqual({ kind: 'year', year: 2026 });
    expect(periodOf({ month: 3, year: 2025 })).toEqual({ kind: 'month', month: '2025-03' });
    expect(partsOf({ kind: 'range', from: '2026-10-05', to: '2026-11-02' })).toEqual({
      month: 10,
      year: 2026,
    });
    expect(MONTHS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-01')).toBe(true);
    expect(parseActivities('jumat-bersih,nope,manager-lunch')).toEqual([
      'manager-lunch',
      'jumat-bersih',
    ]);
    expect(parseActivities(null)).toEqual([]);
  });

  it('routes the back arrow and header title for Aktivitas', () => {
    const detail = TFT_PATHS.activity('r-1');
    expect(feedRoute(detail)).toEqual({ id: 'r-1', gallery: false });
    expect(headerTitle(detail)).toBe('Detail Aktivitas');
    expect(headerTitle(TFT_PATHS.gallery('r-1'))).toBe('Dokumentasi');
    expect(headerTitle(TFT_PATHS.activities)).toBeNull();
    expect(backTarget(TFT_PATHS.activities)).toBe(TFT_PATHS.home);
    expect(backTarget(detail)).toBe(TFT_PATHS.activities);
    expect(backTarget(detail, 'home')).toBe(TFT_PATHS.home);
    expect(backTarget(TFT_PATHS.gallery('r-1'))).toBe(detail);
  });

  it('filters the mock feed by activity month and type', async () => {
    const service = createMockTftReportService({ delayMs: 0, seed: sampleFeed(NOW) });
    expect((await service.listFeed({ month: '2026-11' })).map((item) => item.id)).toEqual([
      'sample-manager-lunch',
      'sample-casual-talk',
      'sample-jumat-bersih',
    ]);
    expect(await service.listFeed({ month: '2026-10' })).toEqual([]);
    // A date range filters by activity date, both ends included.
    expect(
      (await service.listFeed({ from: '2026-11-24', to: '2026-11-25' })).map((item) => item.id),
    ).toEqual(['sample-manager-lunch', 'sample-casual-talk']);
    expect(await service.listFeed({ from: '2026-11-26', to: '2026-11-30' })).toEqual([]);
    expect(
      (await service.listFeed({ activities: ['casual-talk'] })).map((item) => item.id),
    ).toEqual(['sample-casual-talk']);
    expect(await service.getFeedItem('missing')).toBeNull();
  });
});

describe('Aktivitas feed', () => {
  it('lists this month’s reports newest first, honouring the summary choice', async () => {
    renderTft();
    const list = await cards();
    expect(list.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Contoh: Manager Lunch with Team, Plant GA & S-HE Dept',
      'Contoh: Casual 5 Minute Talk, Production Control Dept',
      'Contoh: Jum’at Bersih, Plant Operation Vehicle Dept',
    ]);
    expect(within(list[1]!).getByText(/keselamatan kerja di area produksi/)).toBeTruthy();
    // Jum'at Bersih was sent without "Tampilkan ringkasan".
    expect(list[2]!.querySelector('.tft-v2-feed-card__summary')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '11');
    expect(screen.getByRole('combobox', { name: 'Tahun' })).toHaveProperty('value', '2026');
  });

  it('shows an empty month', async () => {
    const user = userEvent.setup();
    renderTft();
    await cards();
    // Every month is offered, also after the current one; "Semua" stands out.
    const month = screen.getByRole('combobox', { name: 'Bulan' });
    expect(within(month).getAllByRole('option')).toHaveLength(13);
    expect(within(month).getByRole('option', { name: 'Semua' }).className).toBe(
      'tft-v2-period__all',
    );
    await user.selectOptions(month, 'Desember');
    expect(await screen.findByText('Belum ada aktivitas di Desember 2026.')).toBeTruthy();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Bulan' }), 'Oktober');
    expect(await screen.findByText('Belum ada aktivitas di Oktober 2026.')).toBeTruthy();
    // "Semua" shows the whole year; last year has nothing.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Bulan' }), 'Semua');
    await waitFor(async () => expect(await cards()).toHaveLength(3));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tahun' }), '2025');
    expect(await screen.findByText('Belum ada aktivitas di tahun 2025.')).toBeTruthy();
  });

  it('applies the period and date range from the filter and resets it to this month', async () => {
    const user = userEvent.setup();
    renderTft();
    await cards();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    let sheet = await screen.findByRole('dialog', { name: 'Filter Aktivitas' });
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'Bulan' }), 'Oktober');
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));
    expect(await screen.findByText('Belum ada aktivitas di Oktober 2026.')).toBeTruthy();

    // Rentang Tanggal, as on Monitoring: by activity date.
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    sheet = await screen.findByRole('dialog', { name: 'Filter Aktivitas' });
    await user.click(within(sheet).getByRole('button', { name: 'Rentang Tanggal' }));
    const start = within(sheet).getByRole('textbox', { name: 'Tanggal Mulai' });
    const end = within(sheet).getByRole('textbox', { name: 'Tanggal Akhir' });
    await user.clear(start);
    await user.type(start, '24112026');
    await user.clear(end);
    await user.type(end, '25112026');
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));
    await waitFor(async () => expect(await cards()).toHaveLength(2));
    expect(screen.getByText('24 Nov 2026 – 25 Nov 2026')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Bulan' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Filter Aktivitas' })).getByRole('button', {
        name: 'Reset',
      }),
    );
    await waitFor(async () => expect(await cards()).toHaveLength(3));
    expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '11');
  });

  it('filters by activity type, refuses an empty choice, and resets', async () => {
    const user = userEvent.setup();
    renderTft();
    await cards();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    let sheet = await screen.findByRole('dialog', { name: 'Filter Aktivitas' });
    await user.click(within(sheet).getByRole('checkbox', { name: 'Manager Lunch with Team' }));
    await user.click(within(sheet).getByRole('button', { name: 'Terapkan Filter' }));
    await waitFor(async () => expect(await cards()).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'Filter (2)' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Filter (2)' }));
    sheet = await screen.findByRole('dialog', { name: 'Filter Aktivitas' });
    await user.click(within(sheet).getByRole('checkbox', { name: 'Casual 5 Minute Talk' }));
    await user.click(within(sheet).getByRole('checkbox', { name: 'Jum’at Bersih' }));
    expect(within(sheet).getByText('Pilih minimal 1 jenis aktivitas.')).toBeTruthy();
    expect(
      (within(sheet).getByRole('button', { name: 'Terapkan Filter' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await user.click(within(sheet).getByRole('button', { name: 'Reset' }));
    await waitFor(async () => expect(await cards()).toHaveLength(3));
    expect(screen.getByRole('button', { name: 'Filter' })).toBeTruthy();
  });
});

describe('Aktivitas detail and gallery', () => {
  it('shows the detail, opens photos, and returns to the filtered feed', async () => {
    const user = userEvent.setup();
    renderTft(`${TFT_PATHS.activities}?kegiatan=jumat-bersih`);
    const [card] = await cards();
    await user.click(within(card!).getByRole('button', { name: /^Lihat detail Jum’at Bersih/ }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Detail Aktivitas' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Jum’at Bersih' })).toBeTruthy();
    expect(screen.getByText('23 November 2026')).toBeTruthy();
    // A demo report from before shifts and areas: nothing is invented for it.
    expect(screen.queryByText(/Shift/)).toBeNull();
    expect(screen.queryByText(/\d{2}:\d{2}–/)).toBeNull();
    expect(screen.getByText('Kantin Toyota Forest')).toBeTruthy();
    expect(screen.getByText('5R')).toBeTruthy();
    // No summary was shared, so there is no Deskripsi.
    expect(screen.queryByRole('heading', { name: 'Deskripsi' })).toBeNull();
    expect(screen.getByText('3 foto')).toBeTruthy();
    expect(screen.getByText('Pelapor contoh')).toBeTruthy();
    // Download, share and the "…" menu are not part of this slice.
    expect(screen.queryByRole('button', { name: /unduh|bagikan|lainnya/i })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Buka foto dokumentasi 2 dari 3' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Lihat Dokumentasi Lengkap' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dokumentasi' })).toBeTruthy();
    expect(screen.getByText('3 foto dokumentasi')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Buka foto dokumentasi/ })).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    await screen.findByRole('heading', { level: 1, name: 'Detail Aktivitas' });
    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    expect(await cards()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Filter (1)' })).toBeTruthy();
  });

  it('shows Deskripsi when the reporter shared the summary', async () => {
    renderTft(TFT_PATHS.activity('sample-casual-talk'));
    expect(await screen.findByRole('heading', { name: 'Deskripsi' })).toBeTruthy();
    expect(screen.queryByText(/menit|jam\)/)).toBeNull();
  });

  it('explains an unknown report', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.activity('simulated-report-99'));
    expect(await screen.findByRole('heading', { name: 'Aktivitas tidak ditemukan' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Kembali ke Aktivitas' }));
    expect(await cards()).toHaveLength(3);
  });

  it('opens the month of a just-sent report and marks it', async () => {
    const service = createMockTftReportService({
      delayMs: 0,
      seed: sampleFeed(NOW),
      reporter: () => ({ name: 'Budi Santoso', unitName: 'Production Control Dept' }),
    });
    const input: TftReportInput = {
      activityId: 'casual-talk',
      unit: {
        id: 'sample-section-1',
        name: 'Section contoh A',
        level: 'Section',
        divisionId: 'div-pad',
      },
      date: '2026-10-28',
      shift: 'malam',
      location: {
        areaId: 'krw12',
        areaName: 'Karawang 1 & 2',
        placeId: 'location-krw12-press',
        placeName: 'Press',
      },
      topics: [{ id: 'topic-casual-talk-4', name: 'Keselamatan' }],
      summary: 'Ringkas',
      showSummaryInFeed: true,
      photos: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })],
    };
    const receipt = await service.submit(input);
    renderTft({ pathname: TFT_PATHS.activities, state: { highlight: receipt.id } }, service);
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bulan' })).toHaveProperty('value', '10'),
    );
    // Wait for the October list itself, not the November one still on screen.
    await waitFor(async () =>
      expect((await cards())[0]!.getAttribute('aria-label')).toBe(
        'Simulasi: Casual 5 Minute Talk, Section contoh A',
      ),
    );
    const [card] = await cards();
    expect(within(card!).getByText('Baru saja dikirim')).toBeTruthy();

    const user = userEvent.setup();
    await user.click(within(card!).getByRole('button', { name: /^Lihat detail/ }));
    expect(await screen.findByText('Budi Santoso')).toBeTruthy();
    expect(screen.getByText('Production Control Dept')).toBeTruthy();
  });
});
