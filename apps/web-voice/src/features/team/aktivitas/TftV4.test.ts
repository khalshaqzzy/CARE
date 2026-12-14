// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { TftNotificationList } from '../notifications/TftNotificationCenter';
import { ACCESS_MESSAGES } from '../report/tft-records';
import { SAMPLE_UNITS } from '../report/tft-report-options';
import { TftReportServiceProvider, createMockTftReportService } from '../report/tft-report-service';
import type { TftReportInput } from '../report/tft-report-types';
import { TFT_PATHS } from '../tft-routes';

/** The signed-in account plus the simulated Admin flag (`TftViewer`). */
type TftViewer = { id: string; admin: boolean };

// Wednesday 25 November 2026, 10:00.
const NOW = new Date(2026, 10, 25, 10, 0);
const DEPT1 = SAMPLE_UNITS['manager-lunch'][0]!;
const OWNER: TftViewer = { id: 'account-owner', admin: false };
const ADMIN: TftViewer = { id: 'account-admin', admin: true };
const REKAN = { id: 'account-rekan', name: 'Rekan Kerja', unitName: null };

type Service = ReturnType<typeof createMockTftReportService>;

function makeService(viewer: () => TftViewer | null = () => OWNER) {
  return createMockTftReportService({
    delayMs: 0,
    sampleParticipation: false,
    viewer,
    reporter: () => ({ name: 'Pelapor Saya', unitName: null }),
    records: [
      {
        id: 'laporan-rekan',
        kind: 'report',
        activityId: 'jumat-bersih',
        unit: DEPT1,
        date: '2026-11-20',
        submittedAt: new Date(2026, 10, 20, 15).toISOString(),
        owner: REKAN,
        shift: 'siang',
        location: {
          areaId: 'krw12',
          areaName: 'Karawang 1 & 2',
          placeId: 'location-krw12-logistic',
          placeName: 'Logistic',
        },
        topics: ['Area Kerja'],
        photos: ['data:image/png;base64,AA=='],
      },
    ],
  });
}

const lunch: TftReportInput = {
  activityId: 'manager-lunch',
  unit: DEPT1,
  date: '2026-11-25',
  shift: null,
  location: {
    areaId: 'krw12',
    areaName: 'Karawang 1 & 2',
    placeId: 'canteen-krw1-staff',
    placeName: 'Kantin Staff',
  },
  topics: [],
  summary: 'Makan siang bersama tim.',
  showSummaryInFeed: true,
  photos: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })],
};

function renderTft(path: string, service: Service, viewer: TftViewer | null = OWNER) {
  return render(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/', element: createElement('p', null, 'CARE Home') }),
        createElement(Route, {
          path: '/time-for-team/*',
          element: createElement(TftApp, { service, viewer }),
        }),
      ),
    ),
  );
}

const card = async (name: RegExp) => screen.findByRole('article', { name });
const openMenu = async (user: ReturnType<typeof userEvent.setup>, article: HTMLElement) => {
  await user.click(within(article).getByRole('button', { name: /^Tindakan untuk/ }));
  return screen.findByRole('menu');
};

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

describe('Aktivitas Saya and the action menu', () => {
  it('splits Semua Aktivitas and Aktivitas Saya, keeping the period', async () => {
    const user = userEvent.setup();
    const service = makeService();
    await service.submit(lunch);
    renderTft(`${TFT_PATHS.activities}?periode=2026-11`, service);
    expect(await card(/Manager Lunch/)).toBeTruthy();
    expect(await card(/Jum’at Bersih/)).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Aktivitas Saya' }));
    expect(screen.getByRole('tab', { name: 'Aktivitas Saya' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: /Jum’at Bersih/ })).toBeNull(),
    );
    expect(await card(/Manager Lunch/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: /Bulan/ })).toBeTruthy();
  });

  it('shows an empty state on Aktivitas Saya when the person sent nothing', async () => {
    renderTft(`${TFT_PATHS.activities}?tab=saya&periode=2026-11`, makeService());
    expect(await screen.findByText('Anda belum mengirim laporan pada November 2026.')).toBeTruthy();
  });

  it('offers Edit, Bagikan and Hapus on own reports and only Bagikan on others', async () => {
    const user = userEvent.setup();
    const service = makeService();
    await service.submit(lunch);
    renderTft(`${TFT_PATHS.activities}?periode=2026-11`, service);
    let menu = await openMenu(user, await card(/Manager Lunch/));
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Edit Laporan', 'Bagikan Aktivitas', 'Hapus Laporan']);
    await user.keyboard('{Escape}');
    menu = await openMenu(user, await card(/Jum’at Bersih/));
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Bagikan Aktivitas']);
  });

  it('keeps Edit and Hapus visible but unavailable after 24 hours, with the agreed text', async () => {
    const user = userEvent.setup();
    const service = makeService();
    await service.submit(lunch);
    vi.setSystemTime(new Date(NOW.getTime() + 25 * 3_600_000));
    renderTft(`${TFT_PATHS.activities}?periode=2026-11`, service);
    const menu = await openMenu(user, await card(/Manager Lunch/));
    const edit = within(menu).getByRole('menuitem', { name: /Edit Laporan/ });
    expect(edit.getAttribute('aria-disabled')).toBe('true');
    expect(within(menu).getByText(ACCESS_MESSAGES.editWindow)).toBeTruthy();
    expect(
      within(menu)
        .getByRole('menuitem', { name: /Hapus Laporan/ })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    await user.click(edit);
    // Still on Aktivitas: nothing opened.
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('shares an authenticated link, confirms the copy and notes the restriction', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderTft(`${TFT_PATHS.activities}?periode=2026-11`, makeService());
    const menu = await openMenu(user, await card(/Jum’at Bersih/));
    await user.click(within(menu).getByRole('menuitem', { name: 'Bagikan Aktivitas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Bagikan Aktivitas' });
    const link = within(dialog).getByLabelText('Link aktivitas') as HTMLInputElement;
    expect(link.value).toBe(`${window.location.origin}/time-for-team/aktivitas/laporan-rekan`);
    expect(
      within(dialog).getByText('Hanya pengguna CARE yang berwenang dapat membuka link ini.'),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Salin Link' }));
    expect(writeText).toHaveBeenCalledWith(link.value);
    expect(await within(dialog).findByText('Link berhasil disalin.')).toBeTruthy();
  });

  it('deletes after "Hapus Laporan?" and removes the card', async () => {
    const user = userEvent.setup();
    const service = makeService();
    await service.submit(lunch);
    renderTft(`${TFT_PATHS.activities}?periode=2026-11`, service);
    let menu = await openMenu(user, await card(/Manager Lunch/));
    await user.click(within(menu).getByRole('menuitem', { name: 'Hapus Laporan' }));
    let dialog = await screen.findByRole('dialog', { name: 'Hapus Laporan?' });
    expect(
      within(dialog).getByText(
        'Laporan ini akan dihapus dari Aktivitas dan dapat memengaruhi Completion Rate unit terkait.',
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    menu = await openMenu(user, await card(/Manager Lunch/));
    await user.click(within(menu).getByRole('menuitem', { name: 'Hapus Laporan' }));
    dialog = await screen.findByRole('dialog', { name: 'Hapus Laporan?' });
    await user.click(within(dialog).getByRole('button', { name: 'Hapus Laporan' }));
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: /Manager Lunch/ })).toBeNull(),
    );
    expect(
      service.records.find((record) => record.activityId === 'manager-lunch')?.deleted,
    ).toBeTruthy();
  });

  it('shows nothing of a deleted or hidden activity on its shared link', async () => {
    const service = makeService();
    const receipt = await service.submit(lunch);
    await service.deleteRecord(receipt.id);
    renderTft(TFT_PATHS.activity(receipt.id), service);
    expect(await screen.findByText('Aktivitas tidak ditemukan')).toBeTruthy();
    expect(screen.queryByText('Makan siang bersama tim.')).toBeNull();
  });
});

describe('Edit Laporan', () => {
  it('guards the direct route: other people and expired windows get the reason only', async () => {
    const service = makeService();
    renderTft(TFT_PATHS.edit('laporan-rekan'), service);
    expect(await screen.findByText(ACCESS_MESSAGES.notOwner)).toBeTruthy();
    cleanup();
    const receipt = await service.submit(lunch);
    vi.setSystemTime(new Date(NOW.getTime() + 24 * 3_600_000));
    renderTft(TFT_PATHS.edit(receipt.id), service);
    expect(await screen.findByText(ACCESS_MESSAGES.editWindow)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lanjut ke Dokumentasi' })).toBeNull();
  });

  it('reuses the two steps prefilled and saves with Simpan Perubahan', async () => {
    const user = userEvent.setup();
    const service = makeService();
    const receipt = await service.submit(lunch);
    renderTft(TFT_PATHS.edit(receipt.id), service);
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Laporan' })).toBeTruthy();
    const unit = (await screen.findByLabelText(/^Unit pelaksanaan/)) as HTMLSelectElement;
    await waitFor(() => expect(unit.value).toBe(DEPT1.id));
    expect((screen.getByLabelText(/^Tanggal/) as HTMLInputElement).value).toBe('25/11/2026');
    expect(screen.queryByRole('button', { name: 'Tidak Ada Kegiatan' })).toBeNull();
    const summary = screen.getByLabelText(/Ringkasan kegiatan/);
    await user.clear(summary);
    await user.type(summary, 'Membahas rencana kerja.');
    await user.click(screen.getByRole('button', { name: 'Lanjut ke Dokumentasi' }));
    expect(await screen.findByRole('img', { name: 'Foto dokumentasi 1' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));
    expect(await screen.findByRole('heading', { name: 'Perubahan tersimpan' })).toBeTruthy();
    const item = await service.getFeedItem(receipt.id);
    expect(item).toMatchObject({
      summary: 'Membahas rencana kerja.',
      submittedAt: receipt.submittedAt,
    });
    expect(item?.editedAt).toBeTruthy();
  });
});

describe('Tidak Ada Kegiatan', () => {
  it('sits quietly under the report form and sends an explanation for review', async () => {
    const user = userEvent.setup();
    const service = makeService();
    renderTft(TFT_PATHS.details('manager-lunch'), service);
    const primary = await screen.findByRole('button', { name: 'Lanjut ke Dokumentasi' });
    const quiet = screen.getByRole('button', { name: 'Tidak Ada Kegiatan' });
    // Placed after the primary action, as a text link.
    expect(primary.compareDocumentPosition(quiet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(quiet.className).toBe('tft-v2-quiet-link');
    await user.click(quiet);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tidak Ada Kegiatan' }),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/^Area/)).toBeNull();
    expect(screen.getByText('Alasan akan ditinjau oleh Admin.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Kirim Keterangan' }));
    expect(screen.getByText('Pilih unit pelaksanaan.')).toBeTruthy();
    expect(screen.getByText('Tuliskan alasan kegiatan tidak dilaksanakan.')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText(/^Unit pelaksanaan/), DEPT1.id);
    await user.type(screen.getByLabelText(/^Tanggal kegiatan/), '24112026');
    await user.click(screen.getByRole('button', { name: 'Kirim Keterangan' }));
    expect(screen.getByText('Pilih tanggal hari Rabu.')).toBeTruthy();
    await user.clear(screen.getByLabelText(/^Tanggal kegiatan/));
    await user.type(screen.getByLabelText(/^Tanggal kegiatan/), '25112026');
    await user.type(
      screen.getByLabelText(/^Alasan kegiatan/),
      'Seluruh tim mengikuti pelatihan di luar plant.',
    );
    await user.click(screen.getByRole('button', { name: 'Kirim Keterangan' }));
    expect(await screen.findByRole('heading', { name: 'Keterangan terkirim' })).toBeTruthy();
    expect(screen.getByText(/Menunggu Peninjauan/)).toBeTruthy();
    expect(service.records.at(-1)).toMatchObject({ kind: 'exception', assessment: null });
  });
});

describe('TFT Administration (simulated)', () => {
  it('refuses people without the Admin flag, direct links included', async () => {
    renderTft(TFT_PATHS.adminReview, makeService());
    expect(await screen.findByText('Halaman ini hanya dapat dibuka oleh Admin.')).toBeTruthy();
  });

  it('reviews an explanation with a mandatory reason and records the history', async () => {
    const user = userEvent.setup();
    let viewer: TftViewer = OWNER;
    const service = makeService(() => viewer);
    const receipt = await service.submitException({
      activityId: 'manager-lunch',
      unit: DEPT1,
      date: '2026-11-25',
      reason: 'Seluruh tim mengikuti pelatihan di luar plant.',
    });
    viewer = ADMIN;
    renderTft(TFT_PATHS.adminReview, service, ADMIN);
    await user.click(
      await screen.findByRole('button', { name: /Tidak Ada Kegiatan · Manager Lunch/ }),
    );
    expect(await screen.findByText('Seluruh tim mengikuti pelatihan di luar plant.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Simpan Penilaian' }));
    expect(screen.getByText('Pilih hasil penilaian.')).toBeTruthy();
    expect(screen.getByText('Alasan wajib diisi.')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /Pengecualian/ }));
    await user.type(screen.getByLabelText(/^Alasan penilaian/), 'Pelatihan resmi perusahaan.');
    await user.click(screen.getByRole('button', { name: 'Simpan Penilaian' }));
    expect(
      await screen.findByText('Penilaian tersimpan. Completion Rate diperbarui.'),
    ).toBeTruthy();
    expect((await service.getRecord(receipt.id))?.assessment?.outcome).toBe('pengecualian');
    expect(await screen.findByText(/Dinilai: Menunggu Peninjauan → Pengecualian/)).toBeTruthy();
  });
});

describe('Draft continuity', () => {
  it('keeps fields and photos when TFT remounts (CARE desktop/mobile switch)', async () => {
    const user = userEvent.setup();
    const service = makeService();
    const first = renderTft(TFT_PATHS.details('manager-lunch'), service);
    await screen.findByRole('option', { name: DEPT1.name });
    await user.selectOptions(await screen.findByLabelText(/^Unit pelaksanaan/), DEPT1.id);
    await user.type(screen.getByLabelText(/Ringkasan kegiatan/), 'Draf belum dikirim.');
    first.unmount();
    renderTft(TFT_PATHS.details('manager-lunch'), service);
    const unit = (await screen.findByLabelText(/^Unit pelaksanaan/)) as HTMLSelectElement;
    expect(unit.value).toBe(DEPT1.id);
    expect((screen.getByLabelText(/Ringkasan kegiatan/) as HTMLTextAreaElement).value).toBe(
      'Draf belum dikirim.',
    );
  });

  it('still discards the draft when the person leaves the form', async () => {
    const user = userEvent.setup();
    const service = makeService();
    renderTft(TFT_PATHS.details('manager-lunch'), service);
    await user.type(await screen.findByLabelText(/Ringkasan kegiatan/), 'Sementara.');
    await user.click(screen.getByRole('button', { name: 'Beranda' }));
    const dialog = await screen.findByRole('dialog', { name: 'Batalkan laporan?' });
    await user.click(within(dialog).getByRole('button', { name: 'Batalkan laporan' }));
    await screen.findByRole('heading', { name: 'Pilih Kegiatan' });
    cleanup();
    renderTft(TFT_PATHS.details('manager-lunch'), service);
    expect(
      ((await screen.findByLabelText(/Ringkasan kegiatan/)) as HTMLTextAreaElement).value,
    ).toBe('');
  });
});

describe('Time for Team notification tab', () => {
  it('filters unread, toggles read state and marks all read', async () => {
    const user = userEvent.setup();
    const service = makeService();
    render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          TftReportServiceProvider,
          { value: service },
          createElement(TftNotificationList),
        ),
      ),
    );
    const rows = await screen.findAllByRole('listitem');
    expect(rows.length).toBeGreaterThan(0);
    const total = rows.length;
    expect(screen.getByText(`${total} belum dibaca`)).toBeTruthy();
    await user.click(within(rows[0]!).getByRole('button', { name: 'Tandai dibaca' }));
    expect(await screen.findByText(`${total - 1} belum dibaca`)).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /Belum Dibaca/ }));
    expect(await screen.findAllByRole('listitem')).toHaveLength(total - 1);
    await user.click(screen.getByRole('button', { name: /Tandai Semua Dibaca/ }));
    expect(await screen.findByText('Tidak ada yang belum dibaca')).toBeTruthy();
    expect(screen.getByText('Semua notifikasi sudah dibaca')).toBeTruthy();
  });
});
