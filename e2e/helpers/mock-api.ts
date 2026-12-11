import { dashboardFixture } from './dashboard-fixture';
import type { Page } from '@playwright/test';
import type { components } from '@care/contracts';

type Session = components['schemas']['SessionResponse'];
type Health = components['schemas']['Health'];
type Readiness = components['schemas']['Readiness'];
type Release = components['schemas']['Release'];
type AccountSummary = components['schemas']['AccountSummary'];
type AccountSummaryList = components['schemas']['AccountSummaryList'];
type OrganizationImportPreview = components['schemas']['OrganizationImportPreview'];
type OrganizationImportList = components['schemas']['OrganizationImportList'];
type OrganizationChangeList = components['schemas']['OrganizationChangeList'];
type OrganizationSnapshot = components['schemas']['OrganizationSnapshot'];
type RemediationIssueList = components['schemas']['RemediationIssueList'];
type RemediationResolutionList = components['schemas']['RemediationResolutionList'];
type SectionHeadCandidateList = components['schemas']['SectionHeadCandidateList'];
type UnionAccountList = components['schemas']['UnionAccountList'];
type AuditEventList = components['schemas']['AuditEventList'];
type AuditEvent = components['schemas']['AuditEvent'];
type VoiceListResponse = components['schemas']['VoiceListResponse'];
type VoiceListItem = components['schemas']['VoiceListItem'];
type VoiceDetail = components['schemas']['AdminPrivateVoiceDetail'];
type TimelinePage = components['schemas']['TimelinePage'];
type MessagePage = components['schemas']['MessagePage'];
type AdminOverview = components['schemas']['AdminOverview'];
type AiConfiguration = components['schemas']['AiConfigurationResponse'];
type GeneralVoiceCategoryAdmin = components['schemas']['GeneralVoiceCategoryAdmin'];

/** A safe, non-leaking error envelope for the mock. */
export function errorBody(code: string, message = 'Not found in mock') {
  return JSON.stringify({
    code,
    message,
    errors: [],
    correlationId: 'e2e-correlation',
  });
}

/** Build a workforce SessionResponse for the given capabilities. */
export function memberSession(
  overrides: Partial<{
    accountId: string;
    displayName: string;
    capabilities: string[];
    directorate: string;
    division: string;
    department: string;
    section: string;
    structuralPosition: string | null;
  }> = {},
): Session {
  const capabilities = overrides.capabilities ?? ['MEMBER'];
  return {
    account: {
      id: overrides.accountId ?? 'member-1',
      username: '000128',
      displayName: overrides.displayName ?? 'Budi Santoso',
      accountKind: 'WORKFORCE',
      status: 'ACTIVE',
    },
    workforceProfile: {
      structuralPosition: overrides.structuralPosition ?? null,
      organizationSnapshotId: null,
      organizationUnitId: null,
    },
    employee: {
      noReg: '000128',
      name: overrides.displayName ?? 'Budi Santoso',
      directorate: overrides.directorate ?? null,
      division: overrides.division ?? null,
      department: overrides.department ?? null,
      section: overrides.section ?? null,
      structuralPosition: overrides.structuralPosition ?? null,
    },
    unionProfile: null,
    capabilities,
    scopes: { overview: ['OWN'], detail: ['OWN'], action: ['REPORTER_OWN'] },
    sessionId: 'session-workforce',
    passwordChangeRequired: false,
    passwordUpdateSuggested: false,
  };
}

/** Build a CARE Admin SessionResponse. */
export function adminSession(
  overrides: Partial<{
    id: string;
    username: string;
    displayName: string;
    passwordChangeRequired: boolean;
    status: 'ACTIVE' | 'LEGACY_HANDLER' | 'INACTIVE';
  }> = {},
): Session {
  return {
    account: {
      id: overrides.id ?? 'admin-1',
      username: overrides.username ?? 'care-admin',
      displayName: overrides.displayName ?? 'CARE Admin',
      accountKind: 'CARE_ADMIN',
      status: overrides.status ?? 'ACTIVE',
    },
    workforceProfile: null,
    employee: null,
    unionProfile: null,
    capabilities: ['CARE_ADMIN'],
    scopes: {
      overview: ['ADMIN_OPERATIONAL'],
      detail: ['GENERAL_ALL', 'PRIVATE_ALL_READ_ONLY'],
      action: [],
    },
    sessionId: 'session-admin',
    passwordChangeRequired: overrides.passwordChangeRequired ?? false,
    passwordUpdateSuggested: false,
  };
}

/** Build a Union session (HEAD or OFFICER) exactly as the backend serializes it. */
export function unionSession(
  opts: {
    slot?: 'HEAD' | 'OFFICER_1' | 'OFFICER_2';
    username?: string;
    displayName?: string;
    accountId?: string;
  } = {},
): Session {
  const slot = opts.slot ?? 'HEAD';
  const isHead = slot === 'HEAD';
  return {
    account: {
      id: opts.accountId ?? (isHead ? 'union-head-1' : 'union-officer-1'),
      username: opts.username ?? (isHead ? 'union-head' : 'union-1'),
      displayName: opts.displayName ?? (isHead ? 'Union Head' : 'Union Officer 1'),
      accountKind: 'UNION',
      status: 'ACTIVE',
    },
    workforceProfile: null,
    employee: null,
    unionProfile: { slot },
    capabilities: isHead ? ['UNION_HEAD'] : ['UNION_OFFICER'],
    scopes: {
      overview: ['GENERAL_GLOBAL'],
      detail: ['GENERAL_ALL'],
      action: [isHead ? 'PRIVATE_ALL' : 'PRIVATE_ASSIGNED'],
    },
    sessionId: isHead ? 'session-union-head' : 'session-union-officer',
    passwordChangeRequired: false,
    passwordUpdateSuggested: false,
  };
}

export type MockVoice = {
  id: string;
  displayId: string;
  audience: string;
  visibility: 'GENERAL' | 'PRIVATE';
  status: string;
  area: string;
  title: string;
  detail: string;
  availableActions: string[];
  participants?: VoiceDetail['participants'];
  handlingCycleNumber?: number;
  handlingTargets?: VoiceDetail['handlingTargets'];
  conversationState?: 'UNAVAILABLE' | 'ACTIVE' | 'READ_ONLY';
  currentHandler?: { id: string; displayName: string };
  targetOverdue?: boolean;
  tierLevel?: 'GROUP_LEADER' | 'SECTION_HEAD' | 'MANAGER' | 'DIVISION' | null;
  outsideReporter?: boolean;
  tierStages?: VoiceDetail['tierStages'];
  unreadMessages?: number;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category?: string | null;
  attachments?: { id: string; mimeType: string; purpose?: string }[];
  closureCycles?: unknown[];
  updatedAt?: string;
  /** PIC display name on work-item/general list items. */
  currentHandlerName?: string | null;
  /** Per-Voice alias on Union private list items. */
  reporterAlias?: string | null;
  locationDetail?: string;
  /** Incident shop snapshot on General detail. */
  shopLocation?: { department: string; source: string | null } | null;
};

const voiceDetail = (voice: MockVoice): VoiceDetail => ({
  id: voice.id,
  displayId: voice.displayId,
  audience: 'ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY',
  visibility: voice.visibility,
  area: voice.area as VoiceDetail['area'],
  locationDetail: 'Lantai 3, dekat mesin produksi',
  title: voice.title,
  detail: voice.detail,
  category: 'SAFETY',
  severity: 'HIGH',
  status: voice.status as VoiceDetail['status'],
  version: 3,
  submittedAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-03T00:00:00.000Z',
  classificationSource: 'AI',
  classificationCategory: { key: 'SAFETY', name: 'Safety' },
  participants: voice.participants ?? [
    {
      id: 'reporter-1',
      displayName: voice.visibility === 'PRIVATE' ? 'Pelapor' : 'Budi Santoso',
      role: 'REPORTER',
    },
    {
      id: 'handler-1',
      displayName: voice.visibility === 'PRIVATE' ? 'Komite' : 'Manager PIC',
      role: voice.visibility === 'PRIVATE' ? 'COMMITTEE' : 'DEPARTMENT_HEAD',
    },
  ],
  handlingCycleNumber: voice.handlingCycleNumber ?? 1,
  handlingTargets: voice.handlingTargets ?? [],
  availableActions: voice.availableActions,
  conversationState:
    voice.conversationState ??
    (voice.status === 'OPEN'
      ? 'UNAVAILABLE'
      : voice.availableActions.includes('MESSAGE')
        ? 'ACTIVE'
        : 'READ_ONLY'),
  closureCycles: [],
  routeOwner: { id: 'handler-1', displayName: 'Manager PIC' },
  currentHandler: { id: 'handler-1', displayName: 'Manager PIC' },
  attachments: [],
  locationReview: {
    id: 'lr-1',
    completeness: 'COMPLETE',
    warning: null,
    questions: [],
    contentHash: 'a'.repeat(64),
  },
  reporter: {
    noReg: '000128',
    name: 'Budi Santoso',
    directorate: 'Manufacturing',
    division: 'Division A',
    department: 'Department A',
    section: 'Section A',
    position: 'Member',
  },
});

const baseVoiceItem = (voice: MockVoice): VoiceListItem => ({
  id: voice.id,
  displayId: voice.displayId,
  visibility: voice.visibility,
  area: voice.area as VoiceListItem['area'],
  title: voice.title,
  category: voice.category ?? (voice.visibility === 'PRIVATE' ? null : 'SAFETY'),
  severity: voice.severity ?? 'HIGH',
  status: voice.status as VoiceListItem['status'],
  updatedAt: voice.updatedAt ?? '2026-08-03T00:00:00.000Z',
  // Review state of the latest closure cycle for status chips and the home
  // "Menunggu penilaian" card; absent while the voice has no closure yet.
  ...(() => {
    const latest = (
      voice.closureCycles as
        Array<{ reviewState?: string; reviewDeadline?: string | null }> | undefined
    )?.at(-1);
    return latest
      ? {
          closureReviewState: latest.reviewState ?? null,
          closureReviewDeadline: latest.reviewDeadline ?? null,
        }
      : {};
  })(),
  ...(voice.currentHandlerName !== undefined
    ? { currentHandlerName: voice.currentHandlerName }
    : {}),
  ...(voice.reporterAlias !== undefined ? { reporterAlias: voice.reporterAlias } : {}),
  ...(voice.targetOverdue !== undefined ? { targetOverdue: voice.targetOverdue } : {}),
});

/**
 * A Private Voice detail shaped for a Union audience: consent SHOW carries the
 * immutable four-field reporter snapshot, consent HIDE carries only the
 * per-Voice alias. Never mixes identity fields across the two audiences.
 */
export function unionPrivateVoiceDetail(
  voice: MockVoice & { identified?: boolean; alias?: string },
): Record<string, unknown> {
  const base = {
    id: voice.id,
    displayId: voice.displayId,
    visibility: 'PRIVATE' as const,
    area: voice.area,
    locationDetail: 'Lantai 3, dekat mesin produksi',
    title: voice.title,
    detail: voice.detail,
    category: null,
    severity: voice.severity ?? ('HIGH' as const),
    status: voice.status,
    version: 3,
    submittedAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-03T00:00:00.000Z',
    classificationSource: 'AI' as const,
    participants: voice.participants ?? [
      {
        id: 'reporter-1',
        displayName: voice.visibility === 'PRIVATE' ? 'Pelapor' : 'Budi Santoso',
        role: 'REPORTER',
      },
      {
        id: 'handler-1',
        displayName: voice.visibility === 'PRIVATE' ? 'Komite' : 'Manager PIC',
        role: voice.visibility === 'PRIVATE' ? 'COMMITTEE' : 'DEPARTMENT_HEAD',
      },
    ],
    handlingCycleNumber: voice.handlingCycleNumber ?? 1,
    handlingTargets: voice.handlingTargets ?? [],
    availableActions: voice.availableActions,
    conversationState:
      voice.conversationState ??
      (voice.status === 'OPEN'
        ? 'UNAVAILABLE'
        : voice.availableActions.includes('MESSAGE')
          ? 'ACTIVE'
          : 'READ_ONLY'),
    closureCycles: [],
    routeOwner: { id: 'union-head-1', displayName: 'Union Head' },
    currentHandler: null,
    attachments: [],
    locationReview: null,
  };
  if (voice.identified) {
    return {
      ...base,
      audience: 'UNION_IDENTIFIED',
      reporter: {
        noReg: '000129',
        name: 'Sari Wulandari',
        division: 'Division A',
        department: 'Department A',
      },
    };
  }
  return {
    ...base,
    audience: 'UNION_ANONYMOUS',
    anonymousReporter: { alias: voice.alias ?? 'Reporter Biru 47' },
  };
}

const healthFixture = (): Health => ({ status: 'ok' });

const readyFixture = (): Readiness => ({
  status: 'ready',
  checks: { database: 'ok', migrations: 'ok', outbox: 'ok', storage: 'ok' },
  dependencies: { openai: 'degraded', push: 'configured' },
  config: {
    environment: 'test',
    releaseSha: 'ci',
    mediaRoot: './.tmp',
    openai: { configured: false, model: null, reasoningEffort: '' },
    push: { configured: false },
  },
});

const releaseFixture = (): Release => ({ releaseSha: 'ci', version: '1.0.0', service: 'care-api' });

const overviewFixture = (): AdminOverview => ({
  accounts: { active: 3, legacy: 1, inactive: 2 },
  openRemediation: 2,
  latestImport: {
    id: 'batch-1',
    status: 'CONFIRMED',
    createdAt: '2026-08-01T00:00:00.000Z',
    summary: { rowCount: 6, create: 3, update: 1, deactivate: 2 },
  },
  unionSlots: 3,
  recentResolution: {
    id: 'res-1',
    action: 'set_default_pic',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  voices: { open: 2, responded: 1, inProgress: 1, closed: 5, critical: 1 },
  failedAudits: 0,
});

const aiConfigurationFixture = (): AiConfiguration => ({
  source: 'ENVIRONMENT',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-v4-flash',
  reasoningEffort: 'none',
  confidenceThreshold: 0.75,
  apiKeyConfigured: true,
  version: null,
  updatedAt: null,
});

const accountFixtures = (): AccountSummary[] => [
  {
    id: 'account-1',
    username: '000128',
    displayName: 'Budi Santoso',
    accountKind: 'WORKFORCE',
    status: 'ACTIVE',
    version: 1,
    passwordChangeRequired: true,
    employee: {
      noReg: '000128',
      name: 'Budi Santoso',
      active: true,
      memberships: [
        {
          structuralPosition: 'Member',
          section: 'Section A',
          organizationUnit: {
            id: 'unit-1',
            directorate: 'Manufacturing',
            division: 'Division A',
            department: 'Department A',
          },
        },
      ],
    },
  },
  {
    id: 'account-admin',
    username: 'care-admin',
    displayName: 'CARE Admin',
    accountKind: 'CARE_ADMIN',
    status: 'ACTIVE',
    version: 1,
  },
];

const importPreviewFixture = (): OrganizationImportPreview => ({
  id: 'batch-1',
  checksum: 'a'.repeat(64),
  version: 1,
  expiresAt: '2026-09-01T00:00:00.000Z',
  status: 'PREVIEWED',
  summary: {
    rowCount: 4,
    unitCount: 1,
    create: 2,
    update: 1,
    deactivate: 1,
    unchanged: 0,
    routeGaps: [{ organizationUnit: 'Unit A', missing: 'Department Head' }],
    department14Rows: 1,
    globalPicInvalid: false,
    unionGaps: [],
  },
  errors: [],
  createdAt: '2026-08-01T00:00:00.000Z',
});

const importListFixture = (): OrganizationImportList => ({
  items: [importPreviewFixture()],
  nextCursor: null,
});

const changeListFixture = (): OrganizationChangeList => ({
  id: 'batch-1',
  total: 3,
  items: [
    { noReg: '000128', type: 'CREATE' },
    { noReg: '000129', type: 'UPDATE', positionChanged: true },
    { noReg: '000130', type: 'DEACTIVATE' },
  ],
  nextCursor: null,
});

const snapshotFixture = (): OrganizationSnapshot => ({
  id: 'snap-1',
  checksum: 'b'.repeat(64),
  effectiveAt: '2026-08-01T00:00:00.000Z',
  rowCount: 4,
  status: 'ACTIVE',
  unitCount: 1,
  memberCount: 4,
  headCount: 1,
});

const remediationFixture = (): RemediationIssueList => ({
  items: [
    {
      id: 'issue-1',
      type: 'MISSING_DEPARTMENT_HEAD',
      status: 'OPEN',
      organizationUnitId: 'unit-1',
      organizationUnit: {
        id: 'unit-1',
        directorate: 'Manufacturing',
        division: 'Division A',
        department: 'Assembly',
      },
      details: { currentRouteId: null },
      createdAt: '2026-08-01T00:00:00.000Z',
    },
    {
      id: 'issue-2',
      type: 'UNION_HEAD_MISSING',
      status: 'OPEN',
      organizationUnit: null,
      details: {},
      createdAt: '2026-08-01T00:00:00.000Z',
    },
  ],
  nextCursor: null,
});

const remediationHistoryFixture = (): RemediationResolutionList => ({
  items: [
    {
      id: 'res-1',
      action: 'set_default_pic',
      reason: 'remediation',
      createdAt: '2026-08-01T00:00:00.000Z',
    },
  ],
  nextCursor: null,
});

/** Voices handed over to another category, waiting for CARE Admin (ADR-0080). */
export const categoryCorrectionsFixture = (): components['schemas']['CategoryCorrectionList'] => ({
  total: 3,
  items: [
    {
      voiceId: '30000000-0000-4000-8000-000000000001',
      displayId: 'CARE-202611-000412',
      title: 'Lantai shop licin karena oli dari mesin press',
      detail:
        'Oli dari mesin press nomor 4 menetes ke lantai sejak minggu lalu. Beberapa operator hampir terpeleset saat mengambil material.',
      area: 'KARAWANG_1',
      locationDetail: 'Shop Press 1, line 2',
      submittedAt: '2026-11-03T02:15:00.000Z',
      changedAt: '2026-11-03T05:40:00.000Z',
      from: { key: 'SAFETY', name: 'Safety' },
      to: { key: 'WORK_DIFFICULTY', name: 'Fasilitas Kerja / Kesulitan Kerja' },
      classificationSource: 'AI',
      handoverNote: 'Kejadian di dalam shop press, ditangani maintenance shop, bukan PGA-SHE.',
      canAccept: true,
    },
    {
      voiceId: '30000000-0000-4000-8000-000000000002',
      displayId: 'CARE-202611-000398',
      title: 'AC ruang meeting lantai 2 tidak dingin',
      detail: 'AC sudah dua hari tidak dingin, ruangan panas saat rapat siang.',
      area: 'SUNTER_1',
      locationDetail: 'Gedung office, ruang meeting lantai 2',
      submittedAt: '2026-11-02T07:05:00.000Z',
      changedAt: '2026-11-02T09:12:00.000Z',
      from: { key: 'FACILITY', name: 'Fasilitas Umum' },
      to: { key: 'FACILITY_REPAIR', name: 'Facility Repair' },
      classificationSource: 'AI',
      handoverNote: 'Perlu perbaikan unit AC oleh SPFM.',
      canAccept: true,
    },
    {
      voiceId: '30000000-0000-4000-8000-000000000003',
      displayId: 'CARE-202611-000377',
      title: 'Tempat parkir sepeda kurang',
      detail: 'Banyak sepeda diparkir di jalur pejalan kaki karena rak penuh.',
      area: 'KARAWANG_2',
      locationDetail: 'Parkiran gate 3',
      submittedAt: '2026-11-01T01:30:00.000Z',
      changedAt: '2026-11-01T04:00:00.000Z',
      from: { key: 'FACILITY', name: 'Fasilitas Umum' },
      to: { key: 'ADMIN_CUSTOM_PARKIR', name: 'Parkir & Transportasi' },
      classificationSource: 'MANUAL_FALLBACK',
      handoverNote: null,
      canAccept: false,
    },
  ],
});

const categoryFixture = (): GeneralVoiceCategoryAdmin => ({
  id: '10000000-0000-4000-8000-000000000001',
  key: 'SAFETY',
  status: 'ACTIVE',
  version: 1,
  name: 'Safety',
  definition: 'Kondisi atau tindakan yang berkaitan dengan keselamatan kerja.',
  examples: ['Jalur forklift dan pedestrian bercampur.'],
  revision: 1,
  route: {
    mode: 'FIXED_DEPARTMENT',
    organizationUnit: {
      id: 'unit-1',
      directorate: 'Manufacturing & PE Dir',
      division: 'Plant Administration Div',
      department: 'Plant GA & SHE Dept',
    },
    pic: { id: 'manager-1', name: 'Department Head', noReg: '000001' },
    health: 'HEALTHY',
  },
  updatedAt: '2026-09-01T00:00:00.000Z',
});

const sectionHeadFixture = (): SectionHeadCandidateList => [
  {
    employeeName: 'Budi Santoso',
    section: 'Section A',
    structuralPosition: 'Section Head',
    employee: { noReg: '000128', account: { id: 'account-1', username: '000128' } },
  },
];

const unionFixture = (): UnionAccountList => [
  {
    id: 'union-head-1',
    slot: 'HEAD',
    effectiveFrom: '2026-08-01T00:00:00.000Z',
    account: {
      id: 'union-head',
      username: 'union-head',
      displayName: 'Union Head',
      accountKind: 'UNION',
      status: 'ACTIVE',
      version: 1,
      unionTerms: [{ slot: 'HEAD' }],
    },
  },
  {
    id: 'union-o1-1',
    slot: 'OFFICER_1',
    account: {
      id: 'union-o1',
      username: 'union-1',
      displayName: 'Union 1',
      accountKind: 'UNION',
      status: 'ACTIVE',
      version: 1,
      unionTerms: [{ slot: 'OFFICER_1' }],
    },
  },
  {
    id: 'union-o2-1',
    slot: 'OFFICER_2',
    account: {
      id: 'union-o2',
      username: 'union-2',
      displayName: 'Union 2',
      accountKind: 'UNION',
      status: 'ACTIVE',
      version: 1,
      unionTerms: [{ slot: 'OFFICER_2' }],
    },
  },
];

const auditFixture = (): AuditEventList => ({
  items: [
    {
      id: 'audit-1',
      action: 'VOICE_PRIVATE_DETAIL_READ',
      result: 'SUCCESS',
      resourceType: 'Voice',
      resourceId: 'voice-1',
      actorAccountKind: 'CARE_ADMIN',
      actorStructuralPosition: null,
      occurredAt: '2026-08-01T00:00:00.000Z',
      correlationId: 'e2e-correlation',
      releaseSha: 'ci',
      reason: null,
      summary: { scope: 'PRIVATE_DETAIL' },
    },
    {
      id: 'audit-2',
      action: 'ACCOUNT_PASSWORD_RESET',
      result: 'SUCCESS',
      resourceType: 'UserAccount',
      resourceId: 'account-1',
      actorAccountKind: 'CARE_ADMIN',
      actorStructuralPosition: null,
      occurredAt: '2026-08-02T00:00:00.000Z',
      correlationId: 'e2e-correlation',
      releaseSha: 'ci',
      reason: 'remediation',
      summary: {},
    },
  ],
  nextCursor: null,
});

const auditDetailFixture = (): AuditEvent => ({
  id: 'audit-1',
  action: 'VOICE_PRIVATE_DETAIL_READ',
  result: 'SUCCESS',
  resourceType: 'Voice',
  resourceId: 'voice-1',
  actorAccountKind: 'CARE_ADMIN',
  actorStructuralPosition: null,
  occurredAt: '2026-08-01T00:00:00.000Z',
  correlationId: 'e2e-correlation',
  releaseSha: 'ci',
  reason: null,
  summary: { scope: 'PRIVATE_DETAIL' },
});

const timelineFixture = (): TimelinePage => ({
  items: [{ id: 'evt-1', type: 'SUBMITTED', occurredAt: '2026-08-01T00:00:00.000Z', payload: {} }],
  nextCursor: null,
});

const messagesFixture = (): MessagePage => ({
  items: [
    {
      id: 'msg-1',
      text: 'Mohon konfirmasi lokasi kejadian.',
      createdAt: '2026-08-02T01:00:00.000Z',
      senderId: 'handler-1',
      senderAccountKind: 'WORKFORCE',
      sender: { kind: 'WORKFORCE', alias: 'Handler' },
      attachments: [],
    },
  ],
  nextCursor: null,
});

/**
 * A single `/api/v1` (plus `/health`, `/ready`, `/release.json`) mock that
 * covers every endpoint the Admin pages call. Each section can be overridden
 * through `opts`; set `opts.error` to force every response into a safe error
 * envelope for state/denial tests.
 */
export async function mockAdminApi(
  page: Page,
  opts: {
    session?: Session;
    error?: { status: number; code: string };
    overview?: AdminOverview;
    accounts?: AccountSummaryList;
    accountDetail?: AccountSummary;
    imports?: OrganizationImportList;
    importDetail?: OrganizationImportPreview;
    importStatuses?: OrganizationImportPreview['status'][];
    importFailureCode?: string;
    importChanges?: OrganizationChangeList;
    snapshot?: OrganizationSnapshot;
    remediation?: RemediationIssueList;
    remediationHistory?: RemediationResolutionList;
    sectionHeads?: SectionHeadCandidateList;
    union?: UnionAccountList;
    audit?: AuditEventList;
    auditDetail?: AuditEvent;
    voices?: VoiceListResponse;
    voiceDetail?: VoiceDetail;
    timeline?: TimelinePage;
    messages?: MessagePage;
    health?: Health;
    ready?: Readiness;
    release?: Release;
    aiConfiguration?: AiConfiguration;
    categories?: GeneralVoiceCategoryAdmin[];
    shopLocations?: components['schemas']['ShopLocationAdminList'];
    unmatchedShopLocations?: components['schemas']['ShopLocationUnmatchedList'];
    adminHandovers?: components['schemas']['AdminHandoverQueue'];
    adminHandoverDetail?: components['schemas']['AdminHandoverDetail'];
    adminHandoverOptions?: components['schemas']['AdminHandoverOptions'];
    categoryCorrections?: components['schemas']['CategoryCorrectionList'];
    accountSummary?: components['schemas']['AccountOverviewSummary'];
    voiceSummary?: components['schemas']['AdminVoiceSummary'];
  } = {},
) {
  const session = opts.session ?? adminSession();
  const override = (key: keyof typeof opts) => opts[key] as unknown;
  let importStatusIndex = 0;
  let currentImportStatus = opts.importStatuses?.[0];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    const fulfill = (status: number, payload: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
    const error = (status: number, code: string) => fulfill(status, errorBody(code));

    if (method === 'GET' && path === '/api/v1/auth/session') return fulfill(200, session);
    if (method === 'GET' && path === '/api/v1/auth/csrf')
      return fulfill(200, { token: 'csrf-admin-mock' });

    // Error mode affects every data endpoint so the protected tree still mounts
    // (the session above is always resolved) but the page shows its error state.
    if (opts.error) {
      await route.fulfill({
        status: opts.error.status,
        contentType: 'application/json',
        body: errorBody(opts.error.code, 'Mocked state error'),
      });
      return;
    }
    if (method === 'GET' && path === '/api/v1/admin/overview')
      return fulfill(200, override('overview') ?? overviewFixture());
    if (method === 'GET' && path === '/api/v1/admin/handovers')
      return fulfill(200, override('adminHandovers') ?? { items: [], nextCursor: null });
    if (method === 'GET' && /\/api\/v1\/admin\/handovers\/[^/]+\/options$/.test(path))
      return fulfill(
        200,
        override('adminHandoverOptions') ?? { currentCategoryId: null, items: [] },
      );
    if (method === 'GET' && /\/api\/v1\/admin\/handovers\/[^/]+$/.test(path))
      return fulfill(200, override('adminHandoverDetail') ?? {});
    if (method === 'GET' && /\/api\/v1\/admin\/voices\/[^/]+\/handover-history$/.test(path))
      return fulfill(200, { items: [], picItems: [] });
    if (method === 'GET' && /\/api\/v1\/voices\/[^/]+\/handovers$/.test(path))
      return fulfill(200, {
        voice: { id: 'voice-1', displayId: 'CARE-202608-000001' },
        accessMode: 'VOICE_READER',
        items: [],
      });
    if (method === 'GET' && path === '/api/v1/admin/general-voice-categories')
      return fulfill(200, override('categories') ?? [categoryFixture()]);
    if (method === 'GET' && path === '/api/v1/admin/category-corrections')
      return fulfill(200, override('categoryCorrections') ?? { total: 0, items: [] });
    const correction = /^\/api\/v1\/admin\/category-corrections\/([^/]+)\/(accept|dismiss)$/.exec(
      path,
    );
    if (method === 'POST' && correction) {
      const body = route.request().postDataJSON() as { expectedCategoryKey: string };
      return fulfill(201, {
        voiceId: correction[1],
        decision: correction[2] === 'accept' ? 'ACCEPTED' : 'DISMISSED',
        categoryKey: body.expectedCategoryKey,
        revision: correction[2] === 'accept' ? 4 : null,
      });
    }
    if (method === 'GET' && path === '/api/v1/admin/shop-locations')
      return fulfill(200, override('shopLocations') ?? []);
    if (method === 'GET' && path === '/api/v1/admin/shop-locations/unmatched')
      return fulfill(200, override('unmatchedShopLocations') ?? []);
    if (method === 'POST' && path === '/api/v1/admin/general-voice-categories') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      return fulfill(201, {
        ...categoryFixture(),
        id: '10000000-0000-4000-8000-000000000099',
        key: 'CUSTOM_CATEGORY',
        ...body,
      });
    }
    if (
      method === 'GET' &&
      /\/api\/v1\/admin\/general-voice-categories\/[^/]+\/history$/.test(path)
    )
      return fulfill(200, [
        {
          id: 'revision-1',
          revision: 1,
          name: 'Safety',
          effectiveFrom: '2026-09-01T00:00:00.000Z',
        },
      ]);
    if (method === 'GET' && path === '/api/v1/admin/ai-configuration')
      return fulfill(200, override('aiConfiguration') ?? aiConfigurationFixture());
    if (method === 'PUT' && path === '/api/v1/admin/ai-configuration') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      return fulfill(200, {
        source: 'ADMIN_OVERRIDE',
        baseUrl: body.baseUrl,
        model: body.model,
        reasoningEffort: body.reasoningEffort,
        confidenceThreshold: body.confidenceThreshold,
        apiKeyConfigured: true,
        version: 1,
        updatedAt: '2026-09-01T00:00:00.000Z',
      });
    }
    if (method === 'DELETE' && path === '/api/v1/admin/ai-configuration')
      return fulfill(200, aiConfigurationFixture());
    if (method === 'POST' && path === '/api/v1/admin/ai-configuration/test')
      return fulfill(200, {
        ok: true,
        classification: { source: 'AI' },
        location: { completeness: 'COMPLETE', valid: true },
        latencyMs: 42,
      });
    if (method === 'GET' && path === '/api/v1/admin/accounts')
      return fulfill(200, override('accounts') ?? { items: accountFixtures(), nextCursor: null });
    if (method === 'GET' && path === '/api/v1/admin/accounts/login-summary')
      return fulfill(200, {
        division: url.searchParams.get('division'),
        department: url.searchParams.get('department'),
        trackingSince: '2026-10-15T00:30:00.000Z',
        total: 2,
        loggedIn: 1,
        notLoggedIn: 1,
        groups: [{ name: 'Department A', total: 2, loggedIn: 1, notLoggedIn: 1 }],
      });
    if (method === 'GET' && path === '/api/v1/admin/accounts/summary')
      return fulfill(
        200,
        override('accountSummary') ?? {
          total: 9214,
          loggedIn: 6402,
          status: [
            { key: 'ACTIVE', label: 'Aktif', total: 8977, loggedIn: 6390 },
            { key: 'LEGACY_HANDLER', label: 'Legacy handler', total: 41, loggedIn: 12 },
            { key: 'INACTIVE', label: 'Nonaktif', total: 196, loggedIn: 0 },
          ],
          kind: [
            { key: 'WORKFORCE', label: 'Workforce', total: 9168, loggedIn: 6362 },
            { key: 'UNION', label: 'Komite', total: 22, loggedIn: 20 },
            { key: 'DIVISION_ADMIN', label: 'Admin Divisi', total: 16, loggedIn: 12 },
            { key: 'CARE_ADMIN', label: 'Admin', total: 8, loggedIn: 8 },
          ],
          role: [
            { key: 'MEMBER', label: 'Member', total: 8512, loggedIn: 5810 },
            { key: 'GROUP_LEADER', label: 'Group Leader', total: 402, loggedIn: 351 },
            { key: 'SECTION_HEAD', label: 'Section Head', total: 168, loggedIn: 150 },
            { key: 'MANAGER', label: 'Department Head', total: 64, loggedIn: 60 },
            { key: 'DIVISION', label: 'Deputy / Division Head', total: 22, loggedIn: 18 },
          ],
        },
      );
    if (method === 'GET' && path === '/api/v1/admin/voices/summary')
      return fulfill(
        200,
        override('voiceSummary') ?? {
          total: 1284,
          overdue: 38,
          migrated: 0,
          status: [
            { key: 'OPEN', value: 96 },
            { key: 'RESPONDED', value: 142 },
            { key: 'IN_PROGRESS', value: 311 },
            { key: 'CLOSED', value: 735 },
          ],
          severity: [
            { key: 'CRITICAL', value: 36 },
            { key: 'HIGH', value: 188 },
            { key: 'MEDIUM', value: 604 },
            { key: 'LOW', value: 456 },
          ],
          area: [
            { key: 'KARAWANG_1', value: 402 },
            { key: 'KARAWANG_2', value: 266 },
            { key: 'KARAWANG_3', value: 318 },
            { key: 'SUNTER_1', value: 190 },
            { key: 'SUNTER_2', value: 108 },
          ],
          category: [
            { key: 'FACILITY', label: 'Fasilitas Kerja', value: 412 },
            { key: 'WORK_DIFFICULTY', label: 'Kesulitan Kerja', value: 356 },
            { key: 'SAFETY', label: 'Safety', value: 214 },
            { key: 'GENERAL_FACILITY', label: 'Fasilitas Umum', value: 168 },
          ],
          averageResponseSeconds: 18_720,
          responseSampleCount: 1188,
          averageCompletionSeconds: 293_760,
          completionSampleCount: 735,
          averageFeedbackScore: 4.3,
          feedbackSampleCount: 402,
        },
      );
    if (method === 'GET' && path === '/api/v1/admin/voices/export')
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': 'attachment; filename="voice-2026-11-07.xlsx"',
        },
        body: 'xlsx',
      });
    if (method === 'GET' && path === '/api/v1/admin/accounts/responder-summary')
      return fulfill(200, {
        total: 4,
        loggedIn: 3,
        levels: [
          { level: 'GROUP_LEADER', label: 'Group Leader', total: 1, loggedIn: 1 },
          { level: 'SECTION_HEAD', label: 'Section Head', total: 1, loggedIn: 1 },
          { level: 'MANAGER', label: 'Department Head', total: 1, loggedIn: 1 },
          { level: 'DIVISION', label: 'Deputy / Division Head', total: 1, loggedIn: 0 },
        ],
      });
    if (method === 'GET' && path.startsWith('/api/v1/admin/accounts/')) {
      return fulfill(200, override('accountDetail') ?? accountFixtures()[0]);
    }
    if (method === 'GET' && path === '/api/v1/admin/organization-imports') {
      const imports = (override('imports') ?? importListFixture()) as OrganizationImportList;
      const items: unknown[] = [];
      for (const item of imports.items as OrganizationImportPreview[])
        items.push({
          ...item,
          ...(currentImportStatus ? { status: currentImportStatus } : {}),
          ...(currentImportStatus === 'FAILED' && opts.importFailureCode
            ? { failureCode: opts.importFailureCode }
            : {}),
        });
      return fulfill(200, {
        ...imports,
        items,
      });
    }
    if (method === 'GET' && path === '/api/v1/admin/organization-imports/preview')
      return error(400, 'UPLOAD_REQUIRED');
    if (method === 'POST' && path === '/api/v1/admin/organization-imports/preview')
      return fulfill(200, override('importDetail') ?? importPreviewFixture());
    if (method === 'GET' && /\/api\/v1\/admin\/organization-imports\/[^/]+\/changes$/.test(path))
      return fulfill(200, override('importChanges') ?? changeListFixture());
    if (method === 'GET' && /\/api\/v1\/admin\/organization-imports\/[^/]+$/.test(path)) {
      const detail = (override('importDetail') ??
        importPreviewFixture()) as OrganizationImportPreview;
      if (opts.importStatuses?.length) {
        currentImportStatus =
          opts.importStatuses[Math.min(importStatusIndex, opts.importStatuses.length - 1)];
        importStatusIndex += 1;
      }
      return fulfill(200, {
        ...detail,
        ...(currentImportStatus ? { status: currentImportStatus } : {}),
        ...(currentImportStatus === 'FAILED' && opts.importFailureCode
          ? { failureCode: opts.importFailureCode }
          : {}),
      });
    }
    if (method === 'POST' && /\/api\/v1\/admin\/organization-imports\/[^/]+\/confirm$/.test(path))
      return fulfill(202, { id: 'batch-1', status: 'QUEUED' });
    if (method === 'GET' && path === '/api/v1/admin/organization-snapshots/current')
      return fulfill(200, override('snapshot') ?? snapshotFixture());
    if (method === 'GET' && path === '/api/v1/admin/remediation-issues')
      return fulfill(200, override('remediation') ?? remediationFixture());
    if (method === 'GET' && path === '/api/v1/admin/remediation-issues/history')
      return fulfill(200, override('remediationHistory') ?? remediationHistoryFixture());
    if (method === 'PUT' && /\/api\/v1\/admin\/organization-units\/[^/]+\/default-pic$/.test(path))
      return fulfill(200, { id: 'route-1' });
    if (
      method === 'GET' &&
      /\/api\/v1\/admin\/organization-units\/[^/]+\/section-head-candidates$/.test(path)
    )
      return fulfill(200, override('sectionHeads') ?? sectionHeadFixture());
    if (method === 'GET' && path === '/api/v1/admin/union-accounts')
      return fulfill(200, override('union') ?? unionFixture());
    if (method === 'GET' && path === '/api/v1/admin/audit-events')
      return fulfill(200, override('audit') ?? auditFixture());
    if (method === 'GET' && /\/api\/v1\/admin\/audit-events\/[^/]+$/.test(path))
      return fulfill(200, override('auditDetail') ?? auditDetailFixture());
    if (method === 'GET' && path === '/api/v1/voices')
      return fulfill(200, override('voices') ?? { items: [], nextCursor: null });
    if (method === 'GET' && /\/api\/v1\/voices\/[^/]+\/timeline$/.test(path))
      return fulfill(200, override('timeline') ?? timelineFixture());
    if (method === 'GET' && /\/api\/v1\/voices\/[^/]+\/messages$/.test(path))
      return fulfill(200, override('messages') ?? messagesFixture());
    if (method === 'GET' && /\/api\/v1\/voices\/[^/]+$/.test(path))
      return fulfill(200, override('voiceDetail') ?? voiceDetail(defaultVoice));
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/close$/.test(path))
      return fulfill(200, { success: true });
    return error(404, 'NOT_FOUND');
  });

  await page.route('**/health', (route) => {
    if (opts.error)
      return route.fulfill({
        status: opts.error.status,
        contentType: 'application/json',
        body: errorBody(opts.error.code, 'Mocked state error'),
      });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(override('health') ?? healthFixture()),
    });
  });
  await page.route('**/ready', (route) => {
    if (opts.error)
      return route.fulfill({
        status: opts.error.status,
        contentType: 'application/json',
        body: errorBody(opts.error.code, 'Mocked state error'),
      });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(override('ready') ?? readyFixture()),
    });
  });
  await page.route('**/release.json', (route) => {
    if (opts.error)
      return route.fulfill({
        status: opts.error.status,
        contentType: 'application/json',
        body: errorBody(opts.error.code, 'Mocked state error'),
      });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(override('release') ?? releaseFixture()),
    });
  });
}

export const defaultVoice: MockVoice = {
  id: 'voice-1',
  displayId: 'CARE-202608-000001',
  audience: 'REPORTER_SELF',
  visibility: 'PRIVATE',
  status: 'IN_PROGRESS',
  area: 'KARAWANG_1',
  title: 'Keluhan fasilitas toilet',
  detail: 'Toilet lantai 2 tidak berfungsi sejak pagi.',
  availableActions: [],
};

export type MockApiOptions = {
  session?: Session;
  /** Return 401 for the session endpoint (login / unauthenticated surfaces). */
  unauthenticated?: boolean;
  /** Fail only the password-change mutation with a structured API state. */
  changePasswordError?: { status: number; code: string };
  voice?: MockVoice;
  /** Force every data endpoint to return a safe error envelope. */
  error?: { status: number; code: string };
  /** Override for the selected voice detail (per-audience contracts). */
  voiceDetail?: unknown;
  /** Voice list response for `/voices` and `/work-items`. */
  voiceList?: unknown;
  /** Reporter-owned list response for `/voices/mine`. */
  myVoiceList?: unknown;
  /** Voice list response when `/work-items` is called with `unassigned=true`. */
  unassignedVoiceList?: unknown;
  /** Override for `GET /drafts/position-options` (TM reporters). */
  positionOptions?: unknown;
  /** Substitutes offered on `GET /me/away` ("Sedang tidak masuk"). */
  awayCandidates?: Array<{
    id: string;
    displayName: string;
    position: string;
    upperLevel: boolean;
  }>;
  /** Override for `GET /voices/{id}/assignment-candidates`. */
  assignmentCandidates?: unknown;
  /** Override for the Manager handover selection and restricted history surfaces. */
  handoverOptions?: unknown;
  handoverHistory?: unknown;
  myHandovers?: unknown;
  /** Jawaban Cepat per place for `GET /quick-replies`; empty (no chips) unless supplied. */
  quickReplies?: Partial<
    Record<
      'REPLY' | 'PROCESS' | 'ASSIGN' | 'ESCALATE' | 'HANDOVER' | 'CLOSE',
      { id: string; label: string; text: string }[]
    >
  >;
  handoverError?: { status: number; code: string; message?: string };
  memberDashboard?: unknown;
  generalDashboard?: unknown;
  privateDashboard?: unknown;
  /** Unit-head people cards; empty lists unless a test supplies them. */
  dashboardHandlers?: unknown;
  dashboardSummary?: unknown;
  dashboardMine?: unknown;
  dashboardParticipation?: unknown;
  draft?: unknown;
  draftPreview?: unknown;
  classification?: unknown;
  locationReview?: unknown;
  notifications?: unknown;
  unread?: number;
  /** Replacement bytes for the media stub; defaults to a 1×1 transparent PNG. */
  mediaBody?: Buffer;
  push?: {
    configured?: boolean;
    publicKey?: string | null;
    status?: {
      configured: boolean;
      subscriptions: {
        id: string;
        installationId: string;
        environment: string;
        lastSuccessAt?: string;
        endpointHashPrefix?: string;
      }[];
    };
  };
};

const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4dusBAAUaApFBDgH7AAAAAElFTkSuQmCC',
  'base64',
);

/**
 * Deterministic 320×200 two-tone PNG used when a test needs the media stub to
 * be visibly rendered (e.g. the lightbox visual baseline). The default stub
 * stays PNG_1x1 so existing baselines remain byte-identical.
 */
export const PNG_MEDIA_SAMPLE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAIAAAAWZq/8AAAB4ElEQVR42u3TMQ0AIRBEUfxefxLQchIQcWpItqDDAA3lwkuegpn88rUfSKqYAAQMCBgQMAgYEDAgYEDAIGBAwICAQcCAgAEBAwIGAQMCBgQMCBgEDAgYEDAIGBAwIGBAwCBgQMCAgAEBg4ABAQMCBgEDAgYEDAgYBAwIGEgdcI+xxVUgYBCwgEHAAgYBg4AFDAIWMAhYwCBgELCAQcACBgEDAgYBCxgELGAQMAgYEDAgYEDAIGBAwICAAQGDgAEBAwIGAQMCBgQMCBgEDAgYEDAI2AogYEDAgIBBwICAAQEDAgYBAwIGBAwCBgQMCBgQMAgYEDAgYEDAIGBAwICA4b6AewwgKQGDgAEBAwIGAQMCBgQMrAJ+3gokJWAQMCBgQMAgYEDAgIABAYOAAQEDAgYBAwIGBAwIGAQMCBgQMCBgEDAgYEDAIGBAwICAAQGDgAEBAwIGBAwCBgQMCBgEDAgYEDAgYBAwIGBAwCBgK4CAAQEDAgYBAwIGBAwIGAQMCBgQMAgYEDAgYEDAIGBAwICAAQGDgAEBAwIGAQMCBgQMCBgEDAgYEDAgYBAwIGBAwCBgQMCAgAEBg4ABAQMCBgEDAgYEDAgYBAwIGBAwIGAQMCBgQMAgYEDAgIABAcPRJpIQdtevCHTHAAAAAElFTkSuQmCC',
  'base64',
);

const defaultGENERAL_DASHBOARD = (): DashboardAggregate => ({
  total: 0,
  status: [],
  severity: [],
  category: [],
  trend: [],
  division: [],
  department: [],
  area: [],
  areaCritical: [],
  suppression: {
    enabled: false,
    threshold: 0,
    division: { suppressedBuckets: 0, suppressedValue: 0 },
    department: { suppressedBuckets: 0, suppressedValue: 0 },
  },
  filters: { area: null, category: null, severity: null, status: null, from: null, to: null },
  generatedAt: new Date().toISOString(),
});

const draftFixture = (voice?: MockVoice): unknown => ({
  id: 'draft-1',
  visibility: 'GENERAL',
  area: 'KARAWANG_1',
  locationDetail: 'Lantai 3, dekat mesin produksi',
  title: voice?.title ?? 'Pencahayaan area produksi kurang',
  detail: voice?.detail ?? 'Lampu di stasiun 3 redup.',
  showReporterIdentity: false,
  version: 1,
  classificationContentHash: 'a'.repeat(64),
  locationContentHash: 'b'.repeat(64),
  classification: {
    source: 'AI',
    category: 'SAFETY',
    severity: 'HIGH',
    confidence: 0.9,
    rationaleCode: 'CLEAR_HAZARD',
  },
  locationReview: {
    id: 'lr-1',
    completeness: 'COMPLETE',
    warning: null,
    questions: [],
    contentHash: 'c'.repeat(64),
  },
  attachments: [],
});

const previewFixture = (): unknown => ({
  ...(draftFixture() as Record<string, unknown>),
  routeReadiness: { ready: true, targetLabel: 'Department Head' },
  routeTarget: 'Department Head',
});

function detail(voice: MockVoice) {
  return {
    id: voice.id,
    displayId: voice.displayId,
    audience: voice.audience,
    visibility: voice.visibility,
    area: voice.area,
    locationDetail: voice.locationDetail ?? 'Lantai 3, dekat mesin produksi',
    ...(voice.shopLocation ? { shopLocation: voice.shopLocation } : {}),
    title: voice.title,
    detail: voice.detail,
    category: 'SAFETY',
    categoryNameSnapshot: 'Safety',
    severity: 'HIGH',
    status: voice.status,
    version: 3,
    submittedAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-03T00:00:00.000Z',
    classificationSource: 'AI',
    classificationCategory: { key: 'SAFETY', name: 'Safety' },
    routeOwner: { id: 'handler-1', displayName: 'Manager PIC' },
    currentHandler: voice.currentHandler ?? { id: 'handler-1', displayName: 'Manager PIC' },
    unreadMessages: voice.unreadMessages ?? 0,
    tierLevel: voice.tierLevel ?? null,
    outsideReporter: voice.outsideReporter ?? false,
    ...(voice.tierStages ? { tierStages: voice.tierStages } : {}),
    attachments: voice.attachments ?? [],
    locationReview: {
      id: 'lr-1',
      completeness: 'COMPLETE',
      warning: null,
      questions: [],
      contentHash: 'a'.repeat(64),
    },
    closureCycles: voice.closureCycles ?? [],
    participants: voice.participants ?? [
      {
        id: 'reporter-1',
        displayName: voice.visibility === 'PRIVATE' ? 'Pelapor' : 'Budi Santoso',
        role: 'REPORTER',
      },
      {
        id: 'handler-1',
        displayName: voice.visibility === 'PRIVATE' ? 'Komite' : 'Manager PIC',
        role: voice.visibility === 'PRIVATE' ? 'COMMITTEE' : 'DEPARTMENT_HEAD',
      },
    ],
    handlingCycleNumber: voice.handlingCycleNumber ?? 1,
    handlingTargets: voice.handlingTargets ?? [],
    availableActions: voice.availableActions,
    conversationState:
      voice.conversationState ??
      (voice.status === 'OPEN'
        ? 'UNAVAILABLE'
        : voice.availableActions.includes('MESSAGE')
          ? 'ACTIVE'
          : 'READ_ONLY'),
    reporter: {
      noReg: '000128',
      name: 'Budi Santoso',
      directorate: 'Manufacturing',
      division: 'Division A',
      department: 'Department A',
      section: 'Section A',
      position: 'Member',
    },
  };
}

/**
 * A four-item notification page spanning today, yesterday, and older with
 * mixed read states so grouping and unread affordances render (screen 15).
 */
const notificationPageFixture = (): unknown => ({
  items: [
    {
      id: 'note-1',
      type: 'VOICE_SUBMITTED',
      title: 'Voice baru ditugaskan',
      body: 'Sebuah Voice baru telah dirutekan kepada Anda.',
      deepLink: '/voices/voice-1',
      createdAt: '2026-08-05T00:00:00.000Z',
      readAt: null,
    },
    {
      id: 'note-2',
      type: 'STATUS_CHANGED',
      title: 'Ada pembaruan Private Voice',
      body: 'Update pada sebuah Private Voice telah tersedia.',
      deepLink: '/voices/voice-1',
      createdAt: '2026-08-04T23:30:00.000Z',
      readAt: null,
    },
    {
      id: 'note-3',
      type: 'MESSAGE',
      title: 'Voice diperbarui',
      body: 'Detail pada sebuah Voice telah diperbarui.',
      deepLink: null,
      createdAt: '2026-08-04T08:45:00.000Z',
      readAt: '2026-08-04T09:00:00.000Z',
    },
    {
      id: 'note-4',
      type: 'CLOSED',
      title: 'Voice sedang direspons',
      body: 'Voice telah diterima dan sedang direspons.',
      deepLink: null,
      createdAt: '2026-08-03T02:10:00.000Z',
      readAt: '2026-08-03T03:00:00.000Z',
    },
  ],
  nextCursor: null,
});

/**
 * Install a deterministic workforce API mock. By default it uses a Member
 * session and, when a `voice` is supplied, seeds the dashboard/list/detail
 * endpoints with that voice. `error` mode forces every data endpoint into a
 * safe error envelope so the protected tree still mounts but each page shows
 * its error state.
 */
export async function mockWorkforceApi(page: Page, opts: MockApiOptions = {}) {
  const session = opts.session ?? memberSession();
  const voice = opts.voice;
  let savedDraft: Record<string, unknown> | null = null;
  let awayPeriod: Record<string, unknown> | null = null;
  // Messages the mocked composer sends; the GET echo merges them so the log
  // keeps showing a sent reply after the post-send refetch.
  const sentThreadMessages: Record<string, unknown[]> = {};

  // Context-level routing keeps the mocks working when the production service
  // worker is active (push project): requests re-issued by the worker's
  // NetworkOnly handler bypass page routes but still hit context routes.
  await page.context().route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    const satisfy = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (method === 'GET' && path === '/api/v1/auth/session') {
      if (opts.unauthenticated)
        return satisfy(401, errorBody('UNAUTHENTICATED', 'Sesi tidak tersedia.'));
      return satisfy(200, session);
    }
    if (method === 'GET' && path === '/api/v1/auth/csrf')
      return satisfy(200, { token: 'csrf-token' });
    if (method === 'POST' && path === '/api/v1/auth/change-password' && opts.changePasswordError)
      return satisfy(
        opts.changePasswordError.status,
        JSON.parse(errorBody(opts.changePasswordError.code, 'Password tidak dapat diubah.')),
      );
    if (opts.error)
      return satisfy(opts.error.status, errorBody(opts.error.code, 'Mocked state error'));

    if (method === 'GET' && path === '/api/v1/general-voice-categories')
      return satisfy(200, [
        { id: 'category-safety', key: 'SAFETY', name: 'Safety' },
        { id: 'category-environment', key: 'ENVIRONMENT', name: 'Environment' },
        { id: 'category-facility', key: 'FACILITY', name: 'Fasilitas Umum' },
        { id: 'category-repair', key: 'FACILITY_REPAIR', name: 'Facility Repair' },
        {
          id: 'category-work',
          key: 'WORK_DIFFICULTY',
          name: 'Fasilitas Kerja / Kesulitan Kerja',
        },
        { id: 'category-welfare', key: 'WELFARE', name: 'Kesejahteraan' },
      ]);

    // Dashboards
    if (method === 'GET' && path === '/api/v1/dashboard/member') {
      const latestCycle = (
        voice?.closureCycles as
          Array<{ reviewState?: string; reopenedAt?: string | null }> | undefined
      )?.at(-1);
      const closedPendingReview =
        voice?.status === 'CLOSED' && latestCycle?.reviewState === 'PENDING' ? 1 : 0;
      return satisfy(
        200,
        opts.memberDashboard ?? {
          total: voice ? 1 : 0,
          counts: {
            OPEN: 0,
            RESPONDED: 0,
            IN_PROGRESS: voice?.status === 'IN_PROGRESS' ? 1 : 0,
            CLOSED: voice?.status === 'CLOSED' ? 1 : 0,
          },
          closedPendingReview,
          recent: voice ? [baseVoiceItem(voice)] : [],
          draft: null,
          generatedAt: new Date().toISOString(),
        },
      );
    }
    if (method === 'GET' && path === '/api/v1/dashboard/handlers')
      return satisfy(200, opts.dashboardHandlers ?? { items: [] });
    if (method === 'GET' && path === '/api/v1/dashboard/me')
      return satisfy(
        200,
        opts.dashboardMine ?? {
          held: 0,
          onTime: 0,
          onTimeRate: null,
          autoEscalated: 0,
          overdue: 0,
          averageResponseSeconds: null,
          responseSampleCount: 0,
          averageCompletionSeconds: null,
          completionSampleCount: 0,
          averageRating: null,
          ratingCount: 0,
        },
      );
    if (method === 'GET' && path === '/api/v1/dashboard/participation')
      return satisfy(200, opts.dashboardParticipation ?? { memberCount: 0, members: [] });
    if (method === 'GET' && path === '/api/v1/dashboard/metadata')
      return satisfy(200, dashboardFixture(session, url).metadata);
    if (method === 'GET' && path === '/api/v1/dashboard/preview') {
      const list = opts.voiceList ?? {
        items: voice ? [baseVoiceItem(voice)] : [],
        nextCursor: null,
      };
      const items = (list as { items: Array<{ status?: string; severity?: string }> }).items;
      return satisfy(200, {
        ...list,
        actionItems: (list as { items: unknown[] }).items.slice(0, 3),
        summary: opts.dashboardSummary ?? {
          total: items.length,
          open: items.filter((item) => item.status === 'OPEN').length,
          responded: items.filter((item) => item.status === 'RESPONDED').length,
          inProgress: items.filter((item) => item.status === 'IN_PROGRESS').length,
          overdue: 0,
          dueSoon: 0,
          critical: items.filter((item) => item.severity === 'CRITICAL').length,
          closedByMe: 0,
          toApprove: 0,
          approves: false,
          attention: {
            overdue: 0,
            dueSoon: 0,
            critical: items.filter((item) => item.severity === 'CRITICAL').length,
          },
          status: ['OPEN', 'RESPONDED', 'IN_PROGRESS', 'CLOSED'].map((label) => ({
            label,
            value: items.filter((item) => item.status === label).length,
          })),
        },
      });
    }
    if (
      method === 'GET' &&
      ['/api/v1/dashboard/general', '/api/v1/dashboard/private'].includes(path) &&
      url.searchParams.has('basis')
    )
      return satisfy(
        200,
        dashboardFixture(
          session,
          url,
          path.endsWith('/private') ? opts.privateDashboard : opts.generalDashboard,
        ).view,
      );
    if (method === 'GET' && path === '/api/v1/dashboard/general')
      return satisfy(200, opts.generalDashboard ?? defaultGENERAL_DASHBOARD());
    if (method === 'GET' && path === '/api/v1/dashboard/private')
      return satisfy(200, opts.privateDashboard ?? defaultGENERAL_DASHBOARD());

    // Voice lists / work items
    if (method === 'GET' && path === '/api/v1/voices') {
      return satisfy(
        200,
        opts.voiceList ?? { items: voice ? [baseVoiceItem(voice)] : [], nextCursor: null },
      );
    }
    if (method === 'GET' && path === '/api/v1/voices/mine') {
      return satisfy(
        200,
        opts.myVoiceList ?? { items: voice ? [baseVoiceItem(voice)] : [], nextCursor: null },
      );
    }
    if (method === 'GET' && path === '/api/v1/work-items') {
      if (url.searchParams.get('unassigned') === 'true') {
        return satisfy(
          200,
          opts.unassignedVoiceList ?? {
            items: voice ? [baseVoiceItem(voice)] : [],
            nextCursor: null,
          },
        );
      }
      return satisfy(
        200,
        opts.voiceList ?? { items: voice ? [baseVoiceItem(voice)] : [], nextCursor: null },
      );
    }
    if (method === 'GET' && path === '/api/v1/voices/monitoring-options') {
      return satisfy(200, {
        handlers: [{ id: 'handler-1', displayName: 'Manager PIC' }],
        generatedAt: new Date().toISOString(),
      });
    }
    if (method === 'GET' && path === '/api/v1/handovers/mine') {
      return satisfy(200, opts.myHandovers ?? { items: [], nextCursor: null });
    }

    const handoverMatch = path.match(/^\/api\/v1\/voices\/([^/]+)\/handovers$/);
    if (method === 'GET' && handoverMatch) {
      return satisfy(
        200,
        opts.handoverHistory ?? {
          voice: { id: handoverMatch[1], displayId: voice?.displayId ?? 'CARE-202608-000001' },
          accessMode: 'VOICE_READER',
          items: [],
        },
      );
    }
    if (method === 'POST' && handoverMatch) {
      if (opts.handoverError)
        return satisfy(
          opts.handoverError.status,
          JSON.parse(
            errorBody(
              opts.handoverError.code,
              opts.handoverError.message ?? 'Mocked handover error',
            ),
          ),
        );
      return satisfy(200, {
        id: handoverMatch[1],
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: 'OPEN',
        version: 4,
        currentHandlerId: null,
        handlerType: 'MANAGER',
        handoverId: 'handover-1',
      });
    }
    const handoverOptionsMatch = path.match(/^\/api\/v1\/voices\/([^/]+)\/handover-options$/);
    if (method === 'GET' && handoverOptionsMatch) {
      return satisfy(
        200,
        opts.handoverOptions ?? {
          current: {
            category: { id: 'category-safety', key: 'SAFETY', name: 'Safety' },
            department: {
              id: 'department-current',
              directorate: 'Manufacturing',
              division: 'Plant',
              department: 'Plant GA & SHE',
            },
            pic: { id: 'handler-1', displayName: 'Manager PIC', type: 'DEPARTMENT_HEAD' },
          },
          options: [],
        },
      );
    }

    const messagesMatch = path.match(/^\/api\/v1\/voices\/([^/]+)\/messages$/);
    if (method === 'GET' && messagesMatch) {
      return satisfy(200, {
        items: [
          {
            id: 'msg-1',
            text: 'Mohon konfirmasi lokasi kejadian.',
            createdAt: '2026-08-02T01:00:00.000Z',
            senderId: 'handler-1',
            senderAccountKind: 'WORKFORCE',
            sender: { kind: 'WORKFORCE' },
            attachments: [],
          },
          {
            id: 'msg-2',
            text: 'Lantai 3, dekat mesin produksi.',
            createdAt: '2026-08-02T01:05:00.000Z',
            senderId: 'member-1',
            senderAccountKind: 'WORKFORCE',
            sender: { kind: 'WORKFORCE' },
            attachments: [],
          },
          ...(sentThreadMessages[messagesMatch[1] ?? ''] ?? []),
        ],
        nextCursor: 'msg-next',
      });
    }
    if (method === 'POST' && messagesMatch) {
      // The composer posts multipart form data; echo the text field back as a
      // message authored by the mocked session, then remember it so the next
      // GET keeps the reply in the log.
      const raw = route.request().postData() ?? '';
      const text = /name="text"\r?\n\r?\n([\s\S]*?)\r?\n--/.exec(raw)?.[1] ?? '';
      const message = {
        id: `msg-sent-${Object.keys(sentThreadMessages).length + 1}`,
        ...(text ? { text } : {}),
        createdAt: new Date().toISOString(),
        senderId: session.account.id,
        senderAccountKind: session.account.accountKind,
        sender: { kind: session.account.accountKind, displayName: session.account.displayName },
        attachments: [],
      };
      const threadId = messagesMatch[1] ?? '';
      sentThreadMessages[threadId] = [...(sentThreadMessages[threadId] ?? []), message];
      return satisfy(200, message);
    }
    const timelineMatch = path.match(/^\/api\/v1\/voices\/([^/]+)\/timeline$/);
    if (method === 'GET' && timelineMatch) {
      return satisfy(200, {
        items: [
          { id: 'evt-1', type: 'SUBMITTED', occurredAt: '2026-08-01T00:00:00.000Z', payload: {} },
          { id: 'evt-2', type: 'PROCEEDED', occurredAt: '2026-08-02T00:00:00.000Z', payload: {} },
          {
            id: 'evt-3',
            type: 'MESSAGE_SENT',
            occurredAt: '2026-08-03T00:00:00.000Z',
            payload: {},
          },
        ],
        nextCursor: null,
      });
    }
    const candidatesMatch = path.match(/^\/api\/v1\/voices\/([^/]+)\/assignment-candidates$/);
    if (method === 'GET' && candidatesMatch) {
      return satisfy(
        200,
        opts.assignmentCandidates ??
          (session.capabilities.includes('UNION_HEAD')
            ? [
                {
                  id: 'union-officer-1',
                  displayName: 'Union Officer 1',
                  slot: 'OFFICER_1',
                  activeCount: 3,
                },
                {
                  id: 'union-officer-2',
                  displayName: 'Union Officer 2',
                  slot: 'OFFICER_2',
                  activeCount: 2,
                },
              ]
            : []),
      );
    }
    const voiceDetailMatch = path.match(/^\/api\/v1\/voices\/([^/]+)$/);
    if (method === 'GET' && voiceDetailMatch) {
      return satisfy(200, opts.voiceDetail ?? (voice ? detail(voice) : {}));
    }
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/conversation\/read$/.test(path)) {
      if (voice) voice.unreadMessages = 0;
      return satisfy(200, { success: true });
    }
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/seen$/.test(path))
      return satisfy(200, { updated: 0 });
    if (method === 'GET' && path === '/api/v1/quick-replies')
      return satisfy(200, {
        REPLY: [],
        PROCESS: [],
        ASSIGN: [],
        ESCALATE: [],
        HANDOVER: [],
        CLOSE: [],
        ...opts.quickReplies,
      });
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/escalate$/.test(path)) {
      // A manual Naikkan answers the Voice; the one who raised it keeps the chat.
      if (voice) {
        voice.status = 'RESPONDED';
        voice.conversationState = 'ACTIVE';
        voice.availableActions = ['MESSAGE'];
      }
      return satisfy(200, {
        id: voice?.id ?? 'voice-1',
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: 'RESPONDED',
        version: 4,
        currentHandlerId: null,
        handlerType: 'MANAGER',
      });
    }
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/severity$/.test(path)) {
      const body = route.request().postDataJSON() as { severity: MockVoice['severity'] };
      if (voice) voice.severity = body.severity;
      return satisfy(200, {
        id: voice?.id ?? 'voice-1',
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: voice?.status ?? 'OPEN',
        version: 4,
        currentHandlerId: null,
        handlerType: 'MANAGER',
      });
    }
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/remind$/.test(path))
      return satisfy(200, { success: true, reminded: 1 });
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/take-over$/.test(path)) {
      if (voice) {
        voice.currentHandler = {
          id: session.account.id,
          displayName: session.account.displayName,
        };
        voice.availableActions = ['MESSAGE', 'CLOSE'];
      }
      return satisfy(200, {
        id: voice?.id ?? 'voice-1',
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: voice?.status ?? 'IN_PROGRESS',
        version: 4,
        currentHandlerId: session.account.id,
        handlerType: 'MANAGER',
      });
    }
    // Lifecycle mutations
    // The rate endpoint is stateful: it records the rating on the latest
    // closure cycle, resolves the review state, and on reopen flips the voice
    // back into verification so the journey asserts post-mutation UI.
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/rate$/.test(path)) {
      const body = (await route.request().postDataJSON()) as {
        score: number;
        feedback?: string;
        reopen?: boolean;
      };
      const cycle = (voice?.closureCycles as Array<Record<string, unknown>> | undefined)?.at(-1);
      if (voice && cycle) {
        cycle.rating = {
          score: body.score,
          feedback: body.feedback ?? null,
          reopen: Boolean(body.reopen),
        };
        cycle.reviewState = body.reopen ? 'REJECTED' : 'ACCEPTED';
        cycle.reviewResolvedAt = new Date().toISOString();
        if (body.reopen) {
          cycle.reopenedAt = new Date().toISOString();
          voice.status = 'IN_PROGRESS';
          voice.availableActions = ['MESSAGE'];
        } else {
          voice.availableActions = [];
        }
      }
      return satisfy(200, {
        id: voice?.id ?? 'voice-1',
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: voice?.status ?? 'CLOSED',
        version: 4,
      });
    }
    if (
      method === 'POST' &&
      /\/api\/v1\/voices\/[^/]+\/(?:assignments|assignments\/reassign|respond|target|monitor|proceed|close)$/.test(
        path,
      )
    ) {
      const body = route.request().postDataJSON() as {
        text?: string;
        handlerAccountId?: string;
        days?: number;
        specialReason?: string;
      };
      if (voice) {
        voice.status = path.endsWith('/close')
          ? 'CLOSED'
          : path.endsWith('/proceed') ||
              path.endsWith('/target') ||
              (path.endsWith('/respond') &&
                (body.days !== undefined || body.specialReason !== undefined))
            ? 'IN_PROGRESS'
            : 'RESPONDED';
        voice.conversationState = voice.status === 'CLOSED' ? 'READ_ONLY' : 'ACTIVE';
        voice.availableActions =
          voice.status === 'RESPONDED'
            ? ['MESSAGE', 'PROCEED', body.handlerAccountId ? 'REASSIGN' : 'ASSIGN']
            : voice.status === 'IN_PROGRESS'
              ? body.specialReason !== undefined
                ? ['MESSAGE', 'SET_TARGET']
                : ['MESSAGE', 'CLOSE']
              : [];
        if (body.specialReason !== undefined) {
          voice.handlingTargets = [
            {
              id: 'target-special',
              cycleNumber: voice.handlingCycleNumber ?? 1,
              kind: 'SPECIAL',
              days: null,
              setAt: new Date().toISOString(),
              dueAt: null,
              specialReason: body.specialReason,
              state: 'SPECIAL',
            },
          ];
        }
        if (body.days !== undefined) {
          const now = new Date();
          const shifted = new Date(now.getTime() + 7 * 3600000);
          voice.handlingTargets = [
            {
              id: 'target-1',
              cycleNumber: voice.handlingCycleNumber ?? 1,
              days: body.days,
              setAt: now.toISOString(),
              dueAt: new Date(
                Date.UTC(
                  shifted.getUTCFullYear(),
                  shifted.getUTCMonth(),
                  shifted.getUTCDate() + body.days + 1,
                ) -
                  7 * 3600000 -
                  1,
              ).toISOString(),
              state: 'ON_TRACK',
            },
          ];
        }
        if (body.text && (path.endsWith('/respond') || path.endsWith('/assignments'))) {
          sentThreadMessages[voice.id] = [
            {
              id: 'process-first',
              text: body.text,
              createdAt: new Date().toISOString(),
              senderId: session.account.id,
              senderAccountKind: session.account.accountKind,
              sender: {
                kind: session.account.accountKind,
                displayName: session.account.displayName,
              },
              attachments: [],
            },
          ];
        }
      }
      return satisfy(200, {
        id: voice?.id ?? 'voice-1',
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: voice?.status ?? 'RESPONDED',
        version: 4,
      });
    }
    if (method === 'POST' && /\/api\/v1\/voices\/[^/]+\/closure-evidence$/.test(path)) {
      return satisfy(200, {
        id: 'att-evidence',
        purpose: 'CLOSURE_EVIDENCE',
        mimeType: 'image/png',
        size: 68,
        state: 'READY',
        createdAt: new Date().toISOString(),
      });
    }

    // Sedang tidak masuk
    const awayStatus = () => ({
      eligible: true,
      current: awayPeriod,
      candidates: opts.awayCandidates ?? [],
    });
    if (method === 'GET' && path === '/api/v1/me/away') return satisfy(200, awayStatus());
    if (method === 'POST' && path === '/api/v1/me/away') {
      const body = route.request().postDataJSON() as {
        startsOn: string;
        endsOn: string;
        substituteId: string;
      };
      const substitute = (opts.awayCandidates ?? []).find((item) => item.id === body.substituteId);
      awayPeriod = {
        id: '44444444-4444-4444-8444-444444444444',
        startsOn: body.startsOn,
        endsOn: body.endsOn,
        active: true,
        substitute: { id: body.substituteId, displayName: substitute?.displayName ?? 'Pengganti' },
      };
      return satisfy(200, awayStatus());
    }
    if (method === 'POST' && path === '/api/v1/me/away/end') {
      awayPeriod = null;
      return satisfy(200, awayStatus());
    }

    // Drafts
    if (method === 'GET' && path === '/api/v1/drafts/position-options')
      return satisfy(200, opts.positionOptions ?? { required: false, sections: [], last: null });
    if (method === 'GET' && path === '/api/v1/drafts')
      return satisfy(200, { items: [draftFixture(voice)], nextCursor: null });
    if (method === 'POST' && path === '/api/v1/drafts') {
      savedDraft = {
        ...(draftFixture(voice) as Record<string, unknown>),
        ...route.request().postDataJSON(),
      };
      return satisfy(201, savedDraft);
    }
    const draftPreviewMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)\/preview$/);
    if (method === 'GET' && draftPreviewMatch)
      return satisfy(200, opts.draftPreview ?? { ...previewFixture(), ...(savedDraft ?? {}) });
    const draftClassifyMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)\/classify$/);
    if (method === 'POST' && draftClassifyMatch)
      return satisfy(
        200,
        opts.classification ?? {
          source: 'AI',
          category: 'SAFETY',
          severity: 'HIGH',
          confidence: 0.9,
          rationaleCode: 'CLEAR_HAZARD',
        },
      );
    const draftManualMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)\/manual-classification$/);
    if (method === 'POST' && draftManualMatch)
      return satisfy(200, {
        source: 'MANUAL_FALLBACK',
        category: 'SAFETY',
        severity: 'MEDIUM',
        confidence: 1,
        rationaleCode: 'MANUAL',
      });
    const draftLocationMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)\/location-review$/);
    if (method === 'GET' && draftLocationMatch) return satisfy(200, opts.locationReview ?? null);
    if (method === 'POST' && draftLocationMatch)
      return satisfy(
        200,
        opts.locationReview ?? {
          id: 'lr-1',
          completeness: 'COMPLETE',
          warning: null,
          questions: [],
          contentHash: 'c'.repeat(64),
        },
      );
    const draftAttachmentsMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)\/attachments$/);
    if (method === 'POST' && draftAttachmentsMatch) {
      return satisfy(200, {
        id: 'att-draft',
        purpose: 'VOICE',
        mimeType: 'image/png',
        size: 68,
        state: 'READY',
        createdAt: new Date().toISOString(),
      });
    }
    const draftAttachmentRemove = path.match(/^\/api\/v1\/drafts\/([^/]+)\/attachments\/([^/]+)$/);
    if (method === 'DELETE' && draftAttachmentRemove) return satisfy(200, { success: true });
    const draftSubmitMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)\/submit$/);
    if (method === 'POST' && draftSubmitMatch)
      return satisfy(200, {
        id: voice?.id ?? 'voice-1',
        displayId: voice?.displayId ?? 'CARE-202608-000001',
        status: 'OPEN',
      });
    const draftMatch = path.match(/^\/api\/v1\/drafts\/([^/]+)$/);
    if (method === 'GET' && draftMatch)
      return satisfy(200, savedDraft ?? opts.draft ?? draftFixture(voice));
    if (method === 'PATCH' && draftMatch) {
      const previous = savedDraft ?? opts.draft ?? (draftFixture(voice) as Record<string, unknown>);
      savedDraft = {
        ...previous,
        ...route.request().postDataJSON(),
        version: Number(previous.version) + 1,
      };
      return satisfy(200, savedDraft);
    }
    if (method === 'DELETE' && draftMatch) return satisfy(200, { success: true });

    // Notifications
    if (method === 'GET' && path === '/api/v1/notifications')
      return satisfy(200, opts.notifications ?? notificationPageFixture());
    if (method === 'GET' && path === '/api/v1/notifications/unread-count')
      return satisfy(200, { count: opts.unread ?? 2 });
    if (method === 'PATCH' && path === '/api/v1/notifications/read-all')
      return satisfy(200, { updated: 1 });
    const readMatch = path.match(/^\/api\/v1\/notifications\/([^/]+)\/read$/);
    if (method === 'PATCH' && readMatch) return satisfy(200, { success: true });

    // Push
    if (method === 'GET' && path === '/api/v1/notifications/push/public-key') {
      const push = opts.push ?? {};
      return satisfy(200, {
        publicKey: push.publicKey ?? null,
        configured: push.configured ?? false,
      });
    }
    if (method === 'GET' && path === '/api/v1/notifications/push/status') {
      const push = opts.push ?? {};
      return satisfy(200, {
        configured: push.configured ?? false,
        subscriptions: push.status?.subscriptions ?? [],
      });
    }
    if (method === 'POST' && path === '/api/v1/notifications/push/subscriptions') {
      const body = await route.request().postDataJSON();
      return satisfy(200, { id: 'sub-1', active: true, installationId: body?.installationId });
    }
    const unsubscribeMatch = path.match(/^\/api\/v1\/notifications\/push\/subscriptions\/([^/]+)$/);
    if (method === 'DELETE' && unsubscribeMatch) return satisfy(200, { success: true });

    return satisfy(404, errorBody('NOT_FOUND'));
  });

  await page
    .context()
    .route('**/api/v1/media/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: opts.mediaBody ?? PNG_1x1 }),
    );
}

/** Legacy thin wrapper used by earlier specs: a Member session + one voice. */
export async function mockApi(page: Page, voice: MockVoice) {
  await mockWorkforceApi(page, { voice });
}

export {
  accountFixtures,
  auditFixture,
  baseVoiceItem,
  importPreviewFixture,
  voiceDetail,
  notificationPageFixture,
};
