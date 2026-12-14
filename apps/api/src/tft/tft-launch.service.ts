import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AccountKind, Prisma } from '@prisma/client';
import { z } from 'zod';
import type { AuthActor } from '../auth/auth.types';
import { PolicyService } from '../auth/policy.service';
import { AppError, badRequest, conflict, forbiddenAsNotFound } from '../common/errors';
import { parse } from '../common/validation';
import { loadConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { weekStart } from './rules/tft-completion';
import { dbDate, isIsoDate, isoOf, isoToDisplayDate, jakartaToday } from './rules/tft-datetime';

const ID = 'default';
/** API instances read the setting at most this stale; the instance that changed it sees it at once. */
const CACHE_MS = 5_000;
const HISTORY_LIMIT = 20;
/** Typed by CARE Admin to move the start date after launch (it recalculates past completion). */
export const TFT_START_CHANGE_PHRASE = 'UBAH TANGGAL MULAI';

/**
 * Access and the effective start date are independent settings:
 * - access decides whether employees can open Time for Team at all (Closed
 *   shows Coming Soon); while Closed, reminders stop;
 * - the start date decides from when reporting, obligations (Completion Rate,
 *   Leaderboard) and reminders run. Before it, or while it is unset, an Open
 *   Time for Team can only be browsed.
 */
export type TftLaunchState = {
  open: boolean;
  /** First Monday (YYYY-MM-DD, WIB) whose obligations count; null until set. */
  startDate: string | null;
  /**
   * The start date has arrived (whether or not access is Open): obligations
   * count from it, so the date is locked.
   */
  launched: boolean;
  /** Employees may report: access is Open and the start date has arrived. */
  reportingActive: boolean;
  version: number;
  updatedAt: string;
};

type Row = { open: boolean; startDate: Date | null; version: number; updatedAt: Date };

const updateSchema = z.object({
  expectedVersion: z.number().int().min(1),
  open: z.boolean(),
  startDate: z.string().refine(isIsoDate, 'Tanggal tidak valid.').nullable(),
  reason: z.string().max(500).optional(),
  confirmation: z.string().max(60).optional(),
});

const invalid = (message: string) => badRequest('TFT_LAUNCH_INVALID', message);

/** Time for Team launch controls: employee access and the effective start date (INT-04). */
@Injectable()
export class TftLaunchService {
  private cached?: { at: number; value: Promise<Row> };

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PolicyService) private readonly policy: PolicyService,
  ) {}

  private row(): Promise<Row> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const value = this.read(this.prisma).catch((error: unknown) => {
      this.cached = undefined;
      throw error;
    });
    this.cached = { at: Date.now(), value };
    return value;
  }

  /** The single row; the migration inserts it, this recreates it if it was ever removed. */
  private async read(db: Prisma.TransactionClient): Promise<Row> {
    const row = await db.tftLaunchSetting.findUnique({ where: { id: ID } });
    if (row) return row;
    await db.tftLaunchSetting.createMany({ data: [{ id: ID }], skipDuplicates: true });
    return db.tftLaunchSetting.findUniqueOrThrow({ where: { id: ID } });
  }

  private view(row: Row, today = jakartaToday()): TftLaunchState {
    const startDate = row.startDate ? isoOf(row.startDate) : null;
    return {
      open: row.open,
      startDate,
      launched: startDate !== null && startDate <= today,
      reportingActive: row.open && startDate !== null && startDate <= today,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async state() {
    return this.view(await this.row());
  }

  async isOpen() {
    return (await this.row()).open;
  }

  /** Null until CARE Admin sets one; obligations before it never count. */
  async startDate() {
    return this.view(await this.row()).startDate;
  }

  /** Employees see only whether TFT is open, from when it counts and whether they may report. */
  async access() {
    const state = await this.state();
    return { open: state.open, startDate: state.startDate, reportingActive: state.reportingActive };
  }

  /** Employee reports and explanations wait for the effective start date. */
  async requireReportingActive() {
    const state = await this.state();
    if (state.reportingActive) return;
    throw new AppError(
      'TFT_REPORTING_NOT_STARTED',
      state.startDate
        ? `Pelaporan Time for Team dimulai ${isoToDisplayDate(state.startDate)}.`
        : 'Pelaporan Time for Team belum dimulai.',
      HttpStatus.FORBIDDEN,
      [],
      { startDate: state.startDate },
    );
  }

  /** Reports and explanations may not be dated before the effective start date. */
  async requireOnOrAfterStart(date: string) {
    const start = await this.startDate();
    if (start && date < start)
      throw invalid(
        `Tanggal kegiatan tidak boleh sebelum Time for Team dimulai (${isoToDisplayDate(start)}).`,
      );
  }

  /** CARE Admin and Division Admin see the controls; only CARE Admin changes them. */
  async adminView(actor: AuthActor) {
    const [state, history] = await Promise.all([
      this.state(),
      this.prisma.auditEvent.findMany({
        where: { resourceType: 'TFT_LAUNCH' },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: HISTORY_LIMIT,
        select: {
          id: true,
          action: true,
          summary: true,
          reason: true,
          occurredAt: true,
          actor: { select: { displayName: true } },
        },
      }),
    ]);
    return {
      ...state,
      canEdit: actor.accountKind === AccountKind.CARE_ADMIN,
      startChangePhrase: TFT_START_CHANGE_PHRASE,
      history: history.map((event) => ({
        id: event.id,
        action: event.action,
        at: event.occurredAt.toISOString(),
        by: event.actor?.displayName ?? '',
        summary: event.summary as Record<string, unknown>,
        reason: event.reason,
      })),
    };
  }

  async update(actor: AuthActor, body: unknown) {
    if (actor.accountKind !== AccountKind.CARE_ADMIN) throw forbiddenAsNotFound();
    const input = parse(updateSchema, body);
    const today = jakartaToday();
    if (input.startDate !== null && weekStart(input.startDate) !== input.startDate)
      throw invalid('Tanggal mulai harus hari Senin.');
    await this.prisma.$transaction(async (tx) => {
      const current = await this.read(tx);
      if (current.version !== input.expectedVersion)
        throw conflict('TFT_LAUNCH_VERSION_CONFLICT', 'Pengaturan telah berubah; muat ulang.');
      const before = this.view(current, today);
      const startChanged = before.startDate !== input.startDate;
      const accessChanged = before.open !== input.open;
      if (!startChanged && !accessChanged) throw invalid('Tidak ada perubahan.');
      const reason = input.reason?.trim() || null;
      if (startChanged && before.launched) {
        if (input.confirmation?.trim() !== TFT_START_CHANGE_PHRASE)
          throw conflict(
            'TFT_START_LOCKED',
            `Time for Team sudah berjalan. Ketik "${TFT_START_CHANGE_PHRASE}" untuk mengubah tanggal mulai.`,
          );
        if (!reason || reason.length < 10)
          throw invalid('Tulis alasan minimal 10 karakter untuk mengubah tanggal mulai.');
      }
      const claimed = await tx.tftLaunchSetting.updateMany({
        where: { id: ID, version: input.expectedVersion },
        data: {
          open: input.open,
          startDate: input.startDate ? dbDate(input.startDate) : null,
          version: { increment: 1 },
          updatedById: actor.accountId,
        },
      });
      if (claimed.count !== 1)
        throw conflict('TFT_LAUNCH_VERSION_CONFLICT', 'Pengaturan telah berubah; muat ulang.');
      if (startChanged)
        await this.audit(tx, actor, 'TFT_START_DATE_CHANGED', reason, {
          from: before.startDate,
          to: input.startDate,
          afterLaunch: before.launched,
        });
      if (accessChanged)
        await this.audit(
          tx,
          actor,
          input.open ? 'TFT_ACCESS_OPENED' : 'TFT_ACCESS_CLOSED',
          reason,
          {
            startDate: input.startDate,
          },
        );
    });
    this.cached = undefined;
    return this.adminView(actor);
  }

  private audit(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    action: string,
    reason: string | null,
    summary: Record<string, unknown>,
  ) {
    return tx.auditEvent.create({
      data: {
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        action,
        result: 'SUCCESS',
        resourceType: 'TFT_LAUNCH',
        resourceId: ID,
        summary: summary as Prisma.InputJsonValue,
        reason,
        correlationId: `tft-launch:${crypto.randomUUID()}`,
        releaseSha: loadConfig().RELEASE_SHA,
      },
    });
  }
}
