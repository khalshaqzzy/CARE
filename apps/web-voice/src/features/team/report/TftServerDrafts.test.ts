// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftApp } from '../TftApp';
import { TFT_PATHS } from '../tft-routes';
import { SAMPLE_UNITS } from './tft-report-options';
import { createMockTftReportService } from './tft-report-service';
import type { TftDraftApi, TftReportService, TftServerDraft } from './tft-report-types';

/* BL-13: drafts kept on the server survive a reload and go away when sent or discarded. */

const NOW = new Date(2026, 10, 25, 10, 0); // Wednesday
const DEPT1 = SAMPLE_UNITS['manager-lunch'][0]!;
const VIEWER = { id: 'account-owner', admin: false };

/** A server stand-in shared by "devices" (service instances). */
function serverDrafts() {
  const rows = new Map<string, TftServerDraft>();
  let sequence = 0;
  const api: TftDraftApi = {
    load: async (key) => rows.get(key) ?? null,
    save: async (key, payload) => {
      rows.set(key, { payload, photos: rows.get(key)?.photos ?? [] });
    },
    discard: async (key) => {
      rows.delete(key);
    },
    addPhoto: async (key) => {
      sequence += 1;
      const photo = { id: `server-photo-${sequence}`, url: `blob:server-${sequence}` };
      const row = rows.get(key) ?? { payload: {}, photos: [] };
      rows.set(key, { ...row, photos: [...row.photos, photo] });
      return photo;
    },
    removePhoto: async (key, id) => {
      const row = rows.get(key);
      if (row) rows.set(key, { ...row, photos: row.photos.filter((p) => p.id !== id) });
    },
  };
  return { rows, api };
}

/** A fresh client (new tab, reload or another device) on the same server. */
function device(drafts: TftDraftApi): TftReportService {
  const service = createMockTftReportService({
    delayMs: 0,
    sampleParticipation: false,
    viewer: () => VIEWER,
    reporter: () => ({ name: 'Pelapor Saya', unitName: null }),
  });
  return Object.assign(service, { drafts });
}

function renderTft(path: string, service: TftReportService) {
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
          element: createElement(TftApp, { service, viewer: VIEWER }),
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
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Server drafts (BL-13)', () => {
  it('saves what was typed and restores it after a reload', async () => {
    const user = userEvent.setup();
    const server = serverDrafts();
    renderTft(TFT_PATHS.details('manager-lunch'), device(server.api));
    await screen.findByRole('option', { name: DEPT1.name }, { timeout: 5_000 });
    await user.selectOptions(screen.getByLabelText(/^Unit pelaksanaan/), DEPT1.id);
    await user.type(screen.getByLabelText(/Ringkasan kegiatan/), 'Belum selesai.');
    await waitFor(() =>
      expect(server.rows.get('new:manager-lunch')?.payload).toMatchObject({
        summary: 'Belum selesai.',
        unit: { id: DEPT1.id },
      }),
    );
    cleanup();

    renderTft(TFT_PATHS.details('manager-lunch'), device(server.api));
    await waitFor(() =>
      expect((screen.getByLabelText(/Ringkasan kegiatan/) as HTMLTextAreaElement).value).toBe(
        'Belum selesai.',
      ),
    );
    expect((screen.getByLabelText(/^Unit pelaksanaan/) as HTMLSelectElement).value).toBe(DEPT1.id);
  }, 15_000);

  it('deletes the server draft when the person cancels the report', async () => {
    const user = userEvent.setup();
    const server = serverDrafts();
    renderTft(TFT_PATHS.details('manager-lunch'), device(server.api));
    await user.type(await screen.findByLabelText(/Ringkasan kegiatan/), 'Sementara.');
    await waitFor(() => expect(server.rows.has('new:manager-lunch')).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Beranda' }));
    const dialog = await screen.findByRole('dialog', { name: 'Batalkan laporan?' });
    await user.click(within(dialog).getByRole('button', { name: 'Batalkan laporan' }));
    await screen.findByRole('heading', { name: 'Pilih Kegiatan' });
    await waitFor(() => expect(server.rows.has('new:manager-lunch')).toBe(false));
  });

  it('sends uploaded draft photos by id and clears the draft once sent', async () => {
    const user = userEvent.setup();
    const server = serverDrafts();
    server.rows.set('new:manager-lunch', {
      payload: {
        unit: DEPT1,
        date: '25/11/2026',
        shift: null,
        area: { id: 'krw12', name: 'Karawang 1 & 2' },
        place: { id: 'canteen-krw1-staff', name: 'Kantin Staff' },
        topics: [],
        summary: 'Dari perangkat lain.',
        showSummaryInFeed: false,
        keptPhotos: [],
      },
      photos: [{ id: 'server-photo-a', url: 'blob:server-a' }],
    });
    const service = device(server.api);
    const submit = vi.spyOn(service, 'submit').mockResolvedValue({
      id: 'r1',
      status: 'COMPLETED',
      submittedAt: NOW.toISOString(),
      activityId: 'manager-lunch',
      kind: 'report',
    } as never);
    renderTft(TFT_PATHS.details('manager-lunch'), service);
    await waitFor(() =>
      expect((screen.getByLabelText(/Ringkasan kegiatan/) as HTMLTextAreaElement).value).toBe(
        'Dari perangkat lain.',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Lanjut ke Dokumentasi' }));
    expect(await screen.findByAltText('Foto dokumentasi 1')).toHaveProperty('src', 'blob:server-a');
    await user.click(screen.getByRole('button', { name: 'Kirim Laporan' }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0]![0]).toMatchObject({ photos: [], draftPhotos: ['server-photo-a'] });
    await screen.findByText('Laporan berhasil dikirim!');
    await waitFor(() => expect(server.rows.has('new:manager-lunch')).toBe(false));
  });

  it('keeps the draft when the person simply leaves the form', async () => {
    const user = userEvent.setup();
    const server = serverDrafts();
    const view = renderTft(TFT_PATHS.details('manager-lunch'), device(server.api));
    await user.type(await screen.findByLabelText(/Ringkasan kegiatan/), 'Lanjut nanti.');
    await waitFor(() => expect(server.rows.has('new:manager-lunch')).toBe(true));
    view.unmount();
    expect(server.rows.get('new:manager-lunch')?.payload).toMatchObject({
      summary: 'Lanjut nanti.',
    });
  });
});
