// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { createMockTftReportService } from '../report/tft-report-service';
import { TFT_ACTIVITIES } from './tft-activities';
import { TFT_NAV_ITEMS } from './tft-intents';
import { sampleFeed } from '../aktivitas/tft-sample-feed';

const NOW = new Date(2026, 10, 26, 9, 0);
const SAMPLES = sampleFeed(NOW);

function renderHome(service = createMockTftReportService({ delayMs: 0, seed: SAMPLES })) {
  return render(
    createElement(
      MemoryRouter,
      { initialEntries: ['/time-for-team'] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/', element: createElement('p', null, 'CARE Home') }),
        createElement(Route, {
          path: '/notifications',
          element: createElement('p', null, 'Pusat notifikasi'),
        }),
        createElement(Route, {
          path: '/time-for-team/*',
          element: createElement(TftApp, { service }),
        }),
      ),
    ),
  );
}

beforeEach(() => {
  // The samples are dated in NOW's month; Aktivitas opens on the current month.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  // Radix controls measure themselves; jsdom has no ResizeObserver.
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

describe('TFT activities and intents', () => {
  it('lists the three weekly activities in the locked order', () => {
    expect(TFT_ACTIVITIES.map(({ label, day, level, tone }) => [label, day, level, tone])).toEqual([
      ['Manager Lunch with Team', 'Rabu', 'Department', 'orange'],
      ['Casual 5 Minute Talk', 'Kamis', 'Section', 'blue'],
      ['Jum’at Bersih', 'Jum’at', 'Department', 'purple'],
    ]);
  });

  it('orders the TFT navigation Beranda | Aktivitas | + | Monitoring | Leaderboard', () => {
    expect(TFT_NAV_ITEMS.map((item) => item.label)).toEqual([
      'Beranda',
      'Aktivitas',
      'Laporkan kegiatan',
      'Monitoring',
      'Leaderboard',
    ]);
    expect(TFT_NAV_ITEMS.filter((item) => item.iconOnly).map((item) => item.id)).toEqual([
      'report',
    ]);
  });
});

describe('TftHomePage', () => {
  it('renders the locked V2 structure', () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: 'Time for Team' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Pilih Kegiatan' })).toBeTruthy();
    expect(screen.getByText('Sampaikan kegiatan tim kamu.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Cerita dari TMMIN' })).toBeTruthy();
    // The official banner carries the CARE label in its artwork.
    const hero = screen.getByRole('region', { name: 'CARE Time for Team' });
    expect(hero.querySelector('img')?.getAttribute('src')).toMatch(/TFT_Hero_Banner/);
    const cards = within(screen.getByRole('list')).getAllByRole('button');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Manager Lunch with Team, setiap Rabu, Department',
      'Casual 5 Minute Talk, setiap Kamis, Section',
      'Jum’at Bersih, setiap Jum’at, Department',
    ]);
  });

  it('uses its own five-item navigation, not the CARE bottom navigation', () => {
    const { container } = renderHome();
    expect(container.querySelector('.care-bottom-nav')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Navigasi Time for Team' });
    const items = within(nav).getAllByRole('button');
    expect(items.map((item) => item.textContent || item.getAttribute('aria-label'))).toEqual([
      'Beranda',
      'Aktivitas',
      'Laporkan kegiatan',
      'Monitoring',
      'Leaderboard',
    ]);
    expect(items[0]!.getAttribute('aria-current')).toBe('page');
    const plus = within(nav).getByRole('button', { name: 'Laporkan kegiatan' });
    expect(plus.textContent).toBe('');
    expect(items.filter((item) => item.hasAttribute('aria-current'))).toHaveLength(1);
  });

  it('marks the sample story as an example, with its actual activity date', async () => {
    renderHome();
    const story = await screen.findByRole('article', { name: 'Contoh: Manager Lunch with Team' });
    expect(within(story).getByText('Contoh')).toBeTruthy();
    expect(within(story).getByText(/25 Nov 2026/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /suka|komentar|like/i })).toBeNull();
  });

  it('shows an empty state when nothing has been reported', async () => {
    renderHome(createMockTftReportService({ delayMs: 0 }));
    expect(await screen.findByText('Belum ada kegiatan yang dilaporkan.')).toBeTruthy();
    expect(screen.queryByRole('article')).toBeNull();
  });

  it('previews the latest simulated report from the shared feed', async () => {
    const service = createMockTftReportService({ delayMs: 0, seed: SAMPLES });
    await service.submit({
      activityId: 'jumat-bersih',
      unit: {
        id: 'sample-dept-2',
        name: 'Production Control Dept (contoh)',
        level: 'Department',
        divisionId: 'div-pcd',
      },
      date: '2026-11-20',
      shift: 'siang',
      location: {
        areaId: 'str1',
        areaName: 'Sunter 1',
        placeId: 'location-str1-logistic',
        placeName: 'Logistic',
      },
      topics: [{ id: null, name: 'Kebersihan' }],
      summary: 'Bersih-bersih area parkir.',
      showSummaryInFeed: false,
      photos: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })],
    });
    renderHome(service);
    const story = await screen.findByRole('article', { name: 'Simulasi: Jum’at Bersih' });
    expect(within(story).getByText(/Production Control Dept \(contoh\)/)).toBeTruthy();
    expect(within(story).getByText(/20 Nov 2026/)).toBeTruthy();
    // The reporter kept the summary out of the feed.
    expect(within(story).queryByText('Bersih-bersih area parkir.')).toBeNull();
    // Without a summary the card shows where it happened; there are no times any more.
    expect(within(story).getByText('Logistic, Sunter 1')).toBeTruthy();
  });

  it('shows no unread dot when there is nothing unread', () => {
    renderHome();
    const bell = screen.getByRole('button', { name: 'Notifikasi' });
    expect(bell.getAttribute('aria-label')).toBe('Notifikasi');
    expect(bell.textContent).toBe('');
  });

  it('the bell opens the CARE notification center', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(await screen.findByRole('button', { name: 'Notifikasi' }));
    expect(await screen.findByText('Pusat notifikasi')).toBeTruthy();
  });

  it('the story card opens its detail and the back arrow returns home', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(
      await screen.findByRole('button', { name: /^Lihat detail Manager Lunch with Team/ }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Detail Aktivitas' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    expect(await screen.findByRole('heading', { name: 'Pilih Kegiatan' })).toBeTruthy();
  });

  it.each(['Aktivitas', 'Lihat Semua'])('"%s" opens the Aktivitas feed', async (trigger) => {
    const user = userEvent.setup();
    renderHome();
    await user.click(await screen.findByRole('button', { name: trigger }));
    expect(await screen.findByRole('list', { name: /^Aktivitas / })).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Navigasi Time for Team' });
    expect(
      within(nav).getByRole('button', { name: 'Aktivitas' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['Manager Lunch with Team, setiap Rabu, Department', 'Manager Lunch with Team'],
    ['Casual 5 Minute Talk, setiap Kamis, Section', 'Casual 5 Minute Talk'],
    ['Jum’at Bersih, setiap Jum’at, Department', 'Jum’at Bersih'],
  ])('the "%s" card opens the report with that activity', async (card, label) => {
    const user = userEvent.setup();
    renderHome();
    await user.click(screen.getByRole('button', { name: card }));
    expect(await screen.findByRole('list', { name: 'Langkah laporan' })).toBeTruthy();
    expect(screen.getByText(label, { selector: '.tft-v2-banner strong' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the + opens activity selection', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(screen.getByRole('button', { name: 'Laporkan kegiatan' }));
    expect(
      await screen.findByText('Pilih kegiatan sesuai dengan jadwal yang telah ditentukan.'),
    ).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Navigasi Time for Team' });
    expect(
      within(nav).getByRole('button', { name: 'Laporkan kegiatan' }).getAttribute('aria-current'),
    ).toBe('page');
  });

  it('Beranda stays on TFT Home without a dialog', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(screen.getByRole('button', { name: 'Beranda' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Pilih Kegiatan' })).toBeTruthy();
  });

  it('the back arrow returns to the CARE Home', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(screen.getByRole('button', { name: 'Kembali ke CARE' }));
    expect(screen.getByText('CARE Home')).toBeTruthy();
  });
});
