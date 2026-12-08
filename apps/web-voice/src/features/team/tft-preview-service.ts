import { useAuth, type Session } from '@care/frontend-core';
import { sampleFeed } from './aktivitas/tft-sample-feed';
import { previewRecords } from './aktivitas/tft-preview-records';
import { isSimulatedRole, type TftSimulatedRole } from './report/tft-authorization';
import type { TftViewer } from './report/tft-records';
import { createMockTftReportService, type MockTftReportService } from './report/tft-report-service';
import type { TftReportService, TftReporter } from './report/tft-report-types';
import { createTftApiService } from './tft-api-service';
import { TFT_LIVE_DATA } from './tft-data-mode';

/** "Dibuat oleh" for the signed-in account: name plus its most specific unit. */
export function reporterOf(session: Session | null): TftReporter | null {
  if (!session) return null;
  const employee = 'employee' in session ? session.employee : null;
  return {
    name: session.account.displayName,
    unitName: employee?.department ?? employee?.section ?? employee?.division ?? null,
  };
}

const ROLE_PARAM = 'simulasi-peran';
const ADMIN_PARAM = 'simulasi-admin';

/** Reads a preview switch from the URL, remembered for the browser tab. */
function previewSwitch(name: string, accept: (value: string | null) => boolean) {
  const fromUrl = new URLSearchParams(window.location.search).get(name);
  try {
    if (accept(fromUrl)) sessionStorage.setItem(name, fromUrl!);
    const stored = sessionStorage.getItem(name);
    if (accept(stored)) return stored;
  } catch {
    // Storage can be unavailable (private mode); the URL still works.
  }
  return accept(fromUrl) ? fromUrl : null;
}

/**
 * The preview's simulated organizational level: `?simulasi-peran=` with
 * member, group-leader, section-head, manager, division-head or director, on
 * any TFT address, remembered for the browser tab. Defaults to Manager so every
 * journey can be tried; real permissions will come from CARE.
 */
export function previewRole(): TftSimulatedRole {
  const role = previewSwitch(ROLE_PARAM, isSimulatedRole);
  return isSimulatedRole(role) ? role : 'manager';
}

/**
 * SIMULATED TFT Administration access: `?simulasi-admin=ya` (off with
 * `tidak`), remembered for the browser tab. It is not a CARE permission; the
 * real Admin check belongs to CARE Admin.
 */
export function previewAdmin() {
  return previewSwitch(ADMIN_PARAM, (value) => value === 'ya' || value === 'tidak') === 'ya';
}

/** With live data there is no simulated Admin: TFT Administration is in CARE Admin. */
export const previewViewer = (session: Session | null): TftViewer | null =>
  session ? { id: session.account.id, admin: !TFT_LIVE_DATA && previewAdmin() } : null;

/*
 * One in-memory service per signed-in account for the whole page life, shared
 * by TFT and the CARE notification center. It outlives TFT remounts (the CARE
 * shell swaps layouts at its desktop breakpoint), so reports, drafts and read
 * states survive a resize; a reload still starts over. Another account gets
 * its own store.
 */
const services = new Map<string, MockTftReportService>();
const sessions = new Map<string, Session | null>();

export function previewServiceFor(session: Session | null) {
  const key = session?.account.id ?? 'anonim';
  sessions.set(key, session);
  let service = services.get(key);
  if (!service) {
    const current = () => sessions.get(key) ?? null;
    const reporter = reporterOf(session);
    service = createMockTftReportService({
      seed: sampleFeed(),
      records: previewRecords(session && reporter ? { ...reporter, id: session.account.id } : null),
      reporter: () => reporterOf(current()),
      viewer: () => previewViewer(current()),
      role: previewRole(),
    });
    services.set(key, service);
  }
  return service;
}

/* One CARE API client per signed-in account (live data, see tft-data-mode). */
const apiServices = new Map<string, TftReportService>();
function apiServiceFor(session: Session | null) {
  const key = session?.account.id ?? 'anonim';
  let service = apiServices.get(key);
  if (!service) {
    service = createTftApiService();
    apiServices.set(key, service);
  }
  return service;
}

/** The TFT service for the signed-in account: the CARE API, or the in-memory preview. */
export function usePreviewTftService(): TftReportService {
  const { session } = useAuth();
  return TFT_LIVE_DATA ? apiServiceFor(session) : previewServiceFor(session);
}
