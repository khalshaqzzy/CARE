import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { compressPhoto } from '../../../lib/compress-photo';
import type { TftActivityId } from '../home/tft-activities';
import { isoToDisplayDate } from './tft-datetime';
import { PHOTO_MAX } from './tft-report-options';
import { useTftReportService } from './tft-report-service';
import type {
  TftCatalogRef,
  TftDraftApi,
  TftEditableRecord,
  TftServerDraft,
  TftUnitOption,
} from './tft-report-types';
import {
  draftFromRecord,
  draftKey,
  emptyDraft,
  isDraftDirty,
  type TftReportDraft,
} from './tft-report-validation';
import type { TftShift } from './tft-shift';

/** A "Tidak Ada Kegiatan" explanation being written or corrected. */
export type TftExceptionDraft = {
  activityId: TftActivityId;
  /** The explanation being corrected, or null for a new one. */
  recordId: string | null;
  unit: TftUnitOption | null;
  /** The obligation's scheduled date as typed, DD/MM/YYYY ('' until filled). */
  date: string;
  reason: string;
  /** What the form started with, for the dirty check. */
  baseline: string;
};

export const exceptionDraftKey = (draft: Pick<TftExceptionDraft, 'activityId' | 'recordId'>) =>
  draft.recordId ? `edit:${draft.recordId}` : `exception:${draft.activityId}`;

const exceptionSnapshot = (draft: Omit<TftExceptionDraft, 'baseline'>) =>
  JSON.stringify([draft.unit?.id ?? null, draft.date, draft.reason]);

type DraftState = { report: TftReportDraft | null; exception: TftExceptionDraft | null };

type DraftApi = {
  draft: TftReportDraft | null;
  /** The open explanation form's draft, if any. */
  exception: TftExceptionDraft | null;
  /** True when either form holds unsent changes. */
  dirty: boolean;
  /** The form key the open draft belongs to (see `formKey`). */
  key: string | null;
  /**
   * Starts a fresh draft unless one for this activity is already open, so
   * moving between the steps never resets the captured defaults or edits.
   */
  start: (activityId: TftActivityId) => void;
  /** Starts a correction prefilled from the stored report, unless already open. */
  startEdit: (record: TftEditableRecord) => void;
  update: (
    patch: Partial<Omit<TftReportDraft, 'activityId' | 'photos' | 'defaults' | 'recordId'>>,
  ) => void;
  addPhotos: (files: File[]) => void;
  removePhoto: (id: string) => void;
  startException: (activityId: TftActivityId, record?: TftEditableRecord) => void;
  updateException: (patch: Partial<Pick<TftExceptionDraft, 'unit' | 'date' | 'reason'>>) => void;
  /** Closes both forms in memory; a server draft stays for next time (BL-13). */
  reset: () => void;
  /** Closes both forms and deletes their server drafts (sent, or "Batalkan"). */
  discard: () => void;
};

/* ---- Server drafts (BL-13): what is saved and how it comes back ---- */

const SAVE_DELAY_MS = 600;
type Json = Record<string, unknown>;
const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const option = (value: unknown) =>
  value && typeof value === 'object' && typeof (value as Json).id === 'string'
    ? (value as { id: string; name: string })
    : null;

const reportPayload = (draft: TftReportDraft): Json => ({
  unit: draft.unit,
  date: draft.date,
  shift: draft.shift,
  area: draft.area,
  place: draft.place,
  topics: draft.topics,
  summary: draft.summary,
  showSummaryInFeed: draft.showSummaryInFeed,
  keptPhotos: draft.photos.filter((photo) => !photo.file && !photo.draftId).map((p) => p.url),
});

/** The saved fields over a fresh or prefilled draft; draft photos come last. */
function restoreReport(base: TftReportDraft, saved: TftServerDraft): TftReportDraft {
  const data = saved.payload;
  const kept = Array.isArray(data.keptPhotos) ? (data.keptPhotos as unknown[]) : null;
  const stored = kept ? base.photos.filter((photo) => kept.includes(photo.url)) : base.photos;
  const drafted = saved.photos.map((photo) => ({
    id: `draft-${photo.id}`,
    file: null,
    url: photo.url,
    draftId: photo.id,
  }));
  const shift = data.shift === 'siang' || data.shift === 'malam' ? (data.shift as TftShift) : null;
  return {
    ...base,
    unit: (option(data.unit) as TftUnitOption | null) ?? base.unit,
    date: text(data.date, base.date),
    shift: 'shift' in data ? shift : base.shift,
    area: 'area' in data ? option(data.area) : base.area,
    place: 'place' in data ? option(data.place) : base.place,
    topics: Array.isArray(data.topics) ? (data.topics as TftCatalogRef[]) : base.topics,
    summary: text(data.summary, base.summary),
    showSummaryInFeed:
      typeof data.showSummaryInFeed === 'boolean' ? data.showSummaryInFeed : base.showSummaryInFeed,
    photos: [...stored, ...drafted].slice(0, PHOTO_MAX),
  };
}

/**
 * The drafts live in a small store kept per service instance, outside the
 * React tree. CARE swaps its shell at the desktop breakpoint, which remounts
 * TFT; the store keeps fields, chosen photos and (through the URL) the step.
 * With a CARE API service the fields are also saved to the person's server
 * draft and photos uploaded as they are chosen, so a reload, another device
 * or a new login continues where they left off. The preview keeps memory only.
 */
class DraftStore {
  state: DraftState = { report: null, exception: null };
  drafts: TftDraftApi | undefined;
  /** Keys whose server draft is still loading; nothing is saved over them yet. */
  hydrating = new Set<string>();
  /** Keys discarded on purpose, so a late photo upload is not kept. */
  discarded = new Set<string>();
  /** Local photo ids removed while their upload was still running. */
  removedLocal = new Set<string>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private listeners = new Set<() => void>();
  private urls = new Set<string>();

  schedule(key: string, payload: Json | null) {
    const drafts = this.drafts;
    if (!drafts || this.hydrating.has(key)) return;
    this.cancel(key);
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        const request = payload ? drafts.save(key, payload) : drafts.discard(key);
        request.catch(() => undefined);
      }, SAVE_DELAY_MS),
    );
  }
  cancel(key: string) {
    const timer = this.timers.get(key);
    if (timer) clearTimeout(timer);
    this.timers.delete(key);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.state;

  set(next: Partial<DraftState>) {
    this.state = { ...this.state, ...next };
    for (const listener of [...this.listeners]) listener();
  }
  track(url: string) {
    this.urls.add(url);
  }
  release(url: string) {
    if (!this.urls.has(url)) return;
    URL.revokeObjectURL(url);
    this.urls.delete(url);
  }
  releaseAll() {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls.clear();
  }
}

const stores = new WeakMap<object, DraftStore>();
function storeFor(owner: { drafts?: TftDraftApi }) {
  let store = stores.get(owner);
  if (!store) {
    store = new DraftStore();
    store.drafts = owner.drafts;
    stores.set(owner, store);
  }
  return store;
}

const DraftContext = createContext<DraftApi | null>(null);

let photoSequence = 0;

/**
 * Holds the report or explanation being written while the person moves
 * between steps, and across the desktop/mobile switch. With the CARE API the
 * draft is also kept on the server (see `DraftStore`).
 */
export function TftReportDraftProvider({ children }: { children: ReactNode }) {
  const service = useTftReportService();
  const store = storeFor(service);
  const { report: draft, exception } = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
    store.snapshot,
  );

  const api = useMemo<DraftApi>(() => {
    const exceptionDirty =
      exception !== null && exceptionSnapshot(exception) !== exception.baseline;

    /** Saves the open report draft, or drops the server copy once it is back to its defaults. */
    const saveReport = (next: TftReportDraft) =>
      store.schedule(draftKey(next), isDraftDirty(next) ? reportPayload(next) : null);
    const saveException = (next: TftExceptionDraft) =>
      store.schedule(
        exceptionDraftKey(next),
        exceptionSnapshot(next) !== next.baseline
          ? { unit: next.unit, date: next.date, reason: next.reason }
          : null,
      );

    /** Loads the server draft for `key` into the open form, unless the person already typed. */
    const hydrate = (key: string, apply: (saved: TftServerDraft) => void) => {
      const drafts = store.drafts;
      if (!drafts) return;
      store.discarded.delete(key);
      store.hydrating.add(key);
      drafts
        .load(key)
        .then((saved) => {
          store.hydrating.delete(key);
          if (saved) apply(saved);
        })
        .catch(() => store.hydrating.delete(key));
    };

    const uploadPhoto = async (key: string, localId: string, file: File) => {
      const drafts = store.drafts;
      if (!drafts) return;
      try {
        const stored = await drafts.addPhoto(key, await compressPhoto(file));
        const current = store.state.report;
        const photo = current && draftKey(current) === key ? current.photos : null;
        const index = photo?.findIndex((item) => item.id === localId) ?? -1;
        if (current && photo && index >= 0) {
          store.release(photo[index]!.url);
          const photos = [...photo];
          photos[index] = { id: localId, file: null, url: stored.url, draftId: stored.id };
          store.set({ report: { ...current, photos } });
        } else if (store.removedLocal.has(localId) || store.discarded.has(key)) {
          // Removed or discarded while uploading: the server copy goes too.
          await drafts.removePhoto(key, stored.id).catch(() => undefined);
        }
      } catch {
        // Upload failed: the photo stays local and is sent with the report.
      } finally {
        store.removedLocal.delete(localId);
      }
    };

    return {
      draft,
      exception,
      dirty: (draft ? isDraftDirty(draft) : false) || exceptionDirty,
      key: draft ? draftKey(draft) : exception ? exceptionDraftKey(exception) : null,
      start: (activityId) => {
        const current = store.state.report;
        const key = `new:${activityId}`;
        if (current && draftKey(current) === key) return;
        store.releaseAll();
        store.set({ report: emptyDraft(activityId), exception: null });
        hydrate(key, (saved) => {
          const open = store.state.report;
          if (open && draftKey(open) === key && !isDraftDirty(open))
            store.set({ report: restoreReport(open, saved) });
        });
      },
      startEdit: (record) => {
        const current = store.state.report;
        if (current && current.recordId === record.id) return;
        store.releaseAll();
        const base = draftFromRecord(record);
        store.set({ report: base, exception: null });
        hydrate(draftKey(base), (saved) => {
          const open = store.state.report;
          if (open && open.recordId === record.id && !isDraftDirty(open))
            store.set({ report: restoreReport(open, saved) });
        });
      },
      update: (patch) => {
        const current = store.state.report;
        if (!current) return;
        const next = { ...current, ...patch };
        store.set({ report: next });
        saveReport(next);
      },
      addPhotos: (files) => {
        const current = store.state.report;
        if (!current) return;
        const added = files.map((file) => {
          const url = URL.createObjectURL(file);
          store.track(url);
          photoSequence += 1;
          return { id: `photo-${photoSequence}`, file, url };
        });
        const next = { ...current, photos: [...current.photos, ...added] };
        store.set({ report: next });
        saveReport(next);
        const key = draftKey(next);
        for (const photo of added) void uploadPhoto(key, photo.id, photo.file);
      },
      removePhoto: (id) => {
        const current = store.state.report;
        const photo = current?.photos.find((item) => item.id === id);
        if (!current || !photo) return;
        // Stored photos have no preview of ours to release.
        if (photo.file) {
          store.release(photo.url);
          store.removedLocal.add(id);
        }
        if (photo.draftId)
          void store.drafts?.removePhoto(draftKey(current), photo.draftId).catch(() => undefined);
        const next = { ...current, photos: current.photos.filter((item) => item.id !== id) };
        store.set({ report: next });
        saveReport(next);
      },
      startException: (activityId, record) => {
        const current = store.state.exception;
        const recordId = record?.id ?? null;
        if (current && exceptionDraftKey(current) === exceptionDraftKey({ activityId, recordId }))
          return;
        const fields = record
          ? { unit: record.unit, date: isoToDisplayDate(record.date), reason: record.reason }
          : { unit: null, date: '', reason: '' };
        const next = { activityId, recordId, ...fields };
        const key = exceptionDraftKey(next);
        store.releaseAll();
        store.set({ report: null, exception: { ...next, baseline: exceptionSnapshot(next) } });
        hydrate(key, (saved) => {
          const open = store.state.exception;
          if (!open || exceptionDraftKey(open) !== key || exceptionSnapshot(open) !== open.baseline)
            return;
          const data = saved.payload;
          store.set({
            exception: {
              ...open,
              unit: (option(data.unit) as TftUnitOption | null) ?? open.unit,
              date: text(data.date, open.date),
              reason: text(data.reason, open.reason),
            },
          });
        });
      },
      updateException: (patch) => {
        const current = store.state.exception;
        if (!current) return;
        const next = { ...current, ...patch };
        store.set({ exception: next });
        saveException(next);
      },
      reset: () => {
        store.releaseAll();
        store.set({ report: null, exception: null });
      },
      discard: () => {
        const { report, exception: open } = store.state;
        const keys = [report && draftKey(report), open && exceptionDraftKey(open)];
        for (const key of keys) {
          if (!key) continue;
          store.cancel(key);
          store.discarded.add(key);
          void store.drafts?.discard(key).catch(() => undefined);
        }
        store.releaseAll();
        store.set({ report: null, exception: null });
      },
    };
  }, [draft, exception, store]);
  return <DraftContext.Provider value={api}>{children}</DraftContext.Provider>;
}

export function useTftReportDraft() {
  const api = useContext(DraftContext);
  if (!api) throw new Error('TftReportDraftProvider is missing');
  return api;
}
