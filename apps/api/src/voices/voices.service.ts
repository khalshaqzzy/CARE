import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  AccountKind,
  AccountStatus,
  AdminHandoverStatus,
  Area,
  AttachmentPurpose,
  AttachmentState,
  ClassificationSource,
  ClosureApprovalState,
  ClosureReportState,
  ClosureReviewState,
  GeneralVoiceCategoryRouteMode,
  HandlerType,
  HandlingTargetKind,
  LocationCompleteness,
  MessageKind,
  NotificationType,
  Prisma,
  RouteKind,
  Severity,
  TierLevel,
  ShopConfirmation,
  ShopResolutionSource,
  UnionSlot,
  VoiceEventType,
  VoiceStatus,
  VoiceVisibility,
  type AIClassification,
} from '@prisma/client';
import { z } from 'zod';
import { AiService } from '../ai/ai.service';
import { AiRuntimeConfigService, environmentAiConfig } from '../ai/runtime-config.service';
import { CLASSIFICATION_PROMPT_VERSION, LOCATION_PROMPT_VERSION } from '../ai/prompt';
import type { AuthActor } from '../auth/auth.types';
import { PolicyService } from '../auth/policy.service';
import { canonicalHash } from '../common/crypto';
import { decodeCursor, encodeCursor } from '../common/cursor';
import {
  AppError,
  badRequest,
  conflict,
  forbiddenAsNotFound,
  invalidTransition,
} from '../common/errors';
import { loadConfig } from '../config';
import { MediaService } from '../media/media.service';
import { CategoriesService } from '../categories/categories.service';
import { ShopLocationsService } from '../shops/shop-locations.service';
import { resolveShop, type ShopResolution } from '../shops/shop-matching';
import { PrismaService } from '../prisma.service';
import {
  actingTierLevel,
  computeAvailableActions,
  ownTierLevel,
  type ActionActor,
} from './actions';
import { approvalDueAt, approvalSteps } from './closure-approval';
import { ratingError, transitionTarget } from './policies';
import { isValidPosition, positionArea, positionOptions } from './tm-position';
import {
  chainForVoice,
  resolveTierChain,
  sectionHasGroupLeader,
  TIER_ORDER,
  tierAssignees,
} from './tier-chain';
import { privateObservers } from './private-observers';
import { addWorkingTime, jakartaDateKey } from '../escalation/working-time';
import { activeSubstitutes } from '../away/away';
import { tierWindow, workingCalendar } from '../escalation/tier-window';
import { divisionLeadershipPositions, normalizedPosition } from '../auth/capabilities';
import {
  handlingDueAt,
  formatHandlingDueAt,
  handlingTargetState,
  truncateReason,
} from './handling-target';
import { OrganizationDashboard, type DashboardQuery } from './dashboard';
import { DashboardPeople } from './dashboard-people';

const attachmentResponseSelect = Prisma.validator<Prisma.AttachmentSelect>()({
  id: true,
  purpose: true,
  state: true,
  mimeType: true,
  size: true,
  width: true,
  height: true,
  createdAt: true,
  readyAt: true,
});

const draftListItemSelect = Prisma.validator<Prisma.VoiceDraftSelect>()({
  id: true,
  visibility: true,
  area: true,
  locationDetail: true,
  title: true,
  detail: true,
  showReporterIdentity: true,
  privateContactConsent: true,
  version: true,
  expiresAt: true,
  updatedAt: true,
});

/**
 * Voice Member orderings. "action" puts what still needs someone first:
 * Terbuka before Direspon before Diproses, then the nearest deadline (past ones
 * first), then severity, then the newest.
 */
function listOrder(sort: string | undefined): Prisma.VoiceOrderByWithRelationInput[] {
  if (sort === 'action')
    return [
      { status: 'asc' },
      { tierDueAt: { sort: 'asc', nulls: 'last' } },
      { severity: 'desc' },
      { submittedAt: 'desc' },
      { id: 'desc' },
    ];
  if (sort === 'newest') return [{ submittedAt: 'desc' }, { id: 'desc' }];
  return [{ severity: 'desc' }, { submittedAt: 'desc' }, { id: 'desc' }];
}

type VoiceListQuery = {
  status?: VoiceStatus;
  statusGroup?: 'ACTIVE' | 'CLOSED' | 'ALL';
  visibility?: VoiceVisibility;
  limit?: string;
  cursor?: string;
  search?: string;
  severity?: Severity;
  area?: string;
  category?: string;
  handler?: string;
  from?: string;
  to?: string;
  sort?: string;
  due?: string;
  // CARE: Voices sent in CARE; MIGRATED: Voices imported from an earlier platform.
  origin?: string;
};
export type { VoiceListQuery };

// Draft fields needed to resolve a General route, including the incident shop.
type ShopDraft = {
  visibility: VoiceVisibility;
  organizationUnitId: string | null;
  area: Area;
  locationDetail: string;
  locationContentHash: string;
  shopConfirmation: ShopConfirmation | null;
  confirmedShopLocationId: string | null;
  locationReview?: {
    contentHash: string;
    shopLocationId: string | null;
    shopConfidence: number | null;
  } | null;
  classification?: { categoryKey: string | null } | null;
};

const draftSchema = z
  .object({
    area: z.enum(['KARAWANG_1', 'KARAWANG_2', 'KARAWANG_3', 'SUNTER_1', 'SUNTER_2']),
    locationDetail: z.string().trim().min(1).max(200),
    title: z.string().trim().min(1).max(150),
    detail: z.string().trim().min(1).max(5000),
    visibility: z.nativeEnum(VoiceVisibility),
    showReporterIdentity: z.boolean().optional(),
    privateContactConsent: z.boolean().optional(),
    positionSection: z.string().trim().min(1).max(200).optional(),
    positionLine: z.string().trim().min(1).max(200).nullable().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.visibility === VoiceVisibility.PRIVATE && value.showReporterIdentity === undefined)
      context.addIssue({
        code: 'custom',
        path: ['showReporterIdentity'],
        message: 'Required for Private Voice',
      });
    if (
      value.visibility === VoiceVisibility.GENERAL &&
      (value.showReporterIdentity !== undefined || value.privateContactConsent !== undefined)
    )
      context.addIssue({
        code: 'custom',
        path: ['showReporterIdentity'],
        message: 'Not accepted for General Voice',
      });
  });
const draftPatchSchema = z
  .object({
    area: z.enum(['KARAWANG_1', 'KARAWANG_2', 'KARAWANG_3', 'SUNTER_1', 'SUNTER_2']).optional(),
    locationDetail: z.string().trim().min(1).max(200).optional(),
    title: z.string().trim().min(1).max(150).optional(),
    detail: z.string().trim().min(1).max(5000).optional(),
    visibility: z.nativeEnum(VoiceVisibility).optional(),
    showReporterIdentity: z.boolean().optional(),
    privateContactConsent: z.boolean().optional(),
    positionSection: z.string().trim().min(1).max(200).optional(),
    positionLine: z.string().trim().min(1).max(200).nullable().optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const effectiveVisibility = value.visibility;
    if (effectiveVisibility === VoiceVisibility.PRIVATE && value.showReporterIdentity === undefined)
      context.addIssue({
        code: 'custom',
        path: ['showReporterIdentity'],
        message: 'Required when switching to Private Voice',
      });
    if (
      effectiveVisibility === VoiceVisibility.GENERAL &&
      (value.showReporterIdentity !== undefined || value.privateContactConsent !== undefined)
    )
      context.addIssue({
        code: 'custom',
        path: ['showReporterIdentity'],
        message: 'Not accepted for General Voice',
      });
  });
const manualSchema = z
  .object({
    category: z.string().trim().max(80).nullable().optional(),
    categoryKey: z.string().trim().max(80).nullable().optional(),
    severity: z.nativeEnum(Severity),
  })
  .strict();
const submitSchema = z
  .object({
    version: z.number().int().positive(),
    locationReviewId: z.string().uuid().nullable().optional(),
    locationContentHash: z.string().length(64).nullable().optional(),
    acknowledgeIncompleteLocation: z.boolean().optional(),
  })
  .strict();
const versionSchema = z.object({ expectedVersion: z.number().int().positive() }).strict();

/**
 * A Voice that leaves its route through Admin drops the old tier chain: its
 * holders no longer act on it and its window no longer moves it up.
 */
const CLEARED_TIER = {
  tierLevel: null,
  tierPath: [],
  tierHolderIds: [],
  tierLowerHolderIds: [],
  tierObserverIds: [],
  tierParticipantIds: [],
  tierHolderResponded: false,
  tierMissedDueAt: null,
} satisfies Prisma.VoiceUpdateInput;
const severitySchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    severity: z.nativeEnum(Severity),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
const escalateSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
const TIER_LABELS: Record<TierLevel, string> = {
  GROUP_LEADER: 'Group Leader',
  SECTION_HEAD: 'Section Head',
  MANAGER: 'Manager',
  DIVISION: 'Deputy/Division Head',
};
const shopConfirmationSchema = z
  .object({
    shopLocationId: z.string().uuid().nullable(),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
const assignmentSchema = z
  .object({
    handlerAccountId: z.string().uuid(),
    text: z.string().trim().min(1).max(4000).optional(),
    reason: z.string().trim().max(500).optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .strict();
const handoverSchema = z
  .object({
    targetCategoryId: z.string().uuid(),
    detail: z.string().trim().min(1).max(4000),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
const adminHandoverRequestSchema = z
  .object({
    detail: z.string().trim().min(1).max(4000),
    expectedVersion: z.number().int().positive(),
  })
  .strict();
const adminHandoverDecisionSchema = z
  .object({
    organizationUnitId: z.string().uuid(),
    categoryId: z.string().uuid().optional(),
    customCategory: z.string().trim().min(1).max(160).optional(),
    detail: z.string().trim().min(1).max(4000),
    expectedVersion: z.number().int().positive(),
  })
  .strict()
  .refine((value) => !(value.categoryId && value.customCategory), {
    message: 'Pilih kategori katalog atau label khusus Voice, bukan keduanya.',
  });
const adminPicHandoverSchema = z
  .object({
    toAccountId: z.string().uuid(),
    detail: z.string().trim().max(4000).optional(),
    expectedVersion: z.number().int().positive(),
  })
  .strict()
  .transform((value) => ({ ...value, detail: value.detail || undefined }));
/** Positions a CARE Admin can hand a Voice to, besides any route-owning Manager. */
const ADMIN_PIC_POSITIONS = ['department head', 'section head', 'group leader'];
const ADMIN_PIC_STATUSES: VoiceStatus[] = [
  VoiceStatus.OPEN,
  VoiceStatus.RESPONDED,
  VoiceStatus.IN_PROGRESS,
];
const HANDOVER_INVALID_STATE_MESSAGE =
  'Handover hanya tersedia sebelum Voice diproses atau ditugaskan';
const specialReasonSchema = z.string().trim().min(1).max(500);
const respondSchema = z
  .object({
    text: z.string().trim().min(1).max(4000),
    version: z.number().int().positive(),
    days: z.number().int().min(0).max(365).optional(),
    specialReason: specialReasonSchema.optional(),
  })
  .strict()
  .refine((data) => data.days === undefined || data.specialReason === undefined, {
    message: 'Pilih target hari atau Penanganan Khusus, tidak keduanya.',
  });
const targetSchema = z
  .object({
    days: z.number().int().min(0).max(365).optional(),
    specialReason: specialReasonSchema.optional(),
    version: z.number().int().positive(),
  })
  .strict()
  .refine((data) => (data.days === undefined) !== (data.specialReason === undefined), {
    message: 'Isi target hari atau alasan Penanganan Khusus.',
  });
/** A target is either a number of days or Penanganan Khusus with its reason. */
type TargetInput = { days: number } | { specialReason: string };
const targetInput = (data: { days?: number; specialReason?: string }): TargetInput =>
  data.days !== undefined ? { days: data.days } : { specialReason: data.specialReason! };
const closeSchema = z
  .object({ note: z.string().trim().min(1).max(4000), version: z.number().int().positive() })
  .strict();
const approvalSchema = z.object({ version: z.number().int().positive() }).strict();
const returnSchema = z
  .object({ text: z.string().trim().min(1).max(4000), version: z.number().int().positive() })
  .strict();
const ratingSchema = z
  .object({
    score: z.number().int(),
    feedback: z.string().trim().max(2000).optional(),
    reopen: z.boolean().default(false),
  })
  .strict();
const locationWarning =
  'Detail lokasi Anda belum lengkap, dan Voice berpotensi tidak ditangani dengan baik.';
const routeTargetLabels: Record<RouteKind, string> = {
  DEPARTMENT_HEAD: 'Department Head',
  DEFAULT_DEPARTMENT: 'Default PIC',
  GLOBAL_SPECIAL: 'PIC Global',
  LEGACY: 'Legacy PIC',
};
const remediationCodes: Record<string, string> = {
  GENERAL_ROUTE_FORBIDDEN: 'GENERAL_ROUTE_FORBIDDEN',
  GENERAL_ROUTE_UNAVAILABLE: 'GENERAL_ROUTE_UNAVAILABLE',
  UNION_HEAD_UNAVAILABLE: 'UNION_HEAD_UNAVAILABLE',
  CLASSIFICATION_REQUIRED: 'MANUAL_CLASSIFICATION_REQUIRED',
};

type DashboardFilter = DashboardQuery & {
  area?: string;
  category?: string;
  severity?: Severity;
  status?: VoiceStatus;
  from?: string;
  to?: string;
};

const DASHBOARD_SUPPRESSION_THRESHOLD = 5;
const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (!result.success)
    throw badRequest(
      'VALIDATION_ERROR',
      'Request validation failed',
      result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    );
  return result.data;
};

/** A chat member as shown to the actor: masked id, name and role only. */
const maskedMember = (member: { id: string; displayName: string; role: string }) => ({
  id: member.id,
  displayName: member.displayName,
  role: member.role,
});

@Injectable()
export class VoicesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiService) private readonly ai: AiService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(PolicyService) private readonly policy: PolicyService,
    @Optional()
    @Inject(AiRuntimeConfigService)
    private readonly aiRuntimeConfig?: AiRuntimeConfigService,
    @Optional()
    @Inject(CategoriesService)
    private readonly categories?: CategoriesService,
    @Optional()
    @Inject(ShopLocationsService)
    private readonly shops?: ShopLocationsService,
  ) {}

  private get categoryCatalog() {
    return this.categories ?? new CategoriesService(this.prisma);
  }

  private get shopCatalog() {
    return this.shops ?? new ShopLocationsService(this.prisma);
  }

  async createDraft(actor: AuthActor, input: unknown) {
    if (!actor.capabilities.includes('MEMBER')) throw forbiddenAsNotFound();
    const data = parse(draftSchema, input);
    const organization = await this.currentOrganization(actor);
    await this.assertPosition(actor, data.positionSection, data.positionLine);
    const hashes = await this.hashes(data);
    return this.prisma.voiceDraft.create({
      data: {
        reporterId: actor.accountId,
        ...data,
        organizationSnapshotId: organization.snapshotId,
        organizationUnitId: organization.organizationUnitId,
        ...hashes,
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });
  }
  async getDraft(actor: AuthActor, id: string) {
    return this.publicDraft(await this.ownedDraft(actor, id));
  }
  /** Section and Line choices for TM reporters; `required` is false for everyone else. */
  async draftPositionOptions(actor: AuthActor) {
    if (!actor.capabilities.includes('MEMBER') || !actor.employeeId) throw forbiddenAsNotFound();
    return positionOptions(this.prisma, actor.employeeId, actor.accountId);
  }
  private async assertPosition(
    actor: AuthActor,
    section: string | undefined,
    line: string | null | undefined,
  ) {
    if (section === undefined && line === undefined) return;
    const options = await positionOptions(this.prisma, actor.employeeId!, actor.accountId);
    if (
      !options.required ||
      section === undefined ||
      !isValidPosition(options.sections, { section, line: line ?? null })
    )
      throw badRequest('POSITION_INVALID', 'Pilih Section dan Line yang tersedia.');
  }
  async listDrafts(actor: AuthActor, query: { limit?: string; cursor?: string }) {
    if (!actor.capabilities.includes('MEMBER')) throw forbiddenAsNotFound();
    const take = Math.min(Math.max(Number(query.limit ?? 20), 1), 50);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const items = await this.prisma.voiceDraft.findMany({
      where: { reporterId: actor.accountId, submittedAt: null, expiresAt: { gt: new Date() } },
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: draftListItemSelect,
    });
    const hasNext = items.length > take;
    const data = hasNext ? items.slice(0, take) : items;
    const nextCursor = hasNext && data.length ? encodeCursor(data[data.length - 1].id) : null;
    return { items: data, nextCursor };
  }
  async updateDraft(actor: AuthActor, id: string, input: unknown) {
    const { expectedVersion, ...patch } = parse(draftPatchSchema, input);
    const draft = await this.ownedDraft(actor, id);
    if (draft.submittedAt) throw conflict('DRAFT_SUBMITTED', 'Draft was already submitted');
    if (expectedVersion !== undefined && expectedVersion !== draft.version)
      throw conflict('DRAFT_VERSION_CONFLICT', 'Draft version changed');
    if (patch.positionSection !== undefined || patch.positionLine !== undefined)
      await this.assertPosition(
        actor,
        patch.positionSection ?? draft.positionSection ?? undefined,
        patch.positionLine !== undefined ? patch.positionLine : draft.positionLine,
      );
    const { visibility, area, locationDetail, title, detail } = { ...draft, ...patch };
    if (
      visibility === VoiceVisibility.GENERAL &&
      (patch.showReporterIdentity !== undefined || patch.privateContactConsent !== undefined)
    )
      throw badRequest(
        'PRIVATE_CONSENT_FORBIDDEN',
        'Private consent is not accepted for General Voice',
      );
    const merged = { visibility, area, locationDetail, title, detail };
    const hashes = await this.hashes(merged);
    const classificationChanged =
      hashes.classificationContentHash !== draft.classificationContentHash;
    const locationChanged = hashes.locationContentHash !== draft.locationContentHash;
    const data = {
      ...patch,
      ...hashes,
      ...(visibility === VoiceVisibility.GENERAL
        ? { showReporterIdentity: null, privateContactConsent: null }
        : {}),
      // A shop confirmation answers the previous location text only.
      ...(locationChanged ? { shopConfirmation: null, confirmedShopLocationId: null } : {}),
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.voiceDraft.updateMany({
        where: { id, version: draft.version, submittedAt: null },
        data: { version: { increment: 1 } },
      });
      if (claimed.count !== 1)
        throw conflict('DRAFT_VERSION_CONFLICT', 'Draft berubah; muat ulang sebelum menyimpan.');
      if (classificationChanged) await tx.aIClassification.deleteMany({ where: { draftId: id } });
      if (locationChanged) await tx.locationReviewSnapshot.deleteMany({ where: { draftId: id } });
      return tx.voiceDraft.update({
        where: { id },
        data,
        include: { classification: true, locationReview: true },
      });
    });
    return this.publicDraft(updated);
  }
  async deleteDraft(actor: AuthActor, id: string) {
    await this.ownedDraft(actor, id);
    await this.prisma.voiceDraft.delete({ where: { id } });
    return { success: true };
  }
  async addDraftAttachment(actor: AuthActor, id: string, file: Express.Multer.File) {
    await this.ownedDraft(actor, id);
    return this.media.process(file, actor.accountId, AttachmentPurpose.VOICE, { draftId: id });
  }
  async removeDraftAttachment(actor: AuthActor, id: string, attachmentId: string) {
    await this.ownedDraft(actor, id);
    const result = await this.prisma.attachment.deleteMany({
      where: { id: attachmentId, draftId: id, uploaderId: actor.accountId },
    });
    if (!result.count) throw forbiddenAsNotFound();
    return { success: true };
  }

  async classify(actor: AuthActor, id: string) {
    const draft = await this.refreshAiHashes(await this.ownedDraft(actor, id));
    const categories =
      draft.visibility === VoiceVisibility.GENERAL
        ? await this.categoryCatalog.activeCatalog()
        : [];
    const result = await this.ai.classify({
      visibility: draft.visibility,
      area: draft.visibility === VoiceVisibility.GENERAL ? draft.area : undefined,
      locationDetail:
        draft.visibility === VoiceVisibility.GENERAL ? draft.locationDetail : undefined,
      title: draft.title,
      detail: draft.detail,
      categories,
    });
    // A Private verdict counts even below the confidence threshold: manual
    // fallback would let the reporter pick a category and send a harassment
    // report as General (ADR-0078). The low confidence is kept for audit.
    const accepted =
      result.source === 'AI'
        ? result
        : draft.visibility === VoiceVisibility.GENERAL &&
            'candidate' in result &&
            result.candidate?.privateSuggested === true &&
            'model' in result
          ? {
              source: 'AI' as const,
              result: result.candidate,
              model: result.model ?? 'unknown',
              promptVersion: result.promptVersion ?? CLASSIFICATION_PROMPT_VERSION,
              responseId: result.responseId ?? null,
              latencyMs: result.latencyMs,
            }
          : null;
    if (accepted) {
      const result = accepted;
      const selected = result.result.category
        ? categories.find((category) => category.key === result.result.category)
        : null;
      const record = await this.prisma.aIClassification.upsert({
        where: { draftId: id },
        create: {
          draftId: id,
          model: result.model,
          promptVersion: result.promptVersion,
          source: ClassificationSource.AI,
          categoryKey: result.result.category,
          severity: result.result.severity,
          confidence: result.result.confidence,
          rationaleCode: 'NOT_REQUESTED',
          categoryId: selected?.id ?? null,
          categoryRevisionId: selected?.revisionId ?? null,
          contentHash: draft.classificationContentHash,
          responseId: result.responseId,
          latencyMs: result.latencyMs,
          privateSuggested:
            draft.visibility === VoiceVisibility.GENERAL && result.result.privateSuggested === true,
          generalSuggested:
            draft.visibility === VoiceVisibility.PRIVATE && result.result.generalSuggested === true,
        },
        update: {
          model: result.model,
          promptVersion: result.promptVersion,
          source: ClassificationSource.AI,
          categoryKey: result.result.category,
          severity: result.result.severity,
          confidence: result.result.confidence,
          rationaleCode: 'NOT_REQUESTED',
          categoryId: selected?.id ?? null,
          categoryRevisionId: selected?.revisionId ?? null,
          contentHash: draft.classificationContentHash,
          responseId: result.responseId,
          latencyMs: result.latencyMs,
          fallbackCode: null,
          privateSuggested:
            draft.visibility === VoiceVisibility.GENERAL && result.result.privateSuggested === true,
          generalSuggested:
            draft.visibility === VoiceVisibility.PRIVATE && result.result.generalSuggested === true,
        },
      });
      return this.publicClassification(record);
    }
    return {
      source: ClassificationSource.MANUAL_FALLBACK,
      fallbackCode: result.fallbackCode,
      candidate: 'candidate' in result ? result.candidate : undefined,
    };
  }
  async manualClassification(actor: AuthActor, id: string, input: unknown) {
    const draft = await this.refreshAiHashes(await this.ownedDraft(actor, id));
    const data = parse(manualSchema, input);
    const categoryKey = data.categoryKey ?? data.category ?? null;
    if (draft.visibility === VoiceVisibility.GENERAL && !categoryKey)
      throw badRequest('CATEGORY_REQUIRED', 'General Voice manual fallback requires category');
    if (draft.visibility === VoiceVisibility.PRIVATE && categoryKey != null)
      throw badRequest('PRIVATE_CATEGORY_FORBIDDEN', 'Private Voice does not use a category');
    const selected = categoryKey ? await this.categoryCatalog.byKey(categoryKey) : null;
    const record = await this.prisma.aIClassification.upsert({
      where: { draftId: id },
      create: {
        draftId: id,
        model: 'manual',
        promptVersion: CLASSIFICATION_PROMPT_VERSION,
        source: ClassificationSource.MANUAL_FALLBACK,
        categoryKey,
        categoryId: selected?.id ?? null,
        categoryRevisionId: selected?.revision.id ?? null,
        severity: data.severity,
        confidence: 1,
        rationaleCode: 'MANUAL',
        contentHash: draft.classificationContentHash,
        fallbackCode: 'MANUAL_SELECTED',
      },
      update: {
        model: 'manual',
        source: ClassificationSource.MANUAL_FALLBACK,
        categoryKey,
        categoryId: selected?.id ?? null,
        categoryRevisionId: selected?.revision.id ?? null,
        severity: data.severity,
        confidence: 1,
        rationaleCode: 'MANUAL',
        contentHash: draft.classificationContentHash,
        fallbackCode: 'MANUAL_SELECTED',
      },
    });
    return this.publicClassification(record);
  }
  async reviewLocation(actor: AuthActor, id: string) {
    const draft = await this.refreshAiHashes(await this.ownedDraft(actor, id));
    if (
      draft.locationReview?.contentHash === draft.locationContentHash &&
      draft.locationReview.promptVersion === LOCATION_PROMPT_VERSION
    )
      return draft.locationReview;
    // General drafts also let the AI match the text against the area's shops;
    // only catalog names and aliases are sent, never reporter data.
    const shops =
      draft.visibility === VoiceVisibility.GENERAL
        ? await this.shopCatalog.activeForArea(draft.area)
        : [];
    const result = await this.ai.reviewLocation({
      area: draft.area,
      locationDetail: draft.locationDetail,
      shops: shops.map((shop) => ({ id: shop.id, name: shop.department, aliases: shop.aliases })),
    });
    return this.prisma.locationReviewSnapshot.upsert({
      where: { draftId: id },
      create: {
        draftId: id,
        ...result,
        questions: result.questions,
        contentHash: draft.locationContentHash,
      },
      update: { ...result, questions: result.questions, contentHash: draft.locationContentHash },
    });
  }
  async getLocationReview(actor: AuthActor, id: string) {
    const draft = await this.ownedDraft(actor, id);
    return draft.locationReview;
  }
  async confirmShop(actor: AuthActor, id: string, input: unknown) {
    const data = parse(shopConfirmationSchema, input);
    const draft = await this.ownedDraft(actor, id);
    if (draft.submittedAt) throw conflict('DRAFT_SUBMITTED', 'Draft was already submitted');
    if (draft.visibility !== VoiceVisibility.GENERAL)
      throw badRequest('SHOP_CONFIRMATION_FORBIDDEN', 'Private Voice does not use a shop');
    if (draft.version !== data.expectedVersion)
      throw conflict('DRAFT_VERSION_CONFLICT', 'Draft version changed');
    if (
      data.shopLocationId &&
      !(await this.shopCatalog.activeForArea(draft.area)).some(
        (shop) => shop.id === data.shopLocationId,
      )
    )
      throw conflict(
        'SHOP_LOCATION_UNAVAILABLE',
        'Shop tidak lagi tersedia di area ini; muat ulang pratinjau',
      );
    const claimed = await this.prisma.voiceDraft.updateMany({
      where: { id, version: draft.version, submittedAt: null },
      data: {
        shopConfirmation: data.shopLocationId ? ShopConfirmation.SHOP : ShopConfirmation.NOT_SHOP,
        confirmedShopLocationId: data.shopLocationId,
        version: { increment: 1 },
      },
    });
    if (claimed.count !== 1)
      throw conflict('DRAFT_VERSION_CONFLICT', 'Draft berubah; muat ulang sebelum menyimpan.');
    return this.previewDraft(actor, id);
  }

  async previewDraft(actor: AuthActor, id: string) {
    const draft = await this.ownedDraft(actor, id);
    return {
      ...this.publicDraft(draft),
      shopResolution: await this.shopResolutionView(draft),
      categoryNameSnapshot: draft.classification?.categoryRevisionId
        ? ((
            await this.prisma.generalVoiceCategoryRevision.findUnique({
              where: { id: draft.classification.categoryRevisionId },
              select: { name: true },
            })
          )?.name ?? null)
        : null,
      routeReadiness: await this.routeReadiness(draft),
      routeTarget: await this.routeTargetLabel(draft),
    };
  }

  private publicClassification(record: AIClassification | null | undefined) {
    if (!record) return record;
    const { categoryKey, categoryLegacy, ...rest } = record;
    void categoryLegacy;
    return { ...rest, category: categoryKey };
  }

  private publicDraft<T extends { classification?: AIClassification | null }>(draft: T) {
    return { ...draft, classification: this.publicClassification(draft.classification) };
  }

  async submit(actor: AuthActor, id: string, input: unknown, key: string) {
    if (!key || key.length > 100)
      throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key is required');
    const body = parse(submitSchema, input);
    const requestHash = canonicalHash(body);
    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: { accountId_scope_key: { accountId: actor.accountId, scope: `submit:${id}`, key } },
    });
    if (existing) {
      if (existing.requestHash !== requestHash)
        throw conflict(
          'IDEMPOTENCY_CONFLICT',
          'Idempotency key was reused with a different request',
        );
      return existing.response;
    }
    const draft = await this.ownedDraft(actor, id);
    if (draft.version !== body.version)
      throw conflict('DRAFT_VERSION_CONFLICT', 'Draft version changed');
    if (draft.visibility === VoiceVisibility.PRIVATE && draft.privateContactConsent !== true)
      throw new AppError(
        'PRIVATE_CONTACT_CONSENT_REQUIRED',
        'Setujui kesediaan komunikasi pribadi sebelum mengirim Private Voice.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    const currentHashes = await this.hashes(draft);
    if (
      currentHashes.classificationContentHash !== draft.classificationContentHash ||
      currentHashes.locationContentHash !== draft.locationContentHash
    )
      throw conflict(
        'DRAFT_AI_SNAPSHOT_STALE',
        'AI model or prompt version changed; reload and preview the draft',
      );
    const current = await this.currentOrganization(actor);
    if (
      draft.organizationSnapshotId !== current.snapshotId ||
      draft.organizationUnitId !== current.organizationUnitId
    )
      throw conflict(
        'DRAFT_ORGANIZATION_STALE',
        'Organization data changed; reload and preview the draft',
      );
    if (
      !draft.classification ||
      draft.classification.contentHash !== draft.classificationContentHash
    )
      throw new AppError(
        'CLASSIFICATION_REQUIRED',
        'A current classification or manual fallback is required',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    // Harassment, bullying, discrimination and retaliation reports go to the
    // Komite only. A later manual fallback keeps the flag, so it cannot be
    // used to send such a Voice as General.
    if (draft.visibility === VoiceVisibility.GENERAL && draft.classification.privateSuggested)
      throw new AppError(
        'PRIVATE_VOICE_REQUIRED',
        'Voice ini perlu dikirim sebagai Private Voice.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    if (
      draft.locationReview?.completeness === LocationCompleteness.INCOMPLETE &&
      (!body.acknowledgeIncompleteLocation ||
        body.locationReviewId !== draft.locationReview.id ||
        body.locationContentHash !== draft.locationContentHash)
    )
      throw new AppError(
        'LOCATION_ACKNOWLEDGMENT_REQUIRED',
        locationWarning,
        HttpStatus.UNPROCESSABLE_ENTITY,
        [],
        {
          locationReviewId: draft.locationReview.id,
          locationContentHash: draft.locationContentHash,
          warning: locationWarning,
        },
      );
    // TM reporters must say where they work today; that choice replaces the
    // file's Section/Line for this Voice.
    const position = await positionOptions(this.prisma, actor.employeeId!, actor.accountId);
    const tmChoice =
      position.required && draft.positionSection
        ? { section: draft.positionSection, line: draft.positionLine }
        : null;
    if (position.required && (!tmChoice || !isValidPosition(position.sections, tmChoice)))
      throw new AppError(
        'POSITION_REQUIRED',
        'Lengkapi posisi kamu sebelum mengirim.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    const tmArea = tmChoice
      ? await positionArea(this.prisma, current.snapshotId, current.organizationUnitId, tmChoice)
      : null;
    const classification = draft.classification;
    const route = await this.resolveRoute(draft, classification.categoryKey);
    const shop = await this.shopSnapshot(draft);
    const categoryConfig = classification.categoryKey
      ? await this.categoryCatalog.byKey(classification.categoryKey)
      : null;
    const employee = await this.prisma.employee.findUniqueOrThrow({
      where: { id: actor.employeeId! },
    });
    const unit = await this.prisma.organizationUnit.findUniqueOrThrow({
      where: { id: current.organizationUnitId },
    });
    // Tiered categories start with the reporter's nearest leader (ADR-0059).
    const routeUnitId =
      (route as { organizationUnitId?: string | null }).organizationUnitId ?? null;
    const outsideReporter = Boolean(
      categoryConfig?.tiered && routeUnitId && routeUnitId !== current.organizationUnitId,
    );
    const chain =
      draft.visibility === VoiceVisibility.GENERAL && categoryConfig?.tiered
        ? await resolveTierChain(this.prisma, {
            snapshotId: current.snapshotId,
            reporterOrganizationUnitId: current.organizationUnitId,
            section: tmChoice?.section ?? current.section,
            line: tmChoice ? tmChoice.line : current.lineName,
            reporterAccountId: actor.accountId,
            reporterPosition: current.structuralPosition,
            managerAccountId: route.ownerAccountId,
            handlingOrganizationUnitId: routeUnitId,
            outsideReporter,
          })
        : [];
    const firstTier = chain[0] ?? null;
    const leaderInSection = firstTier
      ? await sectionHasGroupLeader(
          this.prisma,
          current.snapshotId,
          current.organizationUnitId,
          tmChoice?.section ?? current.section,
        )
      : false;
    const firstWindow = firstTier
      ? await tierWindow(this.prisma, classification.severity, 'RESPOND')
      : null;
    // Fixed categories (PRD §43.8) and Private Voices: the route owner (the
    // Komite for Private) answers within the same per-severity window; a miss
    // notifies rather than escalates.
    const fixedWindow = !firstTier
      ? await tierWindow(this.prisma, classification.severity, 'RESPOND')
      : null;
    const response = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.voiceDraft.updateMany({
        where: { id, version: body.version, submittedAt: null },
        data: { submittedAt: new Date() },
      });
      if (claimed.count !== 1) {
        const replay = await tx.idempotencyRecord.findUnique({
          where: {
            accountId_scope_key: { accountId: actor.accountId, scope: `submit:${id}`, key },
          },
        });
        if (replay && replay.requestHash === requestHash) return replay.response;
        throw conflict('DRAFT_VERSION_CONFLICT', 'Draft berubah; muat ulang sebelum mengirim.');
      }
      const displayId = await this.nextDisplayId(tx);
      const now = new Date();
      const voice = await tx.voice.create({
        data: {
          displayId,
          reporterId: actor.accountId,
          visibility: draft.visibility,
          area: draft.area,
          reporterOrganizationSnapshotId: current.snapshotId,
          reporterOrganizationUnitId: current.organizationUnitId,
          reporterNoRegSnapshot: employee.noReg,
          reporterNameSnapshot: employee.name,
          reporterDirectorateSnapshot: unit.directorate,
          reporterDivisionSnapshot: unit.division,
          reporterDepartmentSnapshot: unit.department,
          reporterSectionSnapshot: tmChoice?.section ?? current.section,
          reporterPositionSnapshot: current.structuralPosition,
          reporterLineSnapshot: tmChoice ? tmChoice.line : current.lineName,
          reporterAreaSnapshot: tmChoice ? (tmArea ?? current.area) : current.area,
          ...(draft.visibility === VoiceVisibility.GENERAL
            ? await this.handlingProjection(tx, route.id)
            : {}),
          privateContactConsent: draft.visibility === VoiceVisibility.PRIVATE ? true : null,
          privateContactConsentRecordedAt:
            draft.visibility === VoiceVisibility.PRIVATE ? now : null,
          privateContactConsentVersion: draft.visibility === VoiceVisibility.PRIVATE ? 'v1' : null,
          showReporterIdentity:
            draft.visibility === VoiceVisibility.PRIVATE ? draft.showReporterIdentity : null,
          locationDetail: draft.locationDetail,
          title: draft.title,
          detail: draft.detail,
          categoryKey:
            draft.visibility === VoiceVisibility.PRIVATE ? null : classification.categoryKey,
          categoryId: draft.visibility === VoiceVisibility.PRIVATE ? null : categoryConfig?.id,
          categoryNameSnapshot:
            draft.visibility === VoiceVisibility.PRIVATE ? null : categoryConfig?.revision.name,
          currentCategoryKey:
            draft.visibility === VoiceVisibility.PRIVATE ? null : classification.categoryKey,
          currentCategoryId:
            draft.visibility === VoiceVisibility.PRIVATE ? null : categoryConfig?.id,
          currentCategoryNameSnapshot:
            draft.visibility === VoiceVisibility.PRIVATE ? null : categoryConfig?.revision.name,
          severity: classification.severity,
          routeOwnerId: route.ownerAccountId,
          routeMappingId: route.id,
          handlerType:
            draft.visibility === VoiceVisibility.PRIVATE
              ? HandlerType.UNION_HEAD
              : HandlerType.MANAGER,
          anonymousAlias: `Reporter-${displayId.slice(-6)}`,
          ...(firstTier
            ? {
                tierLevel: firstTier.level,
                tierPath: chain.map((step) => step.level),
                tierHolderIds: firstTier.accountIds,
                outsideReporter,
                sectionHasGroupLeader: leaderInSection,
                ...(firstWindow ?? {}),
              }
            : (fixedWindow ?? {})),
          locationWarningAcknowledgedAt:
            draft.locationReview?.completeness === LocationCompleteness.INCOMPLETE ? now : null,
          ...shop,
        },
      });
      await tx.aIClassification.update({
        where: { id: classification.id },
        data: { draftId: null, voiceId: voice.id },
      });
      if (draft.locationReview)
        await tx.locationReviewSnapshot.update({
          where: { id: draft.locationReview.id },
          data: { draftId: null, voiceId: voice.id },
        });
      await tx.attachment.updateMany({
        where: { draftId: id },
        data: { draftId: null, voiceId: voice.id, state: 'REFERENCED' },
      });
      await tx.voiceEvent.create({
        data: {
          voiceId: voice.id,
          actorId: actor.accountId,
          ...this.policy.actorSnapshot(actor),
          type: VoiceEventType.SUBMITTED,
          payload: { visibility: voice.visibility, category: voice.categoryKey },
        },
      });
      await tx.voiceDraft.update({ where: { id }, data: { submittedAt: now } });
      const shaped = { id: voice.id, displayId: voice.displayId, status: voice.status };
      await tx.idempotencyRecord.create({
        data: {
          accountId: actor.accountId,
          scope: `submit:${id}`,
          key,
          requestHash,
          statusCode: 201,
          response: shaped,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
      // A Private Voice also reaches the reporter's Director and Deputy/Division
      // Heads, who read it alongside the Komite.
      const observers =
        voice.visibility === VoiceVisibility.PRIVATE
          ? await privateObservers(tx, voice.reporterDirectorateSnapshot, voice.reporterId)
          : [];
      for (const recipientId of [
        ...new Set([...(firstTier?.accountIds ?? [route.ownerAccountId]), ...observers]),
      ])
        await this.notify(
          tx,
          recipientId,
          voice.id,
          NotificationType.VOICE_SUBMITTED,
          voice.visibility === VoiceVisibility.PRIVATE
            ? 'Private Voice baru'
            : 'General Voice baru',
        );
      if (voice.severity === Severity.CRITICAL) await this.notifyCritical(tx, voice);
      return shaped;
    });
    return response;
  }

  async list(actor: AuthActor, query: VoiceListQuery = {}) {
    return this.listScoped(actor, query, await this.policy.browseScope(actor));
  }

  async listMine(actor: AuthActor, query: VoiceListQuery = {}) {
    if (actor.accountKind !== AccountKind.WORKFORCE || !actor.capabilities.includes('MEMBER'))
      throw forbiddenAsNotFound();
    return this.listScoped(actor, query, { reporterId: actor.accountId });
  }

  private async listScoped(actor: AuthActor, query: VoiceListQuery, scope: Prisma.VoiceWhereInput) {
    const take = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const combinedWhere = await this.listWhere(query, scope);
    const orderBy: Prisma.VoiceOrderByWithRelationInput[] =
      query.sort === 'severity' || query.sort === 'action' || query.sort === 'newest'
        ? listOrder(query.sort)
        : [{ updatedAt: 'desc' }, { id: 'desc' }];
    const items = await this.prisma.voice.findMany({
      where: combinedWhere,
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy,
      select: this.listSelect(true),
    });
    const hasNext = items.length > take;
    const rows = hasNext ? items.slice(0, take) : items;
    const data = rows.map((row) => this.toListItem(row));
    const nextCursor = hasNext && data.length ? encodeCursor(data[data.length - 1].id) : null;
    // audit admin and Director private list reads
    if (this.auditsPrivateReads(actor)) {
      const hasPrivate =
        data.some((v) => (v as { visibility: string }).visibility === 'PRIVATE') ||
        query.visibility === 'PRIVATE';
      if (hasPrivate) await this.auditPrivateRead(actor, 'list', 'PRIVATE_LIST_READ');
    }
    return { items: data, nextCursor };
  }

  /**
   * The browse filters shared by the Voice list, the Admin Voice summary and
   * the Admin export, so their counts always describe the same Voices.
   */
  async listWhere(
    query: VoiceListQuery,
    scope: Prisma.VoiceWhereInput,
  ): Promise<Prisma.VoiceWhereInput> {
    this.assertStatusFilter(query.status, query.statusGroup);
    if (query.origin !== undefined && query.origin !== 'CARE' && query.origin !== 'MIGRATED')
      throw badRequest('ORIGIN_FILTER_INVALID', 'origin must be CARE or MIGRATED');
    const and: Prisma.VoiceWhereInput[] = [scope];
    if (query.origin === 'CARE') and.push({ legacySource: null });
    if (query.origin === 'MIGRATED') and.push({ legacySource: { not: null } });
    if (query.due) and.push(await this.dueFilter(query.due));
    if (query.status) and.push({ status: query.status });
    else if (query.statusGroup === 'ACTIVE')
      and.push({
        status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED, VoiceStatus.IN_PROGRESS] },
      });
    else if (query.statusGroup === 'CLOSED') and.push({ status: VoiceStatus.CLOSED });
    if (query.visibility) and.push({ visibility: query.visibility });
    if (query.severity) and.push({ severity: query.severity as Severity });
    if (query.area) and.push({ area: query.area as never });
    if (query.category)
      and.push({
        OR: [
          { currentCategoryKey: query.category },
          { currentCategoryKey: null, categoryKey: query.category },
        ],
      });
    if (query.handler)
      and.push({ OR: [{ routeOwnerId: query.handler }, { currentHandlerId: query.handler }] });
    if (query.search) {
      and.push({
        OR: [
          { displayId: { contains: query.search, mode: 'insensitive' } },
          { title: { contains: query.search, mode: 'insensitive' } },
          { legacyId: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.from || query.to) {
      const submittedAt: Prisma.DateTimeFilter = {};
      if (query.from) submittedAt.gte = new Date(query.from);
      if (query.to) submittedAt.lte = new Date(query.to);
      and.push({ submittedAt });
    }
    return and.length === 1 ? and[0]! : { AND: and };
  }
  async workItems(
    actor: AuthActor,
    query: {
      status?: VoiceStatus;
      statusGroup?: 'ACTIVE' | 'CLOSED' | 'ALL';
      limit?: string;
      cursor?: string;
      search?: string;
      severity?: Severity;
      area?: string;
      category?: string;
      from?: string;
      to?: string;
      unassigned?: string;
      handler?: string;
      due?: string;
      sort?: string;
      scope?: string;
      scopeMode?: string;
      directorate?: string;
      division?: string;
      department?: string;
      section?: string;
      visibility?: string;
      action?: string;
      origin?: string;
    } = {},
  ) {
    this.assertStatusFilter(query.status, query.statusGroup);
    if (query.action !== undefined && !['me', 'approve', 'closed'].includes(query.action))
      throw badRequest('ACTION_FILTER_INVALID', 'action must be me, approve or closed');
    if (query.origin !== undefined && query.origin !== 'CARE' && query.origin !== 'MIGRATED')
      throw badRequest('ORIGIN_FILTER_INVALID', 'origin must be CARE or MIGRATED');
    if (query.scope !== undefined && query.scope !== 'unit' && query.scope !== 'team')
      throw badRequest('SCOPE_FILTER_INVALID', 'scope must be unit or team');
    // Director and Deputy/Division Heads: their directorate's Private Voices, read-only.
    const directorPrivate =
      query.visibility === 'PRIVATE' &&
      actor.capabilities.some((c) => c === 'DIRECTOR' || c === 'DIVISION_LEADERSHIP');
    // scope=unit: the unit-head dashboard cohort (the selected organization's
    // handled General Voices the viewer may open), so Voice Member lists exactly
    // what Home and Butuh Tindakan Saya count. scope=team: the Voice Tim Saya
    // cohort, the General Voices the selected organization's members sent,
    // wherever they are handled. Otherwise the personal work list.
    // action=me / closed: exactly the Voices "Butuh Tindakan Saya" counts as
    // waiting for the viewer / closed by them.
    const where: Prisma.VoiceWhereInput = directorPrivate
      ? { AND: [{ visibility: VoiceVisibility.PRIVATE }, await this.policy.detailScope(actor)] }
      : query.action === 'me'
        ? this.policy.actionNeededScope(actor)
        : query.action === 'closed'
          ? this.policy.closedByScope(actor)
          : query.action === 'approve'
            ? this.policy.approvalScope(actor)
            : query.scope
              ? {
                  AND: [
                    (
                      await this.organizationDashboard.context(
                        actor,
                        {
                          basis: query.scope === 'team' ? 'REPORTER' : 'HANDLING',
                          visibility: 'GENERAL',
                          scopeMode: query.scopeMode,
                          directorate: query.directorate,
                          division: query.division,
                          department: query.department,
                          section: query.section,
                        } as DashboardQuery,
                        'scope',
                      )
                    ).where,
                    await this.policy.detailScope(actor),
                  ],
                }
              : this.policy.workItemScope(actor);
    const take = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const and: Prisma.VoiceWhereInput[] = [where];
    // Voice Member follows the dashboard: CARE Voices only unless migrated ones are asked for.
    if (query.origin === 'CARE') and.push({ legacySource: null });
    if (query.origin === 'MIGRATED') and.push({ legacySource: { not: null } });
    if (query.due) and.push(await this.dueFilter(query.due));
    // The Union Head assignment queue: only voices still awaiting an officer.
    // The flag is deliberately ignored for every other actor so existing inbox
    // semantics (Manager route inbox, Section Head assigned inbox) never change.
    if (query.unassigned === 'true' && actor.capabilities.includes('UNION_HEAD'))
      and.push({
        currentHandlerId: null,
        status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED] },
      });
    if (query.status) and.push({ status: query.status });
    else if (query.statusGroup === 'ACTIVE')
      and.push({
        status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED, VoiceStatus.IN_PROGRESS] },
      });
    else if (query.statusGroup === 'CLOSED') and.push({ status: VoiceStatus.CLOSED });
    if (query.severity) and.push({ severity: query.severity as Severity });
    if (query.area) and.push({ area: query.area as never });
    if (query.category)
      and.push({
        OR: [
          { currentCategoryKey: query.category },
          { currentCategoryKey: null, categoryKey: query.category },
        ],
      });
    if (query.handler)
      and.push({ OR: [{ routeOwnerId: query.handler }, { currentHandlerId: query.handler }] });
    if (query.search) {
      and.push({
        OR: [
          { displayId: { contains: query.search, mode: 'insensitive' } },
          { title: { contains: query.search, mode: 'insensitive' } },
          { legacyId: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.from || query.to) {
      const submittedAt: Prisma.DateTimeFilter = {};
      if (query.from) submittedAt.gte = new Date(query.from);
      if (query.to) submittedAt.lte = new Date(query.to);
      and.push({ submittedAt });
    }
    const combinedWhere: Prisma.VoiceWhereInput = and.length === 1 ? and[0]! : { AND: and };
    // Alias chips for Union private inbox cards follow the same consent surface
    // as the detail: the per-Voice alias is only meaningful for Union actors.
    const includeAlias =
      directorPrivate ||
      actor.capabilities.some((capability) => ['UNION_HEAD', 'UNION_OFFICER'].includes(capability));
    const items = await this.prisma.voice.findMany({
      where: combinedWhere,
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      // Union inboxes keep severity first; General responders default to "action".
      orderBy: listOrder(query.sort ?? (includeAlias ? 'severity' : 'action')),
      select: { ...this.listSelect(true), anonymousAlias: true },
    });
    const hasNext = items.length > take;
    const rows = hasNext ? items.slice(0, take) : items;
    const data = rows.map((row) => {
      const { anonymousAlias, ...item } = row;
      return {
        ...this.toListItem(item),
        ...(includeAlias && row.visibility === VoiceVisibility.PRIVATE
          ? { reporterAlias: anonymousAlias ?? null }
          : {}),
      };
    });
    const nextCursor = hasNext && data.length ? encodeCursor(data[data.length - 1].id) : null;
    if (directorPrivate && data.length)
      await this.auditPrivateRead(actor, 'list', 'PRIVATE_LIST_READ');
    return { items: data, nextCursor };
  }
  async monitoringOptions(actor: AuthActor) {
    const monitors = actor.capabilities.some((capability) =>
      ['MANAGER', 'SECTION_HEAD', 'GROUP_LEADER', 'DIVISION_LEADERSHIP', 'DIRECTOR'].includes(
        capability,
      ),
    );
    if (!monitors) return { handlers: [], generatedAt: new Date().toISOString() };
    const leadership = actor.capabilities.some((capability) =>
      ['DIVISION_LEADERSHIP', 'DIRECTOR'].includes(capability),
    );
    const scope = leadership
      ? { AND: [await this.policy.browseScope(actor), { visibility: VoiceVisibility.GENERAL }] }
      : this.policy.workItemScope(actor);
    const [owners, handlers] = await Promise.all([
      this.prisma.voice.groupBy({ by: ['routeOwnerId'], where: scope }),
      this.prisma.voice.groupBy({ by: ['currentHandlerId'], where: scope }),
    ]);
    const ids = [
      ...new Set([
        ...owners.map((row) => row.routeOwnerId),
        ...handlers.map((row) => row.currentHandlerId).filter((id): id is string => Boolean(id)),
      ]),
    ];
    const accounts = ids.length
      ? await this.prisma.userAccount.findMany({
          where: { id: { in: ids } },
          orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
          select: { id: true, displayName: true },
        })
      : [];
    return { handlers: accounts, generatedAt: new Date().toISOString() };
  }
  async detail(actor: AuthActor, id: string) {
    const scope = await this.policy.detailScope(actor);
    const voice = await this.prisma.voice.findFirst({
      where: { id, AND: [scope] },
      include: {
        routeOwner: { select: { id: true, displayName: true } },
        currentHandler: { select: { id: true, displayName: true, status: true } },
        handlingTargets: { orderBy: { cycleNumber: 'asc' } },
        classification: true,
        locationReview: true,
        attachments: { select: attachmentResponseSelect },
        closureCycles: {
          orderBy: { cycleNumber: 'asc' },
          include: {
            evidence: { select: attachmentResponseSelect },
            rating: true,
            actor: { select: { id: true, displayName: true } },
          },
        },
        conversation: { select: { id: true } },
      },
    });
    if (!voice) throw forbiddenAsNotFound();
    if (this.auditsPrivateReads(actor) && voice.visibility === VoiceVisibility.PRIVATE)
      await this.auditPrivateRead(actor, voice.id, 'PRIVATE_DETAIL_READ');
    const chatMembers = [...voice.tierParticipantIds, ...voice.tierHolderIds];
    const tierHolders = chatMembers.length ? await this.tierHolders(chatMembers) : [];
    const report = voice.closureReportedById
      ? await this.prisma.closureReport.findFirst({
          where: { voiceId: voice.id, state: ClosureReportState.PENDING },
          include: { steps: { orderBy: { position: 'asc' } } },
        })
      : null;
    // The level holding a tiered Voice nobody processes yet; the levels it went
    // past keep acting but no longer lead it.
    const holderNames =
      voice.tierLevel && !voice.currentHandlerId && voice.visibility === VoiceVisibility.GENERAL
        ? tierHolders
            .filter(
              (holder) =>
                voice.tierHolderIds.includes(holder.id) &&
                !voice.tierLowerHolderIds.includes(holder.id),
            )
            .map((holder) => holder.displayName)
        : [];
    return {
      ...this.serialize(actor, {
        ...voice,
        tierHolders,
        closureReportedAt: report?.reportedAt ?? null,
      }),
      holderNames,
      closureApproval: report ? await this.closureApproval(actor, voice, report) : null,
      ...(voice.tierLevel && voice.reporterId !== actor.accountId
        ? { tierStages: await this.tierStages(voice) }
        : {}),
      ...(voice.reporterId !== actor.accountId ? { tierDueAt: voice.tierDueAt } : {}),
      unreadMessages: voice.conversation
        ? await this.unreadMessageCount(voice.conversation.id, actor.accountId)
        : 0,
      // CARE Admin never acts on a Voice, except finishing for the PIC (ADR-0086).
      ...(actor.capabilities.includes('CARE_ADMIN') &&
      (await this.adminMayCloseOnBehalf(this.prisma, voice))
        ? { availableActions: ['CLOSE_ON_BEHALF'] }
        : {}),
      ...(!actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN') &&
      (await this.mayCloseOnBehalf(this.prisma, actor, voice))
        ? { availableActions: [...this.actionSet(actor, voice), 'CLOSE_ON_BEHALF'] }
        : {}),
    };
  }

  /**
   * Persetujuan penyelesaian: the PIC's report and each approval level. The
   * reporter only learns that it waits for the leaders.
   */
  private async closureApproval(
    actor: AuthActor,
    voice: { reporterId: string },
    report: Prisma.ClosureReportGetPayload<{ include: { steps: true } }>,
  ) {
    if (voice.reporterId === actor.accountId) return { reportedAt: report.reportedAt, steps: [] };
    const ids = [report.actorId, ...report.steps.flatMap((step) => step.approverIds)];
    const accounts = await this.prisma.userAccount.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, displayName: true },
    });
    const names = new Map(accounts.map((account) => [account.id, account.displayName]));
    const evidence = report.evidenceIds.length
      ? await this.prisma.attachment.findMany({
          where: { id: { in: report.evidenceIds } },
          select: attachmentResponseSelect,
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const now = Date.now();
    return {
      reportedAt: report.reportedAt,
      reportedBy: names.get(report.actorId) ?? null,
      note: report.note,
      evidence,
      steps: report.steps.map((step) => ({
        level: step.level,
        names: (step.state === ClosureApprovalState.APPROVED && step.decidedById
          ? [step.decidedById]
          : step.approverIds
        )
          .map((id) => names.get(id) ?? null)
          .filter((name): name is string => Boolean(name)),
        state:
          step.state === ClosureApprovalState.APPROVED
            ? 'APPROVED'
            : step.state === ClosureApprovalState.PENDING
              ? 'PENDING'
              : 'NEXT',
        dueAt: step.state === ClosureApprovalState.PENDING ? step.dueAt : null,
        late:
          step.state === ClosureApprovalState.PENDING && !!step.dueAt && step.dueAt.getTime() < now,
      })),
    };
  }

  /**
   * Tahap penanganan for responders: every level found at submit, marked done,
   * current or next, with who sits there in the active organization.
   */
  private async tierStages(
    voice: Parameters<typeof chainForVoice>[1] & {
      tierLevel: TierLevel | null;
      tierPath: TierLevel[];
      tierLowerHolderIds: string[];
    },
  ) {
    const chain = await chainForVoice(this.prisma, voice);
    const ids = [...new Set(chain.flatMap((step) => step.accountIds))];
    const names = new Map(
      (
        await this.prisma.userAccount.findMany({
          where: { id: { in: ids } },
          select: { id: true, displayName: true },
        })
      ).map((account) => [account.id, account.displayName]),
    );
    const current = voice.tierLevel ? voice.tierPath.indexOf(voice.tierLevel) : -1;
    // A passed level whose window ran out still holds the Voice: Terlambat.
    const late = (level: TierLevel) =>
      (chain.find((step) => step.level === level)?.accountIds ?? []).some((id) =>
        voice.tierLowerHolderIds.includes(id),
      );
    return voice.tierPath.map((level, index) => ({
      level,
      state:
        index < current ? (late(level) ? 'LATE' : 'DONE') : index === current ? 'CURRENT' : 'NEXT',
      names: (chain.find((step) => step.level === level)?.accountIds ?? [])
        .map((id) => names.get(id))
        .filter((name): name is string => Boolean(name)),
    }));
  }

  /** Holder names with a chat role taken from their structural position. */
  private async tierHolders(ids: string[]) {
    const accounts = await this.prisma.userAccount.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        displayName: true,
        employee: {
          select: {
            memberships: {
              where: { snapshot: { status: 'ACTIVE' } },
              select: { structuralPosition: true },
              take: 1,
            },
          },
        },
      },
    });
    // Keep the chain order (lower tier first) rather than the database order.
    accounts.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return accounts.map((account) => {
      const position = normalizedPosition(account.employee?.memberships[0]?.structuralPosition);
      return {
        id: account.id,
        displayName: account.displayName,
        role:
          position === 'group leader'
            ? 'GROUP_LEADER'
            : position === 'section head'
              ? 'SECTION_HEAD'
              : position && divisionLeadershipPositions.has(position)
                ? 'DIVISION_LEADER'
                : 'DEPARTMENT_HEAD',
      };
    });
  }

  /** Messages from others since the actor last opened the conversation. */
  private async unreadMessageCount(conversationId: string, accountId: string) {
    const state = await this.prisma.conversationReadState.findUnique({
      where: { conversationId_accountId: { conversationId, accountId } },
    });
    return this.prisma.message.count({
      where: {
        conversationId,
        senderId: { not: accountId },
        ...(state ? { createdAt: { gt: state.lastReadAt } } : {}),
      },
    });
  }

  /**
   * Records that the actor has seen the conversation up to now: the unread
   * badge, the senders' read ticks, and this Voice's chat notifications.
   */
  async markConversationRead(actor: AuthActor, id: string) {
    const voice = await this.authorizedVoice(actor, id);
    if (!voice.conversation || this.conversationState(actor, voice) === 'UNAVAILABLE')
      throw forbiddenAsNotFound();
    const conversationId = voice.conversation.id;
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.conversationReadState.upsert({
        where: { conversationId_accountId: { conversationId, accountId: actor.accountId } },
        create: { conversationId, accountId: actor.accountId, lastReadAt: now },
        update: { lastReadAt: now },
      }),
      // Only the first read of each message counts; later visits keep its time.
      this.prisma.$executeRaw`
        INSERT INTO "MessageRead" ("messageId", "accountId", "readAt")
        SELECT m."id", ${actor.accountId}::uuid, ${now}
        FROM "Message" m
        WHERE m."conversationId" = ${conversationId}::uuid
          AND m."kind" = 'USER'
          AND m."senderId" <> ${actor.accountId}::uuid
          AND m."createdAt" <= ${now}
        ON CONFLICT DO NOTHING`,
      this.prisma.notification.updateMany({
        where: {
          recipientId: actor.accountId,
          voiceId: id,
          type: NotificationType.MESSAGE,
          readAt: null,
        },
        data: { readAt: now },
      }),
    ]);
    return { success: true };
  }

  /**
   * Opening a Voice (detail or chat, from any list) reads its notifications.
   * Chat notifications stay unread until the chat itself is opened.
   */
  async markVoiceSeen(actor: AuthActor, id: string) {
    await this.authorizedVoice(actor, id);
    const result = await this.prisma.notification.updateMany({
      where: {
        recipientId: actor.accountId,
        voiceId: id,
        type: { not: NotificationType.MESSAGE },
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  /**
   * The assigning superior becomes PIC when the current PIC's account is no
   * longer active, so the Voice can still be processed and closed.
   */
  async takeOver(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(versionSchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `take-over:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const current = await this.lockedActionVoice(tx, actor, id, data.expectedVersion);
        const handler = current.currentHandlerId
          ? await tx.userAccount.findUnique({
              where: { id: current.currentHandlerId },
              select: { status: true },
            })
          : null;
        if (!this.actionSet(actor, { ...current, currentHandler: handler }).includes('TAKE_OVER'))
          throw invalidTransition('Ambil alih hanya tersedia jika PIC sudah tidak aktif.');
        const handlerType =
          current.visibility === VoiceVisibility.PRIVATE
            ? HandlerType.UNION_HEAD
            : HandlerType.MANAGER;
        await tx.voiceAssignment.updateMany({
          where: { voiceId: id, endedAt: null },
          data: { endedAt: new Date() },
        });
        const assignment = await tx.voiceAssignment.create({
          data: { voiceId: id, handlerId: actor.accountId, handlerType, actorId: actor.accountId },
        });
        const updated = await tx.voice.update({
          where: { id },
          data: { currentHandlerId: actor.accountId, handlerType, version: { increment: 1 } },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.REASSIGNED,
            payload: {
              assignmentId: assignment.id,
              handlerType,
              takeOver: true,
              previousHandlerId: current.currentHandlerId,
            },
          },
        });
        await this.notify(
          tx,
          current.reporterId,
          id,
          NotificationType.STATUS_CHANGED,
          current.visibility === VoiceVisibility.PRIVATE
            ? 'Ada pembaruan Private Voice'
            : 'PIC Voice berganti',
        );
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          currentHandlerId: updated.currentHandlerId,
          handlerType: updated.handlerType,
        };
      },
    );
  }
  async timeline(
    actor: AuthActor,
    id: string,
    query: { limit?: string; cursor?: string; order?: 'asc' | 'desc' },
  ) {
    const voice = await this.authorizedVoice(actor, id);
    if (this.auditsPrivateReads(actor) && voice.visibility === VoiceVisibility.PRIVATE)
      await this.auditPrivateRead(actor, voice.id, 'PRIVATE_TIMELINE_READ');
    const take = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const descending = query.order === 'desc';
    const items = await this.prisma.voiceEvent.findMany({
      where: { voiceId: id },
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy: descending
        ? [{ occurredAt: 'desc' }, { id: 'desc' }]
        : [{ occurredAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        type: true,
        occurredAt: true,
        payload: true,
        actorId: true,
        actor: { select: { displayName: true } },
      },
    });
    const hasNext = items.length > take;
    const data = hasNext ? items.slice(0, take) : items;
    const nextCursor = hasNext && data.length ? encodeCursor(data[data.length - 1].id) : null;
    // Admin pages name who did each step; other audiences keep the bare event.
    // A reporter who hid their name on a Private Voice shows as the alias.
    const named = actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN');
    const hidden = this.hidesReporter(actor, voice);
    return {
      items: data.map(({ actor: eventActor, actorId, ...event }) =>
        named
          ? {
              ...event,
              actorName:
                hidden && actorId === voice.reporterId
                  ? voice.anonymousAlias
                  : eventActor.displayName,
            }
          : event,
      ),
      nextCursor,
    };
  }

  async assign(actor: AuthActor, id: string, input: unknown, key: string, reassign = false) {
    if (!key || key.length > 100)
      throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key is required');
    const data = parse(assignmentSchema, input);
    await this.actionVoice(actor, id);
    const replay = await this.checkIdempotency(
      actor,
      `${reassign ? 'reassign' : 'assign'}:${id}`,
      key,
      canonicalHash(data),
    );
    if (replay.replayed)
      return replay.response as {
        id: string;
        displayId: string;
        status: VoiceStatus;
        version: number;
        currentHandlerId: string | null;
        handlerType: HandlerType;
      };
    const voice = await this.actionVoice(actor, id);
    // Only a route-owning Manager (General) or the Union Head (Private) may
    // assign/reassign; a Section Head handler must not be able to assign.
    const authorizedAssigner =
      voice.visibility === VoiceVisibility.GENERAL
        ? voice.tierLevel
          ? this.actionSet(actor, voice).some(
              (action) => action === 'ASSIGN' || action === 'REASSIGN',
            )
          : actor.capabilities.includes('MANAGER') && voice.routeOwnerId === actor.accountId
        : actor.capabilities.includes('UNION_HEAD');
    if (!authorizedAssigner) throw forbiddenAsNotFound();
    if (data.expectedVersion !== undefined && data.expectedVersion !== voice.version)
      throw conflict('VERSION_CONFLICT', 'Voice version changed');
    if (voice.status === VoiceStatus.IN_PROGRESS || voice.status === VoiceStatus.CLOSED)
      throw invalidTransition('Assignment is only allowed before IN_PROGRESS');
    if (reassign && !voice.currentHandlerId)
      throw invalidTransition('Voice has no active assignment');
    const candidate = await this.prisma.userAccount.findUnique({
      where: { id: data.handlerAccountId },
      include: {
        employee: { include: { memberships: { where: { snapshot: { status: 'ACTIVE' } } } } },
        unionTerms: { where: { effectiveTo: null } },
      },
    });
    if (!candidate || candidate.status !== AccountStatus.ACTIVE) throw forbiddenAsNotFound();
    let handlerType: HandlerType;
    if (voice.visibility === VoiceVisibility.PRIVATE) {
      if (
        !actor.capabilities.includes('UNION_HEAD') ||
        !candidate.unionTerms.some(
          (term) => term.slot === UnionSlot.OFFICER_1 || term.slot === UnionSlot.OFFICER_2,
        )
      )
        throw forbiddenAsNotFound();
      handlerType = HandlerType.UNION_OFFICER;
    } else if (voice.tierLevel) {
      // A level the Voice went past assigns within its own reach.
      const eligible = await tierAssignees(
        this.prisma,
        actingTierLevel(actor, voice) ?? voice.tierLevel,
        voice,
      );
      const match = eligible.find((item) => item.id === candidate.id);
      if (!match || match.id === actor.accountId) throw forbiddenAsNotFound();
      const position = normalizedPosition(match.structuralPosition);
      handlerType =
        position === 'group leader'
          ? HandlerType.GROUP_LEADER
          : position === 'section head'
            ? HandlerType.SECTION_HEAD
            : HandlerType.MANAGER;
    } else {
      const membership = candidate.employee?.memberships[0];
      const route = voice.routeMappingId
        ? await this.prisma.routeMapping.findUnique({ where: { id: voice.routeMappingId } })
        : null;
      const owner = await this.currentMembershipForAccount(voice.routeOwnerId);
      const assignmentUnitId =
        route?.kind === RouteKind.GLOBAL_SPECIAL
          ? owner?.organizationUnitId
          : (route?.organizationUnitId ?? voice.reporterOrganizationUnitId);
      if (
        !membership ||
        membership.structuralPosition.trim().toLocaleLowerCase('en-US') !== 'section head' ||
        !assignmentUnitId ||
        membership.organizationUnitId !== assignmentUnitId
      )
        throw forbiddenAsNotFound();
      handlerType = HandlerType.SECTION_HEAD;
    }
    return this.idempotentMutation(
      actor,
      `${reassign ? 'reassign' : 'assign'}:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const current = await this.lockedActionVoice(
          tx,
          actor,
          id,
          data.expectedVersion ?? voice.version,
        );
        if (!this.actionSet(actor, current).includes(reassign ? 'REASSIGN' : 'ASSIGN'))
          throw invalidTransition('Assignment is not available for this Voice');
        if (reassign && !current.currentHandlerId)
          throw invalidTransition('Voice has no active assignment');
        if (current.status === VoiceStatus.OPEN && !data.text)
          throw badRequest('HANDLING_NOTE_REQUIRED', 'Keterangan penanganan wajib diisi.');
        await tx.voiceAssignment.updateMany({
          where: { voiceId: id, endedAt: null },
          data: { endedAt: new Date() },
        });
        const assignment = await tx.voiceAssignment.create({
          data: { voiceId: id, handlerId: candidate.id, handlerType, actorId: actor.accountId },
        });
        const updated = await tx.voice.update({
          where: { id },
          data: {
            currentHandlerId: candidate.id,
            ...(voice.visibility === VoiceVisibility.GENERAL
              ? { handlingSectionSnapshot: candidate.employee?.memberships[0]?.section || null }
              : {}),
            handlerType,
            status: VoiceStatus.RESPONDED,
            version: { increment: 1 },
            ...(current.visibility === VoiceVisibility.GENERAL
              ? {
                  tierHolderResponded: true,
                  ...(await tierWindow(tx, current.severity, 'FULL')),
                }
              : {}),
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: reassign ? VoiceEventType.REASSIGNED : VoiceEventType.ASSIGNED,
            payload: { assignmentId: assignment.id, handlerType, reason: data.reason ?? null },
          },
        });
        if (current.status === VoiceStatus.OPEN) {
          const opening = await this.createMessageWithin(tx, actor, id, data.text!, [], false);
          await tx.voiceEvent.create({
            data: {
              voiceId: id,
              actorId: actor.accountId,
              ...this.policy.actorSnapshot(actor),
              type: VoiceEventType.RESPONDED,
              payload: { via: 'ASSIGNMENT', messageId: opening.id },
            },
          });
          await this.notify(
            tx,
            current.reporterId,
            id,
            NotificationType.STATUS_CHANGED,
            'Voice Anda telah direspons',
            'Buka percakapan untuk melihat keterangan penanganan.',
          );
        }
        await this.notify(
          tx,
          candidate.id,
          id,
          NotificationType.ASSIGNED,
          voice.visibility === VoiceVisibility.PRIVATE
            ? 'Private Voice ditugaskan'
            : 'Voice ditugaskan',
        );
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          currentHandlerId: updated.currentHandlerId,
          handlerType: updated.handlerType,
        };
      },
    );
  }
  /**
   * Naikkan ke atasan: an unanswered Voice moves up with full ownership and the
   * previous holder keeps a read-only view; an answered one brings the upper
   * tier into the chat beside the holder who answered.
   */
  async escalate(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(escalateSchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `escalate:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const current = await this.lockedActionVoice(tx, actor, id, data.expectedVersion);
        if (!this.actionSet(actor, current).includes('ESCALATE') || !current.tierLevel)
          throw invalidTransition('Voice tidak dapat dinaikkan.');
        const from = current.tierLevel;
        const step = (await chainForVoice(tx, current)).find(
          (item) => TIER_ORDER.indexOf(item.level) > TIER_ORDER.indexOf(from),
        );
        if (!step)
          throw conflict(
            'ESCALATION_UNAVAILABLE',
            'Tidak ada atasan yang dapat menerima Voice ini.',
          );
        const wasOpen = current.status === VoiceStatus.OPEN;
        const unique = (ids: string[]) => [...new Set(ids)];
        // Whoever raises it hands it on and keeps the chat; levels the Voice
        // already went past (their window passed) keep acting.
        const missed = current.tierLowerHolderIds;
        const raisers = current.tierHolderIds.filter((holder) => !missed.includes(holder));
        const updated = await tx.voice.update({
          where: { id },
          data: {
            status: VoiceStatus.RESPONDED,
            tierLevel: step.level,
            tierHolderIds: unique([...missed, ...step.accountIds]),
            tierLowerHolderIds: missed.filter((holder) => !step.accountIds.includes(holder)),
            tierHolderResponded: false,
            ...(await tierWindow(tx, current.severity, 'FULL')),
            tierParticipantIds: unique([...current.tierParticipantIds, ...raisers]).filter(
              (accountId) => !step.accountIds.includes(accountId),
            ),
            version: { increment: 1 },
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.ESCALATED,
            payload: {
              from,
              to: step.level,
              reason: data.reason,
              holders: step.accountIds,
              manual: true,
            },
          },
        });
        const note = await this.createMessageWithin(
          tx,
          actor,
          id,
          `Diteruskan ke ${TIER_LABELS[step.level]}`,
          [],
          false,
          MessageKind.SYSTEM,
        );
        if (wasOpen)
          await tx.voiceEvent.create({
            data: {
              voiceId: id,
              actorId: actor.accountId,
              ...this.policy.actorSnapshot(actor),
              type: VoiceEventType.RESPONDED,
              payload: { via: 'ESCALATION', messageId: note.id },
            },
          });
        for (const recipientId of step.accountIds)
          await this.notify(
            tx,
            recipientId,
            id,
            NotificationType.ESCALATED,
            'Voice dinaikkan kepada Anda',
            `Alasan: ${data.reason}`,
          );
        await this.notify(
          tx,
          current.reporterId,
          id,
          NotificationType.STATUS_CHANGED,
          wasOpen ? 'Voice Anda telah direspons' : 'Voice Anda diteruskan ke atasan',
          `Diteruskan ke ${TIER_LABELS[step.level]}.`,
        );
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          currentHandlerId: updated.currentHandlerId,
          handlerType: updated.handlerType,
        };
      },
    );
  }

  /**
   * Ubah severity: allowed with a reason until the Voice is processed. The
   * escalation windows of stage 3 count from the latest change.
   */
  async changeSeverity(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(severitySchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `severity:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const current = await this.lockedActionVoice(tx, actor, id, data.expectedVersion);
        if (!this.actionSet(actor, current).includes('CHANGE_SEVERITY'))
          throw invalidTransition('Severity hanya dapat diubah sebelum Voice diproses.');
        if (current.severity === data.severity)
          throw badRequest('SEVERITY_UNCHANGED', 'Pilih severity yang berbeda.');
        const window = current.tierDueAt
          ? await tierWindow(
              tx,
              data.severity,
              current.tierDueKind === 'RESPOND'
                ? 'RESPOND'
                : current.tierHolderResponded
                  ? 'PROCESS'
                  : 'FULL',
            )
          : null;
        const updated = await tx.voice.update({
          where: { id },
          data: { severity: data.severity, version: { increment: 1 }, ...(window ?? {}) },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.SEVERITY_CHANGED,
            payload: { from: current.severity, to: data.severity, reason: data.reason },
          },
        });
        if (data.severity === Severity.CRITICAL) await this.notifyCritical(tx, updated);
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          currentHandlerId: updated.currentHandlerId,
          handlerType: updated.handlerType,
        };
      },
    );
  }

  /**
   * Critical Voice: a tiered Voice alerts every level of its chain at once; a
   * fixed-category Voice alerts only the reporter's own Manager (read-only).
   */
  private async notifyCritical(
    tx: Prisma.TransactionClient,
    voice: {
      id: string;
      visibility: VoiceVisibility;
      reporterId: string;
      routeOwnerId: string;
      reporterOrganizationUnitId: string | null;
      reporterSectionSnapshot: string | null;
      reporterLineSnapshot: string | null;
      reporterPositionSnapshot: string | null;
      handlingOrganizationUnitId: string | null;
      outsideReporter: boolean;
      tierLevel: TierLevel | null;
      tierHolderIds: string[];
    },
  ) {
    if (voice.visibility !== VoiceVisibility.GENERAL) return;
    let recipients: string[];
    if (voice.tierLevel) {
      const chain = await chainForVoice(tx, voice);
      recipients = chain.flatMap((step) => step.accountIds);
    } else {
      const managers = await tx.organizationMembership.findMany({
        where: {
          snapshot: { status: 'ACTIVE' },
          organizationUnitId: voice.reporterOrganizationUnitId ?? '__none__',
          structuralPosition: { equals: 'Department Head', mode: 'insensitive' },
          employee: { account: { is: { status: AccountStatus.ACTIVE } } },
        },
        select: { employee: { select: { account: { select: { id: true } } } } },
      });
      recipients = managers
        .map((row) => row.employee.account?.id)
        .filter((id): id is string => !!id && id !== voice.routeOwnerId);
    }
    for (const recipientId of new Set(recipients))
      if (recipientId !== voice.reporterId && !voice.tierHolderIds.includes(recipientId))
        await this.notify(
          tx,
          recipientId,
          voice.id,
          NotificationType.CRITICAL_VOICE,
          'Voice Kritis',
          'Ada Voice Kritis dari tim Anda.',
        );
  }

  /** Ingatkan: notify-only, at most once per WIB day for each reminded person. */
  async remind(actor: AuthActor, id: string, key: string) {
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `remind:${id}`,
      key,
      canonicalHash({ id }),
      200,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const current = await tx.voice.findUniqueOrThrow({
          where: { id },
          include: { conversation: { select: { id: true } }, handlingTargets: true },
        });
        if (!this.actionSet(actor, current).includes('REMIND'))
          throw invalidTransition('Pengingat tidak tersedia untuk Voice ini.');
        const targets =
          current.currentHandlerId && current.currentHandlerId !== actor.accountId
            ? [current.currentHandlerId]
            : current.tierLowerHolderIds.filter((target) => target !== actor.accountId);
        const dayKey = jakartaDateKey(new Date());
        const fresh: string[] = [];
        for (const targetId of targets) {
          const created = await tx.voiceReminder.createMany({
            data: [{ voiceId: id, actorId: actor.accountId, targetId, dayKey }],
            skipDuplicates: true,
          });
          if (created.count) fresh.push(targetId);
        }
        if (!fresh.length) throw conflict('REMINDER_LIMIT', 'Pengingat sudah dikirim hari ini.');
        const sender = await tx.userAccount.findUniqueOrThrow({
          where: { id: actor.accountId },
          select: { displayName: true },
        });
        for (const recipientId of fresh)
          await this.notify(
            tx,
            recipientId,
            id,
            NotificationType.REMINDER,
            'Pengingat Voice',
            `${sender.displayName} meminta Voice ini segera diproses.`,
          );
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.REMINDED,
            payload: { targets: fresh },
          },
        });
        return { success: true, reminded: fresh.length };
      },
    );
  }
  reassign(actor: AuthActor, id: string, input: unknown, key: string) {
    return this.assign(actor, id, input, key, true);
  }
  async assignmentCandidates(actor: AuthActor, id: string) {
    const voice = await this.actionVoice(actor, id);
    let candidates: Array<{
      id: string;
      displayName: string;
      slot?: UnionSlot;
      structuralPosition?: string;
      section?: string | null;
    }>;
    if (voice.visibility === VoiceVisibility.PRIVATE) {
      const terms = await this.prisma.unionAccountTerm.findMany({
        where: {
          slot: { in: [UnionSlot.OFFICER_1, UnionSlot.OFFICER_2] },
          effectiveTo: null,
          account: { status: AccountStatus.ACTIVE },
        },
        include: { account: { select: { id: true, displayName: true } } },
      });
      candidates = terms
        .filter((term) => term.account.id !== voice.currentHandlerId)
        .map((term) => ({
          id: term.account.id,
          displayName: term.account.displayName,
          slot: term.slot,
        }));
    } else if (voice.tierLevel) {
      candidates = (
        await tierAssignees(this.prisma, actingTierLevel(actor, voice) ?? voice.tierLevel, voice)
      )
        .filter((item) => item.id !== actor.accountId && item.id !== voice.currentHandlerId)
        .map(({ line, ...item }) => ({
          ...item,
          section: [item.section, line].filter(Boolean).join(' · ') || null,
        }));
    } else {
      const route = voice.routeMappingId
        ? await this.prisma.routeMapping.findUnique({ where: { id: voice.routeMappingId } })
        : null;
      const owner = await this.currentMembershipForAccount(voice.routeOwnerId);
      const assignmentUnitId =
        route?.kind === RouteKind.GLOBAL_SPECIAL
          ? owner?.organizationUnitId
          : (route?.organizationUnitId ?? voice.reporterOrganizationUnitId);
      if (!assignmentUnitId) return [];
      const memberships = await this.prisma.organizationMembership.findMany({
        where: {
          snapshot: { status: 'ACTIVE' },
          organizationUnitId: assignmentUnitId,
          employee: { account: { status: AccountStatus.ACTIVE } },
        },
        include: {
          employee: { include: { account: { select: { id: true, displayName: true } } } },
        },
      });
      candidates = memberships
        .filter(
          (membership) =>
            membership.structuralPosition?.trim().toLocaleLowerCase('en-US') === 'section head',
        )
        .filter(
          (membership) =>
            membership.employee.account !== null &&
            membership.employee.account.id !== voice.currentHandlerId,
        )
        .map((membership) => ({
          id: membership.employee.account!.id,
          displayName: membership.employee.account!.displayName,
          structuralPosition: membership.structuralPosition,
          // Section name helps the Manager match a Section Head to the incident area.
          section: membership.section?.trim() || null,
        }));
    }
    if (!candidates.length) return [];
    // Workload subtitle for the assignment sheet: active voices per candidate.
    const workloads = await this.prisma.voice.groupBy({
      by: ['currentHandlerId'],
      where: {
        currentHandlerId: { in: candidates.map((candidate) => candidate.id) },
        status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED, VoiceStatus.IN_PROGRESS] },
      },
      _count: { _all: true },
    });
    const activeByHandler = new Map(
      workloads.map((row) => [row.currentHandlerId, row._count._all]),
    );
    return candidates.map((candidate) => ({
      ...candidate,
      activeCount: activeByHandler.get(candidate.id) ?? 0,
    }));
  }

  async handoverOptions(actor: AuthActor, id: string) {
    const voice = await this.handoverSource(actor, id);
    const options = await this.buildHandoverOptions(this.prisma, voice);
    return {
      current: {
        category: {
          id: voice.currentCategoryKey?.startsWith('ADMIN_CUSTOM_')
            ? null
            : (voice.currentCategoryId ?? voice.categoryId),
          key: voice.currentCategoryKey ?? voice.categoryKey,
          name: voice.currentCategoryNameSnapshot ?? voice.categoryNameSnapshot,
        },
        department: voice.routeMapping?.organizationUnit ?? null,
        pic: voice.routeOwner,
      },
      options,
    };
  }

  async handover(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(handoverSchema, input);
    if (!actor.capabilities.includes('MANAGER')) throw forbiddenAsNotFound();
    return this.idempotentMutation(
      actor,
      `handover:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const voice = await tx.voice.findUnique({
          where: { id },
          include: {
            routeOwner: { select: { id: true, displayName: true } },
            routeMapping: { include: { organizationUnit: true } },
          },
        });
        if (!voice || voice.routeOwnerId !== actor.accountId) throw forbiddenAsNotFound();
        if (
          voice.visibility !== VoiceVisibility.GENERAL ||
          !this.handoverAllowed(voice, actor.accountId)
        )
          throw conflict('HANDOVER_INVALID_STATE', HANDOVER_INVALID_STATE_MESSAGE);
        if (voice.version !== data.expectedVersion)
          throw conflict('VERSION_CONFLICT', 'Voice version changed');

        const destination = await this.resolveHandoverDestination(tx, voice, data.targetCategoryId);
        if (destination.pic.id === actor.accountId)
          throw conflict(
            'HANDOVER_DESTINATION_SELF',
            'Kategori tujuan masih ditangani oleh PIC saat ini',
          );

        const sequence =
          ((
            await tx.voiceHandover.aggregate({
              where: { voiceId: id },
              _max: { sequence: true },
            })
          )._max.sequence ?? 0) + 1;
        const sourceUnit = voice.routeMapping?.organizationUnit ?? null;
        const record = await tx.voiceHandover.create({
          data: {
            voiceId: id,
            sequence,
            fromCategoryId: voice.currentCategoryKey?.startsWith('ADMIN_CUSTOM_')
              ? null
              : (voice.currentCategoryId ?? voice.categoryId),
            fromCategoryKey: voice.currentCategoryKey ?? voice.categoryKey,
            fromCategoryNameSnapshot:
              voice.currentCategoryNameSnapshot ?? voice.categoryNameSnapshot,
            toCategoryId: destination.category.id,
            toCategoryKey: destination.category.key,
            toCategoryNameSnapshot: destination.category.name,
            fromOrganizationUnitId: sourceUnit?.id ?? null,
            fromDirectorateSnapshot: sourceUnit?.directorate ?? null,
            fromDivisionSnapshot: sourceUnit?.division ?? null,
            fromDepartmentSnapshot: sourceUnit?.department ?? null,
            toOrganizationUnitId: destination.department.id,
            toDirectorateSnapshot: destination.department.directorate,
            toDivisionSnapshot: destination.department.division,
            toDepartmentSnapshot: destination.department.department,
            fromRouteMappingId: voice.routeMappingId,
            toRouteMappingId: destination.routeMappingId,
            fromPicId: actor.accountId,
            toPicId: destination.pic.id,
            actorId: actor.accountId,
            routeMode: destination.routeMode,
            isReporterDepartment: destination.isReporterDepartment,
            detail: data.detail,
          },
        });
        const updated = await tx.voice.update({
          where: { id },
          data: {
            currentCategoryId: destination.category.id,
            currentCategoryKey: destination.category.key,
            currentCategoryNameSnapshot: destination.category.name,
            routeOwnerId: destination.pic.id,
            routeMappingId: destination.routeMappingId,
            handlingOrganizationUnitId: destination.department.id,
            handlingDirectorateSnapshot: destination.department.directorate,
            handlingDivisionSnapshot: destination.department.division,
            handlingDepartmentSnapshot: destination.department.department,
            handlingSectionSnapshot: null,
            handlingOrganizationSource: 'HANDOVER',
            currentHandlerId: null,
            handlerType: HandlerType.MANAGER,
            status: VoiceStatus.RESPONDED,
            // The old route's chain (a late Manager, the Division beside it)
            // stays behind; the destination starts its own.
            tierLowerHolderIds: [],
            tierParticipantIds: [],
            // A tiered destination continues from its Manager upward.
            ...(destination.category.tiered
              ? {
                  tierLevel: TierLevel.MANAGER,
                  tierPath: [TierLevel.MANAGER, TierLevel.DIVISION],
                  tierHolderIds: [destination.pic.id],
                  tierHolderResponded: false,
                  ...(await tierWindow(tx, voice.severity, 'FULL')),
                }
              : {
                  tierLevel: null,
                  tierPath: [],
                  tierHolderIds: [],
                  ...((await tierWindow(tx, voice.severity, 'FULL')) ?? {
                    tierDueAt: null,
                    tierDueKind: null,
                  }),
                }),
            version: { increment: 1 },
          },
        });
        // A handover is a response: the chat opens with a system note and the
        // reporter learns where the Voice went.
        const destinationLabel = record.toDepartmentSnapshot ?? record.toCategoryNameSnapshot;
        const note = await this.createMessageWithin(
          tx,
          actor,
          id,
          `Diteruskan ke ${destinationLabel}`,
          [],
          false,
          MessageKind.SYSTEM,
        );
        if (voice.status === VoiceStatus.OPEN)
          await tx.voiceEvent.create({
            data: {
              voiceId: id,
              actorId: actor.accountId,
              ...this.policy.actorSnapshot(actor),
              type: VoiceEventType.RESPONDED,
              payload: { messageId: note.id, handoverId: record.id },
            },
          });
        await this.notify(
          tx,
          voice.reporterId,
          id,
          NotificationType.STATUS_CHANGED,
          voice.status === VoiceStatus.OPEN
            ? 'Voice Anda telah direspons'
            : 'Voice Anda diteruskan',
          `Diteruskan ke ${destinationLabel}.`,
        );
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.HANDOVER_COMPLETED,
            payload: {
              handoverId: record.id,
              sequence,
              fromCategory: record.fromCategoryNameSnapshot,
              toCategory: record.toCategoryNameSnapshot,
              fromDepartment: record.fromDepartmentSnapshot,
              toDepartment: record.toDepartmentSnapshot,
              fromPic: voice.routeOwner.displayName,
              toPic: destination.pic.displayName,
            },
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            action: 'VOICE_HANDOVER_COMPLETED',
            result: 'SUCCESS',
            resourceType: 'VOICE',
            resourceId: id,
            summary: {
              handoverId: record.id,
              sequence,
              fromCategoryKey: record.fromCategoryKey,
              toCategoryKey: record.toCategoryKey,
              fromPicId: record.fromPicId,
              toPicId: record.toPicId,
              detail: 'redacted',
            },
            correlationId: `handover:${record.id}`,
            releaseSha: loadConfig().RELEASE_SHA,
          },
        });
        await this.notify(
          tx,
          destination.pic.id,
          id,
          NotificationType.HANDOVER_RECEIVED,
          'Voice diteruskan kepada Anda',
          'Buka CARE untuk melihat detail handover.',
        );
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          currentHandlerId: updated.currentHandlerId,
          handlerType: updated.handlerType,
          handoverId: record.id,
        };
      },
    );
  }

  async requestAdminHandover(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(adminHandoverRequestSchema, input);
    if (!actor.capabilities.includes('MANAGER')) throw forbiddenAsNotFound();
    return this.idempotentMutation(
      actor,
      `admin-handover-request:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const voice = await tx.voice.findUnique({ where: { id } });
        if (
          !voice ||
          voice.routeOwnerId !== actor.accountId ||
          voice.visibility !== VoiceVisibility.GENERAL
        )
          throw forbiddenAsNotFound();
        if (voice.status !== VoiceStatus.OPEN || voice.currentHandlerId !== null)
          throw conflict('HANDOVER_INVALID_STATE', 'Voice tidak lagi dapat diserahkan ke Admin.');
        if (voice.version !== data.expectedVersion)
          throw conflict('VERSION_CONFLICT', 'Voice telah berubah.');
        const admins = await tx.userAccount.findMany({
          where: { accountKind: AccountKind.CARE_ADMIN, status: AccountStatus.ACTIVE },
          select: { id: true },
          take: 2,
        });
        if (admins.length !== 1)
          throw conflict('ADMIN_HANDOVER_UNAVAILABLE', 'Akun Admin aktif tidak tersedia.');
        const handover = await tx.adminHandover.create({
          data: {
            voiceId: id,
            managerId: actor.accountId,
            adminId: admins[0]!.id,
            managerDetail: data.detail,
            sourceRouteMappingId: voice.routeMappingId,
            sourceOrganizationUnitId: voice.handlingOrganizationUnitId,
          },
        });
        const updated = await tx.voice.update({
          where: { id },
          data: {
            routeOwnerId: admins[0]!.id,
            routeMappingId: null,
            handlerType: HandlerType.ADMIN_TRIAGE,
            handlingOrganizationSource: 'ADMIN_HANDOVER',
            // The old tier chain stops here: its holders no longer act and its
            // clock must not move the Voice up while Admin decides.
            ...CLEARED_TIER,
            tierDueAt: null,
            tierDueKind: null,
            version: { increment: 1 },
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.ADMIN_HANDOVER_REQUESTED,
            payload: { handoverId: handover.id, fromManagerId: actor.accountId },
          },
        });
        await this.adminHandoverAudit(tx, actor, id, handover.id, 'ADMIN_HANDOVER_REQUESTED');
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          handoverId: handover.id,
        };
      },
    );
  }

  async adminHandoverQueue(actor: AuthActor, query: { cursor?: string; limit?: string } = {}) {
    this.policy.require(actor, 'CARE_ADMIN');
    const take = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rows = await this.prisma.adminHandover.findMany({
      where: { status: AdminHandoverStatus.PENDING, adminId: actor.accountId },
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        manager: { select: { id: true, displayName: true } },
        voice: {
          select: {
            id: true,
            displayId: true,
            title: true,
            severity: true,
            status: true,
            version: true,
            categoryNameSnapshot: true,
            currentCategoryNameSnapshot: true,
            area: true,
          },
        },
      },
    });
    const hasNext = rows.length > take;
    const items = hasNext ? rows.slice(0, take) : rows;
    return {
      items: items.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        manager: row.manager,
        managerDetail: row.managerDetail,
        voice: row.voice,
      })),
      nextCursor: hasNext ? encodeCursor(items[items.length - 1]!.id) : null,
    };
  }

  async adminHandoverDetail(actor: AuthActor, handoverId: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const row = await this.prisma.adminHandover.findFirst({
      where: { id: handoverId, adminId: actor.accountId },
      include: {
        manager: { select: { id: true, displayName: true } },
        voice: { include: { routeOwner: { select: { id: true, displayName: true } } } },
      },
    });
    if (!row) throw forbiddenAsNotFound();
    return {
      id: row.id,
      status: row.status,
      createdAt: row.createdAt,
      manager: row.manager,
      managerDetail: row.managerDetail,
      adminDetail: row.adminDetail,
      voice: {
        id: row.voice.id,
        displayId: row.voice.displayId,
        title: row.voice.title,
        detail: row.voice.detail,
        status: row.voice.status,
        version: row.voice.version,
        categoryNameSnapshot: row.voice.categoryNameSnapshot,
        currentCategoryNameSnapshot: row.voice.currentCategoryNameSnapshot,
        area: row.voice.area,
        routeOwner: row.voice.routeOwner,
      },
    };
  }

  async adminHandoversForVoice(actor: AuthActor, voiceId: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const voice = await this.prisma.voice.findFirst({
      where: { id: voiceId, visibility: VoiceVisibility.GENERAL },
      select: { id: true },
    });
    if (!voice) throw forbiddenAsNotFound();
    const rows = await this.prisma.adminHandover.findMany({
      where: { voiceId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        manager: { select: { displayName: true } },
        resolvedBy: { select: { displayName: true } },
      },
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        status: row.status,
        createdAt: row.createdAt,
        resolvedAt: row.resolvedAt,
        managerName: row.manager.displayName,
        managerDetail: row.managerDetail,
        adminName: row.resolvedBy?.displayName ?? null,
        adminDetail: row.adminDetail,
        categoryNameSnapshot: row.categoryNameSnapshot,
      })),
      picItems: (
        await this.prisma.adminPicHandover.findMany({
          where: { voiceId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: {
            fromPic: { select: { displayName: true } },
            toPic: { select: { displayName: true } },
            admin: { select: { displayName: true } },
          },
        })
      ).map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        fromName: row.fromPic.displayName,
        toName: row.toPic.displayName,
        adminName: row.admin.displayName,
        detail: row.detail,
      })),
    };
  }

  /** Responders a CARE Admin can hand an active General Voice to, by name or No. Reg. */
  async adminPicCandidates(actor: AuthActor, voiceId: string, query: { search?: string }) {
    this.policy.require(actor, 'CARE_ADMIN');
    const voice = await this.prisma.voice.findFirst({
      where: { id: voiceId, visibility: VoiceVisibility.GENERAL },
      select: { routeOwnerId: true, currentHandlerId: true },
    });
    if (!voice) throw forbiddenAsNotFound();
    const search = query.search?.trim().slice(0, 100) ?? '';
    if (search.length < 2) return { items: [] };
    const accounts = await this.prisma.userAccount.findMany({
      where: {
        accountKind: AccountKind.WORKFORCE,
        status: AccountStatus.ACTIVE,
        OR: [
          { displayName: { contains: search, mode: 'insensitive' } },
          { username: { contains: search, mode: 'insensitive' } },
          { employee: { noReg: { contains: search, mode: 'insensitive' } } },
        ],
        AND: [
          {
            OR: [
              {
                employee: {
                  memberships: {
                    some: {
                      snapshot: { status: 'ACTIVE' },
                      OR: ADMIN_PIC_POSITIONS.map((position) => ({
                        structuralPosition: { equals: position, mode: 'insensitive' as const },
                      })),
                    },
                  },
                },
              },
              { routeMappings: { some: { effectiveTo: null, kind: { not: RouteKind.LEGACY } } } },
            ],
          },
        ],
      },
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      take: 10,
      select: { id: true },
    });
    const items = [];
    for (const account of accounts) {
      const target = await this.adminPicTarget(this.prisma, account.id);
      if (!target) continue;
      items.push({
        id: target.id,
        displayName: target.displayName,
        noReg: target.noReg,
        position: target.position,
        department: target.unit?.department ?? null,
        section: target.section,
        current:
          voice.routeOwnerId === target.id &&
          (target.manager ? !voice.currentHandlerId : voice.currentHandlerId === target.id),
      });
    }
    return { items };
  }

  /** The responder role a Voice takes on when handed to this account, or null. */
  private async adminPicTarget(tx: Prisma.TransactionClient | PrismaService, accountId: string) {
    const account = await tx.userAccount.findFirst({
      where: { id: accountId, accountKind: AccountKind.WORKFORCE, status: AccountStatus.ACTIVE },
      select: {
        id: true,
        displayName: true,
        employee: {
          select: {
            noReg: true,
            memberships: {
              where: { snapshot: { status: 'ACTIVE' } },
              take: 1,
              select: { structuralPosition: true, section: true, organizationUnit: true },
            },
          },
        },
        routeMappings: {
          where: { effectiveTo: null, kind: { not: RouteKind.LEGACY } },
          select: { id: true, kind: true, organizationUnitId: true },
        },
      },
    });
    if (!account) return null;
    const membership = account.employee?.memberships[0] ?? null;
    const position = normalizedPosition(membership?.structuralPosition);
    // Same capability rules as the session principal: a Department Head or a
    // route owner is a Manager; Section Heads and Group Leaders hold by handler.
    const manager = position === 'department head' || account.routeMappings.length > 0;
    const handlerType = manager
      ? HandlerType.MANAGER
      : position === 'section head'
        ? HandlerType.SECTION_HEAD
        : position === 'group leader'
          ? HandlerType.GROUP_LEADER
          : null;
    if (!handlerType) return null;
    const departmentRoutes = account.routeMappings.filter(
      (route) =>
        route.kind === RouteKind.DEPARTMENT_HEAD || route.kind === RouteKind.DEFAULT_DEPARTMENT,
    );
    return {
      id: account.id,
      displayName: account.displayName,
      noReg: account.employee?.noReg ?? null,
      position: membership?.structuralPosition ?? null,
      section: membership?.section?.trim() || null,
      unit: membership?.organizationUnit ?? null,
      manager,
      handlerType,
      routeMappingId: departmentRoutes.length === 1 ? departmentRoutes[0]!.id : null,
    };
  }

  /**
   * CARE Admin hands an active General Voice to another responder. The new PIC
   * owns the route; a Section Head or Group Leader also becomes the handler,
   * because they only see Voices they handle. Processing starts over.
   */
  async adminPicHandover(actor: AuthActor, voiceId: string, input: unknown, key: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const data = parse(adminPicHandoverSchema, input);
    return this.idempotentMutation(
      actor,
      `admin-pic-handover:${voiceId}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${voiceId}::uuid FOR UPDATE`;
        const voice = await tx.voice.findUnique({
          where: { id: voiceId },
          include: {
            routeOwner: { select: { id: true, displayName: true } },
            conversation: { select: { id: true } },
          },
        });
        if (!voice || voice.visibility !== VoiceVisibility.GENERAL) throw forbiddenAsNotFound();
        if (
          !ADMIN_PIC_STATUSES.includes(voice.status) ||
          voice.handlerType === HandlerType.ADMIN_TRIAGE
        )
          throw conflict(
            'ADMIN_PIC_HANDOVER_INVALID_STATE',
            voice.handlerType === HandlerType.ADMIN_TRIAGE
              ? 'Voice sedang menunggu keputusan handover Admin.'
              : 'Voice yang sudah selesai tidak dapat dipindahkan.',
          );
        if (voice.version !== data.expectedVersion)
          throw conflict('VERSION_CONFLICT', 'Voice telah berubah.');
        const target = await this.adminPicTarget(tx, data.toAccountId);
        if (!target)
          throw conflict('ADMIN_PIC_UNAVAILABLE', 'PIC tujuan tidak aktif atau bukan responder.');
        const handlerId = target.manager ? null : target.id;
        if (voice.routeOwnerId === target.id && voice.currentHandlerId === handlerId)
          throw conflict('HANDOVER_DESTINATION_SELF', 'Voice sudah dipegang PIC ini.');

        const now = new Date();
        // Diproses starts over: the old PIC's target and pending report go.
        const processing = voice.status === VoiceStatus.IN_PROGRESS;
        const status = processing ? VoiceStatus.RESPONDED : voice.status;
        if (processing)
          await tx.voiceHandlingTarget.deleteMany({
            where: { voiceId, cycleNumber: voice.handlingCycleNumber },
          });
        await tx.closureReport.updateMany({
          where: { voiceId, state: ClosureReportState.PENDING },
          data: {
            state: ClosureReportState.RETURNED,
            resolvedAt: now,
            returnNote: 'Voice dipindahkan Admin ke PIC lain.',
          },
        });
        await tx.voiceAssignment.updateMany({
          where: { voiceId, endedAt: null },
          data: { endedAt: now },
        });
        if (handlerId)
          await tx.voiceAssignment.create({
            data: {
              voiceId,
              handlerId,
              handlerType: target.handlerType,
              actorId: actor.accountId,
            },
          });
        const window = await tierWindow(
          tx,
          voice.severity,
          status === VoiceStatus.OPEN ? 'RESPOND' : 'FULL',
          now,
        );
        const record = await tx.adminPicHandover.create({
          data: {
            voiceId,
            fromPicId: voice.routeOwnerId,
            fromHandlerId: voice.currentHandlerId,
            toPicId: target.id,
            adminId: actor.accountId,
            previousStatus: voice.status,
            detail: data.detail ?? null,
          },
        });
        const updated = await tx.voice.update({
          where: { id: voiceId },
          data: {
            status,
            routeOwnerId: target.id,
            routeMappingId: target.routeMappingId,
            currentHandlerId: handlerId,
            handlerType: target.handlerType,
            handlingOrganizationUnitId: target.unit?.id ?? null,
            handlingDirectorateSnapshot: target.unit?.directorate ?? null,
            handlingDivisionSnapshot: target.unit?.division ?? null,
            handlingDepartmentSnapshot: target.unit?.department ?? null,
            handlingSectionSnapshot: target.manager ? null : target.section,
            handlingOrganizationSource: 'ADMIN_PIC_HANDOVER',
            // The tier chain belonged to the old route; the new PIC holds it alone.
            tierLevel: null,
            tierPath: [],
            tierHolderIds: [],
            tierLowerHolderIds: [],
            tierObserverIds: [],
            tierParticipantIds: [],
            tierHolderResponded: false,
            tierMissedDueAt: null,
            closureApproverIds: [],
            closureReportedById: null,
            ...(window ?? { tierDueAt: null, tierDueKind: null }),
            version: { increment: 1 },
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.ADMIN_HANDOVER_ROUTED,
            payload: {
              source: 'ADMIN_PIC_HANDOVER',
              handoverId: record.id,
              fromPic: voice.routeOwner.displayName,
              toPic: target.displayName,
              toDepartment: target.unit?.department ?? null,
              previousStatus: voice.status,
            },
          },
        });
        // The chat has no system account: the new PIC carries the note.
        if (voice.conversation) {
          const carrier = await tx.userAccount.findUniqueOrThrow({
            where: { id: target.id },
            select: { id: true, accountKind: true, displayName: true },
          });
          await tx.message.create({
            data: {
              conversationId: voice.conversation.id,
              senderId: carrier.id,
              senderAccountKind: carrier.accountKind,
              senderCapabilities: [],
              senderNameSnapshot: carrier.displayName,
              kind: MessageKind.SYSTEM,
              text: `Voice dialihkan ke ${target.displayName}`,
            },
          });
        }
        await tx.auditEvent.create({
          data: {
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            action: 'ADMIN_PIC_HANDOVER',
            result: 'SUCCESS',
            resourceType: 'VOICE',
            resourceId: voiceId,
            summary: {
              handoverId: record.id,
              fromPicId: record.fromPicId,
              fromHandlerId: record.fromHandlerId,
              toPicId: record.toPicId,
              previousStatus: voice.status,
              detail: data.detail ? 'redacted' : null,
            },
            correlationId: `admin-pic-handover:${record.id}`,
            releaseSha: loadConfig().RELEASE_SHA,
          },
        });
        await this.notify(
          tx,
          target.id,
          voiceId,
          NotificationType.HANDOVER_RECEIVED,
          'Voice dialihkan Admin kepada Anda',
          `${voice.displayId} kini menjadi tanggung jawab Anda.`,
        );
        for (const previous of new Set(
          [voice.routeOwnerId, voice.currentHandlerId].filter(
            (id): id is string => !!id && id !== target.id,
          ),
        ))
          await this.notify(
            tx,
            previous,
            voiceId,
            NotificationType.STATUS_CHANGED,
            'Voice dialihkan Admin',
            `${voice.displayId} kini ditangani ${target.displayName}.`,
          );
        return {
          id: updated.id,
          displayId: updated.displayId,
          status: updated.status,
          version: updated.version,
          currentHandlerId: updated.currentHandlerId,
          handlerType: updated.handlerType,
          handoverId: record.id,
        };
      },
    );
  }

  async adminHandoverOptions(actor: AuthActor, handoverId: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const row = await this.prisma.adminHandover.findFirst({
      where: { id: handoverId, adminId: actor.accountId, status: AdminHandoverStatus.PENDING },
      include: {
        voice: {
          select: {
            reporterOrganizationUnitId: true,
            shopOrganizationUnitId: true,
            currentCategoryId: true,
          },
        },
      },
    });
    if (!row) throw forbiddenAsNotFound();
    const units = await this.prisma.organizationUnit.findMany({
      where: { memberships: { some: { snapshot: { status: 'ACTIVE' } } } },
      orderBy: [{ directorate: 'asc' }, { division: 'asc' }, { department: 'asc' }],
      include: {
        routeMappings: {
          where: {
            kind: { in: [RouteKind.DEPARTMENT_HEAD, RouteKind.DEFAULT_DEPARTMENT] },
            effectiveTo: null,
            owner: { status: AccountStatus.ACTIVE },
          },
          include: { owner: { select: { id: true, displayName: true } } },
        },
      },
    });
    const categories = await this.prisma.generalVoiceCategory.findMany({
      where: { status: 'ACTIVE' },
      include: {
        revisions: { where: { effectiveTo: null }, take: 1 },
        routes: { where: { effectiveTo: null }, take: 2 },
      },
    });
    return {
      currentCategoryId: row.voice.currentCategoryId,
      items: units.map((unit) => ({
        id: unit.id,
        directorate: unit.directorate,
        division: unit.division,
        department: unit.department,
        available: unit.routeMappings.length === 1,
        disabledReason:
          unit.routeMappings.length === 0
            ? 'PIC aktif belum tersedia.'
            : unit.routeMappings.length > 1
              ? 'Lebih dari satu PIC aktif.'
              : null,
        pic: unit.routeMappings.length === 1 ? unit.routeMappings[0]!.owner : null,
        categories: categories
          .filter(
            (category) =>
              category.routes.length === 1 &&
              (category.routes[0]!.mode === GeneralVoiceCategoryRouteMode.FIXED_DEPARTMENT
                ? category.routes[0]!.organizationUnitId === unit.id
                : this.categoryOwnerUnit(category.routes[0]!.mode, row.voice) === unit.id),
          )
          .filter((category) => category.revisions.length === 1)
          .map((category) => ({
            id: category.id,
            key: category.key,
            name: category.revisions[0]!.name,
          })),
      })),
    };
  }

  async resolveAdminHandover(actor: AuthActor, handoverId: string, input: unknown, key: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const data = parse(adminHandoverDecisionSchema, input);
    return this.idempotentMutation(
      actor,
      `admin-handover-resolve:${handoverId}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const initial = await tx.adminHandover.findUnique({ where: { id: handoverId } });
        if (!initial || initial.adminId !== actor.accountId) throw forbiddenAsNotFound();
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${initial.voiceId}::uuid FOR UPDATE`;
        const row = await tx.adminHandover.findUnique({
          where: { id: handoverId },
          include: { voice: true },
        });
        if (
          !row ||
          row.status !== AdminHandoverStatus.PENDING ||
          row.voice.routeOwnerId !== actor.accountId ||
          row.voice.status !== VoiceStatus.OPEN ||
          row.voice.handlerType !== HandlerType.ADMIN_TRIAGE
        )
          throw conflict('ADMIN_HANDOVER_INVALID_STATE', 'Handover Admin telah berubah.');
        if (row.voice.version !== data.expectedVersion)
          throw conflict('VERSION_CONFLICT', 'Voice telah berubah.');
        const unit = await tx.organizationUnit.findFirst({
          where: {
            id: data.organizationUnitId,
            memberships: { some: { snapshot: { status: 'ACTIVE' } } },
          },
        });
        if (!unit) throw conflict('HANDOVER_DESTINATION_UNAVAILABLE', 'Department tidak aktif.');
        const mappings = await tx.routeMapping.findMany({
          where: {
            organizationUnitId: unit.id,
            effectiveTo: null,
            kind: { in: [RouteKind.DEPARTMENT_HEAD, RouteKind.DEFAULT_DEPARTMENT] },
            owner: { status: AccountStatus.ACTIVE },
          },
          take: 2,
        });
        if (mappings.length !== 1)
          throw conflict(
            'HANDOVER_DESTINATION_UNAVAILABLE',
            'Department perlu tepat satu PIC aktif.',
          );
        const categoryRows = await tx.generalVoiceCategory.findMany({
          where: { status: 'ACTIVE' },
          include: {
            revisions: { where: { effectiveTo: null }, take: 1 },
            routes: { where: { effectiveTo: null }, take: 2 },
          },
        });
        const matched = categoryRows.filter(
          (category) =>
            category.routes.length === 1 &&
            (category.routes[0]!.mode === GeneralVoiceCategoryRouteMode.FIXED_DEPARTMENT
              ? category.routes[0]!.organizationUnitId === unit.id
              : this.categoryOwnerUnit(category.routes[0]!.mode, row.voice) === unit.id) &&
            category.revisions.length === 1,
        );
        const preservedCategoryId = matched.some((item) => item.id === row.voice.currentCategoryId)
          ? row.voice.currentCategoryId
          : null;
        const chosenCategoryId = data.categoryId ?? preservedCategoryId;
        if (matched.length && (!chosenCategoryId || data.customCategory))
          throw conflict('ADMIN_HANDOVER_CATEGORY_REQUIRED', 'Pilih kategori aktif yang sesuai.');
        if (!matched.length && (!data.customCategory || data.categoryId))
          throw conflict('ADMIN_HANDOVER_CATEGORY_REQUIRED', 'Isi kategori khusus Voice ini.');
        const category = matched.find((item) => item.id === chosenCategoryId);
        if (matched.length && !category)
          throw conflict('HANDOVER_CATEGORY_CONFIGURATION_CHANGED', 'Kategori tujuan berubah.');
        const categoryName = category?.revisions[0]!.name ?? data.customCategory!;
        const categoryKey =
          category?.key ??
          `ADMIN_CUSTOM_${canonicalHash(categoryName.toLocaleLowerCase('id-ID')).slice(0, 32)}`;
        const now = new Date();
        const window = await tierWindow(tx, row.voice.severity, 'RESPOND', now);
        await tx.adminHandover.update({
          where: { id: handoverId },
          data: {
            status: AdminHandoverStatus.ROUTED,
            adminDetail: data.detail,
            destinationUnitId: unit.id,
            destinationRouteMappingId: mappings[0]!.id,
            destinationPicId: mappings[0]!.ownerAccountId,
            categoryId: category?.id ?? null,
            categoryKey,
            categoryNameSnapshot: categoryName,
            resolvedById: actor.accountId,
            resolvedAt: now,
          },
        });
        const voice = await tx.voice.update({
          where: { id: row.voiceId },
          data: {
            routeOwnerId: mappings[0]!.ownerAccountId,
            routeMappingId: mappings[0]!.id,
            currentCategoryId: category?.id ?? null,
            currentCategoryKey: categoryKey,
            currentCategoryNameSnapshot: categoryName,
            handlerType: HandlerType.MANAGER,
            handlingOrganizationUnitId: unit.id,
            handlingDirectorateSnapshot: unit.directorate,
            handlingDivisionSnapshot: unit.division,
            handlingDepartmentSnapshot: unit.department,
            handlingSectionSnapshot: null,
            handlingOrganizationSource: 'ADMIN_HANDOVER',
            // The destination PIC holds it alone with a fresh response window.
            ...CLEARED_TIER,
            ...(window ?? { tierDueAt: null, tierDueKind: null }),
            version: { increment: 1 },
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: row.voiceId,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.ADMIN_HANDOVER_ROUTED,
            payload: {
              handoverId,
              toDepartment: unit.department,
              toPicId: mappings[0]!.ownerAccountId,
              category: categoryName,
            },
          },
        });
        await this.adminHandoverAudit(tx, actor, row.voiceId, handoverId, 'ADMIN_HANDOVER_ROUTED');
        await this.notify(
          tx,
          mappings[0]!.ownerAccountId,
          row.voiceId,
          NotificationType.HANDOVER_RECEIVED,
          'Voice diteruskan oleh Admin',
        );
        return {
          id: voice.id,
          displayId: voice.displayId,
          status: voice.status,
          version: voice.version,
          handoverId,
        };
      },
    );
  }

  async returnAdminHandover(actor: AuthActor, handoverId: string, input: unknown, key: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const data = parse(adminHandoverRequestSchema, input);
    return this.idempotentMutation(
      actor,
      `admin-handover-return:${handoverId}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const initial = await tx.adminHandover.findUnique({ where: { id: handoverId } });
        if (!initial || initial.adminId !== actor.accountId) throw forbiddenAsNotFound();
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${initial.voiceId}::uuid FOR UPDATE`;
        const row = await tx.adminHandover.findUnique({
          where: { id: handoverId },
          include: { voice: true },
        });
        if (
          !row ||
          row.status !== AdminHandoverStatus.PENDING ||
          row.voice.routeOwnerId !== actor.accountId ||
          row.voice.handlerType !== HandlerType.ADMIN_TRIAGE ||
          row.voice.status !== VoiceStatus.OPEN
        )
          throw conflict('ADMIN_HANDOVER_INVALID_STATE', 'Handover Admin telah berubah.');
        if (row.voice.version !== data.expectedVersion)
          throw conflict('VERSION_CONFLICT', 'Voice telah berubah.');
        const manager = await tx.userAccount.findUnique({ where: { id: row.managerId } });
        if (!manager || manager.status !== AccountStatus.ACTIVE)
          throw conflict('HANDOVER_DESTINATION_UNAVAILABLE', 'Manager asal tidak aktif.');
        const sourceRoute = row.sourceRouteMappingId
          ? await tx.routeMapping.findFirst({
              where: {
                id: row.sourceRouteMappingId,
                ownerAccountId: row.managerId,
                effectiveTo: null,
                owner: { status: AccountStatus.ACTIVE },
              },
            })
          : null;
        if (!sourceRoute)
          throw conflict('HANDOVER_DESTINATION_UNAVAILABLE', 'Rute Manager asal tidak lagi aktif.');
        await tx.adminHandover.update({
          where: { id: handoverId },
          data: {
            status: AdminHandoverStatus.RETURNED,
            adminDetail: data.detail,
            resolvedById: actor.accountId,
            resolvedAt: new Date(),
          },
        });
        const voice = await tx.voice.update({
          where: { id: row.voiceId },
          data: {
            routeOwnerId: row.managerId,
            routeMappingId: row.sourceRouteMappingId,
            handlerType: HandlerType.MANAGER,
            handlingOrganizationUnitId: row.sourceOrganizationUnitId,
            handlingOrganizationSource: 'ADMIN_RETURN',
            ...CLEARED_TIER,
            ...((await tierWindow(tx, row.voice.severity, 'RESPOND')) ?? {
              tierDueAt: null,
              tierDueKind: null,
            }),
            version: { increment: 1 },
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: row.voiceId,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.ADMIN_HANDOVER_RETURNED,
            payload: { handoverId, toManagerId: row.managerId },
          },
        });
        await this.adminHandoverAudit(
          tx,
          actor,
          row.voiceId,
          handoverId,
          'ADMIN_HANDOVER_RETURNED',
        );
        await this.notify(
          tx,
          row.managerId,
          row.voiceId,
          NotificationType.ADMIN_HANDOVER_RETURNED,
          'Voice dikembalikan oleh Admin',
        );
        return {
          id: voice.id,
          displayId: voice.displayId,
          status: voice.status,
          version: voice.version,
          handoverId,
        };
      },
    );
  }

  private async adminHandoverAudit(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    voiceId: string,
    handoverId: string,
    action: string,
  ) {
    await tx.auditEvent.create({
      data: {
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        action,
        result: 'SUCCESS',
        resourceType: 'VOICE',
        resourceId: voiceId,
        summary: { handoverId, detail: 'redacted' },
        correlationId: `admin-handover:${handoverId}`,
        releaseSha: loadConfig().RELEASE_SHA,
      },
    });
  }

  async handovers(actor: AuthActor, id: string) {
    const fullScope = await this.policy.detailScope(actor);
    const voice = await this.prisma.voice.findFirst({
      where: { id, AND: [fullScope] },
      select: { id: true, displayId: true },
    });
    const participant = await this.prisma.voiceHandover.count({
      where: { voiceId: id, OR: [{ fromPicId: actor.accountId }, { toPicId: actor.accountId }] },
    });
    if (!voice && !participant) throw forbiddenAsNotFound();
    const minimalVoice =
      voice ??
      (await this.prisma.voice.findUniqueOrThrow({
        where: { id },
        select: { id: true, displayId: true },
      }));
    const participantOnly = !voice;
    const records = await this.prisma.voiceHandover.findMany({
      where: {
        voiceId: id,
        ...(participantOnly
          ? { OR: [{ fromPicId: actor.accountId }, { toPicId: actor.accountId }] }
          : {}),
      },
      orderBy: [{ sequence: 'asc' }, { id: 'asc' }],
      include: {
        fromPic: { select: { id: true, displayName: true } },
        toPic: { select: { id: true, displayName: true } },
      },
    });
    return {
      voice: minimalVoice,
      accessMode: participantOnly ? 'PARTICIPANT_ONLY' : 'VOICE_READER',
      items: records.map((record) => this.handoverShape(actor, record)),
    };
  }

  async myHandovers(
    actor: AuthActor,
    query: { cursor?: string; limit?: string; search?: string } = {},
  ) {
    if (!actor.capabilities.includes('MANAGER')) throw forbiddenAsNotFound();
    const take = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const records = await this.prisma.voiceHandover.findMany({
      where: {
        OR: [{ fromPicId: actor.accountId }, { toPicId: actor.accountId }],
        ...(query.search
          ? { voice: { displayId: { contains: query.search, mode: 'insensitive' } } }
          : {}),
      },
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        voice: { select: { id: true, displayId: true } },
        fromPic: { select: { id: true, displayName: true } },
        toPic: { select: { id: true, displayName: true } },
      },
    });
    const hasNext = records.length > take;
    const rows = hasNext ? records.slice(0, take) : records;
    return {
      items: rows.map((record) => ({
        ...this.handoverShape(actor, record),
        voice: record.voice,
        direction: record.fromPicId === actor.accountId ? 'SENT' : 'RECEIVED',
      })),
      nextCursor: hasNext && rows.length ? encodeCursor(rows[rows.length - 1]!.id) : null,
    };
  }
  async ask(actor: AuthActor, id: string, _input: unknown, _key: string) {
    void _input;
    void _key;
    await this.actionVoice(actor, id);
    throw conflict(
      'CLIENT_UPDATE_REQUIRED',
      'Perbarui aplikasi untuk menggunakan alur Respons dan Proses Voice.',
    );
  }
  async monitor(actor: AuthActor, id: string, _input: unknown, _key: string) {
    void _input;
    void _key;
    await this.actionVoice(actor, id);
    throw conflict(
      'CLIENT_UPDATE_REQUIRED',
      'Perbarui aplikasi untuk merespons Voice dengan keterangan penanganan.',
    );
  }
  async respond(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(respondSchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `respond:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const current = await this.lockedActionVoice(tx, actor, id, data.version);
        if (!this.actionSet(actor, current).includes('RESPOND'))
          throw invalidTransition('Voice tidak dapat direspons');
        const message = await this.createMessageWithin(tx, actor, id, data.text, [], false);
        if (data.days !== undefined || data.specialReason !== undefined) {
          // "Proses sendiri": the response and the start of handling land together.
          await tx.voiceEvent.create({
            data: {
              voiceId: id,
              actorId: actor.accountId,
              ...this.policy.actorSnapshot(actor),
              type: VoiceEventType.RESPONDED,
              payload: { messageId: message.id },
            },
          });
          return this.applyHandlingTarget(tx, actor, current, targetInput(data), true);
        }
        if (current.tierLevel)
          await tx.voice.update({
            where: { id },
            data: {
              tierHolderResponded: true,
              ...(await tierWindow(tx, current.severity, 'PROCESS')),
            },
          });
        else if (!current.currentHandlerId)
          await tx.voice.update({
            where: { id },
            data: (await tierWindow(tx, current.severity, 'PROCESS')) ?? {
              tierDueAt: null,
              tierDueKind: null,
            },
          });
        return this.transitionStatus(
          tx,
          actor,
          id,
          VoiceStatus.RESPONDED,
          VoiceEventType.RESPONDED,
          { messageId: message.id },
        );
      },
    );
  }
  async proceed(actor: AuthActor, id: string, input: unknown, key: string) {
    return this.saveHandlingTarget(actor, id, input, key, true);
  }
  async setTarget(actor: AuthActor, id: string, input: unknown, key: string) {
    return this.saveHandlingTarget(actor, id, input, key, false);
  }
  private async saveHandlingTarget(
    actor: AuthActor,
    id: string,
    input: unknown,
    key: string,
    proceeding: boolean,
  ) {
    const data = parse(targetSchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `${proceeding ? 'proceed' : 'set-target'}:${id}`,
      key,
      canonicalHash(data),
      200,
      async (tx) => {
        const current = await this.lockedActionVoice(tx, actor, id, data.version);
        if (!this.actionSet(actor, current).includes(proceeding ? 'PROCEED' : 'SET_TARGET'))
          throw invalidTransition('Hanya PIC aktif yang dapat menetapkan target penanganan.');
        return this.applyHandlingTarget(tx, actor, current, targetInput(data), proceeding);
      },
    );
  }

  private async applyHandlingTarget(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    current: {
      id: string;
      reporterId: string;
      routeOwnerId: string;
      currentHandlerId: string | null;
      visibility: VoiceVisibility;
      handlingCycleNumber: number;
      tierLevel?: TierLevel | null;
    },
    input: TargetInput,
    proceeding: boolean,
  ) {
    const id = current.id;
    const setAt = new Date();
    const existing = await tx.voiceHandlingTarget.findUnique({
      where: {
        voiceId_cycleNumber: { voiceId: id, cycleNumber: current.handlingCycleNumber },
      },
    });
    // Penanganan Khusus converts to a day target once; any other repeat is refused.
    if (existing && (existing.kind !== HandlingTargetKind.SPECIAL || !('days' in input)))
      throw invalidTransition('Target penanganan sudah ditetapkan untuk siklus ini.');
    const converted = Boolean(existing);
    const target =
      existing && 'days' in input
        ? await tx.voiceHandlingTarget.update({
            where: { id: existing.id },
            data: {
              kind: HandlingTargetKind.DAYS,
              days: input.days,
              setById: actor.accountId,
              setAt,
              dueAt: handlingDueAt(setAt, input.days),
            },
          })
        : await tx.voiceHandlingTarget.create({
            data: {
              voiceId: id,
              cycleNumber: current.handlingCycleNumber,
              setById: actor.accountId,
              setAt,
              ...('days' in input
                ? {
                    kind: HandlingTargetKind.DAYS,
                    days: input.days,
                    dueAt: handlingDueAt(setAt, input.days),
                  }
                : {
                    kind: HandlingTargetKind.SPECIAL,
                    specialReason: input.specialReason,
                    specialSetAt: setAt,
                    specialSetById: actor.accountId,
                  }),
            },
          });
    const updated = await tx.voice.update({
      where: { id },
      data: {
        status: VoiceStatus.IN_PROGRESS,
        version: { increment: 1 },
        tierDueAt: null,
        tierDueKind: null,
        ...(!current.currentHandlerId
          ? {
              currentHandlerId: actor.accountId,
              handlerType:
                current.visibility === VoiceVisibility.PRIVATE
                  ? HandlerType.UNION_HEAD
                  : current.tierLevel === TierLevel.GROUP_LEADER
                    ? HandlerType.GROUP_LEADER
                    : current.tierLevel === TierLevel.SECTION_HEAD
                      ? HandlerType.SECTION_HEAD
                      : HandlerType.MANAGER,
            }
          : {}),
      },
    });
    await tx.voiceEvent.create({
      data: {
        voiceId: id,
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        type: proceeding ? VoiceEventType.PROCEEDED : VoiceEventType.TARGET_SET,
        payload: {
          targetId: target.id,
          kind: target.kind,
          days: target.days,
          dueAt: target.dueAt?.toISOString() ?? null,
          ...(target.kind === HandlingTargetKind.SPECIAL ? { reason: target.specialReason } : {}),
          ...(converted ? { convertedFromSpecial: true } : {}),
          cycleNumber: target.cycleNumber,
        },
      },
    });
    const special = target.kind === HandlingTargetKind.SPECIAL;
    for (const recipient of new Set([current.reporterId, current.routeOwnerId]))
      await this.notify(
        tx,
        recipient,
        id,
        NotificationType.TARGET_SET,
        special
          ? proceeding
            ? 'Voice mulai diproses: Penanganan Khusus'
            : 'Penanganan Khusus ditetapkan'
          : proceeding
            ? 'Voice mulai diproses'
            : 'Target penyelesaian ditetapkan',
        special
          ? `Alasan: ${truncateReason(target.specialReason ?? '')}`
          : `Target penyelesaian: ${formatHandlingDueAt(target.dueAt!)}.`,
      );
    return {
      id: updated.id,
      displayId: updated.displayId,
      status: updated.status,
      version: updated.version,
      currentHandlerId: updated.currentHandlerId,
      handlerType: updated.handlerType,
      handlingTarget: {
        ...target,
        setAt: target.setAt.toISOString(),
        dueAt: target.dueAt?.toISOString() ?? null,
        specialSetAt: target.specialSetAt?.toISOString() ?? null,
        overdueNotifiedAt: target.overdueNotifiedAt?.toISOString() ?? null,
      },
    };
  }

  async messages(
    actor: AuthActor,
    id: string,
    query: { limit?: string; cursor?: string; order?: 'asc' | 'desc' },
  ) {
    const voice = await this.authorizedVoice(actor, id);
    if (this.conversationState(actor, voice) === 'UNAVAILABLE') throw forbiddenAsNotFound();
    if (this.auditsPrivateReads(actor) && voice.visibility === VoiceVisibility.PRIVATE)
      await this.auditPrivateRead(actor, voice.id, 'PRIVATE_MESSAGE_READ');
    const take = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const cursorId = query.cursor ? decodeCursor(query.cursor) : undefined;
    const descending = query.order === 'desc';
    const messages = await this.prisma.message.findMany({
      where: { conversation: { voiceId: id } },
      take: take + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy: descending
        ? [{ createdAt: 'desc' }, { id: 'desc' }]
        : [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        text: true,
        kind: true,
        createdAt: true,
        senderId: true,
        senderAccountKind: true,
        senderNameSnapshot: true,
        sender: { select: { displayName: true } },
        attachments: { select: attachmentResponseSelect },
      },
    });
    const hasNext = messages.length > take;
    const data = hasNext ? messages.slice(0, take) : messages;
    const ownIds = data
      .filter(
        (message) => message.senderId === actor.accountId && message.kind === MessageKind.USER,
      )
      .map((message) => message.id);
    const receipts = ownIds.length
      ? await this.messageReceipts(actor, voice, ownIds)
      : new Map<string, unknown>();
    const anonymousUnion = this.hidesReporter(actor, voice);
    return {
      items: data.map(({ sender: senderAccount, senderNameSnapshot, ...message }) => ({
        ...message,
        senderId:
          anonymousUnion && message.senderId === voice.reporterId ? undefined : message.senderId,
        sender:
          anonymousUnion && message.senderId === voice.reporterId
            ? { kind: 'ANONYMOUS_REPORTER', alias: voice.anonymousAlias }
            : {
                kind: message.senderAccountKind,
                displayName:
                  voice.visibility === VoiceVisibility.PRIVATE &&
                  message.senderId !== voice.reporterId
                    ? 'Komite'
                    : (senderNameSnapshot ??
                      (message.senderId === voice.reporterId
                        ? voice.reporterNameSnapshot
                        : senderAccount.displayName)),
              },
        ...(receipts.has(message.id) ? { receipt: receipts.get(message.id) } : {}),
      })),
      nextCursor: hasNext && data.length ? encodeCursor(data[data.length - 1].id) : null,
    };
  }

  /**
   * Read ticks for the actor's own messages: which current chat members opened
   * the chat after each message, and who has not yet. Names follow the same
   * masking as the participant list (Komite, anonymous alias).
   */
  private async messageReceipts(
    actor: AuthActor,
    voice: Prisma.VoiceGetPayload<{ include: { conversation: { select: { id: true } } } }>,
    messageIds: string[],
  ) {
    const chatMembers = [...voice.tierParticipantIds, ...voice.tierHolderIds];
    const [routeOwner, currentHandler, tierHolders] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: voice.routeOwnerId },
        select: { id: true, displayName: true },
      }),
      voice.currentHandlerId
        ? this.prisma.userAccount.findUnique({
            where: { id: voice.currentHandlerId },
            select: { id: true, displayName: true },
          })
        : null,
      chatMembers.length ? this.tierHolders(chatMembers) : [],
    ]);
    const members = this.conversationMembers(actor, {
      ...voice,
      routeOwner,
      currentHandler,
      tierHolders,
    }).filter((member) => member.accountId !== actor.accountId);
    const reads = members.length
      ? await this.prisma.messageRead.findMany({
          where: {
            messageId: { in: messageIds },
            accountId: { in: members.map((member) => member.accountId) },
          },
          orderBy: { readAt: 'asc' },
        })
      : [];
    const receipts = new Map<
      string,
      {
        readBy: { id: string; displayName: string; role: string; readAt: Date }[];
        unread: { id: string; displayName: string; role: string }[];
      }
    >();
    for (const messageId of messageIds) {
      const readAt = new Map(
        reads
          .filter((read) => read.messageId === messageId)
          .map((read) => [read.accountId, read.readAt]),
      );
      receipts.set(messageId, {
        readBy: members
          .filter((member) => readAt.has(member.accountId))
          .map(({ accountId, ...member }) => ({ ...member, readAt: readAt.get(accountId)! }))
          .sort((a, b) => a.readAt.getTime() - b.readAt.getTime()),
        unread: members.filter((member) => !readAt.has(member.accountId)).map(maskedMember),
      });
    }
    return receipts;
  }
  async conversations(actor: AuthActor) {
    const scope = await this.policy.detailScope(actor);
    return this.prisma.conversation.findMany({
      where: {
        voice: {
          AND: [
            scope,
            {
              status: { in: [VoiceStatus.RESPONDED, VoiceStatus.IN_PROGRESS, VoiceStatus.CLOSED] },
            },
          ],
        },
      },
      include: {
        voice: { select: this.listSelect() },
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: { id: true, text: true, createdAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
  async addMessage(
    actor: AuthActor,
    id: string,
    input: unknown,
    files: Express.Multer.File[],
    key: string,
  ) {
    const text = z.object({ text: z.string().trim().max(4000).optional() }).parse(input).text;
    if (!text && !files.length)
      throw badRequest('MESSAGE_EMPTY', 'Message or attachment is required');
    const voice = await this.authorizedVoice(actor, id);
    if (voice.reporterId !== actor.accountId) await this.actionVoice(actor, id);
    const requestHash = canonicalHash({ text, fileSizes: files.map((file) => file.size) });
    const prior = await this.checkIdempotency<unknown>(actor, `message:${id}`, key, requestHash);
    if (prior.replayed) return prior.response as never;
    if (this.conversationState(actor, voice) !== 'ACTIVE')
      throw invalidTransition('Conversation is not active for this Voice');
    const attachmentIds: string[] = [];
    for (const file of files) {
      const attachment = await this.media.process(file, actor.accountId, AttachmentPurpose.CHAT, {
        voiceId: id,
      });
      attachmentIds.push(attachment.id);
    }
    return this.idempotentMutation(actor, `message:${id}`, key, requestHash, 201, async (tx) => {
      await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = await tx.voice.findUniqueOrThrow({
        where: { id },
        include: { conversation: true },
      });
      if (this.conversationState(actor, current) !== 'ACTIVE')
        throw invalidTransition('Conversation is not active for this Voice');
      return this.createMessageWithin(tx, actor, id, text ?? '', attachmentIds);
    });
  }
  async stageEvidence(actor: AuthActor, id: string, file: Express.Multer.File) {
    if (actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN'))
      throw forbiddenAsNotFound();
    const voice = await this.authorizedVoice(actor, id);
    if (!this.mayAct(actor, voice) && !(await this.mayCloseOnBehalf(this.prisma, actor, voice)))
      throw forbiddenAsNotFound();
    return this.media.process(file, actor.accountId, AttachmentPurpose.CLOSURE_EVIDENCE, {
      voiceId: id,
    });
  }
  async close(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(closeSchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `close:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        const voice = await this.finishableVoice(tx, actor, id, data.version, 'CLOSE');
        const evidenceIds = await this.stagedEvidence(tx, id);
        return this.closeVoice(tx, actor, voice, {
          picId: this.creditedPic(actor, voice),
          note: data.note,
          evidenceIds,
          completedAt: new Date(),
        });
      },
    );
  }
  /**
   * Medium and above (ADR-0069): the PIC reports done with the closure note and
   * evidence. It counts as their completion now; each level above approves in
   * turn within two working days and the last one closes the Voice.
   */
  async reportDone(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(closeSchema, input);
    await this.actionVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `report-done:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        const voice = await this.finishableVoice(tx, actor, id, data.version, 'REPORT_DONE');
        return this.finishForPic(tx, actor, voice, {
          picId: this.creditedPic(actor, voice),
          picLevel: ownTierLevel(actor.capabilities),
          exclude: actor.accountId,
          note: data.note,
          evidenceIds: await this.stagedEvidence(tx, id),
        });
      },
    );
  }
  /**
   * Atasan PIC finishes for a PIC whose target passed (ADR-0086): the closure
   * or report is the PIC's, at the PIC's level, so Medium and above still go
   * through approval.
   */
  async closeOnBehalf(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(closeSchema, input);
    if (actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN'))
      throw forbiddenAsNotFound();
    await this.authorizedVoice(actor, id);
    return this.idempotentMutation(
      actor,
      `close-on-behalf:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const voice = await tx.voice.findUniqueOrThrow({
          where: { id },
          include: { conversation: { select: { id: true } }, handlingTargets: true },
        });
        if (voice.version !== data.version)
          throw conflict('VERSION_CONFLICT', 'Voice version changed');
        if (!(await this.mayCloseOnBehalf(tx, actor, voice)))
          throw invalidTransition('Tutup atas nama PIC tidak tersedia untuk Voice ini.');
        const picId = voice.currentHandlerId!;
        return this.finishForPic(tx, actor, voice, {
          picId,
          picLevel: await this.accountTierLevel(picId),
          exclude: picId,
          note: data.note,
          evidenceIds: await this.stagedEvidence(tx, id),
          onBehalf: true,
        });
      },
    );
  }
  /**
   * CARE Admin finishes for the PIC once the target is two working days past
   * and nobody above acted (ADR-0086). No evidence: Admin was not there.
   */
  async adminCloseOnBehalf(actor: AuthActor, id: string, input: unknown, key: string) {
    this.policy.require(actor, 'CARE_ADMIN');
    const data = parse(closeSchema, input);
    return this.idempotentMutation(
      actor,
      `admin-close-on-behalf:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const voice = await tx.voice.findUnique({
          where: { id },
          include: { conversation: { select: { id: true } }, handlingTargets: true },
        });
        if (!voice) throw forbiddenAsNotFound();
        if (voice.version !== data.version)
          throw conflict('VERSION_CONFLICT', 'Voice version changed');
        if (!(await this.adminMayCloseOnBehalf(tx, voice)))
          throw invalidTransition(
            'Tutup atas nama PIC tersedia 2 hari kerja setelah target terlewati.',
          );
        const picId = voice.currentHandlerId ?? voice.routeOwnerId;
        return this.finishForPic(tx, actor, voice, {
          picId,
          picLevel: await this.accountTierLevel(picId),
          exclude: picId,
          note: data.note,
          evidenceIds: [],
          onBehalf: true,
        });
      },
    );
  }
  /** The live day target, when it has passed and nothing is waiting on approval. */
  private overdueTarget(voice: {
    visibility: VoiceVisibility;
    status: VoiceStatus;
    closureReportedById: string | null;
    handlingCycleNumber: number;
    handlingTargets?: Array<{
      cycleNumber: number;
      kind: HandlingTargetKind;
      dueAt: Date | null;
    }>;
  }) {
    const target = voice.handlingTargets?.find(
      (item) => item.cycleNumber === voice.handlingCycleNumber,
    );
    if (
      voice.visibility !== VoiceVisibility.GENERAL ||
      voice.status !== VoiceStatus.IN_PROGRESS ||
      voice.closureReportedById ||
      !target?.dueAt ||
      target.kind === HandlingTargetKind.SPECIAL ||
      target.dueAt.getTime() >= Date.now()
    )
      return null;
    return target as typeof target & { dueAt: Date };
  }
  /**
   * The leaders above the PIC who may finish for them once the target passed
   * (ADR-0086): every level above the PIC in the Voice's chain, as for closure
   * approval, and the Manager who owns the route.
   */
  private async mayCloseOnBehalf(
    db: Prisma.TransactionClient | PrismaService,
    actor: AuthActor,
    voice: Parameters<typeof chainForVoice>[1] &
      Parameters<VoicesService['overdueTarget']>[0] & {
        currentHandlerId: string | null;
        tierPath: TierLevel[];
      },
  ) {
    const picId = voice.currentHandlerId;
    if (!picId || !this.overdueTarget(voice)) return false;
    const ids = [actor.accountId, ...(actor.actingFor ?? [])];
    if (ids.includes(picId)) return false;
    if (ids.includes(voice.routeOwnerId)) return true;
    const picLevel = await this.accountTierLevel(picId);
    const from = picLevel ? TIER_ORDER.indexOf(picLevel) : -1;
    const tiered = voice.tierPath.length > 0;
    return (await chainForVoice(db, voice)).some(
      (step) =>
        TIER_ORDER.indexOf(step.level) > from &&
        (tiered || step.level === 'MANAGER' || step.level === 'DIVISION') &&
        step.accountIds.some((id) => ids.includes(id)),
    );
  }
  /** Working days after the target when CARE Admin may finish for the PIC. */
  private static readonly ADMIN_ON_BEHALF_WORKING_DAYS = 2;
  private async adminMayCloseOnBehalf(
    db: Prisma.TransactionClient | PrismaService,
    voice: {
      visibility: VoiceVisibility;
      status: VoiceStatus;
      closureReportedById: string | null;
      handlingCycleNumber: number;
      handlingTargets?: Array<{
        cycleNumber: number;
        kind: HandlingTargetKind;
        dueAt: Date | null;
      }>;
    },
    now = new Date(),
  ) {
    const target = this.overdueTarget(voice);
    if (!target) return false;
    const from = addWorkingTime(
      target.dueAt,
      VoicesService.ADMIN_ON_BEHALF_WORKING_DAYS,
      'WORKING_DAY',
      await workingCalendar(db),
    );
    return from.getTime() <= now.getTime();
  }
  /** The tier a PIC holds by position, as their own session would see it. */
  private async accountTierLevel(accountId: string) {
    const account = await this.prisma.userAccount.findUniqueOrThrow({ where: { id: accountId } });
    const principal = await this.policy.resolvePrincipal(account, {
      id: 'close-on-behalf',
      passwordRestricted: false,
    });
    return ownTierLevel(principal.capabilities);
  }
  /**
   * Closes for the PIC, or files their report done when the severity needs
   * the levels above to approve (ADR-0069).
   */
  private async finishForPic(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    voice: Parameters<typeof approvalSteps>[1] & { id: string; reporterId: string },
    input: {
      picId: string;
      picLevel: TierLevel | null;
      /** Never asked to approve their own report. */
      exclude: string;
      note: string;
      evidenceIds: string[];
      onBehalf?: boolean;
    },
  ) {
    const id = voice.id;
    const { picId, note, evidenceIds } = input;
    const onBehalf = input.onBehalf ? { onBehalf: true } : {};
    const reportedAt = new Date();
    const steps = await approvalSteps(tx, voice, input.exclude, input.picLevel);
    // Nobody above to approve: the PIC closes it.
    if (!steps.length) {
      await this.closeVoice(tx, actor, voice, {
        picId,
        note,
        evidenceIds,
        completedAt: reportedAt,
        onBehalf: input.onBehalf,
      });
      if (input.onBehalf) await this.notifyOnBehalf(tx, id, picId, 'ditutup');
      return this.mutationResult(await tx.voice.findUniqueOrThrow({ where: { id } }));
    }
    const dueAt = await approvalDueAt(tx, reportedAt);
    const report = await tx.closureReport.create({
      data: {
        voiceId: id,
        actorId: picId,
        note,
        evidenceIds,
        reportedAt,
        steps: {
          create: steps.map((step, position) => ({
            position,
            level: step.level,
            approverIds: step.accountIds,
            ...(position === 0
              ? {
                  state: ClosureApprovalState.PENDING,
                  startedAt: reportedAt,
                  dueAt,
                  remindedAt: reportedAt,
                }
              : {}),
          })),
        },
      },
    });
    // The evidence stays with the Voice until the closure takes it.
    if (evidenceIds.length)
      await tx.attachment.updateMany({
        where: { id: { in: evidenceIds } },
        data: { state: AttachmentState.REFERENCED },
      });
    const updated = await tx.voice.update({
      where: { id },
      data: {
        closureApproverIds: steps[0]!.accountIds,
        closureReportedById: picId,
        version: { increment: 1 },
      },
    });
    await tx.voiceEvent.create({
      data: {
        voiceId: id,
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        type: VoiceEventType.CLOSURE_REPORTED,
        payload: {
          reportId: report.id,
          evidenceCount: evidenceIds.length,
          ...(picId !== actor.accountId ? { picId } : {}),
          ...onBehalf,
        },
      },
    });
    await this.notifyApprovers(tx, id, steps[0]!.accountIds, picId);
    if (input.onBehalf) await this.notifyOnBehalf(tx, id, picId, 'dilaporkan selesai');
    return this.mutationResult(updated);
  }
  private async notifyOnBehalf(
    tx: Prisma.TransactionClient,
    voiceId: string,
    picId: string,
    done: string,
  ) {
    await this.notify(
      tx,
      picId,
      voiceId,
      NotificationType.CLOSED,
      `Voice ${done} atas nama Anda`,
      'Target terlewati, jadi atasan atau Admin menyelesaikannya.',
    );
  }
  /** An approver passes the report on; the last level closes the Voice. */
  async approveClosure(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(approvalSchema, input);
    return this.idempotentMutation(
      actor,
      `approve-closure:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        const { voice, report, step } = await this.pendingApproval(
          tx,
          actor,
          id,
          data.version,
          'APPROVE_CLOSURE',
        );
        const now = new Date();
        await tx.closureApprovalStep.update({
          where: { id: step.id },
          data: {
            state: ClosureApprovalState.APPROVED,
            decidedById: actor.accountId,
            decidedAt: now,
          },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.CLOSURE_APPROVED,
            payload: { reportId: report.id, level: step.level },
          },
        });
        const next = report.steps.find((item) => item.position === step.position + 1);
        if (!next) {
          const closure = await this.closeVoice(tx, actor, voice, {
            picId: report.actorId,
            note: report.note,
            evidenceIds: report.evidenceIds,
            completedAt: report.reportedAt,
          });
          await tx.closureReport.update({
            where: { id: report.id },
            data: {
              state: ClosureReportState.CLOSED,
              resolvedAt: now,
              resolvedById: actor.accountId,
              closureCycleId: closure.id,
            },
          });
          if (report.actorId !== actor.accountId)
            await this.notify(
              tx,
              report.actorId,
              id,
              NotificationType.CLOSED,
              'Voice ditutup',
              'Penyelesaian Anda disetujui dan Voice telah ditutup.',
            );
          return this.mutationResult(await tx.voice.findUniqueOrThrow({ where: { id } }));
        }
        await tx.closureApprovalStep.update({
          where: { id: next.id },
          data: {
            state: ClosureApprovalState.PENDING,
            startedAt: now,
            dueAt: await approvalDueAt(tx, now),
            remindedAt: now,
          },
        });
        const updated = await tx.voice.update({
          where: { id },
          data: { closureApproverIds: next.approverIds, version: { increment: 1 } },
        });
        await this.notifyApprovers(tx, id, next.approverIds, report.actorId);
        return this.mutationResult(updated);
      },
    );
  }
  /** An approver sends the work back; the PIC reports again from the first level. */
  async returnClosure(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(returnSchema, input);
    return this.idempotentMutation(
      actor,
      `return-closure:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        const { report, step } = await this.pendingApproval(
          tx,
          actor,
          id,
          data.version,
          'RETURN_CLOSURE',
        );
        const now = new Date();
        await tx.closureReport.update({
          where: { id: report.id },
          data: {
            state: ClosureReportState.RETURNED,
            resolvedAt: now,
            resolvedById: actor.accountId,
            returnNote: data.text,
          },
        });
        const updated = await tx.voice.update({
          where: { id },
          data: { closureApproverIds: [], closureReportedById: null, version: { increment: 1 } },
        });
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: VoiceEventType.CLOSURE_RETURNED,
            payload: { reportId: report.id, level: step.level, note: data.text },
          },
        });
        const sender = await tx.userAccount.findUniqueOrThrow({
          where: { id: actor.accountId },
          select: { displayName: true },
        });
        await this.notify(
          tx,
          report.actorId,
          id,
          NotificationType.CLOSURE_RETURNED,
          'Penyelesaian dikembalikan',
          `${sender.displayName}: ${data.text}`.slice(0, 500),
        );
        return this.mutationResult(updated);
      },
    );
  }
  private mutationResult(voice: {
    id: string;
    displayId: string;
    status: VoiceStatus;
    version: number;
  }) {
    return {
      id: voice.id,
      displayId: voice.displayId,
      status: voice.status,
      version: voice.version,
    };
  }
  /** The locked Voice the actor may close or report done now. */
  private async finishableVoice(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    id: string,
    version: number,
    action: 'CLOSE' | 'REPORT_DONE',
  ) {
    const voice = await this.lockedActionVoice(tx, actor, id, version);
    if (voice.version !== version || transitionTarget(voice.status, 'CLOSE') !== VoiceStatus.CLOSED)
      throw invalidTransition('Voice cannot close from its current state');
    if (
      voice.handlingTargets.some(
        (target) =>
          target.cycleNumber === voice.handlingCycleNumber &&
          target.kind === HandlingTargetKind.SPECIAL,
      )
    )
      throw conflict(
        'SPECIAL_HANDLING_REQUIRES_TARGET',
        'Voice dalam Penanganan Khusus belum dapat ditutup. Tetapkan target hari terlebih dahulu.',
      );
    if (!this.actionSet(actor, voice).includes(action))
      throw invalidTransition(
        voice.closureReportedById
          ? 'Penyelesaian Voice ini menunggu persetujuan atasan.'
          : action === 'CLOSE' && this.actionSet(actor, voice).includes('REPORT_DONE')
            ? 'Laporkan selesai agar atasan menyetujui penutupan Voice ini.'
            : 'Hanya PIC yang memproses Voice ini yang dapat menyelesaikannya.',
      );
    return voice;
  }
  private async stagedEvidence(tx: Prisma.TransactionClient, voiceId: string) {
    const staged = await tx.attachment.findMany({
      where: {
        voiceId,
        purpose: AttachmentPurpose.CLOSURE_EVIDENCE,
        closureId: null,
        state: AttachmentState.READY,
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (staged.length > 5)
      throw badRequest('EVIDENCE_LIMIT', 'At most 5 closure evidence files are allowed');
    return staged.map((item) => item.id);
  }
  /** The waiting report and the level the actor approves at, under the Voice lock. */
  private async pendingApproval(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    id: string,
    version: number,
    action: 'APPROVE_CLOSURE' | 'RETURN_CLOSURE',
  ) {
    if (actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN'))
      throw forbiddenAsNotFound();
    await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const voice = await tx.voice.findUnique({
      where: { id },
      include: { conversation: { select: { id: true } }, handlingTargets: true },
    });
    const ids = [actor.accountId, ...(actor.actingFor ?? [])];
    if (!voice || !voice.closureApproverIds.some((approver) => ids.includes(approver)))
      throw forbiddenAsNotFound();
    if (voice.version !== version) throw conflict('VERSION_CONFLICT', 'Voice version changed');
    if (!this.actionSet(actor, voice).includes(action))
      throw invalidTransition('Persetujuan tidak tersedia untuk Voice ini.');
    const report = await tx.closureReport.findFirst({
      where: { voiceId: id, state: ClosureReportState.PENDING },
      include: { steps: { orderBy: { position: 'asc' } } },
    });
    const step = report?.steps.find((item) => item.state === ClosureApprovalState.PENDING);
    if (!report || !step) throw invalidTransition('Persetujuan tidak tersedia untuk Voice ini.');
    return { voice, report, step };
  }
  private async notifyApprovers(
    tx: Prisma.TransactionClient,
    voiceId: string,
    approverIds: string[],
    picId: string,
  ) {
    const pic = await tx.userAccount.findUnique({
      where: { id: picId },
      select: { displayName: true },
    });
    for (const approverId of approverIds)
      await this.notify(
        tx,
        approverId,
        voiceId,
        NotificationType.CLOSURE_APPROVAL,
        'Perlu persetujuan penyelesaian',
        `${pic?.displayName ?? 'PIC'} melaporkan Voice ini selesai.`,
      );
  }
  /**
   * The PIC a General closure or report done is credited to: the Voice's
   * handler, even when a substitute acting for them pressed the button
   * (ADR-0084). Private closures stay with the Komite who closed them.
   */
  private creditedPic(
    actor: AuthActor,
    voice: { visibility: VoiceVisibility; currentHandlerId: string | null },
  ) {
    return voice.visibility === VoiceVisibility.GENERAL && voice.currentHandlerId
      ? voice.currentHandlerId
      : actor.accountId;
  }
  /**
   * Closes the Voice. The closure is credited to the PIC and their completion
   * time is when they finished (reported done), not when it was approved.
   */
  private async closeVoice(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    voice: { id: string; reporterId: string },
    input: {
      picId: string;
      note: string;
      evidenceIds: string[];
      completedAt: Date;
      onBehalf?: boolean;
    },
  ) {
    const id = voice.id;
    const cycles = await tx.closureCycle.count({ where: { voiceId: id } });
    const closedAt = new Date();
    const closure = await tx.closureCycle.create({
      data: {
        voiceId: id,
        cycleNumber: cycles + 1,
        actorId: input.picId,
        note: input.note,
        closedAt,
        completedAt: input.completedAt,
        reviewState: ClosureReviewState.PENDING,
        reviewDeadline: new Date(
          closedAt.getTime() + loadConfig().CLOSURE_REVIEW_DAYS * 86_400_000,
        ),
      },
    });
    if (input.evidenceIds.length)
      await tx.attachment.updateMany({
        where: { id: { in: input.evidenceIds } },
        data: { voiceId: null, closureId: closure.id, state: AttachmentState.REFERENCED },
      });
    await tx.voice.update({
      where: { id },
      data: {
        status: VoiceStatus.CLOSED,
        closureApproverIds: [],
        closureReportedById: null,
        version: { increment: 1 },
      },
    });
    await tx.voiceEvent.create({
      data: {
        voiceId: id,
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        type: VoiceEventType.CLOSED,
        payload: {
          closureId: closure.id,
          evidenceCount: input.evidenceIds.length,
          ...(input.picId !== actor.accountId ? { picId: input.picId } : {}),
          ...(input.onBehalf ? { onBehalf: true } : {}),
        },
      },
    });
    await this.cleanupLegacy(tx, id);
    await this.notify(
      tx,
      voice.reporterId,
      id,
      NotificationType.CLOSED,
      'Voice ditutup',
      'Voice telah ditutup. Beri penilaian dalam 2 hari; tanpa penilaian, penyelesaian diterima otomatis.',
    );
    return closure;
  }
  async rate(actor: AuthActor, id: string, input: unknown, key: string) {
    const data = parse(ratingSchema, input);
    // Reopen eligibility also depends on the review window resolved inside the
    // transaction below; this pass still rejects structurally invalid ratings
    // and reopen attempts on high scores.
    const error = ratingError(data.score, data.feedback, data.reopen, true);
    if (error) throw badRequest(error, 'Rating is invalid');
    return this.idempotentMutation(
      actor,
      `rate:${id}`,
      key,
      canonicalHash(data),
      201,
      async (tx) => {
        await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const voice = await tx.voice.findFirst({
          where: { id, reporterId: actor.accountId, status: VoiceStatus.CLOSED },
          include: {
            closureCycles: {
              where: { reopenedAt: null },
              orderBy: { cycleNumber: 'desc' },
              take: 1,
              include: { rating: true },
            },
          },
        });
        const cycle = voice?.closureCycles[0];
        if (!voice || !cycle) throw forbiddenAsNotFound();
        if (cycle.rating) throw invalidTransition('Closure cycle already has a rating');
        if (voice.legacySource) throw invalidTransition('Migrated Voices are not rated in CARE');
        // A late rating after auto-acceptance is still recorded as feedback, but
        // it can no longer reopen the voice once the review window has closed.
        const reopenAllowed =
          cycle.reviewDeadline !== null && cycle.reviewDeadline.getTime() >= Date.now();
        if (data.reopen && !reopenAllowed)
          throw badRequest('REOPEN_NOT_ALLOWED', 'The closure review window has closed');
        const rating = await tx.rating.create({
          data: {
            closureCycleId: cycle.id,
            reporterId: actor.accountId,
            ...data,
          },
        });
        let recipientId = voice.currentHandlerId ?? voice.routeOwnerId;
        if (data.reopen) {
          // Reopen resilience: hand the voice back to the last PIC only if that account is
          // still ACTIVE; otherwise fall back to the route owner so a deactivated handler
          // cannot strand a reopened voice.
          let handlerId = voice.currentHandlerId ?? voice.routeOwnerId;
          let handlerType = voice.handlerType;
          if (
            handlerId &&
            (await tx.userAccount.count({
              where: { id: handlerId, status: AccountStatus.ACTIVE },
            })) !== 1
          ) {
            handlerId = voice.routeOwnerId;
            handlerType =
              voice.visibility === VoiceVisibility.PRIVATE
                ? HandlerType.UNION_HEAD
                : HandlerType.MANAGER;
          }
          if (
            (await tx.userAccount.count({
              where: { id: handlerId, status: AccountStatus.ACTIVE },
            })) !== 1
          )
            throw conflict(
              'REOPEN_HANDLER_UNAVAILABLE',
              'PIC dan pemilik route tidak aktif. Hubungi Admin untuk memperbaiki penanggung jawab.',
            );
          recipientId = handlerId;
          await tx.conversation.upsert({
            where: { voiceId: id },
            create: { voiceId: id },
            update: {},
          });
          await tx.closureCycle.update({
            where: { id: cycle.id },
            data: {
              reopenedAt: new Date(),
              reviewState: ClosureReviewState.REJECTED,
              reviewResolvedAt: new Date(),
            },
          });
          await tx.voice.update({
            where: { id },
            data: {
              status: VoiceStatus.IN_PROGRESS,
              handlingCycleNumber: { increment: 1 },
              version: { increment: 1 },
              currentHandlerId: handlerId,
              handlerType,
              ...(voice.visibility === VoiceVisibility.GENERAL &&
              handlerType !== HandlerType.SECTION_HEAD
                ? { handlingSectionSnapshot: null }
                : {}),
            },
          });
        } else if (cycle.reviewState === ClosureReviewState.PENDING) {
          // A late rating on an already auto-accepted cycle leaves the resolved
          // review untouched; only a pending cycle resolves here.
          await tx.closureCycle.update({
            where: { id: cycle.id },
            data: { reviewState: ClosureReviewState.ACCEPTED, reviewResolvedAt: new Date() },
          });
        }
        await tx.voiceEvent.create({
          data: {
            voiceId: id,
            actorId: actor.accountId,
            ...this.policy.actorSnapshot(actor),
            type: data.reopen ? VoiceEventType.REOPENED : VoiceEventType.RATED,
            payload: {
              score: data.score,
              ...(data.reopen
                ? {
                    previousHandlerId: voice.currentHandlerId,
                    handlerId: recipientId,
                    fallbackToRouteOwner:
                      recipientId !== (voice.currentHandlerId ?? voice.routeOwnerId),
                  }
                : {}),
            },
          },
        });
        await this.notify(
          tx,
          recipientId,
          id,
          data.reopen ? NotificationType.REOPENED : NotificationType.RATED,
          data.reopen ? 'Voice dibuka kembali' : 'Voice diberi rating',
        );
        return rating;
      },
    );
  }

  private async handlingProjection(tx: Prisma.TransactionClient, routeId: string | null) {
    const route = routeId
      ? await tx.routeMapping.findUnique({
          where: { id: routeId },
          include: { organizationUnit: true },
        })
      : null;
    const unit = route?.organizationUnit;
    return {
      handlingOrganizationUnitId: unit?.id ?? null,
      handlingDirectorateSnapshot: unit?.directorate ?? null,
      handlingDivisionSnapshot: unit?.division ?? null,
      handlingDepartmentSnapshot: unit?.department ?? null,
      handlingOrganizationSource: unit ? 'ROUTE' : 'UNKNOWN',
    };
  }

  async dashboardGeneral(actor: AuthActor, filter: DashboardFilter = {}) {
    const aggregate = await this.dashboard(actor, VoiceVisibility.GENERAL, filter);
    // Operational inbox stat for a scoped Manager: General Voices on their route
    // still awaiting a Section Head assignment. Mirrors the aggregate scope and
    // ignores dashboard filters, matching the Union Head semantics.
    const isScopedManager =
      actor.capabilities.includes('MANAGER') &&
      !actor.capabilities.some((capability) =>
        ['CARE_ADMIN', 'DIRECTOR', 'DIVISION_LEADERSHIP'].includes(capability),
      );
    if (!isScopedManager) return aggregate;
    const pendingAssignment = await this.prisma.voice.count({
      where: {
        visibility: VoiceVisibility.GENERAL,
        reporterDirectorateSnapshot: actor.directorate ?? '__none__',
        reporterDivisionSnapshot: actor.division ?? '__none__',
        status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED] },
        currentHandlerId: null,
      },
    });
    return { ...aggregate, pendingAssignment };
  }
  async dashboardPrivate(actor: AuthActor, filter: DashboardFilter = {}) {
    let where: Prisma.VoiceWhereInput;
    if (actor.capabilities.some((capability) => ['CARE_ADMIN', 'UNION_HEAD'].includes(capability)))
      where = { visibility: VoiceVisibility.PRIVATE };
    // The Director reads the Private Voices of their own directorate only.
    else if (actor.capabilities.includes('DIRECTOR'))
      where = {
        visibility: VoiceVisibility.PRIVATE,
        reporterDirectorateSnapshot: actor.directorate ?? '__none__',
      };
    else if (actor.capabilities.includes('UNION_OFFICER'))
      where = { visibility: VoiceVisibility.PRIVATE, currentHandlerId: actor.accountId };
    else where = { visibility: VoiceVisibility.PRIVATE, reporterId: actor.accountId };
    // Union Head assignment summary: Private Voices still awaiting an officer.
    // Deliberately independent of dashboard filters; the home card links to the
    // unassigned queue on /work-items which applies no status/severity filter.
    const isUnionHead = actor.capabilities.includes('UNION_HEAD');
    const [aggregate, pendingAssignment] = await Promise.all([
      this.aggregate(where, false, filter),
      isUnionHead
        ? this.prisma.voice.count({
            where: {
              visibility: VoiceVisibility.PRIVATE,
              currentHandlerId: null,
              status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED] },
            },
          })
        : Promise.resolve(undefined),
    ]);
    const isUnion = actor.capabilities.some((cap) => ['UNION_HEAD', 'UNION_OFFICER'].includes(cap));
    return {
      ...aggregate,
      ...(isUnion
        ? {
            division: [],
            department: [],
            category: [],
            suppression: {
              ...aggregate.suppression,
              division: { suppressedBuckets: 0, suppressedValue: 0 },
              department: { suppressedBuckets: 0, suppressedValue: 0 },
            },
          }
        : {}),
      pendingAssignment,
    };
  }
  private get organizationDashboard() {
    return new OrganizationDashboard(this.prisma);
  }

  dashboardView(actor: AuthActor, query: DashboardQuery = {}) {
    return this.organizationDashboard.aggregate(actor, query);
  }

  dashboardHandlers(actor: AuthActor, query: DashboardQuery = {}) {
    return new DashboardPeople(this.prisma).handlers(actor, query);
  }

  dashboardMine(actor: AuthActor, query: DashboardQuery = {}) {
    return new DashboardPeople(this.prisma).mine(actor, query);
  }

  dashboardParticipation(actor: AuthActor, query: DashboardQuery = {}) {
    return new DashboardPeople(this.prisma).participation(actor, query);
  }

  dashboardMetadata(actor: AuthActor, query: DashboardQuery = {}) {
    return this.organizationDashboard.metadata(actor, query);
  }

  async dashboardPreview(actor: AuthActor, query: DashboardQuery = {}) {
    const context = await this.organizationDashboard.context(actor, query, 'scope');
    const general = context.q.visibility === 'GENERAL';
    const scoped: Prisma.VoiceWhereInput = {
      AND: [context.where, await this.policy.detailScope(actor)],
    };
    const active: Prisma.VoiceWhereInput = {
      AND: [scoped, { status: { in: ['OPEN', 'RESPONDED', 'IN_PROGRESS'] } }],
    };
    // General: "Butuh Tindakan Saya" counts only the Voices waiting for this
    // responder at their own level, wherever the organization filter points.
    const waiting: Prisma.VoiceWhereInput = general ? this.policy.actionNeededScope(actor) : active;
    const latest = (where: Prisma.VoiceWhereInput) =>
      this.prisma.voice.findMany({
        where,
        // General: the deadline that applies first, then severity.
        orderBy: [
          ...(general ? [{ tierDueAt: { sort: 'asc' as const, nulls: 'last' as const } }] : []),
          { severity: 'desc' },
          { submittedAt: 'desc' },
          { id: 'desc' },
        ],
        take: 3,
        select: {
          ...this.listSelect(true),
          anonymousAlias: true,
          tierDueAt: true,
          reporterNameSnapshot: true,
          reporterDepartmentSnapshot: true,
        },
      });
    // Status counts share the dashboard cohort, so Voice Member and Home agree.
    const [summary, byStatus, rows, actionRows, unit, closedByMe, toApprove, approves] =
      await Promise.all([
        this.actionSummary(waiting),
        this.prisma.voice.groupBy({ by: ['status'], where: scoped, _count: { _all: true } }),
        latest(active),
        general ? latest(waiting) : null,
        // Status Voice "Perlu perhatian": the urgent Voices of the whole unit.
        general ? this.actionSummary(active) : null,
        general
          ? this.prisma.voice.count({
              where: {
                AND: [
                  this.policy.closedByScope(actor),
                  // The same migrated-Voice choice as the rest of the dashboard.
                  ...(context.q.migrated === 'true' ? [] : [{ legacySource: null }]),
                ],
              },
            })
          : 0,
        general ? this.prisma.voice.count({ where: this.policy.approvalScope(actor) }) : 0,
        general ? this.approves(actor) : false,
      ]);
    const shape = ({
      anonymousAlias,
      tierDueAt,
      reporterNameSnapshot,
      reporterDepartmentSnapshot,
      ...row
    }: (typeof rows)[number]) => ({
      ...this.toListItem(row),
      // Reporter identity is visible to authorized General responders only.
      ...(general
        ? {
            tierDueAt: tierDueAt?.toISOString() ?? null,
            reporterName: reporterNameSnapshot,
            reporterDepartment: reporterDepartmentSnapshot,
          }
        : { reporterAlias: anonymousAlias }),
    });
    return {
      // The active Voices in view, for the inbox.
      items: rows.map(shape),
      // The most urgent Voices waiting for the viewer.
      actionItems: (actionRows ?? rows).map(shape),
      nextCursor: null,
      summary: {
        ...summary,
        // Diproses splits into finishing it yourself and approving a report.
        inProgress: Math.max(0, summary.inProgress - toApprove),
        toApprove,
        approves: approves || toApprove > 0,
        closedByMe,
        attention: {
          overdue: (unit ?? summary).overdue,
          dueSoon: (unit ?? summary).dueSoon,
          critical: (unit ?? summary).critical,
        },
        status: [
          VoiceStatus.OPEN,
          VoiceStatus.RESPONDED,
          VoiceStatus.IN_PROGRESS,
          VoiceStatus.CLOSED,
        ].map((label) => ({
          label,
          value: byStatus.find((row) => row.status === label)?._count._all ?? 0,
        })),
      },
    };
  }

  /**
   * Counts over a set of active Voices: per status (what the next step is),
   * past the deadline that applies (tier window or the live handling target),
   * due within a day, and Kritis.
   */
  /**
   * Whether anyone can report done to this leader: never a Group Leader, and a
   * Section Head only when their Section has a Group Leader (ADR-0069).
   */
  private async approves(actor: AuthActor) {
    const caps = actor.capabilities;
    if (caps.includes('MANAGER') || caps.includes('DIVISION_LEADERSHIP')) return true;
    if (!caps.includes('SECTION_HEAD') || !actor.organizationUnitId || !actor.section) return false;
    return (
      (await this.prisma.organizationMembership.count({
        where: {
          snapshot: { status: 'ACTIVE' },
          organizationUnitId: actor.organizationUnitId,
          section: actor.section,
          structuralPosition: { equals: 'Group Leader', mode: 'insensitive' },
          employee: { account: { is: { status: AccountStatus.ACTIVE } } },
        },
      })) > 0
    );
  }
  private async actionSummary(active: Prisma.VoiceWhereInput) {
    const now = new Date();
    const [overdue, soon] = await Promise.all([
      this.dueFilter('OVERDUE', now),
      this.dueFilter('SOON', now),
    ]);
    const count = (extra?: Prisma.VoiceWhereInput) =>
      this.prisma.voice.count({ where: extra ? { AND: [active, extra] } : active });
    const [total, open, responded, inProgress, late, dueSoon, critical] = await Promise.all([
      count(),
      count({ status: VoiceStatus.OPEN }),
      count({ status: VoiceStatus.RESPONDED }),
      count({ status: VoiceStatus.IN_PROGRESS }),
      count(overdue),
      count(soon),
      count({ severity: Severity.CRITICAL }),
    ]);
    return { total, open, responded, inProgress, overdue: late, dueSoon, critical };
  }

  /**
   * Active Voices past the deadline that applies to them (the tier window, or
   * the live handling target of the current cycle), or due within a day.
   * Shared by the action summary and the Voice Member filter so both agree.
   */
  async dueFilter(due: string, now = new Date()): Promise<Prisma.VoiceWhereInput> {
    if (due !== 'OVERDUE' && due !== 'SOON' && due !== 'SPECIAL')
      throw badRequest('DUE_FILTER_INVALID', 'due must be OVERDUE, SOON or SPECIAL');
    // Penanganan Khusus: Diproses with no deadline on the current cycle (ADR-0084).
    if (due === 'SPECIAL') {
      const special = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT v.id FROM "Voice" v JOIN "VoiceHandlingTarget" t ON t."voiceId" = v.id
          AND t."cycleNumber" = v."handlingCycleNumber"
        WHERE v.status = 'IN_PROGRESS' AND t.kind = 'SPECIAL'`);
      return { status: VoiceStatus.IN_PROGRESS, id: { in: special.map((row) => row.id) } };
    }
    const late = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT v.id FROM "Voice" v JOIN "VoiceHandlingTarget" t ON t."voiceId" = v.id
        AND t."cycleNumber" = v."handlingCycleNumber"
      WHERE v.status = 'IN_PROGRESS' AND v."closureReportedById" IS NULL AND t."dueAt" < ${now}`);
    const lateIds = late.map((row) => row.id);
    const active = {
      status: { in: [VoiceStatus.OPEN, VoiceStatus.RESPONDED, VoiceStatus.IN_PROGRESS] },
    };
    return due === 'OVERDUE'
      ? { AND: [active, { OR: [{ tierDueAt: { lt: now } }, { id: { in: lateIds } }] }] }
      : {
          AND: [
            active,
            { tierDueAt: { gte: now, lt: new Date(now.getTime() + 24 * 3600_000) } },
            { id: { notIn: lateIds } },
          ],
        };
  }

  async dashboardMember(actor: AuthActor) {
    if (!actor.capabilities.includes('MEMBER')) throw forbiddenAsNotFound();
    const where: Prisma.VoiceWhereInput = { reporterId: actor.accountId };
    const now = new Date();
    const [total, grouped, recent, draft, closedPendingReview] = await Promise.all([
      this.prisma.voice.count({ where }),
      this.prisma.voice.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.voice.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 5,
        select: this.listSelect(),
      }),
      this.prisma.voiceDraft.findFirst({
        where: { reporterId: actor.accountId, submittedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { updatedAt: 'desc' },
        select: draftListItemSelect,
      }),
      // Exactly one pending review cycle can exist per voice (a newer cycle
      // always supersedes the previous one), so this count is the reporter's
      // "awaiting my rating" total.
      this.prisma.closureCycle.count({
        where: {
          reviewState: ClosureReviewState.PENDING,
          reviewDeadline: { gte: now },
          reopenedAt: null,
          voice: { reporterId: actor.accountId, status: VoiceStatus.CLOSED },
        },
      }),
    ]);
    const counts: Record<VoiceStatus, number> = {
      OPEN: 0,
      RESPONDED: 0,
      IN_PROGRESS: 0,
      CLOSED: 0,
    };
    for (const row of grouped) counts[row.status] = row._count._all;
    return {
      total,
      counts,
      closedPendingReview,
      recent: recent.map((row) => this.toListItem(row)),
      draft,
      generatedAt: new Date().toISOString(),
    };
  }

  private async dashboard(
    actor: AuthActor,
    visibility: VoiceVisibility,
    filter: DashboardFilter = {},
  ) {
    let where: Prisma.VoiceWhereInput = { visibility };
    const full = actor.capabilities.some((capability) =>
      ['CARE_ADMIN', 'DIRECTOR', 'UNION_HEAD', 'UNION_OFFICER'].includes(capability),
    );
    // A Section Head's aggregate overview is scoped to voices currently assigned
    // to them, not to voices they happened to report.
    if (actor.capabilities.some((c) => ['SECTION_HEAD', 'GROUP_LEADER'].includes(c)) && !full)
      where = { visibility, currentHandlerId: actor.accountId };
    else if (actor.capabilities.includes('MANAGER') && !full)
      where = {
        visibility,
        reporterDirectorateSnapshot: actor.directorate ?? '__none__',
        reporterDivisionSnapshot: actor.division ?? '__none__',
      };
    else if (!full && !actor.capabilities.includes('DIVISION_LEADERSHIP'))
      where = { visibility, reporterId: actor.accountId };
    return this.aggregate(where, full, filter);
  }
  private async aggregate(
    where: Prisma.VoiceWhereInput,
    full: boolean,
    filter: DashboardFilter = {},
  ) {
    const scope = where as {
      visibility: VoiceVisibility;
      reporterDirectorateSnapshot?: string;
      reporterDivisionSnapshot?: string;
      reporterId?: string;
      currentHandlerId?: string;
    };
    const conditions = [Prisma.sql`"visibility" = ${scope.visibility}::"VoiceVisibility"`];
    if (scope.reporterDirectorateSnapshot)
      conditions.push(
        Prisma.sql`"reporterDirectorateSnapshot" = ${scope.reporterDirectorateSnapshot}`,
      );
    if (scope.reporterDivisionSnapshot)
      conditions.push(Prisma.sql`"reporterDivisionSnapshot" = ${scope.reporterDivisionSnapshot}`);
    if (scope.reporterId) conditions.push(Prisma.sql`"reporterId" = ${scope.reporterId}::uuid`);
    if (scope.currentHandlerId)
      conditions.push(Prisma.sql`"currentHandlerId" = ${scope.currentHandlerId}::uuid`);
    if (filter.area) conditions.push(Prisma.sql`"area" = ${filter.area}::"Area"`);
    if (filter.category)
      conditions.push(
        Prisma.sql`COALESCE("currentCategoryKey", "categoryKey") = ${filter.category}`,
      );
    if (filter.severity) conditions.push(Prisma.sql`"severity" = ${filter.severity}::"Severity"`);
    if (filter.status) conditions.push(Prisma.sql`"status" = ${filter.status}::"VoiceStatus"`);
    if (filter.from) conditions.push(Prisma.sql`"submittedAt" >= ${new Date(filter.from)}`);
    if (filter.to) conditions.push(Prisma.sql`"submittedAt" <= ${new Date(filter.to)}`);

    const and: Prisma.VoiceWhereInput[] = [where];
    if (filter.area) and.push({ area: filter.area as never });
    if (filter.category)
      and.push({
        OR: [
          { currentCategoryKey: filter.category },
          { currentCategoryKey: null, categoryKey: filter.category },
        ],
      });
    if (filter.severity) and.push({ severity: filter.severity as Severity });
    if (filter.status) and.push({ status: filter.status as VoiceStatus });
    if (filter.from || filter.to) {
      const submittedAt: Prisma.DateTimeFilter = {};
      if (filter.from) submittedAt.gte = new Date(filter.from);
      if (filter.to) submittedAt.lte = new Date(filter.to);
      and.push({ submittedAt });
    }
    const combinedWhere: Prisma.VoiceWhereInput = and.length === 1 ? and[0]! : { AND: and };

    const [
      total,
      statuses,
      severities,
      categories,
      areas,
      areaCriticals,
      divisions,
      departments,
      trendRows,
    ] = await Promise.all([
      this.prisma.voice.count({ where: combinedWhere }),
      this.prisma.voice.groupBy({ by: ['status'], where: combinedWhere, _count: { _all: true } }),
      this.prisma.voice.groupBy({
        by: ['severity'],
        where: combinedWhere,
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<Array<{ categoryKey: string | null; value: bigint }>>(
        Prisma.sql`SELECT COALESCE("currentCategoryKey", "categoryKey") AS "categoryKey", count(*)::bigint AS value FROM "Voice" WHERE ${Prisma.join(conditions, ' AND ')} GROUP BY 1`,
      ),
      this.prisma.voice.groupBy({ by: ['area'], where: combinedWhere, _count: { _all: true } }),
      this.prisma.voice.groupBy({
        by: ['area'],
        where: { AND: [...and, { severity: Severity.CRITICAL }] },
        _count: { _all: true },
      }),
      this.prisma.voice.groupBy({
        by: ['reporterDirectorateSnapshot', 'reporterDivisionSnapshot'],
        where: combinedWhere,
        _count: { _all: true },
      }),
      this.prisma.voice.groupBy({
        by: [
          'reporterDirectorateSnapshot',
          'reporterDivisionSnapshot',
          'reporterDepartmentSnapshot',
        ],
        where: combinedWhere,
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<Array<{ label: string; value: bigint }>>(
        Prisma.sql`SELECT to_char(date_trunc('day', "submittedAt"), 'YYYY-MM-DD') AS label, count(*)::bigint AS value FROM "Voice" WHERE ${Prisma.join(conditions, ' AND ')} GROUP BY 1 ORDER BY 1`,
      ),
    ]);
    // Previous-period total for trend delta badges: the same filters with the
    // from/to window shifted back by its own duration. Omitted without a window.
    let previousTotal: number | undefined;
    if (filter.from && filter.to) {
      const fromMs = new Date(filter.from).getTime();
      const durationMs = new Date(filter.to).getTime() - fromMs;
      if (durationMs > 0) {
        const previousAnd: Prisma.VoiceWhereInput[] = and.filter(
          (clause) => !('submittedAt' in clause),
        );
        previousAnd.push({
          submittedAt: { gte: new Date(fromMs - durationMs), lt: new Date(fromMs) },
        });
        previousTotal = await this.prisma.voice.count({
          where: previousAnd.length === 1 ? previousAnd[0]! : { AND: previousAnd },
        });
      }
    }
    const buckets = <T extends Record<string, unknown>>(items: T[], key: keyof T) =>
      items.map((item) => ({
        label: String(item[key] ?? 'NONE'),
        value: (item._count as { _all: number })._all,
      }));
    const suppress = (items: { label: string; value: number }[]) => {
      if (full) return { buckets: items, suppressedBuckets: 0, suppressedValue: 0 };
      const kept = items.filter((item) => item.value >= DASHBOARD_SUPPRESSION_THRESHOLD);
      const removed = items.filter((item) => item.value < DASHBOARD_SUPPRESSION_THRESHOLD);
      const removedValue = removed.reduce((sum, item) => sum + item.value, 0);
      const merged = kept.map((item) => ({ label: item.label, value: item.value }));
      if (removedValue > 0) merged.push({ label: 'OTHER_SUPPRESSED', value: removedValue });
      return {
        buckets: merged.filter((item) => item.value > 0),
        suppressedBuckets: removed.length,
        suppressedValue: removedValue,
      };
    };
    const division = suppress(
      divisions.map((item) => ({
        label: `${item.reporterDirectorateSnapshot} / ${item.reporterDivisionSnapshot}`,
        value: item._count._all,
      })),
    );
    const department = suppress(
      departments.map((item) => ({
        label: `${item.reporterDirectorateSnapshot} / ${item.reporterDivisionSnapshot} / ${item.reporterDepartmentSnapshot}`,
        value: item._count._all,
      })),
    );
    const categoryNames = new Map(
      (
        await this.prisma.generalVoiceCategory.findMany({
          where: {
            key: {
              in: categories.flatMap((item) => (item.categoryKey ? [item.categoryKey] : [])),
            },
          },
          select: {
            key: true,
            revisions: { where: { effectiveTo: null }, take: 1, select: { name: true } },
          },
        })
      ).map((category) => [category.key, category.revisions[0]?.name ?? category.key]),
    );
    const categoryBuckets = categories.map((item) => {
      const key = item.categoryKey ?? 'NONE';
      const name = categoryNames.get(key) ?? key;
      return { key, name, label: name, value: Number(item.value) };
    });
    const area = suppress(
      areas.map((item) => ({ label: String(item.area), value: item._count._all })),
    );
    const areaCritical = suppress(
      areaCriticals.map((item) => ({ label: String(item.area), value: item._count._all })),
    );
    return {
      total,
      status: buckets(statuses, 'status'),
      severity: buckets(severities, 'severity'),
      category: categoryBuckets,
      trend: trendRows.map((item) => ({ label: item.label, value: Number(item.value) })),
      division: division.buckets,
      department: department.buckets,
      area: area.buckets,
      areaCritical: areaCritical.buckets,
      ...(previousTotal !== undefined ? { previousTotal } : {}),
      suppression: {
        enabled: !full,
        threshold: DASHBOARD_SUPPRESSION_THRESHOLD,
        division: {
          suppressedBuckets: division.suppressedBuckets,
          suppressedValue: division.suppressedValue,
        },
        department: {
          suppressedBuckets: department.suppressedBuckets,
          suppressedValue: department.suppressedValue,
        },
      },
      filters: {
        area: filter.area ?? null,
        category: filter.category ?? null,
        severity: filter.severity ?? null,
        status: filter.status ?? null,
        from: filter.from ?? null,
        to: filter.to ?? null,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  private async checkIdempotency<T>(
    actor: AuthActor,
    scope: string,
    key: string,
    requestHash: string,
  ): Promise<{ replayed: boolean; response?: T }> {
    if (!key || key.length > 100)
      throw badRequest('IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key is required');
    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: { accountId_scope_key: { accountId: actor.accountId, scope, key } },
    });
    if (!existing) return { replayed: false };
    if (existing.requestHash !== requestHash)
      throw conflict('IDEMPOTENCY_CONFLICT', 'Idempotency key was reused with a different request');
    return { replayed: true, response: existing.response as T };
  }
  private async idempotentMutation<T>(
    actor: AuthActor,
    scope: string,
    key: string,
    requestHash: string,
    statusCode: number,
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const prior = await this.checkIdempotency<T>(actor, scope, key, requestHash);
    if (prior.replayed) return prior.response as T;
    return this.prisma.$transaction(async (tx) => {
      const lockKey = `${actor.accountId}:${scope}:${key}`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text`;
      const existing = await tx.idempotencyRecord.findUnique({
        where: { accountId_scope_key: { accountId: actor.accountId, scope, key } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw conflict(
            'IDEMPOTENCY_CONFLICT',
            'Idempotency key was reused with a different request',
          );
        return existing.response as T;
      }
      const result = await run(tx);
      try {
        await tx.idempotencyRecord.create({
          data: {
            accountId: actor.accountId,
            scope,
            key,
            requestHash,
            statusCode,
            response: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue,
            expiresAt: new Date(Date.now() + 86_400_000),
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const winner = await tx.idempotencyRecord.findUnique({
            where: { accountId_scope_key: { accountId: actor.accountId, scope, key } },
          });
          if (winner && winner.requestHash === requestHash) return winner.response as T;
          throw conflict(
            'IDEMPOTENCY_CONFLICT',
            'Idempotency key was reused with a different request',
          );
        }
        throw error;
      }
      return result;
    });
  }
  private async transitionStatus(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    id: string,
    status: VoiceStatus,
    type: VoiceEventType,
    payload: object,
  ) {
    const voice = await tx.voice.update({
      where: { id },
      data: { status, version: { increment: 1 } },
    });
    await tx.voiceEvent.create({
      data: {
        voiceId: id,
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        type,
        payload,
      },
    });
    await this.notify(
      tx,
      voice.reporterId,
      id,
      NotificationType.STATUS_CHANGED,
      status === VoiceStatus.RESPONDED ? 'Voice Anda telah direspons' : 'Voice Anda mulai diproses',
      status === VoiceStatus.RESPONDED
        ? 'Buka percakapan untuk melihat keterangan penanganan.'
        : 'Buka percakapan untuk melihat keterangan penanganan.',
    );
    return {
      id: voice.id,
      displayId: voice.displayId,
      status: voice.status,
      version: voice.version,
      currentHandlerId: voice.currentHandlerId,
      handlerType: voice.handlerType,
    };
  }
  private async createMessageWithin(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    id: string,
    text: string,
    attachmentIds: string[],
    notifyRecipient = true,
    kind: MessageKind = MessageKind.USER,
  ) {
    const conversation = await tx.conversation.upsert({
      where: { voiceId: id },
      create: { voiceId: id },
      update: {},
    });
    const message = await tx.message.create({
      data: {
        conversationId: conversation.id,
        senderId: actor.accountId,
        ...this.policy.senderSnapshot(actor),
        senderNameSnapshot: (
          await tx.userAccount.findUniqueOrThrow({
            where: { id: actor.accountId },
            select: { displayName: true },
          })
        ).displayName,
        text,
        kind,
      },
    });
    if (attachmentIds.length)
      await tx.attachment.updateMany({
        where: { id: { in: attachmentIds } },
        data: { voiceId: null, messageId: message.id },
      });
    await tx.voiceEvent.create({
      data: {
        voiceId: id,
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        type: VoiceEventType.MESSAGE_SENT,
        payload: { messageId: message.id },
      },
    });
    const voice = await tx.voice.findUnique({
      where: { id },
      select: {
        reporterId: true,
        currentHandlerId: true,
        routeOwnerId: true,
        tierLevel: true,
        tierHolderIds: true,
        tierParticipantIds: true,
      },
    });
    if (voice && notifyRecipient) {
      // Below the Manager tier the Manager is not yet part of the chat.
      const owners = voice.tierLevel
        ? [...voice.tierParticipantIds, ...voice.tierHolderIds]
        : [voice.routeOwnerId];
      for (const recipientId of new Set(
        [voice.reporterId, ...owners, voice.currentHandlerId].filter(
          (value): value is string => Boolean(value) && value !== actor.accountId,
        ),
      )) {
        await this.notify(tx, recipientId, id, NotificationType.MESSAGE, 'Pesan Voice baru');
      }
    }
    return message;
  }

  private async ownedDraft(actor: AuthActor, id: string) {
    const draft = await this.prisma.voiceDraft.findFirst({
      where: { id, reporterId: actor.accountId, expiresAt: { gt: new Date() } },
      include: { classification: true, locationReview: true, attachments: true },
    });
    if (!draft) throw forbiddenAsNotFound();
    return draft;
  }
  private async hashes(data: {
    visibility: VoiceVisibility;
    area: string;
    locationDetail: string;
    title: string;
    detail: string;
  }) {
    const effective = this.aiRuntimeConfig
      ? await this.aiRuntimeConfig.effective()
      : environmentAiConfig();
    const model = effective.model || 'manual-fallback';
    return {
      classificationContentHash: canonicalHash({
        visibility: data.visibility,
        area: data.visibility === VoiceVisibility.GENERAL ? data.area : undefined,
        // General classification reads the location, so a new location
        // needs a new classification.
        locationDetail:
          data.visibility === VoiceVisibility.GENERAL
            ? data.locationDetail.trim().replace(/\s+/g, ' ')
            : undefined,
        title: data.title.trim(),
        detail: data.detail.trim(),
        model,
        promptVersion: CLASSIFICATION_PROMPT_VERSION,
      }),
      locationContentHash: canonicalHash({
        area: data.area.trim(),
        location: data.locationDetail.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US'),
        model,
        promptVersion: LOCATION_PROMPT_VERSION,
      }),
    };
  }
  private async refreshAiHashes<T extends Awaited<ReturnType<VoicesService['ownedDraft']>>>(
    draft: T,
  ): Promise<T> {
    const hashes = await this.hashes(draft);
    const classificationChanged =
      hashes.classificationContentHash !== draft.classificationContentHash;
    const locationChanged = hashes.locationContentHash !== draft.locationContentHash;
    if (!classificationChanged && !locationChanged) return draft;
    return this.prisma.$transaction(async (tx) => {
      if (classificationChanged)
        await tx.aIClassification.deleteMany({ where: { draftId: draft.id } });
      if (locationChanged)
        await tx.locationReviewSnapshot.deleteMany({ where: { draftId: draft.id } });
      return tx.voiceDraft.update({
        where: { id: draft.id },
        data: {
          ...hashes,
          version: { increment: 1 },
          ...(locationChanged ? { shopConfirmation: null, confirmedShopLocationId: null } : {}),
        },
        include: { classification: true, locationReview: true, attachments: true },
      });
    }) as Promise<T>;
  }
  private async currentOrganization(actor: AuthActor) {
    if (!actor.employeeId) throw forbiddenAsNotFound();
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { employeeId: actor.employeeId, snapshot: { status: 'ACTIVE' } },
    });
    if (!membership)
      throw conflict(
        'ORGANIZATION_MEMBERSHIP_MISSING',
        'Active organization membership is required',
      );
    return membership;
  }
  private currentMembershipForAccount(accountId: string) {
    return this.prisma.organizationMembership.findFirst({
      where: { employee: { account: { id: accountId } }, snapshot: { status: 'ACTIVE' } },
    });
  }
  private async routeReadiness(draft: ShopDraft) {
    if (draft.visibility === VoiceVisibility.PRIVATE)
      return {
        ready:
          (await this.prisma.unionAccountTerm.count({
            where: {
              slot: UnionSlot.HEAD,
              effectiveTo: null,
              account: { status: AccountStatus.ACTIVE },
            },
          })) === 1,
        targetLabel: 'Komite',
      };
    if (!draft.organizationUnitId || !draft.classification)
      return {
        ready: false,
        reason: 'CLASSIFICATION_REQUIRED',
        remediationCode: 'MANUAL_CLASSIFICATION_REQUIRED',
      };
    try {
      const route = await this.resolveRoute(draft, draft.classification.categoryKey);
      return { ready: true, targetLabel: routeTargetLabels[route.kind as RouteKind] };
    } catch (error) {
      const code = error instanceof AppError ? error.code : 'GENERAL_ROUTE_UNAVAILABLE';
      return {
        ready: false,
        reason: code,
        remediationCode: remediationCodes[code as keyof typeof remediationCodes] ?? code,
      };
    }
  }
  private async routeTargetLabel(draft: ShopDraft) {
    if (draft.visibility === VoiceVisibility.PRIVATE) return 'Komite';
    if (!draft.organizationUnitId || !draft.classification) return null;
    try {
      const route = await this.resolveRoute(draft, draft.classification.categoryKey);
      return routeTargetLabels[route.kind as RouteKind];
    } catch {
      return null;
    }
  }
  private async resolveRoute(
    draft: ShopDraft,
    category: string | null,
  ): Promise<{ id: string | null; ownerAccountId: string; kind?: RouteKind }> {
    if (draft.visibility === VoiceVisibility.PRIVATE) {
      const heads = await this.prisma.unionAccountTerm.findMany({
        where: {
          slot: UnionSlot.HEAD,
          effectiveTo: null,
          account: { status: AccountStatus.ACTIVE },
        },
      });
      if (heads.length !== 1)
        throw conflict(
          'UNION_HEAD_UNAVAILABLE',
          'Private Voice requires exactly one active Union Head',
        );
      return { id: null, ownerAccountId: heads[0]!.accountId };
    }
    if (!draft.organizationUnitId)
      throw conflict('GENERAL_ROUTE_UNAVAILABLE', 'No organization route is available');
    const unit = await this.prisma.organizationUnit.findUniqueOrThrow({
      where: { id: draft.organizationUnitId },
    });
    if (unit.department.trim() === '14')
      throw conflict('GENERAL_ROUTE_FORBIDDEN', 'Department 14 cannot submit General Voice');
    if (!category)
      throw conflict('GENERAL_ROUTE_UNAVAILABLE', 'General Voice category is required');
    const categoryConfig = await this.categoryCatalog.byKey(category);
    if (!categoryConfig.route)
      throw conflict('GENERAL_ROUTE_UNAVAILABLE', 'Kategori belum memiliki konfigurasi route');
    let targetUnitId: string | null = draft.organizationUnitId;
    if (categoryConfig.route.mode === GeneralVoiceCategoryRouteMode.FIXED_DEPARTMENT)
      targetUnitId = categoryConfig.route.organizationUnitId;
    else if (
      categoryConfig.route.mode === GeneralVoiceCategoryRouteMode.LOCATION_OWNER_DEPARTMENT
    ) {
      // The incident shop owns the Voice; outside a shop the reporter's
      // department remains the owner, as with the reporter-department mode.
      const { shops, resolution } = await this.shopContext(draft);
      if (resolution.status === 'NEEDS_CONFIRMATION')
        throw conflict(
          'SHOP_CONFIRMATION_REQUIRED',
          'Konfirmasi lokasi shop sebelum mengirim Voice',
        );
      if (resolution.status === 'RESOLVED')
        targetUnitId = shops.find(
          (shop) => shop.id === resolution.shopLocationId,
        )!.organizationUnitId;
    }
    if (!targetUnitId)
      throw conflict('GENERAL_ROUTE_UNAVAILABLE', 'Department tujuan kategori belum dikonfigurasi');
    const route = await this.prisma.routeMapping.findFirst({
      where: {
        organizationUnitId: targetUnitId,
        kind: { in: [RouteKind.DEPARTMENT_HEAD, RouteKind.DEFAULT_DEPARTMENT] },
        effectiveTo: null,
        owner: { status: AccountStatus.ACTIVE },
      },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!route)
      throw conflict(
        'GENERAL_ROUTE_UNAVAILABLE',
        'No valid General Voice route is available; draft was preserved',
      );
    return route;
  }
  /** Active shops of the draft area and the incident-shop resolution for its text. */
  private async shopContext(draft: ShopDraft) {
    const shops = await this.shopCatalog.activeForArea(draft.area);
    const config = this.aiRuntimeConfig
      ? await this.aiRuntimeConfig.effective()
      : environmentAiConfig();
    // Only a review of the current location text may contribute a suggestion.
    const review =
      draft.locationReview?.contentHash === draft.locationContentHash ? draft.locationReview : null;
    const resolution: ShopResolution = resolveShop({
      shops,
      locationDetail: draft.locationDetail,
      reporterOrganizationUnitId: draft.organizationUnitId,
      confirmation:
        draft.shopConfirmation === ShopConfirmation.NOT_SHOP
          ? { kind: 'NOT_SHOP' }
          : draft.shopConfirmation === ShopConfirmation.SHOP && draft.confirmedShopLocationId
            ? { kind: 'SHOP', shopLocationId: draft.confirmedShopLocationId }
            : null,
      aiSuggestion: review?.shopLocationId
        ? { shopLocationId: review.shopLocationId, confidence: review.shopConfidence ?? 0 }
        : null,
      confidenceThreshold: config.confidenceThreshold,
    });
    return { shops, resolution };
  }

  /** Reporter-facing preview of the incident shop, only for General drafts. */
  private async shopResolutionView(draft: ShopDraft) {
    if (draft.visibility !== VoiceVisibility.GENERAL) return null;
    const { shops, resolution } = await this.shopContext(draft);
    let applies = false;
    if (draft.classification?.categoryKey) {
      try {
        const category = await this.categoryCatalog.byKey(draft.classification.categoryKey);
        applies = category.route?.mode === GeneralVoiceCategoryRouteMode.LOCATION_OWNER_DEPARTMENT;
      } catch {
        applies = false;
      }
    }
    const shape = (shop: (typeof shops)[number]) => ({ id: shop.id, department: shop.department });
    const shop =
      resolution.status === 'RESOLVED'
        ? (shops.find((item) => item.id === resolution.shopLocationId) ?? null)
        : null;
    return {
      applies,
      status: resolution.status,
      source: resolution.status === 'NEEDS_CONFIRMATION' ? null : resolution.source,
      shop: shop ? shape(shop) : null,
      candidates:
        resolution.status === 'NEEDS_CONFIRMATION'
          ? shops.filter((item) => resolution.candidateIds.includes(item.id)).map(shape)
          : [],
      areaShops: shops.map(shape),
    };
  }

  /** Voice fields that snapshot the incident shop at submit. */
  private async shopSnapshot(draft: ShopDraft) {
    const empty = {
      shopLocationId: null,
      shopOrganizationUnitId: null,
      shopDepartmentSnapshot: null,
      shopResolutionSource: null,
    };
    if (draft.visibility !== VoiceVisibility.GENERAL) return empty;
    const { shops, resolution } = await this.shopContext(draft);
    if (resolution.status === 'NEEDS_CONFIRMATION') return empty;
    if (resolution.status === 'NOT_SHOP')
      return { ...empty, shopResolutionSource: ShopResolutionSource[resolution.source] };
    const shop = shops.find((item) => item.id === resolution.shopLocationId)!;
    return {
      shopLocationId: shop.id,
      shopOrganizationUnitId: shop.organizationUnitId,
      shopDepartmentSnapshot: shop.department,
      shopResolutionSource: ShopResolutionSource[resolution.source],
    };
  }

  /** Destination department of a non-fixed category for an existing Voice. */
  private categoryOwnerUnit(
    mode: GeneralVoiceCategoryRouteMode,
    voice: { reporterOrganizationUnitId: string | null; shopOrganizationUnitId?: string | null },
  ) {
    return mode === GeneralVoiceCategoryRouteMode.LOCATION_OWNER_DEPARTMENT
      ? (voice.shopOrganizationUnitId ?? voice.reporterOrganizationUnitId)
      : voice.reporterOrganizationUnitId;
  }

  private async nextDisplayId(tx: Prisma.TransactionClient) {
    const period = new Date().toISOString().slice(0, 7).replace('-', '');
    const sequence = await tx.humanVoiceSequence.upsert({
      where: { period },
      create: { period, value: 1 },
      update: { value: { increment: 1 } },
    });
    return `CARE-${period}-${String(sequence.value).padStart(6, '0')}`;
  }
  private listSelect(includeHandler = false): Prisma.VoiceSelect {
    return {
      id: true,
      displayId: true,
      visibility: true,
      area: true,
      title: true,
      categoryKey: true,
      categoryNameSnapshot: true,
      currentCategoryKey: true,
      currentCategoryNameSnapshot: true,
      severity: true,
      status: true,
      updatedAt: true,
      legacySource: true,
      legacyId: true,
      // Review state of the latest closure cycle for status chips; at most one
      // cycle can be pending per voice, so the newest row is enough.
      closureCycles: {
        orderBy: { cycleNumber: 'desc' },
        take: 1,
        select: { reviewState: true, reviewDeadline: true, rating: { select: { score: true } } },
      },
      // Latest target only; it is overdue when it belongs to the live cycle.
      handlingCycleNumber: true,
      handlingTargets: {
        orderBy: { cycleNumber: 'desc' },
        take: 1,
        select: { cycleNumber: true, dueAt: true, kind: true },
      },
      // PIC display name for operational inbox cards; only joined for responder/
      // leadership/union lists, never for reporter-facing payloads.
      ...(includeHandler
        ? { currentHandler: { select: { displayName: true } }, tierDueAt: true }
        : {}),
    };
  }
  private toListItem<
    T extends {
      categoryKey: string | null;
      currentCategoryKey: string | null;
      categoryNameSnapshot?: string | null;
      currentCategoryNameSnapshot?: string | null;
      currentHandler?: { displayName: string } | null;
      closureCycles?: Array<{
        reviewState: ClosureReviewState;
        reviewDeadline: Date | null;
        rating?: { score: number } | null;
      }> | null;
      status?: VoiceStatus;
      handlingCycleNumber?: number;
      handlingTargets?: Array<{
        cycleNumber: number;
        dueAt: Date | null;
        kind: HandlingTargetKind;
      }>;
    },
  >(row: T) {
    const {
      currentHandler,
      categoryKey,
      currentCategoryKey,
      categoryNameSnapshot,
      currentCategoryNameSnapshot,
      closureCycles,
      handlingCycleNumber,
      handlingTargets,
      ...rest
    } = row;
    const target = handlingTargets?.[0];
    const targetOverdue = Boolean(
      row.status === VoiceStatus.IN_PROGRESS &&
      target &&
      target.cycleNumber === handlingCycleNumber &&
      target.dueAt &&
      target.dueAt < new Date(),
    );
    const specialHandling = Boolean(
      row.status === VoiceStatus.IN_PROGRESS &&
      target &&
      target.cycleNumber === handlingCycleNumber &&
      target.kind === HandlingTargetKind.SPECIAL,
    );
    const latestReview = closureCycles?.[0];
    const closureReviewState = this.effectiveReviewState(latestReview);
    return {
      ...rest,
      category: currentCategoryKey ?? categoryKey,
      categoryNameSnapshot: currentCategoryNameSnapshot ?? categoryNameSnapshot ?? null,
      currentHandlerName: currentHandler?.displayName ?? null,
      closureReviewState,
      closureReviewDeadline: latestReview?.reviewDeadline ?? null,
      ratingScore: latestReview?.rating?.score ?? null,
      targetOverdue,
      targetDueAt:
        row.status === VoiceStatus.IN_PROGRESS &&
        target &&
        target.cycleNumber === handlingCycleNumber
          ? (target.dueAt?.toISOString() ?? null)
          : null,
      specialHandling,
    };
  }
  /**
   * A Private reporter who hid their name is shown to everyone else, CARE
   * Admin included, only by their alias. The identity stays in the database.
   */
  private hidesReporter(
    actor: AuthActor,
    voice: {
      visibility: VoiceVisibility;
      showReporterIdentity: boolean | null;
      reporterId: string;
    },
  ) {
    return (
      voice.visibility === VoiceVisibility.PRIVATE &&
      !voice.showReporterIdentity &&
      voice.reporterId !== actor.accountId
    );
  }
  private async authorizedVoice(actor: AuthActor, id: string) {
    const scope = await this.policy.detailScope(actor);
    const voice = await this.prisma.voice.findFirst({
      where: { id, AND: [scope] },
      include: { conversation: { select: { id: true } }, handlingTargets: true },
    });
    if (!voice) throw forbiddenAsNotFound();
    return voice;
  }
  private async handoverSource(actor: AuthActor, id: string) {
    if (!actor.capabilities.includes('MANAGER')) throw forbiddenAsNotFound();
    const voice = await this.prisma.voice.findFirst({
      where: { id, routeOwnerId: actor.accountId, visibility: VoiceVisibility.GENERAL },
      include: {
        routeOwner: { select: { id: true, displayName: true } },
        routeMapping: { include: { organizationUnit: true } },
      },
    });
    if (!voice) throw forbiddenAsNotFound();
    if (!this.handoverAllowed(voice, actor.accountId))
      throw conflict('HANDOVER_INVALID_STATE', HANDOVER_INVALID_STATE_MESSAGE);
    return voice;
  }

  /**
   * Handover stays available until someone processes or is assigned the Voice.
   * A Manager whose window passed still holds it beside the Division, so the
   * handover stays theirs to make; below the Manager it is not theirs yet.
   */
  private handoverAllowed(
    voice: {
      status: VoiceStatus;
      currentHandlerId: string | null;
      tierLevel?: TierLevel | null;
      tierHolderIds?: string[];
    },
    actorId: string,
  ) {
    return (
      (voice.status === VoiceStatus.OPEN || voice.status === VoiceStatus.RESPONDED) &&
      voice.currentHandlerId === null &&
      (!voice.tierLevel ||
        voice.tierLevel === TierLevel.MANAGER ||
        (voice.tierLevel === TierLevel.DIVISION && (voice.tierHolderIds ?? []).includes(actorId)))
    );
  }

  private async buildHandoverOptions(db: PrismaService | Prisma.TransactionClient, voice: any) {
    const categories = await db.generalVoiceCategory.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { key: 'asc' },
      include: {
        revisions: { where: { effectiveTo: null }, take: 1 },
        routes: { where: { effectiveTo: null }, take: 2 },
      },
    });
    const options = await Promise.all(
      categories.map(async (category) => {
        const revision = category.revisions[0];
        const categoryRoute = category.routes[0];
        const fixedRoute = categoryRoute?.mode === GeneralVoiceCategoryRouteMode.FIXED_DEPARTMENT;
        const targetUnitId = !categoryRoute
          ? undefined
          : fixedRoute
            ? categoryRoute.organizationUnitId
            : this.categoryOwnerUnit(categoryRoute.mode, voice);
        const reporterRoute =
          !!categoryRoute && !fixedRoute && targetUnitId === voice.reporterOrganizationUnitId;
        const department = targetUnitId
          ? await db.organizationUnit.findUnique({ where: { id: targetUnitId } })
          : null;
        const mappings = targetUnitId
          ? await db.routeMapping.findMany({
              where: {
                organizationUnitId: targetUnitId,
                kind: { in: [RouteKind.DEPARTMENT_HEAD, RouteKind.DEFAULT_DEPARTMENT] },
                effectiveTo: null,
                owner: { status: AccountStatus.ACTIVE },
              },
              orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }],
              take: 2,
              include: { owner: { select: { id: true, displayName: true } } },
            })
          : [];
        if (mappings.length === 1 && mappings[0]!.ownerAccountId === voice.routeOwnerId)
          return null;
        const reason =
          category.routes.length > 1
            ? 'Kategori memiliki lebih dari satu konfigurasi route aktif.'
            : !categoryRoute
              ? 'Kategori belum memiliki konfigurasi route.'
              : !targetUnitId || !department
                ? 'Department tujuan belum tersedia.'
                : mappings.length === 0
                  ? 'PIC department tujuan belum tersedia.'
                  : mappings.length > 1
                    ? 'Terdapat lebih dari satu PIC aktif pada department tujuan.'
                    : !revision
                      ? 'Nama kategori belum tersedia.'
                      : null;
        const mapping = mappings.length === 1 ? mappings[0]! : null;
        return {
          category: {
            id: category.id,
            key: category.key,
            name: revision?.name ?? category.key,
          },
          routeMode: categoryRoute?.mode ?? null,
          department,
          pic: mapping
            ? {
                id: mapping.owner.id,
                displayName: mapping.owner.displayName,
                type:
                  mapping.kind === RouteKind.DEPARTMENT_HEAD ? 'DEPARTMENT_HEAD' : 'DEFAULT_PIC',
              }
            : null,
          isReporterDepartment: reporterRoute,
          available: reason === null,
          disabledReason: reason,
        };
      }),
    );
    return options.filter((option): option is NonNullable<typeof option> => option !== null);
  }

  private async resolveHandoverDestination(
    db: Prisma.TransactionClient,
    voice: { reporterOrganizationUnitId: string | null; shopOrganizationUnitId: string | null },
    categoryId: string,
  ) {
    const category = await db.generalVoiceCategory.findUnique({
      where: { id: categoryId },
      include: {
        revisions: { where: { effectiveTo: null }, take: 1 },
        routes: { where: { effectiveTo: null }, take: 2 },
      },
    });
    if (!category || category.status !== 'ACTIVE' || !category.revisions[0])
      throw conflict(
        'HANDOVER_CATEGORY_CONFIGURATION_CHANGED',
        'Kategori tujuan berubah atau tidak lagi aktif; muat ulang pilihan handover',
      );
    if (category.routes.length !== 1)
      throw conflict(
        'HANDOVER_CATEGORY_CONFIGURATION_CHANGED',
        'Konfigurasi route kategori berubah; muat ulang pilihan handover',
      );
    const categoryRoute = category.routes[0];
    if (!categoryRoute)
      throw conflict('HANDOVER_DESTINATION_UNAVAILABLE', 'Kategori tujuan belum memiliki route');
    const fixedRoute = categoryRoute.mode === GeneralVoiceCategoryRouteMode.FIXED_DEPARTMENT;
    const targetUnitId = fixedRoute
      ? categoryRoute.organizationUnitId
      : this.categoryOwnerUnit(categoryRoute.mode, voice);
    const isReporterDepartment = !fixedRoute && targetUnitId === voice.reporterOrganizationUnitId;
    if (!targetUnitId)
      throw conflict(
        'HANDOVER_DESTINATION_UNAVAILABLE',
        'Department tujuan handover belum tersedia',
      );
    const department = await db.organizationUnit.findUnique({ where: { id: targetUnitId } });
    if (!department)
      throw conflict(
        'HANDOVER_DESTINATION_UNAVAILABLE',
        'Department tujuan handover tidak ditemukan',
      );
    const mappings = await db.routeMapping.findMany({
      where: {
        organizationUnitId: targetUnitId,
        kind: { in: [RouteKind.DEPARTMENT_HEAD, RouteKind.DEFAULT_DEPARTMENT] },
        effectiveTo: null,
        owner: { status: AccountStatus.ACTIVE },
      },
      orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }],
      take: 2,
      include: { owner: { select: { id: true, displayName: true } } },
    });
    if (mappings.length !== 1)
      throw conflict(
        'HANDOVER_DESTINATION_UNAVAILABLE',
        mappings.length
          ? 'Department tujuan memiliki lebih dari satu PIC aktif'
          : 'PIC department tujuan belum tersedia',
      );
    const mapping = mappings[0]!;
    return {
      category: {
        id: category.id,
        key: category.key,
        name: category.revisions[0]!.name,
        tiered: category.tiered,
      },
      department,
      pic: mapping.owner,
      picType: mapping.kind === RouteKind.DEPARTMENT_HEAD ? 'DEPARTMENT_HEAD' : 'DEFAULT_PIC',
      routeMappingId: mapping.id,
      routeMode: categoryRoute.mode,
      isReporterDepartment,
    };
  }

  private handoverShape(actor: AuthActor, record: any) {
    const participant =
      actor.capabilities.includes('CARE_ADMIN') ||
      record.fromPicId === actor.accountId ||
      record.toPicId === actor.accountId;
    return {
      id: record.id,
      sequence: record.sequence,
      from: {
        category: {
          id: record.fromCategoryId,
          key: record.fromCategoryKey,
          name: record.fromCategoryNameSnapshot,
        },
        department: {
          id: record.fromOrganizationUnitId,
          directorate: record.fromDirectorateSnapshot,
          division: record.fromDivisionSnapshot,
          department: record.fromDepartmentSnapshot,
        },
        pic: record.fromPic,
      },
      to: {
        category: {
          id: record.toCategoryId,
          key: record.toCategoryKey,
          name: record.toCategoryNameSnapshot,
        },
        department: {
          id: record.toOrganizationUnitId,
          directorate: record.toDirectorateSnapshot,
          division: record.toDivisionSnapshot,
          department: record.toDepartmentSnapshot,
        },
        pic: record.toPic,
      },
      routeMode: record.routeMode,
      isReporterDepartment: record.isReporterDepartment,
      createdAt: record.createdAt,
      ...(participant ? { detail: record.detail } : {}),
    };
  }
  private async actionVoice(actor: AuthActor, id: string) {
    if (actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN'))
      throw forbiddenAsNotFound();
    const voice = await this.authorizedVoice(actor, id);
    if (!this.mayAct(actor, voice)) throw forbiddenAsNotFound();
    return voice;
  }
  private mayAct(
    actor: AuthActor,
    voice: {
      visibility: VoiceVisibility;
      routeOwnerId: string;
      currentHandlerId: string | null;
      reporterId: string;
      tierHolderIds?: string[];
      tierParticipantIds?: string[];
      closureApproverIds?: string[];
    },
  ) {
    // A substitute acts with the rights of the away leader.
    const ids = [actor.accountId, ...(actor.actingFor ?? [])];
    const isMe = (id: string | null) => !!id && ids.includes(id);
    const allowed =
      (voice.visibility === VoiceVisibility.GENERAL &&
        (isMe(voice.routeOwnerId) ||
          isMe(voice.currentHandlerId) ||
          (voice.tierHolderIds ?? []).some(isMe) ||
          (voice.tierParticipantIds ?? []).some(isMe) ||
          (voice.closureApproverIds ?? []).some(isMe))) ||
      (voice.visibility === VoiceVisibility.PRIVATE &&
        (actor.capabilities.includes('UNION_HEAD') || isMe(voice.currentHandlerId))) ||
      actor.accountStatus === AccountStatus.LEGACY_HANDLER;
    return allowed && voice.reporterId !== actor.accountId;
  }
  private async lockedActionVoice(
    tx: Prisma.TransactionClient,
    actor: AuthActor,
    id: string,
    expectedVersion: number,
  ) {
    if (actor.capabilities.some((c) => c === 'CARE_ADMIN' || c === 'DIVISION_ADMIN'))
      throw forbiddenAsNotFound();
    await tx.$queryRaw`SELECT "id"::text FROM "Voice" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const voice = await tx.voice.findUnique({
      where: { id },
      include: { conversation: { select: { id: true } }, handlingTargets: true },
    });
    if (!voice) throw forbiddenAsNotFound();
    if (voice.version !== expectedVersion)
      throw conflict('VERSION_CONFLICT', 'Voice version changed');
    if (!this.mayAct(actor, voice)) throw forbiddenAsNotFound();
    return voice;
  }
  private actionSet(
    actor: AuthActor,
    voice: {
      reporterId: string;
      routeOwnerId: string;
      currentHandlerId: string | null;
      visibility: VoiceVisibility;
      status: VoiceStatus;
      handlerType: HandlerType;
      closureCycles?: Array<{
        reopenedAt: Date | null;
        rating?: { score: number } | null;
      }>;
      handlingCycleNumber?: number;
      handlingTargets?: Array<{ cycleNumber: number; kind?: HandlingTargetKind }>;
      conversation?: { id: string } | null;
      currentHandler?: { status?: AccountStatus } | null;
      tierLevel?: TierLevel | null;
      tierHolderIds?: string[];
      tierPath?: TierLevel[];
      tierLowerHolderIds?: string[];
      tierHolderResponded?: boolean;
      sectionHasGroupLeader?: boolean;
      tierParticipantIds?: string[];
      legacySource?: string | null;
      severity?: Severity;
      closureReportedById?: string | null;
      closureApproverIds?: string[];
    },
  ) {
    return computeAvailableActions(
      {
        accountId: actor.accountId,
        capabilities: actor.capabilities,
        actingFor: actor.actingFor ?? [],
      } satisfies ActionActor,
      {
        ...voice,
        handlerInactive:
          voice.currentHandler?.status !== undefined &&
          voice.currentHandler.status !== AccountStatus.ACTIVE,
        migrated: Boolean(voice.legacySource),
        hasConversation: Boolean(voice.conversation),
        hasHandlingTarget: voice.handlingTargets?.some(
          (target) => target.cycleNumber === voice.handlingCycleNumber,
        ),
        specialHandling: voice.handlingTargets?.some(
          (target) =>
            target.cycleNumber === voice.handlingCycleNumber &&
            target.kind === HandlingTargetKind.SPECIAL,
        ),
      },
    );
  }
  private conversationState(
    actor: AuthActor,
    voice: {
      reporterId: string;
      routeOwnerId: string;
      currentHandlerId: string | null;
      visibility: VoiceVisibility;
      status: VoiceStatus;
      handlerType: HandlerType;
      handlingCycleNumber?: number;
      handlingTargets?: Array<{ cycleNumber: number }>;
      conversation?: { id: string } | null;
      closureCycles?: Array<{ reopenedAt: Date | null; rating?: { score: number } | null }>;
    },
  ): 'UNAVAILABLE' | 'ACTIVE' | 'READ_ONLY' {
    if (voice.status === VoiceStatus.OPEN || !voice.conversation) return 'UNAVAILABLE';
    const actions = this.actionSet(actor, voice);
    return actions.includes('MESSAGE') ? 'ACTIVE' : 'READ_ONLY';
  }
  private conversationParticipants(actor: AuthActor, voice: any) {
    return this.conversationMembers(actor, voice).map(maskedMember);
  }
  /** Chat members with their real account id beside the masked display identity. */
  private conversationMembers(
    actor: AuthActor,
    voice: any,
  ): { accountId: string; id: string; displayName: string; role: string }[] {
    const privateVoice = voice.visibility === VoiceVisibility.PRIVATE;
    const hiddenReporter = this.hidesReporter(actor, voice);
    const participants = [
      {
        accountId: voice.reporterId,
        displayName: hiddenReporter ? voice.anonymousAlias : voice.reporterNameSnapshot,
        role: 'REPORTER',
      },
      ...(voice.tierLevel && voice.tierHolders
        ? voice.tierHolders.map((holder: { id: string; displayName: string; role: string }) => ({
            accountId: holder.id,
            displayName: holder.displayName,
            role: holder.role,
          }))
        : [
            {
              accountId: voice.routeOwnerId,
              displayName: privateVoice ? 'Komite' : voice.routeOwner.displayName,
              role: 'DEPARTMENT_HEAD',
            },
          ]),
      ...(voice.currentHandler
        ? [
            {
              accountId: voice.currentHandler.id,
              displayName: privateVoice ? 'Komite' : voice.currentHandler.displayName,
              role: 'SECTION_HEAD',
            },
          ]
        : []),
    ];
    return participants
      .filter(
        (item, index) =>
          participants.findIndex((other) => other.accountId === item.accountId) === index,
      )
      .map((item) => ({
        accountId: item.accountId,
        id: hiddenReporter && item.role === 'REPORTER' ? 'anonymous-reporter' : item.accountId,
        displayName: item.displayName,
        role: privateVoice && item.role !== 'REPORTER' ? 'COMMITTEE' : item.role,
      }));
  }
  private serialize(actor: AuthActor, voice: any) {
    const base = {
      id: voice.id,
      displayId: voice.displayId,
      visibility: voice.visibility,
      area: voice.area,
      locationDetail: voice.locationDetail,
      shopLocation:
        voice.visibility === VoiceVisibility.GENERAL && voice.shopDepartmentSnapshot
          ? { department: voice.shopDepartmentSnapshot, source: voice.shopResolutionSource }
          : null,
      title: voice.title,
      detail: voice.detail,
      category: voice.currentCategoryKey ?? voice.categoryKey,
      categoryNameSnapshot: voice.currentCategoryNameSnapshot ?? voice.categoryNameSnapshot,
      classificationCategory: voice.categoryKey
        ? { key: voice.categoryKey, name: voice.categoryNameSnapshot }
        : null,
      severity: voice.severity,
      status: voice.status,
      version: voice.version,
      submittedAt: voice.submittedAt,
      updatedAt: voice.updatedAt,
      // Platform a migrated Voice came from; null for Voices sent in CARE.
      legacySource: voice.legacySource ?? null,
      classificationSource: voice.classification?.source ?? null,
      routeOwner:
        voice.visibility === VoiceVisibility.PRIVATE
          ? { ...voice.routeOwner, displayName: 'Komite' }
          : voice.routeOwner,
      currentHandler: voice.currentHandler
        ? {
            id: voice.currentHandler.id,
            displayName:
              voice.visibility === VoiceVisibility.PRIVATE
                ? 'Komite'
                : voice.currentHandler.displayName,
          }
        : null,
      attachments: voice.attachments,
      locationReview: voice.locationReview,
      closureCycles: (voice.closureCycles ?? []).map((cycle: any) => {
        const reviewState = this.effectiveReviewState(cycle);
        const expiredPending =
          reviewState === ClosureReviewState.ACCEPTED &&
          cycle.reviewState === ClosureReviewState.PENDING;
        return {
          id: cycle.id,
          cycleNumber: cycle.cycleNumber,
          note: cycle.note,
          closedAt: cycle.closedAt,
          reopenedAt: cycle.reopenedAt,
          reviewState,
          reviewDeadline: cycle.reviewDeadline,
          reviewResolvedAt: expiredPending ? cycle.reviewDeadline : cycle.reviewResolvedAt,
          actor: cycle.actor,
          evidence: cycle.evidence,
          rating: cycle.rating
            ? {
                score: cycle.rating.score,
                feedback: cycle.rating.feedback,
                reopen: cycle.rating.reopen,
                createdAt: cycle.rating.createdAt,
              }
            : null,
        };
      }),
      tierLevel: voice.tierLevel ?? null,
      outsideReporter: voice.outsideReporter ?? false,
      availableActions: this.actionSet(actor, voice),
      conversationState: this.conversationState(actor, voice),
      participants: this.conversationParticipants(actor, voice),
      handlingCycleNumber: voice.handlingCycleNumber,
      handlingTargets: (voice.handlingTargets ?? []).map((target: any) => {
        const closed = voice.closureCycles?.find(
          (cycle: any) => cycle.cycleNumber === target.cycleNumber,
        );
        // The PIC's finish time: when they reported done, even before approval.
        const finishedAt = closed
          ? (closed.completedAt ?? closed.closedAt)
          : target.cycleNumber === voice.handlingCycleNumber
            ? (voice.closureReportedAt ?? null)
            : null;
        return {
          id: target.id,
          cycleNumber: target.cycleNumber,
          kind: target.kind,
          days: target.days,
          setAt: target.setAt,
          dueAt: target.dueAt,
          specialReason: target.specialReason ?? null,
          specialSetAt: target.specialSetAt ?? null,
          state:
            target.kind === HandlingTargetKind.SPECIAL
              ? 'SPECIAL'
              : handlingTargetState(target.dueAt, finishedAt),
        };
      }),
    };
    const contactConsent = {
      privateContactConsent: voice.privateContactConsent,
      privateContactConsentRecordedAt: voice.privateContactConsentRecordedAt,
      privateContactConsentVersion: voice.privateContactConsentVersion,
    };
    if (voice.reporterId === actor.accountId)
      return { ...base, ...contactConsent, audience: 'REPORTER_SELF', reporter: { self: true } };
    if (voice.visibility === VoiceVisibility.GENERAL)
      return {
        ...base,
        audience: actor.capabilities.some((capability: string) =>
          [
            'DIRECTOR',
            'DIVISION_LEADERSHIP',
            'UNION_HEAD',
            'UNION_OFFICER',
            'CARE_ADMIN',
            'DIVISION_ADMIN',
          ].includes(capability),
        )
          ? 'LEADERSHIP_GENERAL_READ_ONLY'
          : 'GENERAL_RESPONDER',
        reporter: {
          noReg: voice.reporterNoRegSnapshot,
          name: voice.reporterNameSnapshot,
          directorate: voice.reporterDirectorateSnapshot,
          division: voice.reporterDivisionSnapshot,
          department: voice.reporterDepartmentSnapshot,
          section: voice.reporterSectionSnapshot,
          position: voice.reporterPositionSnapshot,
          line: voice.reporterLineSnapshot,
        },
      };
    // CARE Admin follows the reporter's choice: a hidden name stays hidden.
    if (actor.capabilities.includes('CARE_ADMIN') && !voice.showReporterIdentity)
      return {
        ...base,
        ...contactConsent,
        audience: 'ADMIN_PRIVATE_ANONYMOUS_READ_ONLY',
        anonymousReporter: { alias: voice.anonymousAlias },
      };
    if (actor.capabilities.includes('CARE_ADMIN'))
      return {
        ...base,
        ...contactConsent,
        audience: 'ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY',
        reporter: {
          noReg: voice.reporterNoRegSnapshot,
          name: voice.reporterNameSnapshot,
          directorate: voice.reporterDirectorateSnapshot,
          division: voice.reporterDivisionSnapshot,
          department: voice.reporterDepartmentSnapshot,
          section: voice.reporterSectionSnapshot,
          position: voice.reporterPositionSnapshot,
          line: voice.reporterLineSnapshot,
        },
      };
    if (voice.showReporterIdentity)
      return {
        ...base,
        audience: 'UNION_IDENTIFIED',
        reporter: {
          noReg: voice.reporterNoRegSnapshot,
          name: voice.reporterNameSnapshot,
          division: voice.reporterDivisionSnapshot,
          department: voice.reporterDepartmentSnapshot,
        },
      };
    return {
      ...base,
      audience: 'UNION_ANONYMOUS',
      anonymousReporter: { alias: voice.anonymousAlias },
    };
  }
  private assertStatusFilter(status?: VoiceStatus, group?: 'ACTIVE' | 'CLOSED' | 'ALL') {
    if (status && group)
      throw badRequest('STATUS_FILTER_CONFLICT', 'status and statusGroup cannot be combined');
    if (group && !['ACTIVE', 'CLOSED', 'ALL'].includes(group))
      throw badRequest('STATUS_FILTER_INVALID', 'statusGroup must be ACTIVE, CLOSED, or ALL');
  }
  /**
   * CARE Admin, the Director and the Deputy/Division Heads read Private Voices
   * they do not handle; each read is audited.
   */
  private auditsPrivateReads(actor: AuthActor) {
    return actor.capabilities.some((capability) =>
      ['CARE_ADMIN', 'DIRECTOR', 'DIVISION_LEADERSHIP'].includes(capability),
    );
  }
  private async auditPrivateRead(actor: AuthActor, voiceId: string, action: string) {
    await this.prisma.auditEvent.create({
      data: {
        actorId: actor.accountId,
        ...this.policy.actorSnapshot(actor),
        action,
        result: 'SUCCESS',
        resourceType: 'VOICE',
        resourceId: voiceId,
        summary: { private: true, content: 'redacted' },
        correlationId: `private-read:${voiceId}`,
        releaseSha: loadConfig().RELEASE_SHA,
      },
    });
  }
  private async notify(
    tx: Prisma.TransactionClient,
    recipientId: string,
    voiceId: string,
    type: NotificationType,
    title: string,
    body = 'Ada pembaruan Voice di CARE',
  ) {
    const substitute = (await activeSubstitutes(tx, [recipientId])).get(recipientId);
    for (const target of substitute ? [recipientId, substitute] : [recipientId]) {
      const notification = await tx.notification.create({
        data: {
          recipientId: target,
          voiceId,
          type,
          title,
          body,
          deepLink: `/voices/${voiceId}`,
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'PUSH_NOTIFICATION',
          dedupeKey: `${type}:${voiceId}:${target}:${notification.id}`,
          payload: { notificationId: notification.id },
        },
      });
    }
  }

  /**
   * Treat an expired pending cycle as accepted on every read path, even when
   * the background worker has not persisted the transition yet. The worker is
   * responsible for the durable event and notifications; reopen eligibility
   * must never depend on its scheduling latency.
   */
  private effectiveReviewState(
    cycle: { reviewState: ClosureReviewState; reviewDeadline: Date | null } | null | undefined,
  ): ClosureReviewState | null {
    if (!cycle) return null;
    if (
      cycle.reviewState === ClosureReviewState.PENDING &&
      cycle.reviewDeadline !== null &&
      cycle.reviewDeadline.getTime() < Date.now()
    )
      return ClosureReviewState.ACCEPTED;
    return cycle.reviewState;
  }
  private async cleanupLegacy(tx: Prisma.TransactionClient, voiceId: string) {
    await tx.legacyVoiceAccess.updateMany({
      where: { voiceId, effectiveTo: null },
      data: { effectiveTo: new Date() },
    });
    const accounts = await tx.userAccount.findMany({
      where: { status: AccountStatus.LEGACY_HANDLER },
      select: { id: true },
    });
    for (const account of accounts)
      if (
        !(await tx.legacyVoiceAccess.count({ where: { accountId: account.id, effectiveTo: null } }))
      )
        await tx.userAccount.update({
          where: { id: account.id },
          data: { status: AccountStatus.INACTIVE },
        });
  }
}
