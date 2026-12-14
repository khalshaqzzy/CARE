import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AccountKind,
  AttachmentPurpose,
  AttachmentState,
  Prisma,
  TftActivity,
  TftRecordKind,
  TftUnitLevel,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { AuthActor } from '../auth/auth.types';
import { PolicyService } from '../auth/policy.service';
import { AppError, badRequest, conflict, forbiddenAsNotFound } from '../common/errors';
import { parse } from '../common/validation';
import { loadConfig } from '../config';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma.service';
import { TFT_ACTIVITIES, tftActivity, type TftActivityId } from './rules/tft-activities';
import {
  ALL_ACTIVITIES,
  leaderboardResult,
  monitoringResult,
  trendResult,
  weekStart,
  type DoneCheck,
} from './rules/tft-completion';
import { dbDate, isIsoDate, isoOf, isoToDisplayDate, jakartaToday } from './rules/tft-datetime';
import { masterLocationCatalog, placeLabel, placeOptions } from './rules/tft-locations';
import type { TftOrgUnit, TftPeriod } from './rules/tft-monitoring-types';
import {
  ACCESS_MESSAGES,
  ASSESSMENT_LABELS,
  EXCEPTION_STATUS_LABELS,
  adminReasonProblem,
  exceptionDateProblem,
  exceptionReasonProblem,
  exceptionStatus,
  recordAccess,
  type TftAssessment,
  type TftFieldChange,
  type TftHistoryEntry,
  type TftObligationState,
} from './rules/tft-records';
import {
  CATALOG_NAME_MAX,
  PHOTO_MAX,
  PHOTO_MIN,
  SHIFT_LABELS,
  SUMMARY_MAX,
  TFT_TOPIC_CATEGORIES,
  nameKey,
  needsCategory,
  needsShift,
  normalizeName,
} from './rules/tft-options';
import {
  ACTIVITY_IDS,
  activityFromDb,
  activityToDb,
  historyFromDb,
  historyToDb,
  kindFromDb,
  kindToDb,
  outcomeFromDb,
  outcomeToDb,
  shiftFromDb,
  shiftToDb,
} from './tft-mapping';
import { TftDraftService } from './tft-drafts.service';
import { TftLaunchService } from './tft-launch.service';
import { TftNotifyService } from './tft-notify.service';
import { REQUIRED_LEVEL, TftOrgService, divisionUnitId, type TftUnit } from './tft-org.service';

/* ---- Errors the TFT client maps to its own (see web-voice tft-api-service) ---- */

export const tftForbidden = (activityId: TftActivityId) =>
  new AppError(
    'TFT_REPORT_FORBIDDEN',
    'Anda tidak memiliki akses untuk melaporkan kegiatan ini.',
    HttpStatus.FORBIDDEN,
    [],
    { activityId },
  );
const accessDenied = (message: string) =>
  new AppError('TFT_ACCESS_DENIED', message, HttpStatus.FORBIDDEN);
const obligationTaken = () =>
  conflict(
    'TFT_OBLIGATION_TAKEN',
    'Kegiatan ini sudah memiliki laporan atau keterangan untuk minggu tersebut.',
  );
const invalid = (message: string) => badRequest('TFT_INVALID', message);

/** Idempotency claim states: a claimed key holds 102 until its response is stored. */
const IDEMPOTENCY_PENDING = 102;
const IDEMPOTENCY_WAIT_MS = 20_000;
const IDEMPOTENCY_STALE_MS = 120_000;
/** Distinct monitoring/trend/leaderboard queries kept for reuse. */
const SHARED_RESULTS_MAX = 64;

/* ---- Request shapes ---- */

const activitySchema = z.enum(['manager-lunch', 'casual-talk', 'jumat-bersih']);
const isoDate = z.string().refine(isIsoDate, 'Tanggal tidak valid.');
const topicRef = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().max(200),
});
const reportFields = z.object({
  unitId: z.string().min(1).max(80),
  date: isoDate,
  shift: z.enum(['siang', 'malam']).nullable(),
  location: z.object({ areaId: z.string().max(40), placeId: z.string().max(80) }),
  topics: z.array(topicRef).max(20),
  summary: z.string().max(SUMMARY_MAX),
  showSummaryInFeed: z.boolean(),
  /** Photos already uploaded to the person's server draft (BL-13), in order. */
  draftPhotos: z.array(z.string().uuid()).max(PHOTO_MAX).default([]),
});
const reportSchema = reportFields.extend({ activityId: activitySchema });
const reportUpdateSchema = reportFields.extend({
  keptPhotos: z.array(z.string().max(300)).max(PHOTO_MAX),
});
const explanationSchema = z.object({
  activityId: activitySchema,
  unitId: z.string().min(1).max(80),
  date: z.string().max(20),
  reason: z.string().max(1000),
});
const explanationUpdateSchema = explanationSchema.omit({ activityId: true });
const adminReportSchema = z.object({
  unitId: z.string().min(1).max(80),
  date: isoDate,
  shift: z.enum(['siang', 'malam']).nullable(),
  summary: z.string().max(SUMMARY_MAX),
  showSummaryInFeed: z.boolean(),
  reason: z.string().max(1000),
});
const adminExplanationSchema = explanationUpdateSchema.extend({
  adminReason: z.string().max(1000),
});
const assessmentSchema = z.object({
  outcome: z.enum(['terlaksana', 'tidak-terlaksana', 'pengecualian']),
  reason: z.string().max(1000),
});
const reasonSchema = z.object({ reason: z.string().max(1000).optional() });
const csvActivities = z
  .string()
  .optional()
  .transform((value) => (value ? value.split(',').filter(Boolean) : undefined))
  .pipe(z.array(activitySchema).optional());
const feedQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  activities: csvActivities,
  scope: z.enum(['all', 'mine']).optional(),
});
const periodQuery = z.object({
  period: z.enum(['month', 'year', 'range']),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  unitId: z.string().max(80).optional(),
  activities: csvActivities,
});
const trendQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  unitId: z.string().max(80).optional(),
  activities: csvActivities,
});
const adminQuery = z.object({
  kind: z.enum(['report', 'exception']).optional(),
  review: z.enum(['menunggu', 'dinilai']).optional(),
  includeDeleted: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

/* ---- Stored record shape ---- */

const recordInclude = {
  topics: { include: { topic: true }, orderBy: { position: 'asc' } },
  assessments: { where: { supersededAt: null }, orderBy: { assessedAt: 'desc' }, take: 1 },
  history: { orderBy: [{ at: 'asc' }, { id: 'asc' }] },
  attachments: {
    where: { state: { in: [AttachmentState.READY, AttachmentState.REFERENCED] } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  },
} satisfies Prisma.TftRecordInclude;
type RecordRow = Prisma.TftRecordGetPayload<{ include: typeof recordInclude }>;
type Tx = Prisma.TransactionClient;

export const PHOTO_BASE = '/api/v1/tft/photos';
export const ADMIN_PHOTO_BASE = '/api/v1/admin/tft/photos';
const ADMIN_LIST_LIMIT = 500;
const FEED_LIMIT = 1000;

const unitLevelOf = (unit: TftUnit) =>
  unit.level === 'Section' ? TftUnitLevel.SECTION : TftUnitLevel.DEPARTMENT;
const unitOption = (unit: TftUnit) => ({
  id: unit.id,
  name: unit.name,
  level: unit.level as 'Department' | 'Section',
  divisionId: unit.divisionId,
});
const storedUnit = (row: RecordRow) => ({
  id: row.unitKey,
  name: row.unitName,
  level: row.unitLevel === TftUnitLevel.SECTION ? ('Section' as const) : ('Department' as const),
  divisionId: divisionUnitId(row.directorate, row.divisionName),
});
const assessmentOf = (row: RecordRow): TftAssessment | null => {
  const current = row.assessments[0];
  return current
    ? {
        outcome: outcomeFromDb(current.outcome),
        reason: current.reason,
        by: current.actorName,
        at: current.assessedAt.toISOString(),
      }
    : null;
};
const historyOf = (row: RecordRow): TftHistoryEntry[] =>
  row.history.map((entry) => ({
    at: entry.at.toISOString(),
    actor: { id: entry.actorId, name: entry.actorName, admin: entry.actorAdmin },
    action: historyFromDb(entry.action),
    ...(entry.changes ? { changes: entry.changes as TftFieldChange[] } : {}),
    ...(entry.previous ? { previous: entry.previous } : {}),
    ...(entry.next ? { next: entry.next } : {}),
    ...(entry.reason ? { reason: entry.reason } : {}),
  }));
const requestHash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/**
 * Time for Team records on CARE (PRD §49, TFT Business Rules Master, INT
 * register in .agent/tftIntegrationPlan.md). The server decides every rule
 * again whatever the client allowed: reporting scope, place catalog, photo
 * count, the owner's 24-hour window, one explanation per obligation, Admin
 * reasons, and completion.
 */
@Injectable()
export class TftService {
  private topicsReady?: Promise<void>;
  private readonly results = new Map<string, { version: string; value: Promise<unknown> }>();
  private readonly modelIds = new WeakMap<object, number>();
  private modelCount = 0;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PolicyService) private readonly policy: PolicyService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(TftOrgService) private readonly org: TftOrgService,
    @Inject(TftNotifyService) private readonly notify: TftNotifyService,
    @Inject(TftDraftService) private readonly drafts: TftDraftService,
    @Inject(TftLaunchService) private readonly launch: TftLaunchService,
  ) {}

  /* ---- Reading options ------------------------------------------------ */

  /**
   * Who may report what. Before the effective start date (or while it is
   * unset) nobody may, and `notStarted` says from when reporting opens.
   */
  async permissions(actor: AuthActor) {
    const { reportingActive, startDate } = await this.launch.state();
    const entries = await Promise.all(
      ACTIVITY_IDS.map(async (id) => {
        const units = reportingActive ? await this.org.reportableUnits(actor, id) : [];
        return [
          id,
          units.length ? { allowed: true } : { allowed: false, requiredLevel: REQUIRED_LEVEL[id] },
        ] as const;
      }),
    );
    return {
      ...Object.fromEntries(entries),
      ...(reportingActive ? {} : { notStarted: { startDate } }),
    };
  }

  async units(actor: AuthActor, activity: unknown) {
    const activityId = parse(activitySchema, activity);
    return (await this.org.reportableUnits(actor, activityId)).map(unitOption);
  }

  locations() {
    return masterLocationCatalog();
  }

  private ensureTopics() {
    this.topicsReady ??= this.prisma.tftTopic
      .createMany({
        data: TFT_ACTIVITIES.flatMap((activity) =>
          TFT_TOPIC_CATEGORIES[activity.id].map((name, index) => ({
            activity: activityToDb(activity.id),
            name,
            nameKey: nameKey(name),
            approved: true,
            sortOrder: index,
          })),
        ),
        skipDuplicates: true,
      })
      .then(() => undefined)
      .catch((error: unknown) => {
        this.topicsReady = undefined;
        throw error;
      });
    return this.topicsReady;
  }

  async topics(actor: AuthActor, activity: unknown) {
    const activityId = parse(activitySchema, activity);
    await this.ensureTopics();
    const [entries, used] = await Promise.all([
      this.prisma.tftTopic.findMany({
        where: { activity: activityToDb(activityId) },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.tftRecordTopic.groupBy({
        by: ['topicId'],
        where: {
          record: {
            ownerId: actor.accountId,
            activity: activityToDb(activityId),
            kind: TftRecordKind.REPORT,
            deletedAt: null,
          },
        },
        _count: { topicId: true },
      }),
    ]);
    return {
      entries: entries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        approved: entry.approved,
      })),
      usage: Object.fromEntries(used.map((row) => [row.topicId, row._count.topicId])),
    };
  }

  /* ---- Feed (Aktivitas, Home story) ----------------------------------- */

  private feedItem(row: RecordRow) {
    const report = row.kind === TftRecordKind.REPORT;
    const assessment = assessmentOf(row);
    return {
      id: row.id,
      activityId: activityFromDb(row.activity),
      unitName: row.unitName,
      date: isoOf(row.activityDate),
      shift: report ? shiftFromDb(row.shift) : null,
      areaName: report ? row.areaName : null,
      locationName: row.placeName ?? '',
      topics: row.topics.map((item) => item.topic.name),
      summary: report && row.showSummary && row.summary ? row.summary : null,
      photos: row.attachments.map((photo) => `${PHOTO_BASE}/${photo.id}`),
      reporter: { name: row.ownerName, unitName: row.ownerUnitName },
      submittedAt: row.submittedAt.toISOString(),
      origin: 'live' as const,
      kind: kindFromDb(row.kind),
      ownerId: row.ownerId,
      editedAt: row.editedAt?.toISOString() ?? null,
      ...(report
        ? {}
        : {
            exception: {
              reason: row.reason ?? '',
              status: exceptionStatus(assessment),
              assessment,
            },
          }),
    };
  }

  /** Live reports for everyone; an explanation only for its owner (INT-15). */
  private visibleTo(
    row: { kind: TftRecordKind; deletedAt: Date | null; ownerId: string },
    actor: AuthActor,
  ) {
    if (row.deletedAt) return false;
    return row.kind === TftRecordKind.REPORT || row.ownerId === actor.accountId;
  }

  async feed(actor: AuthActor, query: unknown) {
    const q = parse(feedQuerySchema, query ?? {});
    const ranges: Prisma.TftRecordWhereInput[] = [];
    if (q.month) {
      const [y, m] = q.month.split('-').map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      ranges.push({
        activityDate: { gte: dbDate(`${q.month}-01`), lte: dbDate(`${q.month}-${last}`) },
      });
    }
    if (q.year !== undefined)
      ranges.push({
        activityDate: { gte: dbDate(`${q.year}-01-01`), lte: dbDate(`${q.year}-12-31`) },
      });
    if (q.from) ranges.push({ activityDate: { gte: dbDate(q.from) } });
    if (q.to) ranges.push({ activityDate: { lte: dbDate(q.to) } });
    const rows = await this.prisma.tftRecord.findMany({
      where: {
        deletedAt: null,
        ...(q.scope === 'mine' ? { ownerId: actor.accountId } : { kind: TftRecordKind.REPORT }),
        ...(q.activities ? { activity: { in: q.activities.map(activityToDb) } } : {}),
        AND: ranges,
      },
      include: recordInclude,
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      take: FEED_LIMIT,
    });
    return rows.map((row) => this.feedItem(row));
  }

  async feedItemById(actor: AuthActor, id: string) {
    const row = await this.prisma.tftRecord.findUnique({ where: { id }, include: recordInclude });
    if (!row || !this.visibleTo(row, actor)) throw forbiddenAsNotFound();
    return this.feedItem(row);
  }

  /* ---- Monitoring, Trend, Leaderboard ---------------------------------- */

  async organization() {
    return (await this.org.model()).units.map(orgUnit);
  }

  private async monitoringInputs(
    activities: readonly TftActivityId[] | undefined,
    from: string,
    to: string,
  ) {
    const [model, exists] = await Promise.all([this.org.model(), this.org.existence()]);
    const start = await this.launch.startDate();
    const live = {
      deletedAt: null,
      weekStart: { gte: dbDate(weekStart(from)), lte: dbDate(weekStart(to)) },
    };
    // Reports only need their obligation; assessments are read for explanations alone.
    const [reports, explanations] = await Promise.all([
      this.prisma.tftRecord.findMany({
        where: { ...live, kind: TftRecordKind.REPORT },
        select: { activity: true, unitKey: true, weekStart: true },
        distinct: ['activity', 'unitKey', 'weekStart'],
      }),
      this.prisma.tftRecord.findMany({
        where: { ...live, kind: TftRecordKind.EXPLANATION },
        select: {
          activity: true,
          unitKey: true,
          weekStart: true,
          assessments: { where: { supersededAt: null }, select: { outcome: true }, take: 1 },
        },
      }),
    ]);
    const obligation = (row: { unitKey: string; activity: TftActivity; weekStart: Date }) =>
      `${row.unitKey}|${activityFromDb(row.activity)}|${isoOf(row.weekStart)}`;
    const states = new Map<string, TftObligationState>();
    for (const row of reports) states.set(obligation(row), 'done');
    for (const row of explanations) {
      const key = obligation(row);
      if (states.get(key) === 'done') continue;
      const outcome = row.assessments[0]?.outcome;
      const assessed = outcome ? outcomeFromDb(outcome) : null;
      states.set(
        key,
        assessed === 'terlaksana'
          ? 'done'
          : assessed === 'tidak-terlaksana'
            ? 'missed'
            : assessed === 'pengecualian'
              ? 'exempt'
              : 'pending',
      );
    }
    const isDone: DoneCheck = (unitId, activityId, scheduled) => {
      // No obligation counts before the effective start date, or at all while it is unset.
      if (!start || scheduled < start) return 'exempt';
      if (!exists(unitId, scheduled)) return 'exempt';
      const state = states.get(`${unitId}|${activityId}|${weekStart(scheduled)}`);
      return state && state !== 'pending' ? state : null;
    };
    return {
      units: model.units.map(orgUnit),
      today: jakartaToday(),
      activities: activities?.length ? activities : ALL_ACTIVITIES,
      isDone,
    };
  }

  private period(q: z.infer<typeof periodQuery>): TftPeriod {
    if (q.period === 'month' && q.month) return { kind: 'month', month: q.month };
    if (q.period === 'year' && q.year) return { kind: 'year', year: q.year };
    if (q.period === 'range' && q.from && q.to && q.from <= q.to)
      return { kind: 'range', from: q.from, to: q.to };
    throw invalid('Periode tidak valid.');
  }

  private bounds(period: TftPeriod, withPreviousMonth = false): [string, string] {
    if (period.kind === 'year') return [`${period.year}-01-01`, `${period.year}-12-31`];
    if (period.kind === 'range') return [period.from, period.to];
    const [y, m] = period.month.split('-').map(Number);
    const first = withPreviousMonth
      ? new Date(Date.UTC(y, m - 2, 1))
      : new Date(Date.UTC(y, m - 1, 1));
    return [
      first.toISOString().slice(0, 10),
      new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
    ];
  }

  async monitoring(query: unknown) {
    const q = parse(periodQuery, query ?? {});
    const period = this.period(q);
    const [from, to] = this.bounds(period, true);
    return this.shared(['monitoring', q], from, to, async () => {
      const inputs = await this.monitoringInputs(q.activities, from, to);
      return monitoringResult({ ...inputs, period }, q.unitId || null);
    });
  }

  async trend(query: unknown) {
    const q = parse(trendQuery, query ?? {});
    const [from, to] = [`${q.year}-01-01`, `${q.year}-12-31`];
    return this.shared(['trend', q], from, to, async () => {
      const inputs = await this.monitoringInputs(q.activities, from, to);
      return trendResult(inputs, q.unitId || null, q.year);
    });
  }

  async leaderboard(query: unknown) {
    const q = parse(periodQuery, query ?? {});
    const period = this.period(q);
    const [from, to] = this.bounds(period);
    return this.shared(['leaderboard', q], from, to, async () => {
      const inputs = await this.monitoringInputs(q.activities, from, to);
      return leaderboardResult({ ...inputs, period }, 'Divisi');
    });
  }

  /**
   * Monitoring, trend and leaderboard are the same for every viewer, so one
   * computation serves everyone asking at once and is reused until a record in
   * the period changes (every write adds a record or bumps its version), the
   * organization model is rebuilt or the date rolls over.
   */
  private async shared<T>(
    query: readonly unknown[],
    from: string,
    to: string,
    compute: () => Promise<T>,
  ): Promise<T> {
    const [model, start, fingerprint] = await Promise.all([
      this.org.model(),
      this.launch.startDate(),
      this.prisma.$queryRaw<{ n: bigint; v: bigint | null }[]>`
        SELECT count(*) AS n, sum(version) AS v FROM "TftRecord"
        WHERE "weekStart" BETWEEN ${weekStart(from)}::date AND ${weekStart(to)}::date`,
    ]);
    let modelId = this.modelIds.get(model);
    if (modelId === undefined) this.modelIds.set(model, (modelId = ++this.modelCount));
    const key = JSON.stringify(query);
    const version = `${modelId}|${start}|${jakartaToday()}|${fingerprint[0]?.n}|${fingerprint[0]?.v}`;
    const hit = this.results.get(key);
    if (hit?.version === version) return hit.value as Promise<T>;
    const value = compute();
    this.results.delete(key);
    this.results.set(key, { version, value });
    if (this.results.size > SHARED_RESULTS_MAX)
      this.results.delete(this.results.keys().next().value as string);
    value.catch(() => {
      if (this.results.get(key)?.value === value) this.results.delete(key);
    });
    return value;
  }

  /* ---- Shared write helpers ------------------------------------------ */

  private async actorName(actor: AuthActor) {
    const account = await this.prisma.userAccount.findUnique({
      where: { id: actor.accountId },
      select: { displayName: true },
    });
    return account?.displayName ?? actor.username;
  }

  /** "Dibuat oleh": the reporter's most specific unit. */
  private ownerUnitName(actor: AuthActor) {
    return actor.department ?? actor.section ?? actor.division ?? null;
  }

  private checkPlace(
    activityId: TftActivityId,
    unit: TftUnit,
    location: { areaId: string; placeId: string },
  ) {
    const catalog = masterLocationCatalog();
    const area = catalog.areas.find((item) => item.id === location.areaId);
    const offered = placeOptions(catalog, activityId, location.areaId, unit.divisionId);
    const place =
      offered.status === 'ready'
        ? offered.places.find((item) => item.id === location.placeId)
        : undefined;
    if (!area || !place) throw invalid('Lokasi tidak tersedia untuk kegiatan dan unit ini.');
    return {
      areaId: area.id,
      areaName: area.name,
      placeId: place.id,
      placeName: placeLabel(place),
    };
  }

  private checkReportFields(
    activityId: TftActivityId,
    fields: z.infer<typeof reportFields>,
    today = jakartaToday(),
  ) {
    if (fields.date > today) throw invalid('Tanggal tidak boleh di masa depan.');
    if (needsShift(activityId) !== (fields.shift !== null))
      throw invalid(needsShift(activityId) ? 'Pilih shift.' : 'Kegiatan ini tidak memakai shift.');
    if (needsCategory(activityId) && !fields.topics.length)
      throw invalid('Pilih minimal 1 kategori topik.');
    if (!needsCategory(activityId) && fields.topics.length)
      throw invalid('Kegiatan ini tidak memakai topik.');
  }

  /** Catalog entries for the report's topics; a new name joins the catalog (BL: never duplicated). */
  private async resolveTopics(
    tx: Tx,
    activityId: TftActivityId,
    refs: z.infer<typeof topicRef>[],
    actor: AuthActor,
  ) {
    await this.ensureTopics();
    const ids: string[] = [];
    for (const ref of refs) {
      let topicId: string;
      if (ref.id) {
        const topic = await tx.tftTopic.findFirst({
          where: { id: ref.id, activity: activityToDb(activityId) },
          select: { id: true },
        });
        if (!topic) throw invalid('Topik tidak ditemukan.');
        topicId = topic.id;
      } else {
        const name = normalizeName(ref.name);
        if (!name) throw invalid('Nama topik tidak boleh kosong.');
        if (name.length > CATALOG_NAME_MAX)
          throw invalid(`Topik maksimal ${CATALOG_NAME_MAX} karakter.`);
        const topic = await tx.tftTopic.upsert({
          where: {
            activity_nameKey: { activity: activityToDb(activityId), nameKey: nameKey(name) },
          },
          update: {},
          create: {
            activity: activityToDb(activityId),
            name,
            nameKey: nameKey(name),
            approved: false,
            createdById: actor.accountId,
          },
          select: { id: true },
        });
        topicId = topic.id;
      }
      if (!ids.includes(topicId)) ids.push(topicId);
    }
    return ids;
  }

  private async audit(
    tx: Tx,
    actor: AuthActor,
    action: string,
    recordId: string,
    summary: Record<string, unknown>,
    reason?: string | null,
  ) {
    await tx.auditEvent.create({
      data: {
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        action,
        result: 'SUCCESS',
        resourceType: 'TFT_RECORD',
        resourceId: recordId,
        summary: summary as Prisma.InputJsonValue,
        reason: reason ?? null,
        correlationId: `tft:${recordId}`,
        releaseSha: loadConfig().RELEASE_SHA,
      },
    });
  }

  /** Serializes writes that decide one unit's obligation for one week. */
  private lockObligation(tx: Tx, activityId: TftActivityId, unitKey: string, date: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tft|${activityId}|${unitKey}|${weekStart(date)}`}))`;
  }

  private async liveRecordsFor(
    tx: Tx,
    activityId: TftActivityId,
    unitKey: string,
    date: string,
    kinds: TftRecordKind[],
    except: string | null,
  ) {
    return tx.tftRecord.findMany({
      where: {
        activity: activityToDb(activityId),
        unitKey,
        weekStart: dbDate(weekStart(date)),
        deletedAt: null,
        kind: { in: kinds },
        ...(except ? { id: { not: except } } : {}),
      },
      include: recordInclude,
    });
  }

  /**
   * Admin hears when a change touches an obligation with an explanation:
   * the report now decides it, or the assessment applies again.
   */
  private async notifyAffected(
    actor: AuthActor,
    recordId: string,
    activityId: TftActivityId,
    weeks: { unitKey: string; date: string }[],
    what: string,
    version: number,
  ) {
    if (actor.capabilities.includes('CARE_ADMIN')) return;
    const seen = new Set<string>();
    for (const { unitKey, date } of weeks)
      for (const exception of await this.liveRecordsFor(
        this.prisma,
        activityId,
        unitKey,
        date,
        [TftRecordKind.EXPLANATION],
        recordId,
      )) {
        if (seen.has(exception.id)) continue;
        seen.add(exception.id);
        await this.notify.notifyAdmins(`affected:${exception.id}:${recordId}:${version}`, {
          title: exception.assessments.length
            ? 'Perubahan memengaruhi penilaian'
            : 'Perubahan pada kegiatan yang sedang ditinjau',
          body: `${what} · ${TftNotifyService.subject(activityId, exception.unitName, isoOf(exception.activityDate))}`,
          link: `/tft/records/${exception.id}`,
        });
      }
  }

  private async idempotent<T>(
    actor: AuthActor,
    scope: string,
    key: string | undefined,
    body: unknown,
    run: () => Promise<T>,
  ): Promise<T> {
    const trimmed = key?.trim();
    if (!trimmed) return run();
    if (trimmed.length > 100)
      throw badRequest('IDEMPOTENCY_KEY_INVALID', 'Idempotency-Key is too long');
    const hash = requestHash(body);
    const where = {
      accountId_scope_key: { accountId: actor.accountId, scope, key: trimmed },
    };
    // Claim the key before doing the work, so a retry sent while the first
    // request is still running waits for its answer instead of creating a
    // second record.
    const deadline = Date.now() + IDEMPOTENCY_WAIT_MS;
    for (;;) {
      const claimed = await this.prisma.idempotencyRecord
        .create({
          data: {
            accountId: actor.accountId,
            scope,
            key: trimmed,
            requestHash: hash,
            statusCode: IDEMPOTENCY_PENDING,
            response: {},
            expiresAt: new Date(Date.now() + 86_400_000),
          },
        })
        .then(() => true)
        .catch((error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
            return false;
          throw error;
        });
      if (claimed) break;
      const existing = await this.prisma.idempotencyRecord.findUnique({ where });
      if (!existing) continue; // the first attempt failed and released the key
      if (existing.requestHash !== hash)
        throw conflict(
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key telah digunakan untuk request berbeda',
        );
      if (existing.statusCode !== IDEMPOTENCY_PENDING) return existing.response as T;
      if (Date.now() - existing.createdAt.getTime() > IDEMPOTENCY_STALE_MS) {
        // Left behind by a request that never finished (for example a restart).
        await this.prisma.idempotencyRecord.deleteMany({
          where: { id: existing.id, statusCode: IDEMPOTENCY_PENDING },
        });
        continue;
      }
      if (Date.now() > deadline)
        throw conflict('IDEMPOTENCY_IN_PROGRESS', 'Laporan sedang diproses. Coba lagi sebentar.');
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    let response: T;
    try {
      response = await run();
    } catch (error) {
      await this.prisma.idempotencyRecord.deleteMany({
        where: { ...where.accountId_scope_key, statusCode: IDEMPOTENCY_PENDING },
      });
      throw error;
    }
    await this.prisma.idempotencyRecord.update({
      where,
      data: { statusCode: 201, response: response as Prisma.InputJsonValue },
    });
    return response;
  }

  private parseData(raw: unknown) {
    if (typeof raw !== 'string') return raw;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      throw invalid('Data laporan tidak valid.');
    }
  }

  private async storePhotos(actor: AuthActor, files: Express.Multer.File[] = []) {
    const stored: string[] = [];
    for (const file of files)
      stored.push(
        (await this.media.process(file, actor.accountId, AttachmentPurpose.TFT_PHOTO, {})).id,
      );
    return stored;
  }

  private async findRecord(id: string) {
    const row = await this.prisma.tftRecord.findUnique({ where: { id }, include: recordInclude });
    if (!row) throw forbiddenAsNotFound();
    return row;
  }

  private ownerAccess(row: RecordRow, actor: AuthActor, action: 'edit' | 'delete') {
    const access = recordAccess(
      action,
      {
        ownerId: row.ownerId,
        submittedAt: row.submittedAt.toISOString(),
        kind: kindFromDb(row.kind),
        assessment: assessmentOf(row),
        deleted: row.deletedAt !== null,
      },
      { id: actor.accountId, admin: false },
    );
    if (!access.allowed) throw accessDenied(access.reason);
  }

  /* ---- Reports -------------------------------------------------------- */

  async submitReport(actor: AuthActor, raw: unknown, files: Express.Multer.File[], key?: string) {
    await this.launch.requireReportingActive();
    const input = parse(reportSchema, this.parseData(raw));
    return this.idempotent(
      actor,
      'tft-report',
      key,
      { input, photos: files.map((f) => [f.size, f.originalname]) },
      async () => {
        const unit = await this.org.reportableUnit(actor, input.activityId, input.unitId);
        if (!unit) throw tftForbidden(input.activityId);
        this.checkReportFields(input.activityId, input);
        await this.launch.requireOnOrAfterStart(input.date);
        const count = files.length + input.draftPhotos.length;
        if (count < PHOTO_MIN || count > PHOTO_MAX)
          throw invalid(count ? `Maksimal ${PHOTO_MAX} foto.` : 'Tambahkan minimal 1 foto.');
        const place = this.checkPlace(input.activityId, unit, input.location);
        const name = await this.actorName(actor);
        await this.drafts.claimablePhotos(this.prisma, actor, input.draftPhotos);
        const fresh = await this.storePhotos(actor, files);
        const record = await this.prisma.$transaction(async (tx) => {
          const drafted = await this.drafts.claimablePhotos(tx, actor, input.draftPhotos);
          const photos = [...drafted, ...fresh];
          const topicIds = await this.resolveTopics(tx, input.activityId, input.topics, actor);
          const created = await tx.tftRecord.create({
            data: {
              kind: TftRecordKind.REPORT,
              activity: activityToDb(input.activityId),
              ...this.unitColumns(unit),
              activityDate: dbDate(input.date),
              weekStart: dbDate(weekStart(input.date)),
              shift: shiftToDb(input.shift),
              ...place,
              summary: input.summary.trim(),
              showSummary: input.showSummaryInFeed,
              ownerId: actor.accountId,
              ownerName: name,
              ownerUnitName: this.ownerUnitName(actor),
              topics: { create: topicIds.map((topicId, position) => ({ topicId, position })) },
              history: {
                create: {
                  actorId: actor.accountId,
                  actorName: name,
                  action: historyToDb('dikirim'),
                },
              },
            },
          });
          await tx.attachment.updateMany({
            where: { id: { in: photos }, uploaderId: actor.accountId },
            data: { tftRecordId: created.id, tftDraftId: null, state: AttachmentState.REFERENCED },
          });
          await this.audit(tx, actor, 'TFT_REPORT_SUBMITTED', created.id, {
            activity: input.activityId,
            unitKey: unit.id,
            date: input.date,
            photos: photos.length,
          });
          return created;
        });
        await this.notifyAffected(
          actor,
          record.id,
          input.activityId,
          [{ unitKey: unit.id, date: input.date }],
          'Laporan baru dikirim',
          1,
        );
        return {
          id: record.id,
          status: 'COMPLETED' as const,
          submittedAt: record.submittedAt.toISOString(),
          activityId: input.activityId,
          kind: 'report' as const,
        };
      },
    );
  }

  private unitColumns(unit: TftUnit) {
    return {
      unitLevel: unitLevelOf(unit),
      unitKey: unit.id,
      organizationUnitId: unit.organizationUnitId!,
      sectionName: unit.sectionName,
      unitName: unit.name,
      divisionName: unit.divisionName,
      directorate: unit.directorate,
    };
  }

  async editable(actor: AuthActor, id: string) {
    const row = await this.findRecord(id);
    if (!this.visibleTo(row, actor)) throw forbiddenAsNotFound();
    return this.editableShape(row, PHOTO_BASE);
  }

  private editableShape(row: RecordRow, base: string) {
    const report = row.kind === TftRecordKind.REPORT;
    return {
      id: row.id,
      kind: kindFromDb(row.kind),
      activityId: activityFromDb(row.activity),
      ownerId: row.ownerId,
      submittedAt: row.submittedAt.toISOString(),
      unit: storedUnit(row),
      date: isoOf(row.activityDate),
      shift: shiftFromDb(row.shift),
      location:
        report && row.areaId && row.placeId
          ? {
              areaId: row.areaId,
              areaName: row.areaName ?? '',
              placeId: row.placeId,
              placeName: row.placeName ?? '',
            }
          : null,
      topics: row.topics.map((item) => ({ id: item.topic.id, name: item.topic.name })),
      summary: row.summary,
      showSummaryInFeed: row.showSummary,
      photos: row.attachments.map((photo) => `${base}/${photo.id}`),
      reason: row.reason ?? '',
      assessment: assessmentOf(row),
    };
  }

  /** Owner correction within the 24-hour window (Edit Laporan). */
  async updateReport(actor: AuthActor, id: string, raw: unknown, files: Express.Multer.File[]) {
    await this.launch.requireReportingActive();
    const input = parse(reportUpdateSchema, this.parseData(raw));
    const row = await this.findRecord(id);
    if (!this.visibleTo(row, actor) || row.kind !== TftRecordKind.REPORT)
      throw forbiddenAsNotFound();
    this.ownerAccess(row, actor, 'edit');
    const activityId = activityFromDb(row.activity);
    const unit = await this.org.reportableUnit(actor, activityId, input.unitId);
    if (!unit) throw tftForbidden(activityId);
    this.checkReportFields(activityId, input);
    await this.launch.requireOnOrAfterStart(input.date);
    const place = this.checkPlace(activityId, unit, input.location);
    const stored = row.attachments.map((photo) => photo.id);
    const kept = input.keptPhotos.map((value) => value.split('/').pop() ?? '');
    if (kept.some((photoId) => !stored.includes(photoId))) throw invalid('Foto tidak dikenal.');
    const total = kept.length + input.draftPhotos.length + files.length;
    if (total < PHOTO_MIN || total > PHOTO_MAX)
      throw invalid(total ? `Maksimal ${PHOTO_MAX} foto.` : 'Tambahkan minimal 1 foto.');
    const name = await this.actorName(actor);
    await this.drafts.claimablePhotos(this.prisma, actor, input.draftPhotos);
    const fresh = await this.storePhotos(actor, files);
    const before = this.describe(row);
    const result = await this.prisma
      .$transaction(async (tx) => {
        const added = [
          ...(await this.drafts.claimablePhotos(tx, actor, input.draftPhotos)),
          ...fresh,
        ];
        const topicIds = await this.resolveTopics(tx, activityId, input.topics, actor);
        const topics = await tx.tftTopic.findMany({ where: { id: { in: topicIds } } });
        const after = {
          unit: unit.name,
          date: isoToDisplayDate(input.date),
          shift: input.shift ? SHIFT_LABELS[input.shift] : '–',
          location: place.placeName,
          topics:
            topicIds
              .map((topicId) => topics.find((topic) => topic.id === topicId)?.name ?? '')
              .join(', ') || '–',
          summary: input.summary.trim() || '–',
          showSummaryInFeed: input.showSummaryInFeed ? 'Ya' : 'Tidak',
        };
        const changes = this.diff(before, after);
        const photosChanged =
          added.length > 0 ||
          kept.length !== stored.length ||
          kept.some((photoId, index) => stored[index] !== photoId);
        if (photosChanged)
          changes.push({ field: 'Foto', from: `${stored.length} foto`, to: `${total} foto` });
        await tx.tftRecordTopic.deleteMany({ where: { recordId: id } });
        await tx.attachment.updateMany({
          where: { tftRecordId: id, id: { notIn: kept } },
          data: { state: AttachmentState.ORPHANED },
        });
        await tx.attachment.updateMany({
          where: { id: { in: added }, uploaderId: actor.accountId },
          data: { tftRecordId: id, tftDraftId: null, state: AttachmentState.REFERENCED },
        });
        const updated = await tx.tftRecord.update({
          where: { id, version: row.version },
          data: {
            ...this.unitColumns(unit),
            activityDate: dbDate(input.date),
            weekStart: dbDate(weekStart(input.date)),
            shift: shiftToDb(input.shift),
            ...place,
            summary: input.summary.trim(),
            showSummary: input.showSummaryInFeed,
            editedAt: new Date(),
            version: { increment: 1 },
            topics: { create: topicIds.map((topicId, position) => ({ topicId, position })) },
            history: {
              create: {
                actorId: actor.accountId,
                actorName: name,
                action: historyToDb('diubah'),
                changes: changes as Prisma.InputJsonValue,
              },
            },
          },
        });
        await this.audit(tx, actor, 'TFT_REPORT_EDITED', id, {
          fields: changes.map((change) => change.field),
        });
        return { updated, changes };
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
          throw conflict('TFT_STALE', 'Laporan baru saja diubah. Muat ulang lalu coba lagi.');
        throw error;
      });
    if (result.changes.some((change) => change.field === 'Unit' || change.field === 'Tanggal'))
      await this.notifyAffected(
        actor,
        id,
        activityId,
        [
          { unitKey: row.unitKey, date: isoOf(row.activityDate) },
          { unitKey: unit.id, date: input.date },
        ],
        'Laporan diubah',
        result.updated.version,
      );
    return {
      id,
      status: 'COMPLETED' as const,
      submittedAt: row.submittedAt.toISOString(),
      activityId,
      kind: 'report' as const,
      edited: true,
    };
  }

  private describe(row: RecordRow) {
    return {
      unit: row.unitName,
      date: isoToDisplayDate(isoOf(row.activityDate)),
      shift: row.shift ? SHIFT_LABELS[shiftFromDb(row.shift)!] : '–',
      location: row.placeName || '–',
      topics: row.topics.map((item) => item.topic.name).join(', ') || '–',
      summary: row.summary || '–',
      showSummaryInFeed: row.showSummary ? 'Ya' : 'Tidak',
    };
  }

  private diff(before: Record<string, string>, after: Record<string, string>): TftFieldChange[] {
    const labels: Record<string, string> = {
      unit: 'Unit',
      date: 'Tanggal',
      shift: 'Shift',
      location: 'Lokasi',
      topics: 'Topik',
      summary: 'Ringkasan',
      showSummaryInFeed: 'Tampilkan ringkasan',
    };
    return Object.keys(after)
      .filter((key) => before[key] !== after[key])
      .map((key) => ({ field: labels[key] ?? key, from: before[key] ?? '–', to: after[key] }));
  }

  /* ---- Explanations ("Tidak Ada Kegiatan") ---------------------------- */

  private checkExplanation(activityId: TftActivityId, date: string, reason: string) {
    const problem = exceptionReasonProblem(reason);
    if (problem) throw invalid(problem);
    const dateProblem = exceptionDateProblem(
      activityId,
      isIsoDate(date) ? date : null,
      jakartaToday(),
    );
    if (dateProblem) throw invalid(dateProblem);
  }

  async submitExplanation(actor: AuthActor, body: unknown, key?: string) {
    await this.launch.requireReportingActive();
    const input = parse(explanationSchema, body);
    return this.idempotent(actor, 'tft-explanation', key, input, async () => {
      const unit = await this.org.reportableUnit(actor, input.activityId, input.unitId);
      if (!unit) throw tftForbidden(input.activityId);
      this.checkExplanation(input.activityId, input.date, input.reason);
      await this.launch.requireOnOrAfterStart(input.date);
      const name = await this.actorName(actor);
      const record = await this.prisma.$transaction(async (tx) => {
        await this.lockObligation(tx, input.activityId, unit.id, input.date);
        const taken = await this.liveRecordsFor(
          tx,
          input.activityId,
          unit.id,
          input.date,
          [TftRecordKind.REPORT, TftRecordKind.EXPLANATION],
          null,
        );
        if (taken.length) throw obligationTaken();
        const created = await tx.tftRecord.create({
          data: {
            kind: TftRecordKind.EXPLANATION,
            activity: activityToDb(input.activityId),
            ...this.unitColumns(unit),
            activityDate: dbDate(input.date),
            weekStart: dbDate(weekStart(input.date)),
            reason: input.reason.trim(),
            ownerId: actor.accountId,
            ownerName: name,
            ownerUnitName: this.ownerUnitName(actor),
            history: {
              create: {
                actorId: actor.accountId,
                actorName: name,
                action: historyToDb('dikirim'),
                next: EXCEPTION_STATUS_LABELS.menunggu,
              },
            },
          },
        });
        await this.audit(tx, actor, 'TFT_EXPLANATION_SUBMITTED', created.id, {
          activity: input.activityId,
          unitKey: unit.id,
          date: input.date,
        });
        return created;
      });
      await this.notify.notifyAdmins(`exception:${record.id}`, {
        title: 'Keterangan baru menunggu peninjauan',
        body: TftNotifyService.subject(input.activityId, unit.name, input.date),
        link: `/tft/records/${record.id}`,
      });
      return {
        id: record.id,
        status: 'PENDING_REVIEW' as const,
        submittedAt: record.submittedAt.toISOString(),
        activityId: input.activityId,
        kind: 'exception' as const,
      };
    });
  }

  /** Owner correction of an explanation (before assessment, within 24 hours). */
  async updateExplanation(actor: AuthActor, id: string, body: unknown) {
    await this.launch.requireReportingActive();
    const input = parse(explanationUpdateSchema, body);
    const row = await this.findRecord(id);
    if (!this.visibleTo(row, actor) || row.kind !== TftRecordKind.EXPLANATION)
      throw forbiddenAsNotFound();
    this.ownerAccess(row, actor, 'edit');
    const activityId = activityFromDb(row.activity);
    const unit = await this.org.reportableUnit(actor, activityId, input.unitId);
    if (!unit) throw tftForbidden(activityId);
    return this.changeExplanation(actor, row, unit, input.date, input.reason, null);
  }

  private async changeExplanation(
    actor: AuthActor,
    row: RecordRow,
    unit: TftUnit,
    date: string,
    reason: string,
    adminReason: string | null,
  ) {
    const activityId = activityFromDb(row.activity);
    this.checkExplanation(activityId, date, reason);
    await this.launch.requireOnOrAfterStart(date);
    const name = await this.actorName(actor);
    const before = { unit: row.unitName, date: isoToDisplayDate(isoOf(row.activityDate)) };
    const changes = this.diff(before, { unit: unit.name, date: isoToDisplayDate(date) });
    if (reason.trim() !== (row.reason ?? ''))
      changes.push({ field: 'Alasan', from: row.reason ?? '', to: reason.trim() });
    // BL-02: an assessment belongs to one obligation; moving the explanation voids it.
    const moved = unit.id !== row.unitKey || date !== isoOf(row.activityDate);
    const voided = moved ? assessmentOf(row) : null;
    const updated = await this.prisma
      .$transaction(async (tx) => {
        await this.lockObligation(tx, activityId, unit.id, date);
        const others = await this.liveRecordsFor(
          tx,
          activityId,
          unit.id,
          date,
          [TftRecordKind.EXPLANATION],
          row.id,
        );
        if (others.length) throw obligationTaken();
        if (weekStart(date) !== isoOf(row.weekStart) || unit.id !== row.unitKey) {
          const reports = await this.liveRecordsFor(
            tx,
            activityId,
            unit.id,
            date,
            [TftRecordKind.REPORT],
            row.id,
          );
          if (reports.length) throw obligationTaken();
        }
        if (voided)
          await tx.tftAssessment.updateMany({
            where: { recordId: row.id, supersededAt: null },
            data: { supersededAt: new Date() },
          });
        const result = await tx.tftRecord.update({
          where: { id: row.id, version: row.version },
          data: {
            ...this.unitColumns(unit),
            activityDate: dbDate(date),
            weekStart: dbDate(weekStart(date)),
            reason: reason.trim(),
            editedAt: new Date(),
            version: { increment: 1 },
            history: {
              create: {
                actorId: actor.accountId,
                actorName: name,
                actorAdmin: adminReason !== null,
                action: historyToDb('diubah'),
                changes: changes as Prisma.InputJsonValue,
                ...(voided
                  ? {
                      previous: ASSESSMENT_LABELS[voided.outcome],
                      next: EXCEPTION_STATUS_LABELS.menunggu,
                    }
                  : {}),
                reason: adminReason,
              },
            },
          },
        });
        await this.audit(
          tx,
          actor,
          adminReason ? 'TFT_EXPLANATION_CORRECTED' : 'TFT_EXPLANATION_EDITED',
          row.id,
          {
            fields: changes.map((change) => change.field),
            assessmentVoided: Boolean(voided),
          },
          adminReason,
        );
        return result;
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
          throw conflict('TFT_STALE', 'Keterangan baru saja diubah. Muat ulang lalu coba lagi.');
        throw error;
      });
    if (voided && adminReason === null)
      await this.notify.notifyAdmins(`reassess:${row.id}:${updated.version}`, {
        title: 'Keterangan perlu dinilai ulang',
        body: TftNotifyService.subject(activityId, unit.name, date),
        link: `/tft/records/${row.id}`,
      });
    const stillAssessed = !voided && row.assessments.length > 0;
    return {
      id: row.id,
      status: stillAssessed ? ('COMPLETED' as const) : ('PENDING_REVIEW' as const),
      submittedAt: row.submittedAt.toISOString(),
      activityId,
      kind: 'exception' as const,
      edited: true,
    };
  }

  /* ---- Deletion --------------------------------------------------------- */

  async deleteOwn(actor: AuthActor, id: string) {
    await this.launch.requireReportingActive();
    const row = await this.findRecord(id);
    if (!this.visibleTo(row, actor)) throw forbiddenAsNotFound();
    this.ownerAccess(row, actor, 'delete');
    await this.softDelete(actor, row, null);
    return { success: true };
  }

  private async softDelete(actor: AuthActor, row: RecordRow, reason: string | null) {
    const name = await this.actorName(actor);
    const admin = reason !== null;
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.tftRecord.updateMany({
        where: { id: row.id, deletedAt: null, version: row.version },
        data: {
          deletedAt: new Date(),
          deletedById: actor.accountId,
          deletedByName: name,
          deleteReason: reason,
          version: { increment: 1 },
        },
      });
      if (!result.count)
        throw conflict('TFT_STALE', 'Data baru saja berubah. Muat ulang lalu coba lagi.');
      await tx.tftRecordHistory.create({
        data: {
          recordId: row.id,
          actorId: actor.accountId,
          actorName: name,
          actorAdmin: admin,
          action: historyToDb('dihapus'),
          reason,
        },
      });
      await this.audit(
        tx,
        actor,
        'TFT_RECORD_DELETED',
        row.id,
        { kind: kindFromDb(row.kind), admin },
        reason,
      );
    });
    const activityId = activityFromDb(row.activity);
    if (row.kind === TftRecordKind.REPORT)
      await this.notifyAffected(
        actor,
        row.id,
        activityId,
        [{ unitKey: row.unitKey, date: isoOf(row.activityDate) }],
        'Laporan dihapus',
        row.version + 1,
      );
    else if (row.assessments.length && !admin)
      await this.notify.notifyAdmins(`deleted:${row.id}`, {
        title: 'Keterangan yang sudah dinilai dihapus',
        body: TftNotifyService.subject(activityId, row.unitName, isoOf(row.activityDate)),
        link: `/tft/records/${row.id}`,
      });
  }

  /* ---- TFT Administration (CARE Admin; Division Admin reads its division) ---- */

  private adminScope(actor: AuthActor): Prisma.TftRecordWhereInput {
    if (actor.capabilities.includes('CARE_ADMIN')) return {};
    if (actor.capabilities.includes('DIVISION_ADMIN') && actor.division)
      return { divisionName: actor.division, directorate: actor.directorate ?? undefined };
    throw forbiddenAsNotFound();
  }

  private requireCareAdmin(actor: AuthActor) {
    if (actor.accountKind !== AccountKind.CARE_ADMIN) throw forbiddenAsNotFound();
  }

  private adminRecord(row: RecordRow) {
    const report = row.kind === TftRecordKind.REPORT;
    const assessment = assessmentOf(row);
    return {
      id: row.id,
      kind: kindFromDb(row.kind),
      activityId: activityFromDb(row.activity),
      unitName: row.unitName,
      divisionName: row.divisionName,
      date: isoOf(row.activityDate),
      shift: shiftFromDb(row.shift),
      submittedAt: row.submittedAt.toISOString(),
      editedAt: row.editedAt?.toISOString() ?? null,
      origin: 'live' as const,
      owner: { id: row.ownerId, name: row.ownerName, unitName: row.ownerUnitName },
      deleted: row.deletedAt
        ? { at: row.deletedAt.toISOString(), by: row.deletedByName ?? '', reason: row.deleteReason }
        : null,
      locationName:
        report && row.placeName
          ? row.areaName
            ? `${row.placeName}, ${row.areaName}`
            : row.placeName
          : null,
      topics: row.topics.map((item) => item.topic.name),
      summary: report ? row.summary : null,
      showSummaryInFeed: row.showSummary,
      photos: row.attachments.map((photo) => `${ADMIN_PHOTO_BASE}/${photo.id}`),
      unit: storedUnit(row),
      reason: report ? null : (row.reason ?? ''),
      status: report ? null : exceptionStatus(assessment),
      assessment,
      history: historyOf(row),
    };
  }

  async adminList(actor: AuthActor, query: unknown) {
    const q = parse(adminQuery, query ?? {});
    const rows = await this.prisma.tftRecord.findMany({
      where: {
        ...this.adminScope(actor),
        ...(q.includeDeleted ? {} : { deletedAt: null }),
        ...(q.kind ? { kind: kindToDb(q.kind) } : {}),
        ...(q.review
          ? {
              kind: TftRecordKind.EXPLANATION,
              assessments:
                q.review === 'menunggu'
                  ? { none: { supersededAt: null } }
                  : { some: { supersededAt: null } },
            }
          : {}),
      },
      include: recordInclude,
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      take: ADMIN_LIST_LIMIT,
    });
    return rows.map((row) => this.adminRecord(row));
  }

  async adminGet(actor: AuthActor, id: string) {
    const row = await this.prisma.tftRecord.findFirst({
      where: { id, ...this.adminScope(actor) },
      include: recordInclude,
    });
    if (!row) throw forbiddenAsNotFound();
    return this.adminRecord(row);
  }

  /** Every unit of the activity's level, for Admin corrections. */
  async adminUnits(actor: AuthActor, activity: unknown) {
    this.requireCareAdmin(actor);
    const activityId = parse(activitySchema, activity);
    const level = tftActivity(activityId).level;
    return (await this.org.model()).units.filter((unit) => unit.level === level).map(unitOption);
  }

  private adminReason(reason: string | undefined) {
    const problem = adminReasonProblem(reason);
    if (problem) throw invalid(problem);
    return (reason ?? '').trim();
  }

  async assess(actor: AuthActor, id: string, body: unknown) {
    this.requireCareAdmin(actor);
    const input = parse(assessmentSchema, body);
    const reason = this.adminReason(input.reason);
    const row = await this.findRecord(id);
    if (row.kind !== TftRecordKind.EXPLANATION)
      throw invalid('Hanya keterangan yang dapat dinilai.');
    if (row.deletedAt) throw accessDenied('Keterangan ini sudah dihapus.');
    const name = await this.actorName(actor);
    const previous = EXCEPTION_STATUS_LABELS[exceptionStatus(assessmentOf(row))];
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.tftRecord.updateMany({
        where: { id, version: row.version, deletedAt: null },
        data: { version: { increment: 1 } },
      });
      if (!result.count)
        throw conflict('TFT_STALE', 'Keterangan baru saja berubah. Muat ulang lalu coba lagi.');
      await tx.tftAssessment.updateMany({
        where: { recordId: id, supersededAt: null },
        data: { supersededAt: new Date() },
      });
      await tx.tftAssessment.create({
        data: {
          recordId: id,
          outcome: outcomeToDb(input.outcome),
          reason,
          actorId: actor.accountId,
          actorName: name,
        },
      });
      await tx.tftRecordHistory.create({
        data: {
          recordId: id,
          actorId: actor.accountId,
          actorName: name,
          actorAdmin: true,
          action: historyToDb('dinilai'),
          previous,
          next: ASSESSMENT_LABELS[input.outcome],
          reason,
        },
      });
      await this.audit(
        tx,
        actor,
        'TFT_EXPLANATION_ASSESSED',
        id,
        { outcome: input.outcome },
        reason,
      );
      return row.version + 1;
    });
    const activityId = activityFromDb(row.activity);
    await this.notify.send([row.ownerId], `assessed:${id}:${updated}`, {
      type: 'TFT_REVIEW',
      title: `Keterangan Anda ditinjau: ${ASSESSMENT_LABELS[input.outcome]}`,
      body: `${TftNotifyService.subject(activityId, row.unitName, isoOf(row.activityDate))} Alasan Admin: ${reason}`,
      link: `/time-for-team/aktivitas/${id}`,
    });
    return this.adminGet(actor, id);
  }

  async adminCorrectReport(actor: AuthActor, id: string, body: unknown) {
    this.requireCareAdmin(actor);
    const input = parse(adminReportSchema, body);
    const reason = this.adminReason(input.reason);
    const row = await this.findRecord(id);
    if (row.kind !== TftRecordKind.REPORT || row.deletedAt) throw forbiddenAsNotFound();
    const activityId = activityFromDb(row.activity);
    const unit = await this.org.unit(input.unitId);
    if (!unit || unit.level !== tftActivity(activityId).level)
      throw invalid('Unit tidak valid untuk kegiatan ini.');
    if (input.date > jakartaToday()) throw invalid('Tanggal tidak boleh di masa depan.');
    await this.launch.requireOnOrAfterStart(input.date);
    if (needsShift(activityId) !== (input.shift !== null))
      throw invalid('Shift tidak valid untuk kegiatan ini.');
    if (row.placeId && row.areaId)
      this.checkPlace(activityId, unit, { areaId: row.areaId, placeId: row.placeId });
    const name = await this.actorName(actor);
    const before = this.describe(row);
    const after = {
      ...before,
      unit: unit.name,
      date: isoToDisplayDate(input.date),
      shift: input.shift ? SHIFT_LABELS[input.shift] : '–',
      summary: input.summary.trim() || '–',
      showSummaryInFeed: input.showSummaryInFeed ? 'Ya' : 'Tidak',
    };
    const changes = this.diff(before, after);
    if (!changes.length) throw invalid('Tidak ada perubahan.');
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.tftRecord.updateMany({
        where: { id, version: row.version, deletedAt: null },
        data: {
          ...this.unitColumns(unit),
          activityDate: dbDate(input.date),
          weekStart: dbDate(weekStart(input.date)),
          shift: shiftToDb(input.shift),
          summary: input.summary.trim(),
          showSummary: input.showSummaryInFeed,
          editedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (!result.count)
        throw conflict('TFT_STALE', 'Laporan baru saja berubah. Muat ulang lalu coba lagi.');
      await tx.tftRecordHistory.create({
        data: {
          recordId: id,
          actorId: actor.accountId,
          actorName: name,
          actorAdmin: true,
          action: historyToDb('diubah'),
          changes: changes as Prisma.InputJsonValue,
          reason,
        },
      });
      await this.audit(
        tx,
        actor,
        'TFT_REPORT_CORRECTED',
        id,
        { fields: changes.map((change) => change.field) },
        reason,
      );
    });
    return this.adminGet(actor, id);
  }

  async adminCorrectExplanation(actor: AuthActor, id: string, body: unknown) {
    this.requireCareAdmin(actor);
    const input = parse(adminExplanationSchema, body);
    const reason = this.adminReason(input.adminReason);
    const row = await this.findRecord(id);
    if (row.kind !== TftRecordKind.EXPLANATION || row.deletedAt) throw forbiddenAsNotFound();
    const unit = await this.org.unit(input.unitId);
    if (!unit || unit.level !== tftActivity(activityFromDb(row.activity)).level)
      throw invalid('Unit tidak valid untuk kegiatan ini.');
    await this.changeExplanation(actor, row, unit, input.date, input.reason, reason);
    return this.adminGet(actor, id);
  }

  async adminDelete(actor: AuthActor, id: string, body: unknown) {
    this.requireCareAdmin(actor);
    const reason = this.adminReason(parse(reasonSchema, body ?? {}).reason);
    const row = await this.findRecord(id);
    if (row.deletedAt) throw accessDenied(ACCESS_MESSAGES.deleted);
    await this.softDelete(actor, row, reason);
    return this.adminGet(actor, id);
  }

  /** Waiting explanations and unread review notices, for the Admin's TFT page. */
  async adminSummary(actor: AuthActor) {
    const scope = this.adminScope(actor);
    const [waiting, unread] = await Promise.all([
      this.prisma.tftRecord.count({
        where: {
          ...scope,
          kind: TftRecordKind.EXPLANATION,
          deletedAt: null,
          assessments: { none: { supersededAt: null } },
        },
      }),
      this.notify.unread(actor),
    ]);
    return { waiting, unreadNotifications: unread.count };
  }

  /* ---- Photos ------------------------------------------------------------- */

  async photo(actor: AuthActor, id: string, admin: boolean) {
    const attachment = await this.prisma.attachment.findFirst({
      where: {
        id,
        purpose: AttachmentPurpose.TFT_PHOTO,
        state: { in: [AttachmentState.READY, AttachmentState.REFERENCED] },
      },
      include: { tftRecord: true, tftDraft: true },
    });
    if (!attachment) throw forbiddenAsNotFound();
    const record = attachment.tftRecord;
    let allowed = false;
    if (admin) {
      const scope = this.adminScope(actor);
      allowed =
        Boolean(record) && (!scope.divisionName || record?.divisionName === scope.divisionName);
    } else if (record) allowed = this.visibleTo(record, actor);
    else if (attachment.tftDraft) allowed = attachment.tftDraft.accountId === actor.accountId;
    else allowed = attachment.uploaderId === actor.accountId;
    if (!allowed) throw forbiddenAsNotFound();
    return {
      mimeType: attachment.mimeType,
      buffer: await this.media.readStored(attachment.storageKey),
    };
  }
}

const orgUnit = (unit: TftUnit): TftOrgUnit => ({
  id: unit.id,
  name: unit.name,
  level: unit.level,
  parentId: unit.parentId,
});
