import type { TftActivityId, TftOrganizationLevel } from '../home/tft-activities';
import type {
  TftLeaderboardQuery,
  TftLeaderboardResult,
  TftMonitoringQuery,
  TftMonitoringResult,
  TftOrgUnit,
  TftTrendResult,
} from '../monitoring/tft-monitoring-types';
import type { TftReportingPermissions } from './tft-authorization';
import type { TftLocationCatalog } from './tft-locations';
import type {
  TftAssessment,
  TftAssessmentOutcome,
  TftExceptionStatus,
  TftHistoryEntry,
  TftRecordKind,
} from './tft-records';
import type { TftShift } from './tft-shift';

/** A unit that can carry out an activity; `level` follows the activity's level. */
export type TftUnitOption = {
  id: string;
  name: string;
  level: TftOrganizationLevel;
  /** The unit's division, for division-specific rules (PAD locations). */
  divisionId: string | null;
};

/** One entry of a topic catalog. */
export type TftCatalogEntry = {
  id: string;
  name: string;
  /** An approved default topic; user-created entries are `false`. */
  approved?: boolean;
};

/**
 * A topic as a report carries it. `id: null` is a new topic the reporter
 * typed: it stays pending inside the report and only joins the catalog once
 * the report is accepted. The server resolves it by normalized name, so two
 * reports naming the same new topic create one entry.
 */
export type TftCatalogRef = { id: string | null; name: string };

/** The topic catalog of one activity plus this user's own usage of it. */
export type TftTopicCatalog = {
  entries: TftCatalogEntry[];
  /** How often the current user picked each entry id in accepted reports. */
  usage: Record<string, number>;
};

/** A place chosen from the standardized location catalog (no free text). */
export type TftReportLocation = {
  areaId: string;
  areaName: string;
  placeId: string;
  placeName: string;
};

/**
 * One activity report as the reporting flow submits it. Shift and topics are
 * required for Casual 5 Minute Talk and Jum’at Bersih; Manager Lunch has
 * neither (shift null, topics empty).
 */
export type TftReportInput = {
  activityId: TftActivityId;
  unit: TftUnitOption;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  shift: TftShift | null;
  location: TftReportLocation;
  topics: TftCatalogRef[];
  /** 0–300 characters. */
  summary: string;
  showSummaryInFeed: boolean;
  /** New photos, already compressed for upload (1–3 together with `draftPhotos`). */
  photos: File[];
  /** Photos already uploaded to the person's server draft, by id. */
  draftPhotos?: string[];
};

/**
 * A correction of a sent report (Edit Laporan). Activity type, owner and the
 * original submission time never change. Photos: the stored ones kept, in
 * order, then new files; 1–3 in total.
 */
export type TftReportUpdate = Omit<TftReportInput, 'activityId' | 'photos'> & {
  keptPhotos: string[];
  newPhotos: File[];
  /** Required when Admin corrects a report the owner can no longer change. */
  reason?: string;
};

/**
 * "Tidak Ada Kegiatan": the activity did not take place in the week of the
 * scheduled `date`. No location, topics or photos; a mandatory explanation
 * that Admin reviews.
 */
export type TftExceptionInput = {
  activityId: TftActivityId;
  unit: TftUnitOption;
  /** The obligation's scheduled date (Rabu, Kamis or Jum'at), YYYY-MM-DD. */
  date: string;
  /** Why the activity was not carried out; 10–300 characters. */
  reason: string;
};

/**
 * A valid report counts as completed; there is no approval step. An
 * explanation waits for Admin (`PENDING_REVIEW`).
 */
export type TftReportReceipt = {
  id: string;
  status: 'COMPLETED' | 'PENDING_REVIEW';
  submittedAt: string;
  activityId: TftActivityId;
  kind?: TftRecordKind;
  /** Set when the receipt confirms a correction rather than a new record. */
  edited?: boolean;
};

/**
 * Where a feed item comes from. `sample` is design demo content, `simulated`
 * a report sent in the local preview; only `live` is a real CARE record.
 */
export type TftRecordOrigin = 'sample' | 'simulated' | 'live';

/** Who sent a report, as "Dibuat oleh" shows it. */
export type TftReporter = { name: string; unitName: string | null };

/** One accepted report as Aktivitas (feed and detail) and the Home story show it. */
export type TftFeedItem = {
  id: string;
  activityId: TftActivityId;
  unitName: string;
  /** Activity date, YYYY-MM-DD. */
  date: string;
  /** Null for Manager Lunch and for reports that never recorded one. */
  shift: TftShift | null;
  /** Null for reports made before areas existed; never guessed. */
  areaName: string | null;
  locationName: string;
  topics: string[];
  /**
   * Null when the reporter chose not to show it ("Tampilkan ringkasan
   * kegiatan di feed Aktivitas"); then neither the feed nor the detail shows it.
   */
  summary: string | null;
  /** 1–5 documentation photos, in the order they were added. */
  photos: string[];
  reporter: TftReporter | null;
  /** The ORIGINAL submission time; edits never change it. */
  submittedAt: string;
  origin: TftRecordOrigin;
  /** `report` unless this is a "Tidak Ada Kegiatan" explanation. */
  kind?: TftRecordKind;
  /** The reporter's account; decides who may edit or delete. */
  ownerId?: string | null;
  /** Last correction, if any. */
  editedAt?: string | null;
  /** Explanations only: the reason and where Admin's review stands. */
  exception?: {
    reason: string;
    status: TftExceptionStatus;
    assessment: TftAssessment | null;
  };
};

/** A record with everything the edit forms need to start from. */
export type TftEditableRecord = {
  id: string;
  kind: TftRecordKind;
  activityId: TftActivityId;
  ownerId: string | null;
  submittedAt: string;
  unit: TftUnitOption;
  date: string;
  shift: TftShift | null;
  location: TftReportLocation | null;
  topics: TftCatalogRef[];
  summary: string;
  showSummaryInFeed: boolean;
  photos: string[];
  /** Explanations only. */
  reason: string;
  assessment: TftAssessment | null;
};

/** One record as TFT Administration lists it, deleted ones included. */
export type TftAdminRecord = {
  id: string;
  kind: TftRecordKind;
  activityId: TftActivityId;
  unitName: string;
  date: string;
  submittedAt: string;
  editedAt: string | null;
  origin: TftRecordOrigin;
  owner: (TftReporter & { id: string | null }) | null;
  deleted: { at: string; by: string; reason: string | null } | null;
  /** Report place, or null for explanations. */
  locationName: string | null;
  /** Explanations only. */
  reason: string | null;
  status: TftExceptionStatus | null;
  assessment: TftAssessment | null;
  history: TftHistoryEntry[];
};

export type TftAdminQuery = {
  kind?: TftRecordKind;
  /** Explanations: awaiting assessment or already assessed. */
  review?: 'menunggu' | 'dinilai';
  includeDeleted?: boolean;
};

export type TftAssessmentInput = { outcome: TftAssessmentOutcome; reason: string };

/** One TFT notification for the current person. */
export type TftNotification = {
  id: string;
  category: 'pengingat' | 'peninjauan';
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  /** Where selecting it leads, inside CARE. */
  link: string | null;
};

/** Narrows the feed: an activity-date month (YYYY-MM) and activity types. */
/** `month` (YYYY-MM) or `year`; neither means every report. */
export type TftFeedQuery = {
  month?: string;
  year?: number;
  /** Inclusive activity-date range, YYYY-MM-DD. */
  from?: string;
  to?: string;
  activities?: readonly TftActivityId[];
  /** `mine`: the current person's own records, explanations included. */
  scope?: 'all' | 'mine';
};

/**
 * Data access for TFT. The preview uses an in-memory mock; a CARE API client
 * can implement the same interface later.
 */
export interface TftReportService {
  /** What the current user may report; the server enforces it again on submit. */
  getReportingPermissions(): Promise<TftReportingPermissions>;
  listUnits(activityId: TftActivityId): Promise<TftUnitOption[]>;
  /** Areas and their canteens / locations (standardized master data). */
  getLocationCatalog(): Promise<TftLocationCatalog>;
  listTopics(activityId: TftActivityId): Promise<TftTopicCatalog>;
  /** Accepted reports the current user may see, newest submission first. */
  listFeed(query?: TftFeedQuery): Promise<TftFeedItem[]>;
  /** One accepted report, or null when it does not exist or is not visible. */
  getFeedItem(id: string): Promise<TftFeedItem | null>;
  /** Organization units TFT monitors (Divisi down to Section). */
  getOrganization(): Promise<TftOrgUnit[]>;
  /** Completion for one scope and period; computed by the server for real data. */
  getMonitoring(query: TftMonitoringQuery): Promise<TftMonitoringResult>;
  /** Monthly completion for one scope and year. */
  getTrend(query: Omit<TftMonitoringQuery, 'period'> & { year: number }): Promise<TftTrendResult>;
  /** Units of one level ranked by completion, using the same rules as Monitoring. */
  getLeaderboard(query: TftLeaderboardQuery): Promise<TftLeaderboardResult>;
  /** Rejects with `TftReportForbiddenError` when the user may not report the activity. */
  submit(input: TftReportInput): Promise<TftReportReceipt>;
  /** A record to correct, or null when missing or not visible to this person. */
  getEditable(id: string): Promise<TftEditableRecord | null>;
  /** Rejects with `TftAccessError` outside the owner's window (Admin excepted). */
  updateReport(id: string, update: TftReportUpdate): Promise<TftReportReceipt>;
  /** Soft delete with an audit entry; Admin must give a reason. */
  deleteRecord(id: string, reason?: string): Promise<void>;
  /** "Tidak Ada Kegiatan"; rejects a second record for the same obligation. */
  submitException(input: TftExceptionInput): Promise<TftReportReceipt>;
  updateException(
    id: string,
    input: Omit<TftExceptionInput, 'activityId'> & { adminReason?: string },
  ): Promise<TftReportReceipt>;
  /** TFT Administration (Admin only; simulated in the preview). */
  listRecords(query?: TftAdminQuery): Promise<TftAdminRecord[]>;
  getRecord(id: string): Promise<TftAdminRecord | null>;
  assessException(id: string, input: TftAssessmentInput): Promise<void>;
  /** This person's TFT notifications, newest first; due reminders are added on read. */
  listNotifications(): Promise<TftNotification[]>;
  setNotificationRead(id: string, read: boolean): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  /** Called after any change, so open screens can refresh. Returns an unsubscribe. */
  subscribe(listener: () => void): () => void;
  /**
   * Server drafts per account (BL-13). Absent in the in-memory preview, where
   * drafts last only until reload.
   */
  drafts?: TftDraftApi;
}

/** A stored draft: the form's fields as saved, plus photos already uploaded. */
export type TftServerDraft = {
  payload: Record<string, unknown>;
  photos: { id: string; url: string }[];
};

export interface TftDraftApi {
  /** The account's draft for one form key, or null. */
  load(key: string): Promise<TftServerDraft | null>;
  save(key: string, payload: Record<string, unknown>): Promise<void>;
  /** Deletes the draft and its photos that were never submitted. */
  discard(key: string): Promise<void>;
  addPhoto(key: string, photo: File): Promise<{ id: string; url: string }>;
  removePhoto(key: string, photoId: string): Promise<void>;
}

/** "Kantin 2, Karawang 3"; reports from before areas existed show the place alone. */
export function locationLabel(item: Pick<TftFeedItem, 'areaName' | 'locationName'>) {
  return item.areaName ? `${item.locationName}, ${item.areaName}` : item.locationName;
}
