import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { AttachmentPurpose, AttachmentState, Prisma } from '@prisma/client';
import { z } from 'zod';
import type { AuthActor } from '../auth/auth.types';
import { badRequest, forbiddenAsNotFound } from '../common/errors';
import { parse } from '../common/validation';
import { loadConfig } from '../config';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma.service';
import { PHOTO_MAX } from './rules/tft-options';

/** A draft lives 30 days after its last change (INT-08, same as Voice drafts). */
export const DRAFT_TTL_MS = 30 * 86_400_000;
const PAYLOAD_MAX_BYTES = 16_000;
const PHOTO_BASE = '/api/v1/tft/photos';

/**
 * Draft keys are the form keys web-voice already uses: a new report
 * (`new:{activity}`), a new explanation (`exception:{activity}`) or a
 * correction of one record (`edit:{uuid}`).
 */
const KEY = /^(?:(?:new|exception):(?:manager-lunch|casual-talk|jumat-bersih)|edit:[0-9a-f-]{36})$/;
const payloadSchema = z.object({ payload: z.record(z.string(), z.unknown()) });

export type TftDraftView = {
  key: string;
  payload: Record<string, unknown>;
  photos: { id: string; url: string }[];
  updatedAt: string;
  expiresAt: string;
};

/**
 * BL-13 / INT-08: one server draft per account and form. Readable only by its
 * account, kept across reload, devices and logout, never shown to another
 * account on a shared device. Draft photos are TFT_PHOTO attachments linked to
 * the draft; submitting moves them to the record, discarding orphans them.
 */
@Injectable()
export class TftDraftService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('TftDrafts');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MediaService) private readonly media: MediaService,
  ) {}

  onModuleInit() {
    const config = loadConfig();
    if (!config.TFT_ENABLED || config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.purgeExpired().catch((error: unknown) =>
        this.logger.error(`Draft purge failed: ${error instanceof Error ? error.name : 'Error'}`),
      );
    }, 3_600_000).unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private key(raw: string) {
    if (!KEY.test(raw)) throw badRequest('TFT_INVALID', 'Draf tidak dikenal.');
    return raw;
  }

  private view(row: {
    key: string;
    payload: Prisma.JsonValue;
    updatedAt: Date;
    expiresAt: Date;
    attachments: { id: string }[];
  }): TftDraftView {
    return {
      key: row.key,
      payload: (row.payload ?? {}) as Record<string, unknown>,
      photos: row.attachments.map((photo) => ({ id: photo.id, url: `${PHOTO_BASE}/${photo.id}` })),
      updatedAt: row.updatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  private readonly include = {
    attachments: {
      where: { state: { in: [AttachmentState.READY, AttachmentState.REFERENCED] } },
      select: { id: true },
      orderBy: { createdAt: 'asc' as const },
    },
  };

  async get(actor: AuthActor, rawKey: string): Promise<TftDraftView> {
    const key = this.key(rawKey);
    const row = await this.prisma.tftDraft.findUnique({
      where: { accountId_key: { accountId: actor.accountId, key } },
      include: this.include,
    });
    if (!row || row.expiresAt.getTime() <= Date.now()) throw forbiddenAsNotFound();
    return this.view(row);
  }

  async save(actor: AuthActor, rawKey: string, body: unknown): Promise<TftDraftView> {
    const key = this.key(rawKey);
    const { payload } = parse(payloadSchema, body);
    if (Buffer.byteLength(JSON.stringify(payload)) > PAYLOAD_MAX_BYTES)
      throw badRequest('TFT_INVALID', 'Draf terlalu besar.');
    const expiresAt = new Date(Date.now() + DRAFT_TTL_MS);
    const data = { payload: payload as Prisma.InputJsonValue, expiresAt };
    const row = await this.prisma.tftDraft.upsert({
      where: { accountId_key: { accountId: actor.accountId, key } },
      create: { accountId: actor.accountId, key, ...data },
      update: data,
      include: this.include,
    });
    return this.view(row);
  }

  /** Discards the draft; its photos that were not submitted become orphans. */
  async remove(actor: AuthActor, rawKey: string) {
    const key = this.key(rawKey);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.tftDraft.findUnique({
        where: { accountId_key: { accountId: actor.accountId, key } },
        select: { id: true },
      });
      if (!row) return;
      await tx.attachment.updateMany({
        where: { tftDraftId: row.id },
        data: { tftDraftId: null, state: AttachmentState.ORPHANED },
      });
      await tx.tftDraft.delete({ where: { id: row.id } });
    });
    return { success: true };
  }

  async addPhoto(actor: AuthActor, rawKey: string, file?: Express.Multer.File) {
    const key = this.key(rawKey);
    if (!file) throw badRequest('TFT_INVALID', 'Pilih foto.');
    const draft = await this.prisma.tftDraft.upsert({
      where: { accountId_key: { accountId: actor.accountId, key } },
      create: {
        accountId: actor.accountId,
        key,
        payload: {},
        expiresAt: new Date(Date.now() + DRAFT_TTL_MS),
      },
      update: { expiresAt: new Date(Date.now() + DRAFT_TTL_MS) },
      include: this.include,
    });
    if (draft.attachments.length >= PHOTO_MAX)
      throw badRequest('TFT_INVALID', `Maksimal ${PHOTO_MAX} foto.`);
    const stored = await this.media.process(file, actor.accountId, AttachmentPurpose.TFT_PHOTO, {
      tftDraftId: draft.id,
    });
    return { id: stored.id, url: `${PHOTO_BASE}/${stored.id}` };
  }

  async removePhoto(actor: AuthActor, rawKey: string, photoId: string) {
    const key = this.key(rawKey);
    const result = await this.prisma.attachment.updateMany({
      where: { id: photoId, tftDraft: { accountId: actor.accountId, key } },
      data: { tftDraftId: null, state: AttachmentState.ORPHANED },
    });
    if (!result.count) throw forbiddenAsNotFound();
    return { success: true };
  }

  /**
   * Draft photos the actor may attach to a record: their own, still in one of
   * their drafts and not yet used. Returns the ids in the order given.
   */
  async claimablePhotos(tx: Prisma.TransactionClient, actor: AuthActor, ids: string[]) {
    if (!ids.length) return [];
    const rows = await tx.attachment.findMany({
      where: {
        id: { in: ids },
        uploaderId: actor.accountId,
        purpose: AttachmentPurpose.TFT_PHOTO,
        tftRecordId: null,
        state: { in: [AttachmentState.READY, AttachmentState.REFERENCED] },
        tftDraft: { accountId: actor.accountId },
      },
      select: { id: true },
    });
    if (rows.length !== new Set(ids).size) throw badRequest('TFT_INVALID', 'Foto tidak dikenal.');
    return ids;
  }

  async purgeExpired(now = new Date()) {
    const expired = await this.prisma.tftDraft.findMany({
      where: { expiresAt: { lte: now } },
      select: { id: true },
      take: 500,
    });
    if (!expired.length) return 0;
    const ids = expired.map((row) => row.id);
    await this.prisma.$transaction([
      this.prisma.attachment.updateMany({
        where: { tftDraftId: { in: ids } },
        data: { tftDraftId: null, state: AttachmentState.ORPHANED },
      }),
      this.prisma.tftDraft.deleteMany({ where: { id: { in: ids } } }),
    ]);
    this.logger.log(`Removed ${ids.length} expired Time for Team drafts`);
    return ids.length;
  }
}
