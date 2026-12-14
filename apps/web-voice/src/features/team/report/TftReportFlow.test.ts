// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { TFT_PATHS } from '../tft-routes';
import { createMockTftReportService } from './tft-report-service';

type Service = ReturnType<typeof createMockTftReportService>;

function renderTft(
  path = '/time-for-team',
  service: Service = createMockTftReportService({ delayMs: 0 }),
) {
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

const photo = (name: string, type = 'image/jpeg') =>
  new File([new Uint8Array(2048)], name, { type });

let objectUrls = 0;
beforeEach(() => {
  objectUrls = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 27, 14, 7)); // Friday afternoon
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  URL.createObjectURL = vi.fn(() => `blob:photo-${++objectUrls}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type User = ReturnType<typeof userEvent.setup>;

const LUNCH = 'Manager Lunch with Team, setiap Rabu, Department';
const TALK = 'Casual 5 Minute Talk, setiap Kamis, Section';
const CLEAN = 'Jum’at Bersih, setiap Jum’at, Department';

const select = (label: RegExp) => screen.getByLabelText(label) as HTMLSelectElement;
const optionTexts = (element: HTMLSelectElement) =>
  within(element)
    .getAllByRole('option')
    .map((option) => option.textContent);
const next = () => screen.getByRole('button', { name: 'Lanjut ke Dokumentasi' });
const send = () => screen.getByRole('button', { name: 'Kirim Laporan' });

async function startReport(user: User, card: string) {
  await user.click(await screen.findByRole('button', { name: card }));
  await screen.findByRole('list', { name: 'Langkah laporan' });
}

/** Unit, area and the first offered place (Kantin or Lokasi). */
async function fillDetails(user: User, place: RegExp, unitIndex = 0) {
  const unit = await screen.findByLabelText(/Unit pelaksanaan/);
  await waitFor(() => expect((unit as HTMLSelectElement).disabled).toBe(false));
  await user.selectOptions(unit, within(unit).getAllByRole('option')[unitIndex + 1]!);
  await waitFor(() => expect(select(/^Area/).disabled).toBe(false));
  await user.selectOptions(select(/^Area/), 'Karawang 3');
  const places = select(place);
  await user.selectOptions(places, within(places).getAllByRole('option')[1]!);
}

async function finish(user: User) {
  await user.click(next());
  await user.upload(await screen.findByTestId('tft-photo-input'), [photo('a.jpg')]);
  await user.click(send());
  await screen.findByRole('heading', { name: 'Laporan berhasil dikirim!' });
}

const bubbles = () =>
  within(screen.getByRole('group', { name: /Kategori topik/ }))
    .getAllByRole('button')
    .filter((button) => button.hasAttribute('aria-pressed'))
    .map((button) => button.textContent);

describe('Manager Lunch with Team', () => {
  it('reports with area and canteen only, then shows it in Aktivitas', async () => {
    const user = userEvent.setup();
    const service = renderTft();
    await startReport(user, LUNCH);

    // No times and no shift for the lunch.
    expect(screen.queryByLabelText(/^Mulai/)).toBeNull();
    expect(screen.queryByRole('group', { name: /Shift/ })).toBeNull();
    expect(screen.queryByRole('group', { name: /Kategori topik/ })).toBeNull();

    // Kantin waits for an area; no free text exists anywhere.
    expect(select(/^Kantin/).disabled).toBe(true);
    expect(optionTexts(select(/^Kantin/))).toEqual(['Pilih area terlebih dahulu']);
    expect(screen.queryByRole('textbox', { name: /Lokasi|Kantin/ })).toBeNull();
    await waitFor(() => expect(select(/^Area/).disabled).toBe(false));
    expect(optionTexts(select(/^Area/))).toEqual([
      'Pilih area',
      'Karawang 1 & 2',
      'Karawang 3',
      'Sunter 1',
      'Sunter 2',
    ]);

    await user.click(next());
    expect(screen.getByText('Pilih unit pelaksanaan.')).toBeTruthy();
    expect(screen.getByText('Pilih area.')).toBeTruthy();
    expect(screen.getByText('Pilih kantin.')).toBeTruthy();

    await fillDetails(user, /^Kantin/);
    expect(select(/^Kantin/).value).toBe('canteen-krw3-staff');
    // Master Data V1.0 is confirmed data: no temporary-data label.
    expect(screen.queryByText(/sementara/i)).toBeNull();

    // Changing the area resets the canteen.
    await user.selectOptions(select(/^Area/), 'Sunter 1');
    expect(select(/^Kantin/).value).toBe('');
    expect(optionTexts(select(/^Kantin/))).toEqual(['Pilih kantin', 'Staff', 'CEVD', 'TR']);

    // Karawang 1 & 2 lists ten canteens under their plants.
    await user.selectOptions(select(/^Area/), 'krw12');
    const groups = select(/^Kantin/).querySelectorAll('optgroup');
    expect([...groups].map((group) => [group.label, group.children.length])).toEqual([
      ['Karawang 1', 7],
      ['Karawang 2', 3],
    ]);
    await user.selectOptions(select(/^Kantin/), 'canteen-krw1-staff');

    await user.type(screen.getByLabelText(/Ringkasan kegiatan/), 'Makan siang bersama tim.');
    await user.click(screen.getByRole('checkbox', { name: /Tampilkan ringkasan/ }));
    await finish(user);

    expect(service.reports[0]!.input).toMatchObject({
      activityId: 'manager-lunch',
      date: '2026-11-27',
      shift: null,
      location: {
        areaId: 'krw12',
        areaName: 'Karawang 1 & 2',
        placeId: 'canteen-krw1-staff',
        placeName: 'Kantin Staff',
      },
      topics: [],
      summary: 'Makan siang bersama tim.',
    });
    expect(service.reports[0]!.input).not.toHaveProperty('startTime');

    await user.click(screen.getByRole('button', { name: 'Lihat Aktivitas' }));
    const feed = await screen.findByRole('list', { name: /^Aktivitas / });
    const [card] = within(feed).getAllByRole('article');
    expect(within(card!).getByText('Kantin Staff, Karawang 1 & 2')).toBeTruthy();
    expect(card!.textContent).not.toMatch(/\d{2}:\d{2}/);
  }, 20_000); // the whole report journey; slow when the full suite runs in parallel
});

describe('Casual 5 Minute Talk', () => {
  it('suggests the shift, keeps a manual choice, and keeps topics working', async () => {
    const user = userEvent.setup();
    const service = renderTft();
    await user.click(screen.getByRole('button', { name: 'Laporkan kegiatan' }));
    await startReport(user, TALK);

    const siang = screen.getByRole('radio', { name: 'Shift Siang' }) as HTMLInputElement;
    const malam = screen.getByRole('radio', { name: 'Shift Malam' }) as HTMLInputElement;
    expect(siang.checked).toBe(true);
    expect(screen.getByText(/Dipilih otomatis sesuai jam perangkat/)).toBeTruthy();
    await user.click(malam);
    expect(malam.checked).toBe(true);
    expect(screen.getByText('Dipilih manual.')).toBeTruthy();

    await fillDetails(user, /^Lokasi/);
    await user.click(next());
    expect(screen.getByText('Pilih minimal 1 kategori topik.')).toBeTruthy();
    expect(bubbles()).toEqual([
      'Apresiasi',
      'Kebersamaan',
      'Kolaborasi',
      'Keselamatan',
      'Kesehatan',
    ]);
    await user.click(screen.getByRole('button', { name: 'Apresiasi' }));
    await user.click(screen.getByRole('button', { name: 'Kategori Lainnya' }));
    const search = screen.getByRole('combobox', { name: 'Cari atau tambahkan kategori' });
    await user.type(search, '  diskusi   proses {Enter}');
    expect(screen.getByRole('list', { name: 'Langkah laporan' })).toBeTruthy();

    // The manual shift, place and topics survive step 2 and back.
    await user.click(next());
    await screen.findByRole('heading', { name: /Foto Dokumentasi/ });
    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    await screen.findByRole('list', { name: 'Kategori lain yang dipilih' });
    expect((screen.getByRole('radio', { name: 'Shift Malam' }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(select(/^Lokasi/).value).toBe('location-krw3-cmk');

    await finish(user);
    expect(service.reports[0]!.input).toMatchObject({
      shift: 'malam',
      location: { areaName: 'Karawang 3', placeName: 'CMK' },
      topics: [
        { id: 'topic-casual-talk-1', name: 'Apresiasi' },
        { id: null, name: 'diskusi proses' },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Lihat Aktivitas' }));
    const [card] = within(await screen.findByRole('list', { name: /^Aktivitas / })).getAllByRole(
      'article',
    );
    expect(within(card!).getByText('Shift Malam')).toBeTruthy();
  });

  it('suggests Shift Malam at night and offers the full location list', async () => {
    vi.setSystemTime(new Date(2026, 10, 27, 22, 30));
    const user = userEvent.setup();
    renderTft();
    await startReport(user, TALK);
    expect((screen.getByRole('radio', { name: 'Shift Malam' }) as HTMLInputElement).checked).toBe(
      true,
    );
    await waitFor(() => expect(select(/^Area/).disabled).toBe(false));
    await user.selectOptions(select(/^Area/), 'Sunter 2');
    // Casual 5 Minute Talk keeps PAD Office for every unit.
    expect(optionTexts(select(/^Lokasi/))).toEqual([
      'Pilih lokasi',
      'Press',
      'Casting',
      'PAD Office',
      'PE Office',
    ]);
  });
});

describe('Jum’at Bersih', () => {
  it('is reported per Department; PAD departments get PAD Office and Common Area', async () => {
    const user = userEvent.setup();
    const service = renderTft();
    await startReport(user, CLEAN);
    expect(screen.getByRole('radio', { name: 'Shift Siang' })).toBeTruthy();

    const unit = select(/Unit pelaksanaan/);
    await waitFor(() => expect(unit.disabled).toBe(false));
    expect(optionTexts(unit).slice(1)).toEqual([
      'Plant GA & S-HE Dept (contoh)',
      'Production Control Dept (contoh)',
    ]);
    await user.selectOptions(unit, 'sample-dept-1'); // Plant GA & S-HE Dept (PAD)
    await user.selectOptions(select(/^Area/), 'Sunter 1');
    expect(optionTexts(select(/^Lokasi/))).toEqual(['Pilih lokasi', 'PAD Office', 'Common Area']);
    expect(screen.getByText('Khusus PAD: PAD Office atau Common Area.')).toBeTruthy();
    await user.selectOptions(select(/^Lokasi/), 'Common Area');

    // A non-PAD department clears the PAD place and gets the area's list.
    await user.selectOptions(unit, 'sample-dept-2'); // Production Control Dept
    expect(select(/^Lokasi/).value).toBe('');
    expect(optionTexts(select(/^Lokasi/))).toEqual(['Pilih lokasi', 'CMK', 'Logistic']);

    await user.selectOptions(unit, 'sample-dept-1'); // Plant GA & S-HE Dept (PAD)
    await user.selectOptions(select(/^Lokasi/), 'PAD Office');
    await user.click(screen.getByRole('button', { name: 'Kebersihan' }));
    await finish(user);
    expect(service.reports[0]!.input.location).toEqual({
      areaId: 'str1',
      areaName: 'Sunter 1',
      placeId: 'location-str1-pad-office',
      placeName: 'PAD Office',
    });
    expect(service.reports[0]!.input.unit).toMatchObject({
      id: 'sample-dept-1',
      level: 'Department',
    });
  });
});

describe('reporting authorization (minimum level, simulated)', () => {
  const sectionHead = () => createMockTftReportService({ delayMs: 0, role: 'section-head' });

  it('explains instead of opening restricted activities from Home and +', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.home, sectionHead());
    await user.click(await screen.findByRole('button', { name: LUNCH }));
    const popup = await screen.findByRole('dialog', { name: 'Akses terbatas' });
    expect(
      within(popup).getByText(
        /Manager Lunch with Team hanya dapat dikirim oleh Manager atau jabatan di atasnya\./,
      ),
    ).toBeTruthy();
    // No internal authorization terms in the interface.
    expect(popup.textContent).not.toMatch(/Manager Up|SH Up|Hierarchical/i);
    expect(within(popup).getByText(/Pratinjau: peran simulasi Section Head/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Langkah laporan' })).toBeNull();
    await user.click(within(popup).getByRole('button', { name: 'Mengerti' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Laporkan kegiatan' }));
    await user.click(await screen.findByRole('button', { name: CLEAN }));
    expect(await screen.findByRole('dialog', { name: 'Akses terbatas' })).toBeTruthy();
    await user.keyboard('{Escape}');

    // Casual 5 Minute Talk is open from Section Head up.
    await user.click(screen.getByRole('button', { name: TALK }));
    expect(await screen.findByRole('list', { name: 'Langkah laporan' })).toBeTruthy();
  });

  it.each(['manager', 'division-head', 'director'] as const)(
    'lets a %s open Manager Lunch and Jum’at Bersih',
    async (role) => {
      const user = userEvent.setup();
      renderTft(TFT_PATHS.home, createMockTftReportService({ delayMs: 0, role }));
      await user.click(await screen.findByRole('button', { name: CLEAN }));
      expect(await screen.findByRole('list', { name: 'Langkah laporan' })).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: 'Akses terbatas' })).toBeNull();
    },
  );

  it('restricts a Group Leader from all three, Casual Talk included', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.home, createMockTftReportService({ delayMs: 0, role: 'group-leader' }));
    await user.click(await screen.findByRole('button', { name: CLEAN }));
    expect(await screen.findByRole('dialog', { name: 'Akses terbatas' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: TALK }));
    const popup = await screen.findByRole('dialog', { name: 'Akses terbatas' });
    expect(
      within(popup).getByText(
        /Casual 5 Minute Talk hanya dapat dikirim oleh Section Head atau jabatan di atasnya\./,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Langkah laporan' })).toBeNull();
  });

  /** Open before the effective start date: browse-only (INT-04 revision). */
  const beforeStart = (startDate: string | null): Service => {
    const service = createMockTftReportService({ delayMs: 0, role: 'director' });
    const closed = { allowed: false as const, requiredLevel: 'Manager' };
    return {
      ...service,
      getReportingPermissions: () =>
        Promise.resolve({
          'manager-lunch': closed,
          'casual-talk': closed,
          'jumat-bersih': closed,
          notStarted: { startDate },
        }),
    };
  };

  it('says when reporting starts instead of opening a report before the start date', async () => {
    const user = userEvent.setup();
    renderTft(TFT_PATHS.home, beforeStart('2026-12-07'));
    await user.click(await screen.findByRole('button', { name: LUNCH }));
    const popup = await screen.findByRole('dialog', { name: 'Pelaporan belum dimulai' });
    expect(within(popup).getByText('Laporan dapat dikirim mulai 07/12/2026.')).toBeTruthy();
    expect(popup.textContent).not.toMatch(/hanya dapat dikirim oleh/);
    expect(screen.queryByRole('list', { name: 'Langkah laporan' })).toBeNull();
    await user.click(within(popup).getByRole('button', { name: 'Mengerti' }));
    // Browsing stays available.
    expect(screen.getByRole('button', { name: CLEAN })).toBeTruthy();
  });

  it.each([TFT_PATHS.details('casual-talk'), TFT_PATHS.exception('manager-lunch')])(
    'guards %s while no start date is set',
    async (path) => {
      renderTft(path, beforeStart(null));
      const popup = await screen.findByRole('dialog', { name: 'Pelaporan belum dimulai' });
      expect(
        within(popup).getByText('Laporan dapat dikirim setelah tanggal mulai ditetapkan.'),
      ).toBeTruthy();
      expect(screen.queryByLabelText(/Unit pelaksanaan/)).toBeNull();
    },
  );

  it('guards the Casual Talk route below Section Head', async () => {
    renderTft(
      TFT_PATHS.details('casual-talk'),
      createMockTftReportService({ delayMs: 0, role: 'member' }),
    );
    expect(await screen.findByRole('dialog', { name: 'Akses terbatas' })).toBeTruthy();
    expect(screen.queryByLabelText(/Unit pelaksanaan/)).toBeNull();
  });

  it.each([TFT_PATHS.details('manager-lunch'), TFT_PATHS.photos('jumat-bersih')])(
    'guards the direct route %s',
    async (path) => {
      renderTft(path, sectionHead());
      expect(await screen.findByRole('dialog', { name: 'Akses terbatas' })).toBeTruthy();
      expect(
        await screen.findByRole('heading', { name: 'Pilih Kegiatan', hidden: true }),
      ).toBeTruthy();
      expect(screen.queryByLabelText(/Unit pelaksanaan/)).toBeNull();
    },
  );
});

describe('shared reporting behaviour', () => {
  it('refuses unsupported or excess photos and stops at three', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderTft();
    await startReport(user, TALK);
    await fillDetails(user, /^Lokasi/);
    await user.click(await screen.findByRole('button', { name: 'Apresiasi' }));
    await user.click(next());
    const input = await screen.findByTestId('tft-photo-input');
    await user.upload(input, [
      photo('x.gif', 'image/gif'),
      ...['1', '2', '3', '4'].map((n) => photo(`${n}.jpg`)),
    ]);
    expect(screen.getAllByRole('img', { name: /Foto dokumentasi/ })).toHaveLength(3);
    expect(screen.getByRole('list', { name: '3 dari 3 foto dipilih' })).toBeTruthy();
    expect(screen.getByText('Maksimal 3 foto (wajib minimal 1)')).toBeTruthy();
    expect(
      screen.getByText(/Foto harus berformat JPG, PNG, atau WebP\. Maksimal 3 foto\./),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tambah Foto/ })).toBeNull();
    // Removing one brings the add tile back with its counter.
    await user.click(screen.getByRole('button', { name: 'Hapus foto 3' }));
    expect(screen.getByRole('button', { name: /Tambah Foto\s*\(2\/3\)/ })).toBeTruthy();
  });

  it('keeps the report and offers a retry when sending fails', async () => {
    const user = userEvent.setup();
    const service = createMockTftReportService({ delayMs: 0 });
    service.failNextSubmit();
    renderTft('/time-for-team', service);
    await startReport(user, LUNCH);
    await fillDetails(user, /^Kantin/);
    await user.click(next());
    await user.upload(await screen.findByTestId('tft-photo-input'), [photo('a.jpg')]);
    await user.click(send());
    expect(await screen.findByText('Laporan belum terkirim')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /Foto dokumentasi/ })).toHaveLength(1);
    await user.click(send());
    await screen.findByRole('heading', { name: 'Laporan berhasil dikirim!' });
    expect(service.reports).toHaveLength(1);
  });

  it('asks before discarding an unsent report', async () => {
    const user = userEvent.setup();
    renderTft();
    await startReport(user, LUNCH);
    await user.type(await screen.findByLabelText(/Ringkasan kegiatan/), 'Draf');
    await user.click(screen.getByRole('button', { name: 'Beranda' }));
    const confirm = await screen.findByRole('dialog', { name: 'Batalkan laporan?' });
    await user.click(within(confirm).getByRole('button', { name: 'Lanjutkan mengisi' }));
    expect((screen.getByLabelText(/Ringkasan kegiatan/) as HTMLTextAreaElement).value).toBe('Draf');

    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Batalkan laporan?' })).getByRole('button', {
        name: 'Batalkan laporan',
      }),
    );
    expect(await screen.findByText('Sampaikan kegiatan tim kamu.')).toBeTruthy();

    // A fresh start (with its suggested shift) needs no confirmation to leave.
    await startReport(user, TALK);
    await user.click(screen.getByRole('button', { name: 'Beranda' }));
    expect(await screen.findByText('Sampaikan kegiatan tim kamu.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the success screen only after a submission', async () => {
    renderTft(TFT_PATHS.success);
    expect(await screen.findByText('Sampaikan kegiatan tim kamu.')).toBeTruthy();
  });

  it('sends step 2 without a completed step 1 back to step 1', async () => {
    renderTft(TFT_PATHS.photos('casual-talk'));
    expect(await screen.findByText('Setiap Kamis (Section)')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Foto Dokumentasi/ })).toBeNull();
  });
});
