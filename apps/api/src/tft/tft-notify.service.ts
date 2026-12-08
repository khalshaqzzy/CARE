import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  AccountKind,
  AccountStatus,
  NotificationType,
  Prisma,
  TftRecordKind,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthActor } from '../auth/auth.types';
import { forbiddenAsNotFound } from '../common/errors';
import { loadConfig } from '../config';
import { TFT_NOTIFICATION_TYPES } from '../notifications/notifications.service';
import { PrismaService } from '../prisma.service';
import { TFT_ACTIVITIES, tftActivity, type TftActivityId } from './rules/tft-activities';
import { weekStart } from './rules/tft-completion';
import {
  dbDate,
  isoOf,
  isoToDisplayDate,
  jakartaInstant,
  jakartaToday,
} from './rules/tft-datetime';
import {
  REMINDER_OFFSET,
  TFT_REMINDER_CONFIG,
  isScheduledDate,
  shiftDays,
  type TftReminderStage,
} from './rules/tft-records';
import { activityToDb } from './tft-mapping';
import { TftLaunchService } from './tft-launch.service';
import { TftOrgService } from './tft-org.service';

export type TftNotificationContent = {
  type: 'TFT_REMINDER' | 'TFT_REVIEW';
  title: string;
  body: string;
  link: string | null;
};

const STAGE_TEXT: Record<TftReminderStage, (label: string) => { title: string; body: string }> = {
  'h-1': (label) => ({ title: `Besok: ${label}`, body: 'Siapkan kegiatan bersama tim Anda.' }),
  'hari-h': (label) => ({
    title: `Hari ini: ${label}`,
    body: 'Laksanakan kegiatan dan kirim laporannya.',
  }),
  'h+1': (label) => ({
    title: `${label} belum dilaporkan`,
    body: 'Kirim laporan atau keterangan bila kegiatan tidak dilaksanakan.',
  }),
};

const REMINDER_INTERVAL_MS = 10 * 60_000;
/** Reminders written per transaction; keeps each transaction short. */
const REMINDER_BATCH = 100;
/** Dedupe keys looked up per query. */
const KEY_LOOKUP_BATCH = 1_000;

const dedupeKeyOf = (eventKey: string, recipientId: string) =>
  `tft:${eventKey}:${recipientId}`.slice(0, 200);

type ReminderEvent = { eventKey: string; recipients: string[]; content: TftNotificationContent };

/**
 * Time for Team notifications, kept in CARE's Notification table under the
 * TFT types and pushed through the same outbox (INT-06):
 * - One notification per event and recipient: the outbox dedupe key
 *   (`tft:…`) is unique, so a repeated event or a second run adds nothing.
 * - Reporting reminders (BL-09/BL-11): H-1, Hari H and H+1 at 07:00 WIB, to
 *   whoever reports for the unit, only while the obligation has neither a
 *   report nor an explanation; also on holidays (INT-07). A run after 07:00
 *   sends that day's due reminders; earlier days are not caught up.
 */
@Injectable()
export class TftNotifyService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger('TftReminders');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TftOrgService) private readonly org: TftOrgService,
    @Inject(TftLaunchService) private readonly launch: TftLaunchService,
  ) {}

  /* The runner always ticks; each run does nothing while Time for Team is closed. */
  onModuleInit() {
    const config = loadConfig();
    if (!config.OUTBOX_ENABLED || config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.runReminders(), REMINDER_INTERVAL_MS).unref();
    setTimeout(() => void this.runReminders(), 5_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Creates the notification and its push, unless this event already reached the recipient. */
  async send(
    recipientIds: Iterable<string>,
    eventKey: string,
    content: TftNotificationContent,
    createdAt = new Date(),
  ) {
    let created = 0;
    for (const recipientId of new Set(recipientIds)) {
      const dedupeKey = dedupeKeyOf(eventKey, recipientId);
      const id = randomUUID();
      try {
        await this.prisma.$transaction([
          this.prisma.outboxEvent.create({
            data: { topic: 'PUSH_NOTIFICATION', dedupeKey, payload: { notificationId: id } },
          }),
          this.prisma.notification.create({
            data: {
              id,
              recipientId,
              type: content.type,
              title: content.title.slice(0, 200),
              body: content.body.slice(0, 500),
              deepLink: content.link,
              createdAt,
            },
          }),
        ]);
        created += 1;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
          continue;
        throw error;
      }
    }
    return created;
  }

  /** Every active CARE Admin: TFT Administration is theirs alone (INT-05). */
  async adminIds() {
    const admins = await this.prisma.userAccount.findMany({
      where: { accountKind: AccountKind.CARE_ADMIN, status: AccountStatus.ACTIVE },
      select: { id: true },
    });
    return admins.map((admin) => admin.id);
  }

  async notifyAdmins(eventKey: string, content: Omit<TftNotificationContent, 'type'>) {
    return this.send(await this.adminIds(), eventKey, { ...content, type: 'TFT_REVIEW' });
  }

  /* ---- The person's own TFT list ---------------------------------------- */

  async list(actor: AuthActor) {
    const items = await this.prisma.notification.findMany({
      where: { recipientId: actor.accountId, type: { in: TFT_NOTIFICATION_TYPES } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return items.map((item) => ({
      id: item.id,
      category: item.type === NotificationType.TFT_REMINDER ? 'pengingat' : 'peninjauan',
      title: item.title,
      body: item.body,
      createdAt: item.createdAt.toISOString(),
      readAt: item.readAt?.toISOString() ?? null,
      link: item.deepLink,
    }));
  }

  async unread(actor: AuthActor) {
    return {
      count: await this.prisma.notification.count({
        where: { recipientId: actor.accountId, readAt: null, type: { in: TFT_NOTIFICATION_TYPES } },
      }),
    };
  }

  async setRead(actor: AuthActor, id: string, read: boolean) {
    const item = await this.prisma.notification.findFirst({
      where: { id, recipientId: actor.accountId, type: { in: TFT_NOTIFICATION_TYPES } },
      select: { readAt: true },
    });
    if (!item) throw forbiddenAsNotFound();
    await this.prisma.notification.update({
      where: { id },
      data: { readAt: read ? (item.readAt ?? new Date()) : null },
    });
    return { success: true };
  }

  async readAll(actor: AuthActor) {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId: actor.accountId, readAt: null, type: { in: TFT_NOTIFICATION_TYPES } },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  /* ---- Reminders ------------------------------------------------------- */

  async runReminders(now = new Date()) {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.sendDueReminders(now);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : 'Reminder run failed');
      return 0;
    } finally {
      this.running = false;
    }
  }

  /** Sends the reminders due today (WIB) whose time has come; returns how many were created. */
  async sendDueReminders(now = new Date()) {
    const today = jakartaToday(now);
    if (now < jakartaInstant(today, TFT_REMINDER_CONFIG.deliveryHour)) return 0;
    const { open, startDate: start } = await this.launch.state();
    if (!open || !start) return 0;
    const [model, existedOn] = await Promise.all([this.org.model(), this.org.existence()]);
    const events: ReminderEvent[] = [];
    for (const activity of TFT_ACTIVITIES) {
      const due = TFT_REMINDER_CONFIG.stages
        .map((stage) => ({ stage, scheduled: shiftDays(today, -REMINDER_OFFSET[stage]) }))
        .filter(({ scheduled }) => isScheduledDate(activity.id, scheduled) && scheduled >= start);
      if (!due.length) continue;
      const answered = await this.answeredUnits(
        activity.id,
        due.map((item) => item.scheduled),
      );
      const units = model.units.filter((unit) => unit.level === activity.level);
      for (const { stage, scheduled } of due) {
        const text = STAGE_TEXT[stage](activity.label);
        for (const unit of units) {
          if (answered.has(`${unit.id}|${weekStart(scheduled)}`)) continue;
          if (!existedOn(unit.id, scheduled)) continue;
          const recipients = [...new Set(TftOrgService.recipientsIn(model, unit.id))];
          if (!recipients.length) continue;
          events.push({
            eventKey: `${stage}:${unit.id}:${activity.id}:${scheduled}`,
            recipients,
            content: {
              type: 'TFT_REMINDER',
              title: text.title,
              body: `${unit.name} · ${activity.day}, ${isoToDisplayDate(scheduled)}. ${text.body}`,
              link: `/time-for-team/lapor/${activity.id}`,
            },
          });
        }
      }
    }
    const created = await this.sendMany(events, now);
    if (created) this.logger.log(`Sent ${created} Time for Team reminders`);
    return created;
  }

  /**
   * Writes the reminders not sent yet. The runner repeats every 10 minutes, so
   * already-sent ones are skipped with one key lookup instead of a failing insert
   * each, and new ones are written in short batched transactions. A batch that
   * meets a key written meanwhile (another API instance) falls back to `send`,
   * which skips duplicates one by one.
   */
  private async sendMany(events: ReminderEvent[], createdAt: Date) {
    const rows = events.flatMap((event) =>
      event.recipients.map((recipientId) => ({
        recipientId,
        dedupeKey: dedupeKeyOf(event.eventKey, recipientId),
        event,
      })),
    );
    const sent = new Set<string>();
    for (let i = 0; i < rows.length; i += KEY_LOOKUP_BATCH) {
      const found = await this.prisma.outboxEvent.findMany({
        where: {
          dedupeKey: { in: rows.slice(i, i + KEY_LOOKUP_BATCH).map((row) => row.dedupeKey) },
        },
        select: { dedupeKey: true },
      });
      for (const row of found) if (row.dedupeKey) sent.add(row.dedupeKey);
    }
    const fresh = rows.filter((row) => !sent.has(row.dedupeKey));
    let created = 0;
    for (let i = 0; i < fresh.length; i += REMINDER_BATCH) {
      const batch = fresh.slice(i, i + REMINDER_BATCH).map((row) => ({ ...row, id: randomUUID() }));
      try {
        await this.prisma.$transaction([
          this.prisma.outboxEvent.createMany({
            data: batch.map((row) => ({
              topic: 'PUSH_NOTIFICATION',
              dedupeKey: row.dedupeKey,
              payload: { notificationId: row.id },
            })),
          }),
          this.prisma.notification.createMany({
            data: batch.map((row) => ({
              id: row.id,
              recipientId: row.recipientId,
              type: row.event.content.type,
              title: row.event.content.title.slice(0, 200),
              body: row.event.content.body.slice(0, 500),
              deepLink: row.event.content.link,
              createdAt,
            })),
          }),
        ]);
        created += batch.length;
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))
          throw error;
        for (const row of batch)
          created += await this.send(
            [row.recipientId],
            row.event.eventKey,
            row.event.content,
            createdAt,
          );
      }
    }
    return created;
  }

  /** `unit|week` pairs that already have a live report or explanation. */
  private async answeredUnits(activityId: TftActivityId, dates: string[]) {
    const weeks = [...new Set(dates.map(weekStart))];
    const rows = await this.prisma.tftRecord.findMany({
      where: {
        activity: activityToDb(activityId),
        deletedAt: null,
        kind: { in: [TftRecordKind.REPORT, TftRecordKind.EXPLANATION] },
        weekStart: { in: weeks.map(dbDate) },
      },
      select: { unitKey: true, weekStart: true },
    });
    return new Set(rows.map((row) => `${row.unitKey}|${isoOf(row.weekStart)}`));
  }

  /** Text for Admin review events. */
  static subject(activityId: TftActivityId, unitName: string, date: string) {
    return `${tftActivity(activityId).label}, ${unitName}, ${isoToDisplayDate(date)}.`;
  }
}
