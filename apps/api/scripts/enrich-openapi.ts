import { dashboardParameters, dashboardSchemas } from './dashboard-openapi';
import {
  tftNoBodyOperations,
  tftOptionalIdempotency,
  tftQueryParameters,
  tftRequestBodies,
  tftResponses,
  tftSchemas,
} from './tft-openapi';
import type { OpenAPIObject } from '@nestjs/swagger';

type MutableOperation = Record<string, any>;

const errorExamples: Record<string, { code: string; message: string }> = {
  '400': { code: 'VALIDATION_ERROR', message: 'Request validation failed' },
  '401': { code: 'UNAUTHENTICATED', message: 'Authentication is required' },
  '404': { code: 'NOT_FOUND', message: 'Resource not found' },
  '409': { code: 'VERSION_CONFLICT', message: 'The resource changed; reload and retry' },
  '422': { code: 'MANUAL_CLASSIFICATION_REQUIRED', message: 'Manual classification is required' },
  '429': { code: 'RATE_LIMITED', message: 'Too many requests; try again later' },
};

export function enrichOpenApi(document: OpenAPIObject): OpenAPIObject {
  document.components ??= {};
  document.components.schemas = schemas as NonNullable<OpenAPIObject['components']>['schemas'];
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
      const operation = pathItem?.[method] as MutableOperation | undefined;
      if (!operation) continue;
      operation.parameters ??= [];
      for (const name of path.matchAll(/\{([^}]+)\}/g)) {
        if (!operation.parameters.some((parameter: MutableOperation) => parameter.name === name[1]))
          operation.parameters.push({
            name: name[1],
            in: 'path',
            required: true,
            schema: { type: 'string' },
          });
      }
      for (const parameter of queryParameters[operation.operationId] ?? [])
        if (!operation.parameters.some((existing: MutableOperation) => existing.name === parameter))
          operation.parameters.push({
            name: parameter,
            in: 'query',
            required: false,
            schema:
              parameter === 'limit'
                ? { type: 'integer', minimum: 1, maximum: 100 }
                : parameter === 'statusGroup'
                  ? { type: 'string', enum: ['ACTIVE', 'CLOSED', 'ALL'] }
                  : parameter === 'origin'
                    ? { type: 'string', enum: ['CARE', 'MIGRATED'] }
                    : parameter === 'due'
                      ? { type: 'string', enum: ['OVERDUE', 'SOON', 'SPECIAL'] }
                      : parameter === 'migrated'
                        ? { type: 'string', enum: ['true', 'false'] }
                        : parameter === 'download'
                          ? { type: 'string', enum: ['1'] }
                          : parameter === 'loggedIn'
                            ? { type: 'string', enum: ['true', 'false'] }
                            : parameter === 'responderLevel'
                              ? {
                                  type: 'string',
                                  enum: [
                                    'GROUP_LEADER',
                                    'SECTION_HEAD',
                                    'MANAGER',
                                    'DIVISION',
                                    'ANY',
                                  ],
                                }
                              : parameter === 'scope'
                                ? { type: 'string', enum: ['unit', 'team'] }
                                : parameter === 'action' &&
                                    operation.operationId === 'VoicesController_workItems'
                                  ? { type: 'string', enum: ['me', 'approve', 'closed'] }
                                  : { type: 'string' },
          });
      for (const parameter of tftQueryParameters[operation.operationId] ?? []) {
        operation.parameters = operation.parameters.filter(
          (existing: MutableOperation) => existing.name !== parameter.name,
        );
        operation.parameters.push({ in: 'query', required: false, ...parameter });
      }
      if (
        method !== 'get' &&
        ![
          '/api/v1/auth/login',
          '/api/v1/auth/login/start',
          '/api/v1/auth/password-reset/eligibility',
          '/api/v1/auth/password-reset',
        ].includes(path)
      ) {
        addHeader(operation, 'X-CSRF-Token', true, 'Session-bound CSRF token');
      }
      if (
        method !== 'get' &&
        (path.includes('/voices/') ||
          path.endsWith('/submit') ||
          idempotentOperations.has(operation.operationId)) &&
        !path.includes('attachments') &&
        !path.includes('closure-evidence')
      )
        addHeader(operation, 'Idempotency-Key', true, 'Unique key for safe mutation retries');
      if (tftOptionalIdempotency.has(operation.operationId))
        addHeader(operation, 'Idempotency-Key', false, 'Unique key for safe submit retries');
      const multipartSchema = multipartRequestSchema(operation.operationId);
      if (multipartSchema)
        operation.requestBody = {
          required: true,
          content: { 'multipart/form-data': { schema: multipartSchema } },
        };
      if (tftRequestBodies[operation.operationId])
        operation.requestBody = tftRequestBodies[operation.operationId];
      const hasMultipart = operation.requestBody?.content?.['multipart/form-data'];
      if (operation.operationId === 'AdminController_resetAiConfiguration')
        operation.requestBody = {
          required: true,
          content: { 'application/json': { schema: requestSchema(operation.operationId) } },
        };
      if (
        method !== 'get' &&
        method !== 'delete' &&
        !operation.requestBody &&
        !hasMultipart &&
        !noBodyOperations.has(operation.operationId) &&
        !tftNoBodyOperations.has(operation.operationId)
      )
        operation.requestBody = {
          required: true,
          content: {
            'application/json': { schema: requestSchema(operation.operationId) },
          },
        };
      for (const [status, example] of Object.entries(errorExamples)) {
        operation.responses[status] = {
          description: example.message,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorEnvelope' },
              example: { ...example, errors: [], correlationId: '01HZZEXAMPLECORRELATION' },
            },
          },
        };
      }
      for (const [status, response] of Object.entries(operation.responses) as [
        string,
        MutableOperation,
      ][]) {
        if (status.startsWith('2')) {
          const json = response.content?.['application/json'];
          if (json) json.schema = successSchema(operation.operationId);
          else if (!response.content)
            response.content = {
              'application/json': { schema: successSchema(operation.operationId) },
            };
        }
      }
    }
  }
  return document;
}

const adminVoiceFilters = [
  'search',
  'status',
  'statusGroup',
  'visibility',
  'severity',
  'area',
  'category',
  'handler',
  'from',
  'to',
  'origin',
];

const queryParameters: Record<string, string[]> = {
  AdminController_accounts: [
    'search',
    'kind',
    'status',
    'unitId',
    'position',
    'eligibility',
    'responderLevel',
    'division',
    'department',
    'section',
    'loggedIn',
    'cursor',
    'limit',
  ],
  AdminController_loginSummary: ['division', 'department'],
  AdminController_accountSummary: [
    'search',
    'kind',
    'status',
    'responderLevel',
    'division',
    'department',
    'section',
    'loggedIn',
  ],
  AdminController_responderSummary: ['division', 'department', 'section'],
  AdminController_issues: ['status', 'type', 'organizationUnitId', 'batchId', 'cursor', 'limit'],
  AdminController_resolutions: ['cursor', 'limit', 'type', 'status'],
  AdminController_auditEvents: [
    'cursor',
    'limit',
    'from',
    'to',
    'action',
    'result',
    'actorKind',
    'resourceType',
    'resourceId',
    'correlationId',
  ],
  ImportsController_list: ['cursor', 'limit', 'status'],
  ImportsController_changes: ['cursor', 'limit', 'filter'],
  OrganizationUnitsController_list: ['cursor', 'limit', 'search', 'division'],
  OrganizationUnitsController_divisions: ['search'],
  AdminCategoriesController_list: ['status'],
  GuidesController_file: ['download'],
  VoicesController_list: [
    'cursor',
    'limit',
    'search',
    'status',
    'statusGroup',
    'visibility',
    'severity',
    'area',
    'category',
    'handler',
    'from',
    'to',
    'sort',
    'due',
    'origin',
  ],
  AdminVoicesController_summary: adminVoiceFilters,
  AdminVoicesController_export: adminVoiceFilters,
  VoicesController_listMine: [
    'cursor',
    'limit',
    'search',
    'status',
    'statusGroup',
    'visibility',
    'severity',
    'area',
    'category',
    'handler',
    'from',
    'to',
    'sort',
  ],
  VoicesController_workItems: [
    'cursor',
    'limit',
    'search',
    'status',
    'statusGroup',
    'visibility',
    'severity',
    'area',
    'category',
    'from',
    'to',
    'unassigned',
    'handler',
    'due',
    'sort',
    'scope',
    'scopeMode',
    'directorate',
    'division',
    'department',
    'section',
    'action',
    'origin',
  ],
  VoicesController_listDrafts: ['cursor', 'limit'],
  VoicesController_dashboardGeneral: dashboardParameters,
  VoicesController_dashboardPrivate: dashboardParameters,
  VoicesController_dashboardMetadata: dashboardParameters,
  VoicesController_dashboardPreview: dashboardParameters,
  VoicesController_dashboardHandlers: dashboardParameters,
  VoicesController_dashboardMine: dashboardParameters,
  VoicesController_dashboardParticipation: dashboardParameters,
  VoicesController_timeline: ['cursor', 'limit', 'order'],
  VoicesController_messages: ['cursor', 'limit', 'order'],
  VoicesController_myHandovers: ['cursor', 'limit', 'search'],
  VoicesController_adminHandoverQueue: ['cursor', 'limit'],
  VoicesController_adminPicCandidates: ['search'],
  NotificationsController_list: ['cursor', 'limit'],
  DivisionAdminController_export: ['status', 'statusGroup', 'severity', 'due', 'from', 'to'],
  DivisionAccountsController_accounts: [
    'search',
    'status',
    'department',
    'section',
    'loggedIn',
    'cursor',
    'limit',
  ],
  DivisionAccountsController_loginSummary: ['department'],
};

const idempotentOperations = new Set([
  'AdminController_resetPassword',
  'AdminController_setStatus',
  'AdminController_defaultPic',
  'AdminController_unionAccount',
  'AdminController_setDivisionAdmin',
  'AdminController_updateAiConfiguration',
  'AdminController_resetAiConfiguration',
  'AdminCategoriesController_create',
  'AdminCategoriesController_update',
  'AdminCategoriesController_status',
  'AdminCategoryCorrectionsController_accept',
  'AdminCategoryCorrectionsController_dismiss',
  'AdminShopLocationsController_create',
  'AdminShopLocationsController_update',
  'AdminShopLocationsController_status',
  'ImportsController_confirm',
]);

const noBodyOperations = new Set([
  'VoicesController_markConversationRead',
  'VoicesController_markVoiceSeen',
  'AwayController_end',
  'VoicesController_remind',
  'AuthController_logout',
  'VoicesController_classify',
  'VoicesController_locationReview',
  'NotificationsController_readAll',
  'NotificationsController_read',
  'AdminController_accounts',
  'AdminController_accountSummary',
  'AdminController_loginSummary',
  'AdminVoicesController_summary',
  'AdminVoicesController_export',
  'AdminController_responderSummary',
  'AdminController_overview',
  'AdminController_accountDetail',
  'AdminController_resetPassword',
  'AdminController_issues',
  'AdminController_resolutions',
  'AdminController_sectionHeads',
  'AdminController_unionAccounts',
  'AdminController_divisionAdmins',
  'DivisionAdminController_overview',
  'DivisionAdminController_export',
  'DivisionAccountsController_accounts',
  'DivisionAccountsController_loginSummary',
  'AdminController_auditEvents',
  'AdminController_auditDetail',
  'AdminController_aiConfiguration',
  'AdminController_testAiConfiguration',
  'ImportsController_list',
  'ImportsController_detail',
  'ImportsController_changes',
  'OrganizationSnapshotsController_current',
  'OrganizationUnitsController_list',
  'OrganizationUnitsController_detail',
  'OrganizationUnitsController_divisions',
  'CategoriesController_list',
  'AdminCategoriesController_list',
  'AdminCategoriesController_detail',
  'AdminCategoriesController_history',
  'AdminGuidesController_list',
  'GuidesController_list',
  'GuidesController_file',
]);

function addHeader(
  operation: MutableOperation,
  name: string,
  required: boolean,
  description: string,
) {
  if (!operation.parameters.some((parameter: MutableOperation) => parameter.name === name))
    operation.parameters.push({
      name,
      in: 'header',
      required,
      description,
      schema: { type: 'string' },
    });
}

function successSchema(operationId: string) {
  if (operationId === 'VoicesController_detail')
    return {
      oneOf: [
        { $ref: '#/components/schemas/ReporterSelfVoiceDetail' },
        { $ref: '#/components/schemas/GeneralResponderVoiceDetail' },
        { $ref: '#/components/schemas/LeadershipGeneralVoiceDetail' },
        { $ref: '#/components/schemas/UnionAnonymousVoiceDetail' },
        { $ref: '#/components/schemas/UnionIdentifiedVoiceDetail' },
        { $ref: '#/components/schemas/AdminPrivateVoiceDetail' },
        { $ref: '#/components/schemas/AdminPrivateAnonymousVoiceDetail' },
      ],
      discriminator: {
        propertyName: 'audience',
        mapping: {
          REPORTER_SELF: '#/components/schemas/ReporterSelfVoiceDetail',
          GENERAL_RESPONDER: '#/components/schemas/GeneralResponderVoiceDetail',
          LEADERSHIP_GENERAL_READ_ONLY: '#/components/schemas/LeadershipGeneralVoiceDetail',
          UNION_ANONYMOUS: '#/components/schemas/UnionAnonymousVoiceDetail',
          UNION_IDENTIFIED: '#/components/schemas/UnionIdentifiedVoiceDetail',
          ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY: '#/components/schemas/AdminPrivateVoiceDetail',
          ADMIN_PRIVATE_ANONYMOUS_READ_ONLY:
            '#/components/schemas/AdminPrivateAnonymousVoiceDetail',
        },
      },
    };
  if (operationId === 'VoicesController_classify' || operationId === 'VoicesController_manual')
    return { $ref: '#/components/schemas/ClassificationPreview' };
  if (
    operationId === 'VoicesController_locationReview' ||
    operationId === 'VoicesController_getLocationReview'
  )
    return { $ref: '#/components/schemas/LocationReviewSnapshot' };
  if (
    operationId === 'VoicesController_dashboardGeneral' ||
    operationId === 'VoicesController_dashboardPrivate'
  )
    return {
      oneOf: [
        { $ref: '#/components/schemas/DashboardAggregate' },
        { $ref: '#/components/schemas/DashboardView' },
      ],
    };
  if (operationId === 'VoicesController_dashboardMetadata')
    return { $ref: '#/components/schemas/DashboardMetadata' };
  if (operationId === 'VoicesController_dashboardPreview')
    return { $ref: '#/components/schemas/DashboardPreview' };
  if (operationId === 'VoicesController_dashboardHandlers')
    return { $ref: '#/components/schemas/DashboardHandlers' };
  if (operationId === 'VoicesController_dashboardMine')
    return { $ref: '#/components/schemas/DashboardMine' };
  if (operationId === 'VoicesController_dashboardParticipation')
    return { $ref: '#/components/schemas/DashboardParticipation' };
  if (operationId === 'VoicesController_dashboardMember')
    return { $ref: '#/components/schemas/MemberDashboard' };
  if (operationId === 'VoicesController_listDrafts')
    return { $ref: '#/components/schemas/DraftListResponse' };
  if (
    operationId === 'ImportsController_preview' ||
    operationId === 'ImportsController_detail' ||
    operationId === 'ImportsController_correctRow'
  )
    return { $ref: '#/components/schemas/OrganizationImportPreview' };
  if (operationId === 'HealthController_health') return { $ref: '#/components/schemas/Health' };
  if (operationId === 'HealthController_ready') return { $ref: '#/components/schemas/Readiness' };
  if (operationId === 'HealthController_release') return { $ref: '#/components/schemas/Release' };
  if (operationId === 'AuthController_csrf') return { $ref: '#/components/schemas/CsrfToken' };
  if (operationId === 'AuthController_login') return { $ref: '#/components/schemas/LoginResponse' };
  if (operationId === 'AuthController_session')
    return { $ref: '#/components/schemas/SessionResponse' };
  const mapping: Record<string, string> = {
    AdminController_overview: 'AdminOverview',
    AdminController_accounts: 'AccountSummaryList',
    AdminController_loginSummary: 'AccountLoginSummary',
    AdminController_responderSummary: 'ResponderLoginSummary',
    AdminController_accountDetail: 'AccountSummary',
    AdminController_resetPassword: 'AccountResetResponse',
    AdminController_setStatus: 'AccountSummary',
    AdminController_auditEvents: 'AuditEventList',
    AdminController_auditDetail: 'AuditEvent',
    AdminController_defaultPic: 'RouteMappingResponse',
    AdminController_issues: 'RemediationIssueList',
    AdminController_resolutions: 'RemediationResolutionList',
    AdminController_sectionHeads: 'SectionHeadCandidateList',
    AdminController_unionAccount: 'UnionProvisionResponse',
    AdminController_unionAccounts: 'UnionAccountList',
    AdminController_divisionAdmins: 'DivisionAdminList',
    AdminController_setDivisionAdmin: 'DivisionAdminProvisionResponse',
    DivisionAdminController_overview: 'DivisionOverview',
    DivisionAdminController_export: 'MediaBinary',
    AdminVoicesController_summary: 'AdminVoiceSummary',
    AdminVoicesController_export: 'MediaBinary',
    AdminController_accountSummary: 'AccountOverviewSummary',
    DivisionAccountsController_accounts: 'AccountSummaryList',
    DivisionAccountsController_loginSummary: 'AccountLoginSummary',
    AdminController_aiConfiguration: 'AiConfigurationResponse',
    AdminController_updateAiConfiguration: 'AiConfigurationResponse',
    AdminController_resetAiConfiguration: 'AiConfigurationResponse',
    AdminController_testAiConfiguration: 'AiConfigurationTestResponse',
    ImportsController_detail: 'OrganizationImportPreview',
    ImportsController_preview: 'OrganizationImportPreview',
    OrganizationSnapshotsController_current: 'OrganizationSnapshot',
    OrganizationUnitsController_list: 'OrganizationUnitList',
    OrganizationUnitsController_detail: 'OrganizationUnit',
    OrganizationUnitsController_divisions: 'StringList',
    CategoriesController_list: 'GeneralVoiceCategoryPublicList',
    AdminCategoriesController_list: 'GeneralVoiceCategoryAdminList',
    AdminCategoriesController_detail: 'GeneralVoiceCategoryAdmin',
    AdminCategoriesController_history: 'GeneralVoiceCategoryRevisionList',
    AdminCategoriesController_create: 'GeneralVoiceCategoryAdmin',
    AdminCategoriesController_update: 'GeneralVoiceCategoryAdmin',
    AdminCategoriesController_status: 'GeneralVoiceCategoryAdmin',
    AdminShopLocationsController_list: 'ShopLocationAdminList',
    AdminShopLocationsController_unmatched: 'ShopLocationUnmatchedList',
    AdminShopLocationsController_create: 'ShopLocationAdmin',
    AdminShopLocationsController_update: 'ShopLocationAdmin',
    AdminShopLocationsController_status: 'ShopLocationAdmin',
    AdminEscalationSettingsController_get: 'EscalationSettings',
    AdminCategoryCorrectionsController_list: 'CategoryCorrectionList',
    AdminCategoryCorrectionsController_accept: 'CategoryCorrectionDecisionResponse',
    AdminCategoryCorrectionsController_dismiss: 'CategoryCorrectionDecisionResponse',
    AwayController_get: 'AwayStatus',
    AwayController_set: 'AwayStatus',
    AwayController_end: 'AwayStatus',
    GuidesController_list: 'GuideList',
    GuidesController_file: 'MediaBinary',
    AdminGuidesController_list: 'AdminGuideList',
    AdminGuidesController_create: 'AdminGuide',
    AdminGuidesController_createVideo: 'AdminGuide',
    AdminGuidesController_update: 'AdminGuide',
    AdminGuidesController_replaceFile: 'AdminGuide',
    AdminGuidesController_reorder: 'AdminGuideList',
    AdminGuidesController_delete: 'IdResponse',
    AdminEscalationSettingsController_calendar: 'EscalationSettings',
    AdminEscalationSettingsController_addException: 'EscalationSettings',
    AdminEscalationSettingsController_removeException: 'EscalationSettings',
    AdminEscalationSettingsController_deadlines: 'EscalationSettings',
    AuthController_changePassword: 'SuccessResponse',
    AuthController_startLogin: 'LoginStartResponse',
    AuthController_resetEligibility: 'ResetEligibilityResponse',
    AuthController_resetPassword: 'SuccessResponse',
    AuthController_logout: 'SuccessResponse',
    ImportsController_changes: 'OrganizationChangeList',
    ImportsController_confirm: 'ImportQueuedResponse',
    ImportsController_list: 'OrganizationImportList',
    MetricsController_metrics: 'MetricsText',
    NotificationsController_list: 'NotificationPage',
    NotificationsController_publicKey: 'PushPublicKeyResponse',
    NotificationsController_read: 'SuccessResponse',
    NotificationsController_readAll: 'UpdatedCountResponse',
    NotificationsController_status: 'PushStatusResponse',
    NotificationsController_subscribe: 'PushSubscriptionResponse',
    NotificationsController_unread: 'UnreadCountResponse',
    NotificationsController_unsubscribe: 'SuccessResponse',
    VoicesController_addDraftAttachment: 'AttachmentResponse',
    VoicesController_ask: 'VoiceMutationResponse',
    VoicesController_monitor: 'VoiceMutationResponse',
    VoicesController_respond: 'VoiceMutationResponse',
    VoicesController_setTarget: 'VoiceMutationResponse',
    VoicesController_assign: 'VoiceMutationResponse',
    VoicesController_assignmentCandidates: 'AssignmentCandidateList',
    VoicesController_takeOver: 'VoiceMutationResponse',
    VoicesController_escalate: 'VoiceMutationResponse',
    VoicesController_changeSeverity: 'VoiceMutationResponse',
    VoicesController_remind: 'RemindResponse',
    VoicesController_markConversationRead: 'SuccessResponse',
    VoicesController_markVoiceSeen: 'UpdatedCountResponse',
    QuickRepliesController_list: 'QuickReplyGroups',
    AdminQuickRepliesController_list: 'AdminQuickReplyList',
    AdminQuickRepliesController_create: 'AdminQuickReplyList',
    AdminQuickRepliesController_update: 'AdminQuickReplyList',
    AdminQuickRepliesController_reorder: 'AdminQuickReplyList',
    AdminQuickRepliesController_delete: 'IdResponse',
    VoicesController_monitoringOptions: 'MonitoringOptions',
    VoicesController_close: 'ClosureResponse',
    VoicesController_reportDone: 'VoiceMutationResponse',
    VoicesController_closeOnBehalf: 'VoiceMutationResponse',
    VoicesController_adminCloseOnBehalf: 'VoiceMutationResponse',
    VoicesController_approveClosure: 'VoiceMutationResponse',
    VoicesController_returnClosure: 'VoiceMutationResponse',
    VoicesController_conversations: 'ConversationList',
    VoicesController_createDraft: 'VoiceDraftResponse',
    VoicesController_deleteDraft: 'SuccessResponse',
    VoicesController_evidence: 'AttachmentResponse',
    VoicesController_getDraft: 'VoiceDraftResponse',
    VoicesController_draftPositionOptions: 'DraftPositionOptions',
    VoicesController_handover: 'VoiceMutationResponse',
    VoicesController_requestAdminHandover: 'VoiceMutationResponse',
    VoicesController_adminHandoverQueue: 'AdminHandoverQueue',
    VoicesController_adminHandoverDetail: 'AdminHandoverDetail',
    VoicesController_adminHandoverOptions: 'AdminHandoverOptions',
    VoicesController_adminHandoversForVoice: 'AdminHandoverHistory',
    VoicesController_resolveAdminHandover: 'VoiceMutationResponse',
    VoicesController_adminPicCandidates: 'AdminPicCandidates',
    VoicesController_adminPicHandover: 'VoiceMutationResponse',
    VoicesController_returnAdminHandover: 'VoiceMutationResponse',
    VoicesController_handoverOptions: 'HandoverOptionsResponse',
    VoicesController_handovers: 'HandoverHistoryResponse',
    VoicesController_list: 'VoiceListResponse',
    VoicesController_listMine: 'VoiceListResponse',
    VoicesController_mediaFile: 'MediaBinary',
    VoicesController_message: 'MessageResponse',
    VoicesController_messages: 'MessagePage',
    VoicesController_myHandovers: 'MyHandoverPage',
    VoicesController_previewDraft: 'VoiceDraftPreview',
    VoicesController_confirmShop: 'VoiceDraftPreview',
    VoicesController_proceed: 'VoiceMutationResponse',
    VoicesController_rate: 'RatingResponse',
    VoicesController_reassign: 'VoiceMutationResponse',
    VoicesController_removeDraftAttachment: 'SuccessResponse',
    VoicesController_submit: 'VoiceSubmittedResponse',
    VoicesController_timeline: 'TimelinePage',
    VoicesController_updateDraft: 'VoiceDraftResponse',
    VoicesController_workItems: 'VoiceListResponse',
  };
  const schema = mapping[operationId] ?? tftResponses[operationId];
  if (!schema) throw new Error(`Missing explicit OpenAPI response schema for ${operationId}`);
  return { $ref: `#/components/schemas/${schema}` };
}

function requestSchema(operationId: string) {
  const mapping: Record<string, string> = {
    VoicesController_createDraft: 'VoiceDraftRequest',
    VoicesController_updateDraft: 'VoiceDraftPatchRequest',
    VoicesController_manual: 'ManualClassificationRequest',
    VoicesController_submit: 'SubmitVoiceRequest',
    VoicesController_assign: 'AssignmentRequest',
    VoicesController_reassign: 'AssignmentRequest',
    VoicesController_takeOver: 'TakeOverRequest',
    VoicesController_escalate: 'EscalateRequest',
    VoicesController_changeSeverity: 'SeverityChangeRequest',
    VoicesController_handover: 'HandoverRequest',
    VoicesController_requestAdminHandover: 'AdminHandoverNoteRequest',
    VoicesController_resolveAdminHandover: 'AdminHandoverDecisionRequest',
    VoicesController_adminPicHandover: 'AdminPicHandoverRequest',
    VoicesController_returnAdminHandover: 'AdminHandoverNoteRequest',
    AdminController_defaultPic: 'AccountSelectionRequest',
    AdminController_unionAccount: 'UnionAccountRequest',
    AdminController_setDivisionAdmin: 'DivisionAdminRequest',
    AdminController_setStatus: 'AccountStatusRequest',
    AdminController_updateAiConfiguration: 'AiConfigurationUpdateRequest',
    AdminController_resetAiConfiguration: 'AiConfigurationResetRequest',
    AdminCategoriesController_create: 'GeneralVoiceCategoryCreateRequest',
    AdminCategoriesController_update: 'GeneralVoiceCategoryUpdateRequest',
    AdminCategoriesController_status: 'GeneralVoiceCategoryStatusRequest',
    AdminCategoryCorrectionsController_accept: 'CategoryCorrectionAcceptRequest',
    AdminCategoryCorrectionsController_dismiss: 'CategoryCorrectionDismissRequest',
    AdminShopLocationsController_create: 'ShopLocationCreateRequest',
    AdminShopLocationsController_update: 'ShopLocationUpdateRequest',
    AdminShopLocationsController_status: 'ShopLocationStatusRequest',
    AdminEscalationSettingsController_calendar: 'WorkingCalendarUpdateRequest',
    AwayController_set: 'AwayRequest',
    AdminGuidesController_update: 'GuideUpdateRequest',
    AdminGuidesController_createVideo: 'GuideVideoRequest',
    AdminGuidesController_reorder: 'GuideOrderRequest',
    AdminQuickRepliesController_create: 'QuickReplyCreateRequest',
    AdminQuickRepliesController_update: 'QuickReplyUpdateRequest',
    AdminQuickRepliesController_reorder: 'QuickReplyOrderRequest',
    AdminEscalationSettingsController_addException: 'CalendarExceptionRequest',
    AdminEscalationSettingsController_deadlines: 'EscalationDeadlinesRequest',
    VoicesController_confirmShop: 'ShopConfirmationRequest',
    ImportsController_confirm: 'ConfirmImportRequest',
    ImportsController_correctRow: 'OrganizationRowCorrection',
    AuthController_login: 'LoginRequest',
    AuthController_changePassword: 'ChangePasswordRequest',
    NotificationsController_subscribe: 'PushSubscriptionRequest',
    VoicesController_ask: 'VoiceTextMutationRequest',
    VoicesController_monitor: 'VersionedMutationRequest',
    VoicesController_proceed: 'HandlingTargetRequest',
    VoicesController_setTarget: 'HandlingTargetRequest',
    VoicesController_respond: 'VoiceRespondRequest',
    VoicesController_close: 'CloseVoiceRequest',
    VoicesController_reportDone: 'CloseVoiceRequest',
    VoicesController_closeOnBehalf: 'CloseVoiceRequest',
    VoicesController_adminCloseOnBehalf: 'CloseVoiceRequest',
    VoicesController_approveClosure: 'VersionedMutationRequest',
    VoicesController_returnClosure: 'VoiceTextMutationRequest',
    VoicesController_rate: 'RatingRequest',
  };
  const schema = mapping[operationId];
  if (!schema) throw new Error(`Missing explicit OpenAPI request schema for ${operationId}`);
  return { $ref: `#/components/schemas/${schema}` };
}

function multipartRequestSchema(operationId: string) {
  const mapping: Record<string, string> = {
    ImportsController_preview: 'OrganizationFileUploadRequest',
    AdminGuidesController_create: 'GuideUploadRequest',
    AdminGuidesController_replaceFile: 'GuideFileRequest',
    VoicesController_addDraftAttachment: 'ImageUploadRequest',
    VoicesController_evidence: 'ImageUploadRequest',
    VoicesController_message: 'MessageUploadRequest',
  };
  return mapping[operationId]
    ? { $ref: `#/components/schemas/${mapping[operationId]}` }
    : undefined;
}

const baseVoiceProperties = {
  id: { type: 'string', format: 'uuid' },
  displayId: { type: 'string', example: 'CARE-202608-000001' },
  audience: { type: 'string' },
  visibility: { type: 'string', enum: ['GENERAL', 'PRIVATE'] },
  area: {
    type: 'string',
    enum: ['KARAWANG_1', 'KARAWANG_2', 'KARAWANG_3', 'SUNTER_1', 'SUNTER_2'],
  },
  locationDetail: { type: 'string' },
  title: { type: 'string' },
  detail: { type: 'string' },
  category: {
    type: 'string',
    nullable: true,
  },
  categoryNameSnapshot: { type: 'string', nullable: true },
  classificationCategory: {
    type: 'object',
    nullable: true,
    required: ['key', 'name'],
    properties: {
      key: { type: 'string' },
      name: { type: 'string', nullable: true },
    },
  },
  severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
  status: { type: 'string', enum: ['OPEN', 'RESPONDED', 'IN_PROGRESS', 'CLOSED'] },
  version: { type: 'integer', minimum: 1 },
  // Platform a migrated Voice came from; null for Voices sent in CARE.
  legacySource: { type: 'string', nullable: true },
  submittedAt: { type: 'string', format: 'date-time' },
  updatedAt: { type: 'string', format: 'date-time' },
  classificationSource: {
    type: 'string',
    nullable: true,
    enum: ['AI', 'MANUAL_FALLBACK'],
  },
  availableActions: { type: 'array', items: { type: 'string' } },
  participants: { type: 'array', items: { $ref: '#/components/schemas/ConversationParticipant' } },
  handlingCycleNumber: { type: 'integer' },
  handlingTargets: { type: 'array', items: { $ref: '#/components/schemas/HandlingTarget' } },
  conversationState: {
    type: 'string',
    enum: ['UNAVAILABLE', 'ACTIVE', 'READ_ONLY'],
  },
  closureCycles: {
    type: 'array',
    items: { $ref: '#/components/schemas/ClosureCycleResponse' },
  },
  routeOwner: {
    type: 'object',
    required: ['id', 'displayName'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayName: { type: 'string' },
    },
  },
  currentHandler: {
    type: 'object',
    nullable: true,
    required: ['id', 'displayName'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayName: { type: 'string' },
    },
  },
  // Tiered Voices nobody processes yet: who holds the current level, so the
  // PIC line names them instead of the route Manager.
  holderNames: { type: 'array', items: { type: 'string' } },
  attachments: {
    type: 'array',
    items: { $ref: '#/components/schemas/AttachmentResponse' },
  },
  locationReview: {
    allOf: [{ $ref: '#/components/schemas/LocationReviewSnapshot' }],
    nullable: true,
  },
  // The PIC reported a Medium+ Voice done; the levels above approve in turn and
  // the last one closes it. The reporter sees no steps, only that it waits.
  closureApproval: {
    type: 'object',
    nullable: true,
    required: ['reportedAt', 'steps'],
    properties: {
      reportedAt: { type: 'string', format: 'date-time' },
      // Handlers only: the PIC's report, which becomes the closure note.
      reportedBy: { type: 'string', nullable: true },
      note: { type: 'string', nullable: true },
      evidence: { type: 'array', items: { $ref: '#/components/schemas/AttachmentResponse' } },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          required: ['level', 'names', 'state', 'dueAt', 'late'],
          properties: {
            level: { type: 'string', enum: ['SECTION_HEAD', 'MANAGER', 'DIVISION'] },
            names: { type: 'array', items: { type: 'string' } },
            state: { type: 'string', enum: ['APPROVED', 'PENDING', 'NEXT'] },
            dueAt: { type: 'string', format: 'date-time', nullable: true },
            late: { type: 'boolean' },
          },
        },
      },
    },
  },
};

const shopVoiceProperties = {
  // Tiered categories (ADR-0059): the level holding the Voice; null on the classic route.
  tierLevel: {
    type: 'string',
    enum: ['GROUP_LEADER', 'SECTION_HEAD', 'MANAGER', 'DIVISION'],
    nullable: true,
  },
  // Fasilitas Kerja reported from another department's shop.
  outsideReporter: { type: 'boolean' },
  // End of the current holder's window; responders and admins only.
  tierDueAt: { type: 'string', format: 'date-time', nullable: true },
  // Tahap penanganan for responders on tiered Voices.
  tierStages: {
    type: 'array',
    items: {
      type: 'object',
      required: ['level', 'state', 'names'],
      properties: {
        level: { type: 'string', enum: ['GROUP_LEADER', 'SECTION_HEAD', 'MANAGER', 'DIVISION'] },
        state: { type: 'string', enum: ['DONE', 'LATE', 'CURRENT', 'NEXT'] },
        names: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  unreadMessages: {
    type: 'integer',
    minimum: 0,
    description: 'Messages from others since the viewer last opened the conversation.',
  },
  shopLocation: {
    type: 'object',
    nullable: true,
    required: ['department', 'source'],
    properties: {
      department: { type: 'string' },
      source: {
        type: 'string',
        nullable: true,
        enum: ['ALIAS', 'AI', 'REPORTER_CONFIRMED', 'REPORTER_NOT_SHOP', 'NO_MATCH', null],
      },
    },
  },
};

const sessionBaseSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'account',
    'workforceProfile',
    'unionProfile',
    'capabilities',
    'scopes',
    'sessionId',
    'passwordChangeRequired',
    'passwordUpdateSuggested',
  ],
  properties: {
    account: { $ref: '#/components/schemas/SessionAccount' },
    workforceProfile: {
      allOf: [{ $ref: '#/components/schemas/SessionWorkforceProfile' }],
      nullable: true,
    },
    unionProfile: {
      allOf: [{ $ref: '#/components/schemas/SessionUnionProfile' }],
      nullable: true,
    },
    capabilities: {
      type: 'array',
      items: { $ref: '#/components/schemas/Capability' },
    },
    scopes: {
      type: 'object',
      additionalProperties: false,
      required: ['overview', 'detail', 'action'],
      properties: {
        overview: { type: 'array', items: { $ref: '#/components/schemas/OverviewScope' } },
        detail: { type: 'array', items: { $ref: '#/components/schemas/DetailScope' } },
        action: { type: 'array', items: { $ref: '#/components/schemas/ActionScope' } },
      },
    },
    sessionId: { type: 'string', format: 'uuid' },
    passwordChangeRequired: { type: 'boolean' },
    passwordUpdateSuggested: { type: 'boolean' },
  },
};

const schemas: Record<string, any> = {
  StringList: { type: 'array', items: { type: 'string' } },
  GeneralVoiceCategoryPublic: {
    type: 'object',
    required: ['id', 'key', 'name'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      key: { type: 'string' },
      name: { type: 'string' },
    },
  },
  GeneralVoiceCategoryPublicList: {
    type: 'array',
    items: { $ref: '#/components/schemas/GeneralVoiceCategoryPublic' },
  },
  GeneralVoiceCategoryRouteInput: {
    type: 'object',
    required: ['mode'],
    additionalProperties: false,
    properties: {
      mode: {
        type: 'string',
        enum: ['FIXED_DEPARTMENT', 'RELATED_REPORTER_DEPARTMENT', 'LOCATION_OWNER_DEPARTMENT'],
      },
      organizationUnitId: { type: 'string', format: 'uuid' },
    },
  },
  GeneralVoiceCategoryCreateRequest: {
    type: 'object',
    required: ['name', 'definition', 'examples', 'route'],
    additionalProperties: false,
    properties: {
      name: { type: 'string' },
      definition: { type: 'string' },
      examples: { type: 'array', items: { type: 'string' } },
      route: { $ref: '#/components/schemas/GeneralVoiceCategoryRouteInput' },
    },
  },
  GeneralVoiceCategoryUpdateRequest: {
    allOf: [
      { $ref: '#/components/schemas/GeneralVoiceCategoryCreateRequest' },
      {
        type: 'object',
        required: ['expectedVersion'],
        properties: { expectedVersion: { type: 'integer', minimum: 1 } },
      },
    ],
  },
  GeneralVoiceCategoryStatusRequest: {
    type: 'object',
    required: ['status', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      status: { type: 'string', enum: ['ACTIVE', 'ARCHIVED'] },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  CategoryCorrectionAcceptRequest: {
    type: 'object',
    required: ['example', 'expectedCategoryKey'],
    additionalProperties: false,
    properties: {
      example: { type: 'string', minLength: 1, maxLength: 1000 },
      expectedCategoryKey: { type: 'string', minLength: 1, maxLength: 80 },
    },
  },
  CategoryCorrectionDismissRequest: {
    type: 'object',
    required: ['expectedCategoryKey'],
    additionalProperties: false,
    properties: { expectedCategoryKey: { type: 'string', minLength: 1, maxLength: 80 } },
  },
  CategoryCorrectionDecisionResponse: {
    type: 'object',
    required: ['voiceId', 'decision', 'categoryKey', 'revision'],
    additionalProperties: false,
    properties: {
      voiceId: { type: 'string', format: 'uuid' },
      decision: { type: 'string', enum: ['ACCEPTED', 'DISMISSED'] },
      categoryKey: { type: 'string' },
      revision: { type: 'integer', nullable: true },
    },
  },
  CategoryCorrectionList: {
    type: 'object',
    required: ['total', 'items'],
    additionalProperties: false,
    properties: {
      total: { type: 'integer', minimum: 0 },
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: [
            'voiceId',
            'displayId',
            'title',
            'detail',
            'area',
            'locationDetail',
            'submittedAt',
            'changedAt',
            'from',
            'to',
            'classificationSource',
            'handoverNote',
            'canAccept',
          ],
          additionalProperties: false,
          properties: {
            voiceId: { type: 'string', format: 'uuid' },
            displayId: { type: 'string' },
            title: { type: 'string' },
            detail: { type: 'string' },
            area: { type: 'string' },
            locationDetail: { type: 'string' },
            submittedAt: { type: 'string', format: 'date-time' },
            changedAt: { type: 'string', format: 'date-time' },
            from: {
              type: 'object',
              required: ['key', 'name'],
              additionalProperties: false,
              properties: { key: { type: 'string' }, name: { type: 'string' } },
            },
            to: {
              type: 'object',
              required: ['key', 'name'],
              additionalProperties: false,
              properties: { key: { type: 'string' }, name: { type: 'string' } },
            },
            classificationSource: {
              type: 'string',
              enum: ['AI', 'MANUAL_FALLBACK'],
              nullable: true,
            },
            handoverNote: { type: 'string', nullable: true },
            canAccept: { type: 'boolean' },
          },
        },
      },
    },
  },
  GeneralVoiceCategoryAdmin: {
    type: 'object',
    required: [
      'id',
      'key',
      'status',
      'version',
      'name',
      'definition',
      'examples',
      'revision',
      'route',
      'updatedAt',
    ],
    additionalProperties: true,
    properties: {
      id: { type: 'string', format: 'uuid' },
      key: { type: 'string' },
      status: { type: 'string', enum: ['ACTIVE', 'ARCHIVED'] },
      version: { type: 'integer' },
      name: { type: 'string' },
      definition: { type: 'string' },
      examples: { type: 'array', items: { type: 'string' } },
      revision: { type: 'integer' },
      route: { type: 'object', additionalProperties: true },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  GeneralVoiceCategoryAdminList: {
    type: 'array',
    items: { $ref: '#/components/schemas/GeneralVoiceCategoryAdmin' },
  },
  GeneralVoiceCategoryRevisionList: {
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  },
  ErrorEnvelope: {
    type: 'object',
    required: ['code', 'message', 'errors', 'correlationId'],
    properties: {
      code: { type: 'string' },
      message: { type: 'string' },
      errors: { type: 'array', items: { $ref: '#/components/schemas/FieldError' } },
      correlationId: { type: 'string' },
      meta: { type: 'object', additionalProperties: true },
    },
  },
  FieldError: {
    type: 'object',
    required: ['field', 'code', 'message'],
    properties: {
      field: { type: 'string' },
      code: { type: 'string' },
      message: { type: 'string' },
    },
  },
  LoginRequest: {
    type: 'object',
    required: ['username', 'password'],
    additionalProperties: false,
    properties: { username: { type: 'string' }, password: { type: 'string', format: 'password' } },
  },
  VoiceDraftRequest: {
    type: 'object',
    required: ['area', 'locationDetail', 'title', 'detail', 'visibility'],
    additionalProperties: false,
    properties: {
      area: baseVoiceProperties.area,
      locationDetail: { type: 'string' },
      title: { type: 'string' },
      detail: { type: 'string' },
      visibility: baseVoiceProperties.visibility,
      showReporterIdentity: { type: 'boolean', description: 'Required only for Private Voice' },
      privateContactConsent: {
        type: 'boolean',
        description: 'Private only; must be true before submission',
      },
      // TM (vocational) reporters only: where they work today; null line = "Tidak di Line".
      positionSection: { type: 'string', minLength: 1, maxLength: 200 },
      positionLine: { type: 'string', minLength: 1, maxLength: 200, nullable: true },
    },
  },
  VoiceDraftPatchRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      area: baseVoiceProperties.area,
      locationDetail: { type: 'string' },
      title: { type: 'string' },
      detail: { type: 'string' },
      visibility: baseVoiceProperties.visibility,
      showReporterIdentity: { type: 'boolean' },
      privateContactConsent: { type: 'boolean' },
      // TM (vocational) reporters only: where they work today; null line = "Tidak di Line".
      positionSection: { type: 'string', minLength: 1, maxLength: 200 },
      positionLine: { type: 'string', minLength: 1, maxLength: 200, nullable: true },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  DraftPositionOptions: {
    type: 'object',
    required: ['required', 'sections', 'last'],
    properties: {
      required: { type: 'boolean' },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          required: ['name', 'lines'],
          properties: {
            name: { type: 'string' },
            lines: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      last: {
        type: 'object',
        nullable: true,
        required: ['section', 'line'],
        properties: {
          section: { type: 'string' },
          line: { type: 'string', nullable: true },
        },
      },
    },
  },
  ManualClassificationRequest: {
    type: 'object',
    required: ['severity'],
    additionalProperties: false,
    properties: {
      category: baseVoiceProperties.category,
      categoryKey: baseVoiceProperties.category,
      severity: baseVoiceProperties.severity,
    },
  },
  SubmitVoiceRequest: {
    type: 'object',
    required: ['version'],
    additionalProperties: false,
    properties: {
      version: { type: 'integer', minimum: 1 },
      locationReviewId: { type: 'string', format: 'uuid', nullable: true },
      locationContentHash: { type: 'string', minLength: 64, maxLength: 64, nullable: true },
      acknowledgeIncompleteLocation: { type: 'boolean' },
    },
  },
  HandlingTargetRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['version'],
    description:
      'Either days, or specialReason for Penanganan Khusus (no deadline). Penanganan Khusus converts to days once.',
    properties: {
      days: { type: 'integer', minimum: 0, maximum: 365 },
      specialReason: { type: 'string', minLength: 1, maxLength: 500 },
      version: { type: 'integer', minimum: 1 },
    },
  },
  HandlingTarget: {
    type: 'object',
    required: ['id', 'cycleNumber', 'days', 'setAt', 'dueAt'],
    properties: {
      id: { type: 'string' },
      cycleNumber: { type: 'integer' },
      kind: { type: 'string', enum: ['DAYS', 'SPECIAL'] },
      days: { type: 'integer', nullable: true },
      setAt: { type: 'string', format: 'date-time' },
      dueAt: { type: 'string', format: 'date-time', nullable: true },
      specialReason: { type: 'string', nullable: true },
      specialSetAt: { type: 'string', format: 'date-time', nullable: true },
      state: {
        type: 'string',
        enum: ['ON_TRACK', 'OVERDUE', 'COMPLETED_ON_TIME', 'COMPLETED_LATE', 'SPECIAL'],
      },
    },
  },
  ConversationParticipant: {
    type: 'object',
    required: ['id', 'displayName', 'role'],
    properties: {
      id: { type: 'string' },
      displayName: { type: 'string' },
      role: {
        type: 'string',
        enum: [
          'REPORTER',
          'GROUP_LEADER',
          'SECTION_HEAD',
          'DEPARTMENT_HEAD',
          'DIVISION_LEADER',
          'COMMITTEE',
        ],
      },
    },
  },
  AssignmentRequest: {
    type: 'object',
    required: ['handlerAccountId'],
    additionalProperties: false,
    properties: {
      handlerAccountId: { type: 'string', format: 'uuid' },
      text: {
        type: 'string',
        minLength: 1,
        maxLength: 4000,
        description: 'Required while OPEN; opening handling note',
      },
      reason: { type: 'string', maxLength: 500 },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  AssignmentCandidateList: {
    type: 'array',
    items: {
      type: 'object',
      required: ['id', 'displayName', 'activeCount'],
      additionalProperties: false,
      properties: {
        id: { type: 'string', format: 'uuid' },
        displayName: { type: 'string' },
        slot: { type: 'string', enum: ['OFFICER_1', 'OFFICER_2'] },
        structuralPosition: { type: 'string' },
        section: { type: 'string', nullable: true },
        // Active voices currently handled by this candidate (assignment sheet
        // workload subtitle).
        activeCount: { type: 'integer', minimum: 0 },
      },
    },
  },
  HandoverRequest: {
    type: 'object',
    required: ['targetCategoryId', 'detail', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      targetCategoryId: { type: 'string', format: 'uuid' },
      detail: { type: 'string', minLength: 1, maxLength: 4000 },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  AdminHandoverNoteRequest: {
    type: 'object',
    required: ['detail', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      detail: { type: 'string', minLength: 1, maxLength: 4000 },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  AdminHandoverDecisionRequest: {
    type: 'object',
    required: ['organizationUnitId', 'detail', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      organizationUnitId: { type: 'string', format: 'uuid' },
      categoryId: { type: 'string', format: 'uuid' },
      customCategory: { type: 'string', minLength: 1, maxLength: 160 },
      detail: { type: 'string', minLength: 1, maxLength: 4000 },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  AdminPicHandoverRequest: {
    type: 'object',
    required: ['toAccountId', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      toAccountId: { type: 'string', format: 'uuid' },
      detail: { type: 'string', maxLength: 4000 },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  AdminPicCandidates: {
    type: 'object',
    required: ['items'],
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'displayName', 'noReg', 'position', 'department', 'section', 'current'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', format: 'uuid' },
            displayName: { type: 'string' },
            noReg: { type: 'string', nullable: true },
            position: { type: 'string', nullable: true },
            department: { type: 'string', nullable: true },
            section: { type: 'string', nullable: true },
            current: { type: 'boolean' },
          },
        },
      },
    },
  },
  AdminHandoverQueue: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'createdAt', 'manager', 'managerDetail', 'voice'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            createdAt: { type: 'string', format: 'date-time' },
            manager: {
              type: 'object',
              required: ['id', 'displayName'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
              },
            },
            managerDetail: { type: 'string' },
            voice: {
              type: 'object',
              required: [
                'id',
                'displayId',
                'title',
                'severity',
                'status',
                'version',
                'categoryNameSnapshot',
                'currentCategoryNameSnapshot',
                'area',
              ],
              properties: {
                id: { type: 'string', format: 'uuid' },
                displayId: { type: 'string' },
                title: { type: 'string' },
                severity: { type: 'string' },
                status: { type: 'string' },
                version: { type: 'integer' },
                categoryNameSnapshot: { type: 'string', nullable: true },
                currentCategoryNameSnapshot: { type: 'string', nullable: true },
                area: { type: 'string' },
              },
            },
          },
        },
      },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  AdminHandoverDetail: {
    type: 'object',
    required: ['id', 'status', 'createdAt', 'manager', 'managerDetail', 'adminDetail', 'voice'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: { type: 'string' },
      createdAt: { type: 'string', format: 'date-time' },
      manager: {
        type: 'object',
        required: ['id', 'displayName'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          displayName: { type: 'string' },
        },
      },
      managerDetail: { type: 'string' },
      adminDetail: { type: 'string', nullable: true },
      voice: {
        type: 'object',
        required: [
          'id',
          'displayId',
          'title',
          'detail',
          'status',
          'version',
          'categoryNameSnapshot',
          'currentCategoryNameSnapshot',
          'area',
          'routeOwner',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          displayId: { type: 'string' },
          title: { type: 'string' },
          detail: { type: 'string' },
          status: { type: 'string' },
          version: { type: 'integer' },
          categoryNameSnapshot: { type: 'string', nullable: true },
          currentCategoryNameSnapshot: { type: 'string', nullable: true },
          area: { type: 'string' },
          routeOwner: {
            type: 'object',
            required: ['id', 'displayName'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              displayName: { type: 'string' },
            },
          },
        },
      },
    },
  },
  AdminHandoverOptions: {
    type: 'object',
    required: ['currentCategoryId', 'items'],
    additionalProperties: false,
    properties: {
      currentCategoryId: { type: 'string', format: 'uuid', nullable: true },
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: [
            'id',
            'directorate',
            'division',
            'department',
            'available',
            'disabledReason',
            'pic',
            'categories',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            directorate: { type: 'string' },
            division: { type: 'string' },
            department: { type: 'string' },
            available: { type: 'boolean' },
            disabledReason: { type: 'string', nullable: true },
            pic: {
              type: 'object',
              nullable: true,
              required: ['id', 'displayName'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
              },
            },
            categories: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'key', 'name'],
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  key: { type: 'string' },
                  name: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  },
  AdminHandoverHistory: {
    type: 'object',
    required: ['items', 'picItems'],
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: [
            'id',
            'status',
            'createdAt',
            'resolvedAt',
            'managerName',
            'managerDetail',
            'adminName',
            'adminDetail',
            'categoryNameSnapshot',
          ],
          additionalProperties: false,
          properties: {
            id: { type: 'string', format: 'uuid' },
            status: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
            resolvedAt: { type: 'string', format: 'date-time', nullable: true },
            managerName: { type: 'string' },
            managerDetail: { type: 'string' },
            adminName: { type: 'string', nullable: true },
            adminDetail: { type: 'string', nullable: true },
            categoryNameSnapshot: { type: 'string', nullable: true },
          },
        },
      },
      picItems: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'createdAt', 'fromName', 'toName', 'adminName', 'detail'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', format: 'uuid' },
            createdAt: { type: 'string', format: 'date-time' },
            fromName: { type: 'string' },
            toName: { type: 'string' },
            adminName: { type: 'string' },
            detail: { type: 'string', nullable: true },
          },
        },
      },
    },
  },
  HandoverCategory: {
    type: 'object',
    required: ['id', 'key', 'name'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid', nullable: true },
      key: { type: 'string', nullable: true },
      name: { type: 'string', nullable: true },
    },
  },
  HandoverDepartment: {
    type: 'object',
    required: ['id', 'directorate', 'division', 'department'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid', nullable: true },
      directorate: { type: 'string', nullable: true },
      division: { type: 'string', nullable: true },
      department: { type: 'string', nullable: true },
    },
  },
  HandoverPic: {
    type: 'object',
    required: ['id', 'displayName'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayName: { type: 'string' },
      type: { type: 'string', enum: ['DEPARTMENT_HEAD', 'DEFAULT_PIC'] },
    },
  },
  HandoverOption: {
    type: 'object',
    required: [
      'category',
      'routeMode',
      'department',
      'pic',
      'isReporterDepartment',
      'available',
      'disabledReason',
    ],
    additionalProperties: false,
    properties: {
      category: { $ref: '#/components/schemas/HandoverCategory' },
      routeMode: {
        type: 'string',
        enum: ['FIXED_DEPARTMENT', 'RELATED_REPORTER_DEPARTMENT', 'LOCATION_OWNER_DEPARTMENT'],
        nullable: true,
      },
      department: {
        allOf: [{ $ref: '#/components/schemas/HandoverDepartment' }],
        nullable: true,
      },
      pic: { allOf: [{ $ref: '#/components/schemas/HandoverPic' }], nullable: true },
      isReporterDepartment: { type: 'boolean' },
      available: { type: 'boolean' },
      disabledReason: { type: 'string', nullable: true },
    },
  },
  HandoverOptionsResponse: {
    type: 'object',
    required: ['current', 'options'],
    additionalProperties: false,
    properties: {
      current: {
        type: 'object',
        required: ['category', 'department', 'pic'],
        properties: {
          category: { $ref: '#/components/schemas/HandoverCategory' },
          department: {
            allOf: [{ $ref: '#/components/schemas/HandoverDepartment' }],
            nullable: true,
          },
          pic: { $ref: '#/components/schemas/HandoverPic' },
        },
      },
      options: { type: 'array', items: { $ref: '#/components/schemas/HandoverOption' } },
    },
  },
  HandoverHistoryItem: {
    type: 'object',
    required: ['id', 'sequence', 'from', 'to', 'routeMode', 'isReporterDepartment', 'createdAt'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      sequence: { type: 'integer', minimum: 1 },
      from: {
        type: 'object',
        required: ['category', 'department', 'pic'],
        properties: {
          category: { $ref: '#/components/schemas/HandoverCategory' },
          department: { $ref: '#/components/schemas/HandoverDepartment' },
          pic: { $ref: '#/components/schemas/HandoverPic' },
        },
      },
      to: {
        type: 'object',
        required: ['category', 'department', 'pic'],
        properties: {
          category: { $ref: '#/components/schemas/HandoverCategory' },
          department: { $ref: '#/components/schemas/HandoverDepartment' },
          pic: { $ref: '#/components/schemas/HandoverPic' },
        },
      },
      routeMode: {
        type: 'string',
        enum: ['FIXED_DEPARTMENT', 'RELATED_REPORTER_DEPARTMENT', 'LOCATION_OWNER_DEPARTMENT'],
      },
      isReporterDepartment: { type: 'boolean' },
      createdAt: { type: 'string', format: 'date-time' },
      detail: {
        type: 'string',
        description: 'Present for the source PIC, destination PIC, or CARE Admin.',
      },
      direction: { type: 'string', enum: ['SENT', 'RECEIVED'] },
      voice: {
        type: 'object',
        required: ['id', 'displayId'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          displayId: { type: 'string' },
        },
      },
    },
  },
  HandoverHistoryResponse: {
    type: 'object',
    required: ['voice', 'accessMode', 'items'],
    additionalProperties: false,
    properties: {
      voice: {
        type: 'object',
        required: ['id', 'displayId'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          displayId: { type: 'string' },
        },
      },
      accessMode: { type: 'string', enum: ['PARTICIPANT_ONLY', 'VOICE_READER'] },
      items: { type: 'array', items: { $ref: '#/components/schemas/HandoverHistoryItem' } },
    },
  },
  MyHandoverPage: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/HandoverHistoryItem' } },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  MonitoringOptions: {
    type: 'object',
    required: ['handlers', 'generatedAt'],
    additionalProperties: false,
    properties: {
      handlers: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'displayName'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', format: 'uuid' },
            displayName: { type: 'string' },
          },
        },
      },
      generatedAt: { type: 'string', format: 'date-time' },
    },
  },
  AccountSelectionRequest: {
    type: 'object',
    required: ['noReg'],
    additionalProperties: false,
    properties: {
      noReg: { type: 'string', minLength: 1, maxLength: 64, example: '000128' },
    },
  },
  UnionAccountRequest: {
    type: 'object',
    required: ['username', 'displayName', 'expectedCurrentTerm', 'reason'],
    additionalProperties: false,
    properties: {
      username: { type: 'string' },
      displayName: { type: 'string' },
      expectedCurrentTerm: { type: 'string', format: 'uuid', nullable: true },
      reason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
  DivisionAdminRequest: {
    type: 'object',
    required: [
      'directorate',
      'division',
      'username',
      'displayName',
      'expectedCurrentAccountId',
      'reason',
    ],
    additionalProperties: false,
    properties: {
      directorate: { type: 'string', minLength: 1, maxLength: 200 },
      division: { type: 'string', minLength: 1, maxLength: 200 },
      username: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9._-]{2,63}$' },
      displayName: { type: 'string', minLength: 1, maxLength: 200 },
      expectedCurrentAccountId: { type: 'string', format: 'uuid', nullable: true },
      reason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
  ChangePasswordRequest: {
    type: 'object',
    required: ['newPassword'],
    additionalProperties: false,
    properties: {
      currentPassword: { type: 'string', format: 'password' },
      newPassword: { type: 'string', format: 'password', minLength: 6, maxLength: 128 },
    },
  },
  VoiceTextMutationRequest: {
    type: 'object',
    required: ['text', 'version'],
    additionalProperties: false,
    properties: {
      text: { type: 'string', minLength: 1, maxLength: 4000 },
      version: { type: 'integer', minimum: 1 },
    },
  },
  VoiceRespondRequest: {
    type: 'object',
    required: ['text', 'version'],
    additionalProperties: false,
    properties: {
      text: { type: 'string', minLength: 1, maxLength: 4000 },
      version: { type: 'integer', minimum: 1 },
      // Present for "Proses sendiri": respond and start handling in one step.
      days: { type: 'integer', minimum: 0, maximum: 365 },
      // Alternative to days: Penanganan Khusus with its reason (no deadline).
      specialReason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
  // "Sedang tidak masuk" (ADR-0059): WIB days, inclusive.
  AwayRequest: {
    type: 'object',
    required: ['startsOn', 'endsOn', 'substituteId'],
    additionalProperties: false,
    properties: {
      startsOn: { type: 'string', format: 'date' },
      endsOn: { type: 'string', format: 'date' },
      substituteId: { type: 'string', format: 'uuid' },
    },
  },
  AwayStatus: {
    type: 'object',
    required: ['eligible', 'current', 'candidates'],
    properties: {
      eligible: { type: 'boolean' },
      current: {
        type: 'object',
        nullable: true,
        required: ['id', 'startsOn', 'endsOn', 'active', 'substitute'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          startsOn: { type: 'string', format: 'date' },
          endsOn: { type: 'string', format: 'date' },
          active: { type: 'boolean' },
          substitute: {
            type: 'object',
            required: ['id', 'displayName'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              displayName: { type: 'string' },
            },
          },
        },
      },
      candidates: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'displayName', 'position', 'upperLevel'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            displayName: { type: 'string' },
            position: { type: 'string' },
            section: { type: 'string', nullable: true },
            upperLevel: { type: 'boolean' },
          },
        },
      },
    },
  },
  SeverityChangeRequest: {
    type: 'object',
    required: ['expectedVersion', 'severity', 'reason'],
    additionalProperties: false,
    properties: {
      expectedVersion: { type: 'integer', minimum: 1 },
      severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
      reason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
  EscalateRequest: {
    type: 'object',
    required: ['expectedVersion', 'reason'],
    additionalProperties: false,
    properties: {
      expectedVersion: { type: 'integer', minimum: 1 },
      reason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
  RemindResponse: {
    type: 'object',
    required: ['success', 'reminded'],
    properties: { success: { type: 'boolean' }, reminded: { type: 'integer', minimum: 1 } },
  },
  TakeOverRequest: {
    type: 'object',
    required: ['expectedVersion'],
    additionalProperties: false,
    properties: { expectedVersion: { type: 'integer', minimum: 1 } },
  },
  VersionedMutationRequest: {
    type: 'object',
    required: ['version'],
    additionalProperties: false,
    properties: { version: { type: 'integer', minimum: 1 } },
  },
  CloseVoiceRequest: {
    type: 'object',
    required: ['note', 'version'],
    additionalProperties: false,
    properties: {
      note: { type: 'string', minLength: 1, maxLength: 4000 },
      version: { type: 'integer', minimum: 1 },
    },
  },
  RatingRequest: {
    type: 'object',
    required: ['score'],
    additionalProperties: false,
    properties: {
      score: { type: 'integer', minimum: 1, maximum: 5 },
      feedback: { type: 'string', maxLength: 2000 },
      reopen: { type: 'boolean' },
    },
  },
  PushSubscriptionRequest: {
    type: 'object',
    required: ['installationId', 'endpoint', 'keys'],
    additionalProperties: false,
    properties: {
      installationId: { type: 'string', minLength: 1, maxLength: 100 },
      endpoint: { type: 'string', format: 'uri' },
      keys: {
        type: 'object',
        required: ['p256dh', 'auth'],
        additionalProperties: false,
        properties: { p256dh: { type: 'string' }, auth: { type: 'string' } },
      },
    },
  },
  GuideUploadRequest: {
    type: 'object',
    required: ['file', 'title', 'forMember', 'forResponder'],
    additionalProperties: false,
    properties: {
      file: { type: 'string', format: 'binary', description: 'PDF, at most 20 MB' },
      title: { type: 'string', minLength: 1, maxLength: 120 },
      forMember: { type: 'string', enum: ['true', 'false'] },
      forResponder: { type: 'string', enum: ['true', 'false'] },
    },
  },
  GuideFileRequest: {
    type: 'object',
    required: ['file'],
    additionalProperties: false,
    properties: { file: { type: 'string', format: 'binary', description: 'PDF, at most 20 MB' } },
  },
  GuideUpdateRequest: {
    type: 'object',
    required: ['title', 'forMember', 'forResponder'],
    additionalProperties: false,
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 120 },
      forMember: { type: 'boolean' },
      forResponder: { type: 'boolean' },
      videoUrl: { type: 'string', format: 'uri', maxLength: 500, description: 'Video guides only' },
    },
  },
  GuideVideoRequest: {
    type: 'object',
    required: ['title', 'videoUrl', 'forMember', 'forResponder'],
    additionalProperties: false,
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 120 },
      videoUrl: { type: 'string', format: 'uri', maxLength: 500, description: 'https link' },
      forMember: { type: 'boolean' },
      forResponder: { type: 'boolean' },
    },
  },
  GuideOrderRequest: {
    type: 'object',
    required: ['ids'],
    additionalProperties: false,
    properties: { ids: { type: 'array', items: { type: 'string', format: 'uuid' } } },
  },
  GuideList: {
    type: 'object',
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'kind', 'title', 'videoUrl', 'size', 'updatedAt'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            kind: { type: 'string', enum: ['PDF', 'VIDEO'] },
            title: { type: 'string' },
            videoUrl: { type: 'string', nullable: true },
            size: { type: 'integer', nullable: true },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  },
  AdminGuide: {
    type: 'object',
    required: [
      'id',
      'kind',
      'title',
      'videoUrl',
      'forMember',
      'forResponder',
      'sortOrder',
      'fileName',
      'size',
      'createdAt',
      'updatedAt',
      'uploadedBy',
    ],
    properties: {
      id: { type: 'string', format: 'uuid' },
      kind: { type: 'string', enum: ['PDF', 'VIDEO'] },
      title: { type: 'string' },
      forMember: { type: 'boolean' },
      forResponder: { type: 'boolean' },
      sortOrder: { type: 'integer' },
      videoUrl: { type: 'string', nullable: true },
      fileName: { type: 'string', nullable: true },
      size: { type: 'integer', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      uploadedBy: {
        type: 'object',
        required: ['displayName'],
        properties: { displayName: { type: 'string' } },
      },
    },
  },
  AdminGuideList: {
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array', items: { $ref: '#/components/schemas/AdminGuide' } } },
  },
  IdResponse: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', format: 'uuid' } },
  },
  OrganizationFileUploadRequest: {
    type: 'object',
    required: ['file'],
    additionalProperties: false,
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: 'Authoritative organization snapshot in .xlsx or UTF-8 .csv format',
      },
    },
  },
  ImageUploadRequest: {
    type: 'object',
    required: ['file'],
    additionalProperties: false,
    properties: { file: { type: 'string', format: 'binary' } },
  },
  MessageUploadRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      text: { type: 'string', maxLength: 4000 },
      files: { type: 'array', maxItems: 5, items: { type: 'string', format: 'binary' } },
    },
  },
  PagedResponse: {
    type: 'object',
    required: ['items', 'nextCursor'],
    properties: {
      items: { type: 'array', items: { type: 'object', additionalProperties: true } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  Health: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string', example: 'ok' } },
  },
  Readiness: {
    type: 'object',
    required: ['status', 'checks', 'dependencies', 'config'],
    additionalProperties: false,
    properties: {
      status: { type: 'string', enum: ['ready', 'not_ready'] },
      checks: {
        type: 'object',
        required: ['database', 'migrations', 'outbox', 'storage'],
        additionalProperties: false,
        properties: {
          database: { type: 'string' },
          migrations: { type: 'string' },
          outbox: { type: 'string' },
          storage: { type: 'string' },
        },
      },
      dependencies: {
        type: 'object',
        required: ['openai', 'push'],
        additionalProperties: false,
        properties: { openai: { type: 'string' }, push: { type: 'string' } },
      },
      config: {
        type: 'object',
        required: ['environment', 'releaseSha', 'mediaRoot', 'openai', 'push'],
        additionalProperties: false,
        properties: {
          environment: { type: 'string' },
          releaseSha: { type: 'string' },
          mediaRoot: { type: 'string' },
          openai: {
            type: 'object',
            required: ['configured', 'model', 'reasoningEffort'],
            additionalProperties: false,
            properties: {
              configured: { type: 'boolean' },
              model: { type: 'string', nullable: true },
              reasoningEffort: {
                type: 'string',
                enum: ['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
              },
            },
          },
          push: {
            type: 'object',
            required: ['configured'],
            additionalProperties: false,
            properties: { configured: { type: 'boolean' } },
          },
        },
      },
    },
  },
  Release: {
    type: 'object',
    required: ['releaseSha', 'service'],
    properties: { releaseSha: { type: 'string' }, service: { type: 'string', enum: ['care-api'] } },
  },
  CsrfToken: { type: 'object', required: ['token'], properties: { token: { type: 'string' } } },
  LoginStartResponse: {
    oneOf: [
      {
        type: 'object',
        required: ['next'],
        additionalProperties: false,
        properties: {
          next: {
            type: 'string',
            enum: ['PASSWORD_REQUIRED', 'BIRTH_DATE_REQUIRED', 'ADMIN_REQUIRED'],
          },
        },
      },
      {
        type: 'object',
        required: ['next', 'session'],
        additionalProperties: false,
        properties: {
          next: { type: 'string', enum: ['CHANGE_PASSWORD'] },
          session: { $ref: '#/components/schemas/LoginResponse' },
        },
      },
    ],
  },
  ResetEligibilityResponse: {
    type: 'object',
    required: ['eligible'],
    additionalProperties: false,
    properties: { eligible: { type: 'boolean' } },
  },
  LoginResponse: sessionBaseSchema,
  SessionResponse: {
    ...sessionBaseSchema,
    required: [...sessionBaseSchema.required, 'employee'],
    properties: {
      ...sessionBaseSchema.properties,
      employee: {
        allOf: [{ $ref: '#/components/schemas/SessionEmployee' }],
        nullable: true,
        description: 'Authoritative employee snapshot returned by the session endpoint.',
      },
    },
  },
  SessionAccount: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'username', 'displayName', 'accountKind', 'status'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      username: { type: 'string' },
      displayName: { type: 'string' },
      accountKind: { type: 'string', enum: ['CARE_ADMIN', 'WORKFORCE', 'UNION', 'DIVISION_ADMIN'] },
      status: { type: 'string', enum: ['ACTIVE', 'LEGACY_HANDLER', 'INACTIVE'] },
    },
  },
  SessionWorkforceProfile: {
    type: 'object',
    additionalProperties: false,
    required: ['structuralPosition', 'organizationSnapshotId', 'organizationUnitId'],
    properties: {
      structuralPosition: { type: 'string', nullable: true },
      organizationSnapshotId: { type: 'string', format: 'uuid', nullable: true },
      organizationUnitId: { type: 'string', format: 'uuid', nullable: true },
    },
  },
  SessionUnionProfile: {
    type: 'object',
    additionalProperties: false,
    required: ['slot'],
    properties: {
      slot: { type: 'string', enum: ['HEAD', 'OFFICER_1', 'OFFICER_2'] },
    },
  },
  SessionEmployee: {
    type: 'object',
    additionalProperties: false,
    required: [
      'noReg',
      'name',
      'directorate',
      'division',
      'department',
      'section',
      'structuralPosition',
    ],
    properties: {
      noReg: { type: 'string' },
      name: { type: 'string' },
      directorate: { type: 'string', nullable: true },
      division: { type: 'string', nullable: true },
      department: { type: 'string', nullable: true },
      section: { type: 'string', nullable: true },
      structuralPosition: { type: 'string', nullable: true },
    },
  },
  Capability: {
    type: 'string',
    enum: [
      'MEMBER',
      'GROUP_LEADER',
      'SECTION_HEAD',
      'MANAGER',
      'DIVISION_LEADERSHIP',
      'DIRECTOR',
      'UNION_HEAD',
      'UNION_OFFICER',
      'CARE_ADMIN',
      'DIVISION_ADMIN',
    ],
  },
  OverviewScope: {
    type: 'string',
    enum: ['OWN', 'GENERAL_GLOBAL', 'ADMIN_OPERATIONAL', 'GENERAL_OWN_DIVISION'],
  },
  DetailScope: {
    type: 'string',
    enum: [
      'OWN',
      'GENERAL_ALL',
      'PRIVATE_ALL_READ_ONLY',
      'GENERAL_OWN_DIVISION',
      'GENERAL_OWN_DEPARTMENT',
      'EXPLICIT_WORK_ITEMS',
      'ASSIGNED',
    ],
  },
  ActionScope: {
    type: 'string',
    enum: [
      'REPORTER_OWN',
      'ROUTE_OWNED_GENERAL',
      'ASSIGNED_GENERAL',
      'PRIVATE_ALL',
      'PRIVATE_ASSIGNED',
    ],
  },
  ClassificationPreview: {
    oneOf: [
      {
        type: 'object',
        required: ['source', 'category', 'severity', 'confidence', 'rationaleCode'],
        properties: {
          source: { type: 'string', enum: ['AI', 'MANUAL_FALLBACK'] },
          category: baseVoiceProperties.category,
          severity: baseVoiceProperties.severity,
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          rationaleCode: { type: 'string' },
          // General Voice reporting harassment, bullying, discrimination or
          // retaliation: it must be sent as Private Voice.
          privateSuggested: { type: 'boolean' },
          // Private Voice about a general workplace issue: General is offered.
          generalSuggested: { type: 'boolean' },
        },
      },
      {
        type: 'object',
        required: ['source', 'fallbackCode'],
        properties: {
          source: { type: 'string', enum: ['MANUAL_FALLBACK'] },
          fallbackCode: { type: 'string' },
        },
      },
    ],
  },
  ReporterSelfVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'reporter'],
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['REPORTER_SELF'] },
      privateContactConsent: { type: 'boolean', nullable: true },
      privateContactConsentRecordedAt: { type: 'string', format: 'date-time', nullable: true },
      privateContactConsentVersion: { type: 'string', nullable: true },
      reporter: {
        type: 'object',
        required: ['self'],
        properties: { self: { type: 'boolean', enum: [true] } },
      },
    },
  },
  GeneralResponderVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'reporter'],
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['GENERAL_RESPONDER'] },
      reporter: {
        type: 'object',
        required: ['noReg', 'name', 'division', 'department', 'section', 'line'],
        properties: {
          noReg: { type: 'string' },
          name: { type: 'string' },
          directorate: { type: 'string', nullable: true },
          division: { type: 'string' },
          department: { type: 'string' },
          section: { type: 'string', nullable: true },
          position: { type: 'string', nullable: true },
          line: { type: 'string', nullable: true },
        },
      },
    },
  },
  LeadershipGeneralVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'reporter'],
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['LEADERSHIP_GENERAL_READ_ONLY'] },
      reporter: {
        type: 'object',
        required: ['noReg', 'name', 'division', 'department'],
        additionalProperties: true,
        properties: {
          noReg: { type: 'string' },
          name: { type: 'string' },
          directorate: { type: 'string', nullable: true },
          division: { type: 'string' },
          department: { type: 'string' },
          section: { type: 'string', nullable: true },
          position: { type: 'string', nullable: true },
          line: { type: 'string', nullable: true },
        },
      },
    },
  },
  UnionAnonymousVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'anonymousReporter'],
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['UNION_ANONYMOUS'] },
      anonymousReporter: {
        type: 'object',
        required: ['alias'],
        properties: { alias: { type: 'string', example: 'Reporter Biru 47' } },
      },
    },
  },
  UnionIdentifiedVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'reporter'],
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['UNION_IDENTIFIED'] },
      reporter: {
        type: 'object',
        required: ['noReg', 'name', 'division', 'department'],
        properties: {
          noReg: { type: 'string' },
          name: { type: 'string' },
          division: { type: 'string' },
          department: { type: 'string' },
        },
      },
    },
  },
  AdminPrivateAnonymousVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'anonymousReporter'],
    additionalProperties: false,
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['ADMIN_PRIVATE_ANONYMOUS_READ_ONLY'] },
      privateContactConsent: { type: 'boolean', nullable: true },
      privateContactConsentRecordedAt: { type: 'string', format: 'date-time', nullable: true },
      privateContactConsentVersion: { type: 'string', nullable: true },
      anonymousReporter: {
        type: 'object',
        required: ['alias'],
        additionalProperties: false,
        properties: { alias: { type: 'string', example: 'Reporter-000047' } },
      },
    },
  },
  AdminPrivateVoiceDetail: {
    type: 'object',
    required: [...Object.keys(baseVoiceProperties), 'reporter'],
    additionalProperties: false,
    properties: {
      ...baseVoiceProperties,
      ...shopVoiceProperties,
      audience: { type: 'string', enum: ['ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY'] },
      privateContactConsent: { type: 'boolean', nullable: true },
      privateContactConsentRecordedAt: { type: 'string', format: 'date-time', nullable: true },
      privateContactConsentVersion: { type: 'string', nullable: true },
      reporter: {
        type: 'object',
        required: [
          'noReg',
          'name',
          'directorate',
          'division',
          'department',
          'section',
          'position',
          'line',
        ],
        additionalProperties: false,
        properties: {
          noReg: { type: 'string' },
          name: { type: 'string' },
          directorate: { type: 'string', nullable: true },
          division: { type: 'string' },
          department: { type: 'string' },
          section: { type: 'string', nullable: true },
          position: { type: 'string', nullable: true },
          line: { type: 'string', nullable: true },
        },
      },
    },
  },
  LocationReviewSnapshot: {
    type: 'object',
    nullable: true,
    required: ['id', 'completeness', 'questions', 'contentHash'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      completeness: { type: 'string', enum: ['COMPLETE', 'INCOMPLETE', 'UNKNOWN'] },
      warning: { type: 'string', nullable: true },
      questions: { type: 'array', maxItems: 3, items: { type: 'string' } },
      contentHash: { type: 'string' },
    },
  },
  ...dashboardSchemas,
  ...tftSchemas,
  DashboardAggregate: {
    type: 'object',
    required: [
      'total',
      'status',
      'severity',
      'category',
      'trend',
      'division',
      'department',
      'area',
      'areaCritical',
      'suppression',
      'filters',
      'generatedAt',
    ],
    additionalProperties: false,
    properties: {
      total: { type: 'integer' },
      status: { $ref: '#/components/schemas/AggregateBuckets' },
      severity: { $ref: '#/components/schemas/AggregateBuckets' },
      category: { $ref: '#/components/schemas/CategoryAggregateBuckets' },
      trend: { $ref: '#/components/schemas/AggregateBuckets' },
      division: { $ref: '#/components/schemas/AggregateBuckets' },
      department: { $ref: '#/components/schemas/AggregateBuckets' },
      area: { $ref: '#/components/schemas/AggregateBuckets' },
      areaCritical: { $ref: '#/components/schemas/AggregateBuckets' },
      // Only populated when the dashboard filters carry a from/to window: the
      // total of the immediately preceding window of the same duration.
      previousTotal: { type: 'integer', minimum: 0 },
      suppression: {
        type: 'object',
        required: ['enabled', 'threshold', 'division', 'department'],
        additionalProperties: false,
        properties: {
          enabled: { type: 'boolean' },
          threshold: { type: 'integer' },
          division: { $ref: '#/components/schemas/SuppressionBreakdown' },
          department: { $ref: '#/components/schemas/SuppressionBreakdown' },
        },
      },
      filters: {
        type: 'object',
        required: ['area', 'category', 'severity', 'status', 'from', 'to'],
        additionalProperties: false,
        properties: {
          area: { type: 'string', nullable: true },
          category: baseVoiceProperties.category,
          severity: { ...baseVoiceProperties.severity, nullable: true },
          status: { ...baseVoiceProperties.status, nullable: true },
          from: { type: 'string', format: 'date-time', nullable: true },
          to: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      generatedAt: { type: 'string', format: 'date-time' },
      // Operational "awaiting assignment" count: Private Voices without a Union
      // Officer on the Union Head private dashboard, and route General Voices
      // without a Section Head on the scoped Manager general dashboard.
      pendingAssignment: { type: 'integer', minimum: 0 },
    },
  },
  SuppressionBreakdown: {
    type: 'object',
    required: ['suppressedBuckets', 'suppressedValue'],
    additionalProperties: false,
    properties: {
      suppressedBuckets: { type: 'integer' },
      suppressedValue: { type: 'integer' },
    },
  },
  AggregateBuckets: {
    type: 'array',
    items: {
      type: 'object',
      required: ['label', 'value'],
      properties: { label: { type: 'string' }, value: { type: 'integer' } },
    },
  },
  CategoryAggregateBuckets: {
    type: 'array',
    items: {
      type: 'object',
      required: ['key', 'name', 'label', 'value'],
      additionalProperties: false,
      properties: {
        key: { type: 'string' },
        name: { type: 'string' },
        label: { type: 'string' },
        value: { type: 'integer', minimum: 0 },
      },
    },
  },
  ClosureCycleResponse: {
    type: 'object',
    required: [
      'id',
      'cycleNumber',
      'note',
      'closedAt',
      'reviewState',
      'actor',
      'evidence',
      'rating',
    ],
    properties: {
      id: { type: 'string', format: 'uuid' },
      cycleNumber: { type: 'integer' },
      note: { type: 'string' },
      closedAt: { type: 'string', format: 'date-time' },
      reopenedAt: { type: 'string', format: 'date-time', nullable: true },
      reviewState: {
        type: 'string',
        enum: ['PENDING', 'ACCEPTED', 'REJECTED'],
        description:
          'Reporter review state of this closure cycle: pending within the review window, accepted by rating or auto-acceptance, rejected by a reopen.',
      },
      reviewDeadline: { type: 'string', format: 'date-time', nullable: true },
      reviewResolvedAt: { type: 'string', format: 'date-time', nullable: true },
      actor: {
        type: 'object',
        required: ['id', 'displayName'],
        properties: { id: { type: 'string', format: 'uuid' }, displayName: { type: 'string' } },
      },
      evidence: { type: 'array', items: { $ref: '#/components/schemas/AttachmentResponse' } },
      rating: {
        type: 'object',
        nullable: true,
        required: ['score', 'feedback', 'reopen', 'createdAt'],
        properties: {
          score: { type: 'integer', minimum: 1, maximum: 5 },
          feedback: { type: 'string', nullable: true },
          reopen: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  MemberDashboard: {
    type: 'object',
    required: ['total', 'counts', 'closedPendingReview', 'recent', 'draft', 'generatedAt'],
    additionalProperties: false,
    properties: {
      total: { type: 'integer' },
      counts: {
        type: 'object',
        required: ['OPEN', 'RESPONDED', 'IN_PROGRESS', 'CLOSED'],
        additionalProperties: false,
        properties: {
          OPEN: { type: 'integer' },
          RESPONDED: { type: 'integer' },
          IN_PROGRESS: { type: 'integer' },
          CLOSED: { type: 'integer' },
        },
      },
      closedPendingReview: {
        type: 'integer',
        minimum: 0,
        description: 'Closed voices whose latest closure cycle still awaits the reporter rating.',
      },
      recent: { type: 'array', items: { $ref: '#/components/schemas/VoiceListItem' } },
      draft: {
        allOf: [{ $ref: '#/components/schemas/DraftListItem' }],
        nullable: true,
      },
      generatedAt: { type: 'string', format: 'date-time' },
    },
  },
  DraftListItem: {
    type: 'object',
    required: [
      'id',
      'visibility',
      'area',
      'locationDetail',
      'title',
      'detail',
      'version',
      'expiresAt',
      'updatedAt',
    ],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      visibility: baseVoiceProperties.visibility,
      area: baseVoiceProperties.area,
      locationDetail: { type: 'string' },
      title: { type: 'string' },
      detail: { type: 'string' },
      showReporterIdentity: { type: 'boolean', nullable: true },
      privateContactConsent: { type: 'boolean', nullable: true },
      version: { type: 'integer', minimum: 1 },
      expiresAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  DraftListResponse: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/DraftListItem' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  OrganizationImportSummary: {
    type: 'object',
    required: [
      'rowCount',
      'unitCount',
      'create',
      'update',
      'deactivate',
      'unchanged',
      'routeGaps',
      'department14Rows',
      'globalPicInvalid',
      'unionGaps',
    ],
    additionalProperties: false,
    properties: {
      birthDates: {
        type: 'object',
        required: ['available', 'missing', 'ageAnomalies'],
        additionalProperties: false,
        properties: {
          available: { type: 'integer' },
          missing: { type: 'integer' },
          ageAnomalies: { type: 'integer' },
        },
      },
      rowCount: { type: 'integer' },
      unitCount: { type: 'integer' },
      create: { type: 'integer' },
      update: { type: 'integer' },
      deactivate: { type: 'integer' },
      unchanged: { type: 'integer' },
      routeGaps: { type: 'array', items: { type: 'object', additionalProperties: true } },
      department14Rows: { type: 'integer' },
      globalPicInvalid: { type: 'boolean' },
      unionGaps: { type: 'array', items: { type: 'string' } },
      abnormalities: {
        type: 'array',
        description:
          'Leaders with incomplete unit columns; the import cannot be confirmed until each is completed.',
        items: { $ref: '#/components/schemas/OrganizationAbnormality' },
      },
      tiers: {
        type: 'object',
        description: 'Advisory Area/Line checks for tiered routing; never blocks the import.',
        required: [
          'columnsPresent',
          'withLine',
          'withArea',
          'groupLeaders',
          'duplicateSectionHeads',
          'duplicateLineLeaders',
          'linesWithoutLeader',
        ],
        additionalProperties: false,
        properties: {
          columnsPresent: { type: 'boolean' },
          withLine: { type: 'integer' },
          withArea: { type: 'integer' },
          groupLeaders: { type: 'integer' },
          duplicateSectionHeads: {
            type: 'array',
            items: { $ref: '#/components/schemas/OrganizationTierIssue' },
          },
          duplicateLineLeaders: {
            type: 'array',
            items: { $ref: '#/components/schemas/OrganizationTierIssue' },
          },
          linesWithoutLeader: {
            type: 'array',
            items: { $ref: '#/components/schemas/OrganizationTierIssue' },
          },
        },
      },
    },
  },
  OrganizationTierIssue: {
    type: 'object',
    required: ['division', 'department', 'section', 'count'],
    additionalProperties: false,
    properties: {
      division: { type: 'string' },
      department: { type: 'string' },
      section: { type: 'string' },
      line: { type: 'string' },
      count: { type: 'integer' },
    },
  },
  OrganizationAbnormality: {
    type: 'object',
    required: ['row', 'noReg', 'name', 'structuralPosition', 'values', 'missing'],
    additionalProperties: false,
    properties: {
      row: { type: 'integer' },
      noReg: { type: 'string' },
      name: { type: 'string' },
      structuralPosition: { type: 'string' },
      values: {
        type: 'object',
        required: ['line', 'section', 'department', 'division'],
        additionalProperties: false,
        properties: {
          line: { type: 'string', nullable: true },
          section: { type: 'string', nullable: true },
          department: { type: 'string', nullable: true },
          division: { type: 'string', nullable: true },
        },
      },
      missing: {
        type: 'array',
        items: { type: 'string', enum: ['line', 'section', 'department', 'division'] },
      },
    },
  },
  OrganizationRowCorrection: {
    type: 'object',
    additionalProperties: false,
    properties: {
      line: { type: 'string', minLength: 1, maxLength: 200 },
      section: { type: 'string', minLength: 1, maxLength: 200 },
      department: { type: 'string', minLength: 1, maxLength: 200 },
      division: { type: 'string', minLength: 1, maxLength: 200 },
    },
  },
  OrganizationImportPreview: {
    type: 'object',
    required: ['id', 'status', 'summary', 'checksum', 'version', 'expiresAt', 'createdAt'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      checksum: { type: 'string', description: 'SHA256 checksum of file' },
      version: { type: 'integer' },
      expiresAt: { type: 'string', format: 'date-time' },
      status: {
        type: 'string',
        enum: ['PREVIEWED', 'QUEUED', 'PROCESSING', 'CONFIRMED', 'FAILED', 'EXPIRED'],
      },
      summary: { $ref: '#/components/schemas/OrganizationImportSummary' },
      errors: { type: 'array', items: { type: 'object', additionalProperties: true } },
      createdAt: { type: 'string', format: 'date-time' },
      confirmedAt: { type: 'string', format: 'date-time', nullable: true },
    },
  },
  ConfirmImportRequest: {
    type: 'object',
    required: ['checksum', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      checksum: {
        type: 'string',
        description: 'Must match batch.checksum else 409 CHECKSUM_MISMATCH',
      },
      expectedVersion: {
        type: 'integer',
        description: 'Must match batch.version else 409 VERSION_CONFLICT',
      },
    },
  },
  AccountStatusRequest: {
    type: 'object',
    required: ['status', 'reason', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      status: { type: 'string', enum: ['ACTIVE', 'INACTIVE'] },
      reason: { type: 'string', minLength: 1, maxLength: 500 },
      expectedVersion: { type: 'integer' },
    },
  },
  SuccessResponse: {
    type: 'object',
    required: ['success'],
    additionalProperties: false,
    properties: { success: { type: 'boolean' } },
  },
  AccountSummaryList: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/AccountSummary' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  AiConfigurationResponse: {
    type: 'object',
    additionalProperties: false,
    required: [
      'source',
      'baseUrl',
      'model',
      'reasoningEffort',
      'confidenceThreshold',
      'apiKeyConfigured',
      'version',
      'updatedAt',
    ],
    properties: {
      source: { type: 'string', enum: ['ENVIRONMENT', 'ADMIN_OVERRIDE'] },
      baseUrl: { type: 'string', description: 'Effective HTTPS base URL, or empty when unset.' },
      model: { type: 'string' },
      reasoningEffort: {
        type: 'string',
        enum: ['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
      confidenceThreshold: { type: 'number', minimum: 0, maximum: 1 },
      apiKeyConfigured: { type: 'boolean' },
      version: { type: 'integer', nullable: true },
      updatedAt: { type: 'string', format: 'date-time', nullable: true },
    },
  },
  AiConfigurationUpdateRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['baseUrl', 'model', 'reasoningEffort', 'confidenceThreshold', 'expectedVersion'],
    properties: {
      baseUrl: { type: 'string', format: 'uri', pattern: '^https://' },
      model: { type: 'string', minLength: 1, maxLength: 200 },
      apiKey: {
        type: 'string',
        format: 'password',
        maxLength: 512,
        writeOnly: true,
        description: 'Omit or leave empty to preserve the effective API key.',
      },
      reasoningEffort: {
        type: 'string',
        enum: ['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
      confidenceThreshold: { type: 'number', minimum: 0, maximum: 1 },
      expectedVersion: { type: 'integer', minimum: 1, nullable: true },
    },
  },
  AiConfigurationResetRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['expectedVersion'],
    properties: { expectedVersion: { type: 'integer', minimum: 1 } },
  },
  AiConfigurationTestResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['ok', 'classification', 'location', 'latencyMs'],
    properties: {
      ok: { type: 'boolean' },
      classification: {
        type: 'object',
        additionalProperties: false,
        required: ['source'],
        properties: { source: { type: 'string', enum: ['AI', 'MANUAL_FALLBACK'] } },
      },
      location: {
        type: 'object',
        additionalProperties: false,
        required: ['completeness', 'valid'],
        properties: {
          completeness: { type: 'string', enum: ['COMPLETE', 'INCOMPLETE', 'UNKNOWN'] },
          valid: { type: 'boolean' },
        },
      },
      latencyMs: { type: 'integer', minimum: 0 },
    },
  },
  AdminOverview: {
    type: 'object',
    required: [
      'accounts',
      'openRemediation',
      'latestImport',
      'unionSlots',
      'recentResolution',
      'voices',
      'failedAudits',
    ],
    additionalProperties: false,
    properties: {
      accounts: {
        type: 'object',
        required: ['active', 'legacy', 'inactive'],
        additionalProperties: false,
        properties: {
          active: { type: 'integer' },
          legacy: { type: 'integer' },
          inactive: { type: 'integer' },
        },
      },
      openRemediation: { type: 'integer' },
      latestImport: {
        type: 'object',
        nullable: true,
        required: ['id', 'status', 'createdAt'],
        additionalProperties: false,
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
          summary: {
            type: 'object',
            nullable: true,
            additionalProperties: false,
            properties: {
              rowCount: { type: 'integer' },
              create: { type: 'integer' },
              update: { type: 'integer' },
              deactivate: { type: 'integer' },
            },
          },
        },
      },
      unionSlots: { type: 'integer' },
      recentResolution: {
        type: 'object',
        nullable: true,
        required: ['id', 'action', 'createdAt'],
        additionalProperties: false,
        properties: {
          id: { type: 'string', format: 'uuid' },
          action: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      voices: {
        type: 'object',
        required: ['open', 'responded', 'inProgress', 'closed', 'critical'],
        additionalProperties: false,
        properties: {
          open: { type: 'integer' },
          responded: { type: 'integer' },
          inProgress: { type: 'integer' },
          closed: { type: 'integer' },
          critical: { type: 'integer' },
        },
      },
      failedAudits: { type: 'integer' },
    },
  },
  AccountSummary: {
    type: 'object',
    required: ['id', 'username', 'displayName', 'accountKind', 'status', 'version'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      username: { type: 'string' },
      displayName: { type: 'string' },
      accountKind: { type: 'string', enum: ['CARE_ADMIN', 'WORKFORCE', 'UNION', 'DIVISION_ADMIN'] },
      status: { type: 'string', enum: ['ACTIVE', 'LEGACY_HANDLER', 'INACTIVE'] },
      version: { type: 'integer', minimum: 1 },
      employee: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['noReg', 'name', 'memberships'],
        properties: {
          noReg: { type: 'string' },
          name: { type: 'string' },
          active: { type: 'boolean' },
          memberships: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['structuralPosition', 'section', 'organizationUnit'],
              properties: {
                structuralPosition: { type: 'string' },
                section: { type: 'string', nullable: true },
                organizationUnit: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['id', 'directorate', 'division', 'department'],
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    directorate: { type: 'string' },
                    division: { type: 'string' },
                    department: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      unionTerms: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['slot'],
          properties: {
            slot: { type: 'string', enum: ['HEAD', 'OFFICER_1', 'OFFICER_2'] },
            effectiveFrom: { type: 'string', format: 'date-time' },
          },
        },
      },
      passwordChangeRequired: { type: 'boolean' },
      firstLoginAt: { type: 'string', format: 'date-time', nullable: true },
      lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
      adminDirectorate: { type: 'string', nullable: true },
      adminDivision: { type: 'string', nullable: true },
      deactivatedAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  ResponderLoginSummary: {
    type: 'object',
    required: ['total', 'loggedIn', 'levels'],
    additionalProperties: false,
    properties: {
      total: { type: 'integer', minimum: 0 },
      loggedIn: { type: 'integer', minimum: 0 },
      levels: {
        type: 'array',
        items: {
          type: 'object',
          required: ['level', 'label', 'total', 'loggedIn'],
          additionalProperties: false,
          properties: {
            level: {
              type: 'string',
              enum: ['GROUP_LEADER', 'SECTION_HEAD', 'MANAGER', 'DIVISION'],
            },
            label: { type: 'string' },
            total: { type: 'integer', minimum: 0 },
            loggedIn: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
  },
  AccountLoginSummary: {
    type: 'object',
    required: [
      'division',
      'department',
      'trackingSince',
      'total',
      'loggedIn',
      'notLoggedIn',
      'groups',
    ],
    additionalProperties: false,
    properties: {
      division: { type: 'string', nullable: true },
      department: { type: 'string', nullable: true },
      trackingSince: {
        type: 'string',
        format: 'date-time',
        nullable: true,
        description: 'When login tracking was deployed; earlier logins were not recorded',
      },
      total: { type: 'integer', minimum: 0 },
      loggedIn: { type: 'integer', minimum: 0 },
      notLoggedIn: { type: 'integer', minimum: 0 },
      groups: {
        type: 'array',
        description: 'Divisions, or departments of the division, or sections of the department',
        items: {
          type: 'object',
          required: ['name', 'total', 'loggedIn', 'notLoggedIn'],
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            total: { type: 'integer', minimum: 0 },
            loggedIn: { type: 'integer', minimum: 0 },
            notLoggedIn: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
  },
  AccountResetResponse: {
    type: 'object',
    required: ['id', 'username', 'temporaryPassword', 'passwordChangeRequired'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      username: { type: 'string' },
      temporaryPassword: { type: 'string' },
      passwordChangeRequired: { type: 'boolean' },
    },
  },
  RouteMappingResponse: {
    type: 'object',
    required: ['id', 'kind', 'ownerAccountId', 'effectiveFrom'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      kind: {
        type: 'string',
        enum: ['DEPARTMENT_HEAD', 'DEFAULT_DEPARTMENT', 'GLOBAL_SPECIAL', 'LEGACY'],
      },
      organizationUnitId: { type: 'string', format: 'uuid', nullable: true },
      ownerAccountId: { type: 'string', format: 'uuid' },
      effectiveFrom: { type: 'string', format: 'date-time' },
      effectiveTo: { type: 'string', format: 'date-time', nullable: true },
      reason: { type: 'string' },
    },
  },
  RemediationIssueList: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/RemediationIssue' } },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  RemediationIssue: {
    type: 'object',
    required: ['id', 'type', 'status', 'organizationUnit', 'details', 'createdAt'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      type: { type: 'string' },
      status: { type: 'string', enum: ['OPEN', 'RESOLVED', 'SUPERSEDED'] },
      organizationUnitId: { type: 'string', format: 'uuid', nullable: true },
      organizationUnit: {
        allOf: [{ $ref: '#/components/schemas/RemediationOrganizationUnit' }],
        nullable: true,
      },
      category: { type: 'object', nullable: true, additionalProperties: true },
      accountId: { type: 'string', format: 'uuid', nullable: true },
      details: { type: 'object', additionalProperties: true },
      createdAt: { type: 'string', format: 'date-time' },
      resolvedAt: { type: 'string', format: 'date-time', nullable: true },
    },
  },
  RemediationOrganizationUnit: {
    type: 'object',
    required: ['id', 'directorate', 'division', 'department'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      directorate: { type: 'string' },
      division: { type: 'string' },
      department: { type: 'string' },
    },
  },
  RemediationResolutionList: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'action', 'reason'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            action: { type: 'string' },
            reason: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
            details: { type: 'object', additionalProperties: true },
          },
        },
      },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  SectionHeadCandidateList: {
    type: 'array',
    items: {
      type: 'object',
      required: ['employeeName', 'section', 'structuralPosition', 'employee'],
      properties: {
        employeeName: { type: 'string' },
        section: { type: 'string' },
        structuralPosition: { type: 'string' },
        employee: {
          type: 'object',
          required: ['noReg', 'account'],
          properties: {
            noReg: { type: 'string' },
            account: {
              type: 'object',
              nullable: true,
              properties: {
                id: { type: 'string', format: 'uuid' },
                username: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
  UnionAccountList: {
    type: 'array',
    items: {
      type: 'object',
      required: ['id', 'slot', 'account'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        slot: { type: 'string', enum: ['HEAD', 'OFFICER_1', 'OFFICER_2'] },
        effectiveFrom: { type: 'string', format: 'date-time' },
        account: { $ref: '#/components/schemas/AccountSummary' },
      },
    },
  },
  DivisionAdminList: {
    type: 'array',
    items: {
      type: 'object',
      required: ['directorate', 'division', 'account'],
      additionalProperties: false,
      properties: {
        directorate: { type: 'string' },
        division: { type: 'string' },
        account: {
          type: 'object',
          nullable: true,
          required: [
            'id',
            'username',
            'displayName',
            'status',
            'version',
            'passwordChangeRequired',
            'lastLoginAt',
          ],
          additionalProperties: false,
          properties: {
            id: { type: 'string', format: 'uuid' },
            username: { type: 'string' },
            displayName: { type: 'string' },
            status: { type: 'string', enum: ['ACTIVE', 'LEGACY_HANDLER', 'INACTIVE'] },
            version: { type: 'integer', minimum: 1 },
            passwordChangeRequired: { type: 'boolean' },
            lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
          },
        },
      },
    },
  },
  DivisionAdminProvisionResponse: {
    type: 'object',
    required: ['account', 'temporaryPassword', 'passwordChangeRequired'],
    properties: {
      account: { $ref: '#/components/schemas/AccountSummary' },
      temporaryPassword: { type: 'string', writeOnly: true },
      passwordChangeRequired: { type: 'boolean' },
    },
  },
  DivisionOverview: {
    type: 'object',
    required: [
      'directorate',
      'division',
      'general',
      'private',
      'trend',
      'severity',
      'destinations',
      'topReporters',
      'topResponders',
    ],
    additionalProperties: false,
    properties: {
      directorate: { type: 'string' },
      division: { type: 'string' },
      general: {
        type: 'object',
        required: [
          'total',
          'open',
          'responded',
          'inProgress',
          'closed',
          'overdue',
          'dueSoon',
          'critical',
        ],
        additionalProperties: false,
        properties: {
          total: { type: 'integer', minimum: 0 },
          open: { type: 'integer', minimum: 0 },
          responded: { type: 'integer', minimum: 0 },
          inProgress: { type: 'integer', minimum: 0 },
          closed: { type: 'integer', minimum: 0 },
          overdue: { type: 'integer', minimum: 0 },
          dueSoon: { type: 'integer', minimum: 0, description: 'Active, due within 24 hours' },
          critical: { type: 'integer', minimum: 0, description: 'Active CRITICAL Voices' },
        },
      },
      trend: {
        type: 'array',
        description: 'General Voices submitted per WIB week (Monday), oldest first',
        items: {
          type: 'object',
          required: ['weekStart', 'count'],
          additionalProperties: false,
          properties: {
            weekStart: { type: 'string', format: 'date' },
            count: { type: 'integer', minimum: 0 },
          },
        },
      },
      severity: {
        type: 'object',
        required: ['low', 'medium', 'high', 'critical'],
        additionalProperties: false,
        properties: {
          low: { type: 'integer', minimum: 0 },
          medium: { type: 'integer', minimum: 0 },
          high: { type: 'integer', minimum: 0 },
          critical: { type: 'integer', minimum: 0 },
        },
      },
      destinations: {
        type: 'array',
        description: 'Handling departments with the most Voices',
        items: {
          type: 'object',
          required: ['department', 'count'],
          additionalProperties: false,
          properties: {
            department: { type: 'string', nullable: true },
            count: { type: 'integer', minimum: 0 },
          },
        },
      },
      topReporters: {
        type: 'array',
        items: {
          type: 'object',
          required: ['name', 'department', 'count'],
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            department: { type: 'string', nullable: true },
            count: { type: 'integer', minimum: 0 },
          },
        },
      },
      topResponders: {
        type: 'array',
        description: 'Current PICs with the most Voices, and how many of those are closed',
        items: {
          type: 'object',
          required: ['name', 'count', 'closed'],
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            count: { type: 'integer', minimum: 0 },
            closed: { type: 'integer', minimum: 0 },
          },
        },
      },
      private: {
        type: 'object',
        description: 'Counts only; Private Voices stay with the Komite',
        required: ['total', 'active'],
        additionalProperties: false,
        properties: {
          total: { type: 'integer', minimum: 0 },
          active: { type: 'integer', minimum: 0 },
        },
      },
    },
  },
  UnionProvisionResponse: {
    type: 'object',
    required: ['slot', 'account', 'temporaryPassword', 'passwordChangeRequired'],
    properties: {
      slot: { type: 'string', enum: ['HEAD', 'OFFICER_1', 'OFFICER_2'] },
      account: { $ref: '#/components/schemas/AccountSummary' },
      temporaryPassword: { type: 'string', writeOnly: true },
      passwordChangeRequired: { type: 'boolean' },
    },
  },
  OrganizationChangeList: {
    type: 'object',
    required: ['id', 'items', 'nextCursor', 'total'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      items: { type: 'array', items: { $ref: '#/components/schemas/OrganizationChange' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
      total: { type: 'integer', description: 'Total filtered changes' },
    },
  },
  OrganizationChange: {
    type: 'object',
    required: ['noReg', 'type'],
    properties: {
      noReg: { type: 'string' },
      type: { type: 'string', enum: ['CREATE', 'UPDATE', 'UNCHANGED', 'DEACTIVATE'] },
      positionChanged: { type: 'boolean' },
      organizationChanged: { type: 'boolean' },
      nameChanged: { type: 'boolean' },
      birthDateChanged: { type: 'boolean' },
    },
  },
  ImportQueuedResponse: {
    type: 'object',
    required: ['id', 'status'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['QUEUED'] },
    },
  },
  OrganizationImportList: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/OrganizationImportPreview' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  OrganizationSnapshot: {
    type: 'object',
    required: ['id', 'checksum', 'effectiveAt', 'rowCount', 'status'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      checksum: { type: 'string' },
      effectiveAt: { type: 'string', format: 'date-time' },
      rowCount: { type: 'integer' },
      status: { type: 'string', enum: ['ACTIVE', 'SUPERSEDED'] },
      unitCount: { type: 'integer' },
      memberCount: { type: 'integer' },
      headCount: { type: 'integer' },
      sourceSnapshotId: { type: 'string', format: 'uuid', nullable: true },
    },
  },
  OrganizationUnit: {
    type: 'object',
    required: [
      'id',
      'directorate',
      'division',
      'department',
      'compositeKey',
      'memberCount',
      'headCount',
      'routeHealth',
    ],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      directorate: { type: 'string' },
      division: { type: 'string' },
      department: { type: 'string' },
      compositeKey: { type: 'string' },
      memberCount: { type: 'integer' },
      headCount: { type: 'integer' },
      currentRouteOwnerId: { type: 'string', format: 'uuid', nullable: true },
      currentRouteOwner: { type: 'object', nullable: true, additionalProperties: true },
      routeHealth: { type: 'string', enum: ['HEALTHY', 'GAP'] },
      sourceSnapshotId: { type: 'string', format: 'uuid', nullable: true },
      isComposite: { type: 'boolean' },
    },
  },
  OrganizationUnitList: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/OrganizationUnit' } },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  AuditEvent: {
    type: 'object',
    required: [
      'id',
      'action',
      'result',
      'resourceType',
      'occurredAt',
      'correlationId',
      'releaseSha',
    ],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      action: { type: 'string' },
      result: { type: 'string' },
      resourceType: { type: 'string' },
      resourceId: { type: 'string', nullable: true },
      actorAccountKind: { type: 'string', nullable: true },
      actorStructuralPosition: { type: 'string', nullable: true },
      occurredAt: { type: 'string', format: 'date-time' },
      correlationId: { type: 'string' },
      releaseSha: { type: 'string' },
      reason: { type: 'string', nullable: true },
      summary: { type: 'object', additionalProperties: true },
    },
  },
  AuditEventList: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/AuditEvent' } },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  MetricsText: { type: 'string' },
  UpdatedCountResponse: {
    type: 'object',
    required: ['updated'],
    properties: { updated: { type: 'integer', minimum: 0 } },
  },
  UnreadCountResponse: {
    type: 'object',
    required: ['count'],
    properties: { count: { type: 'integer', minimum: 0 } },
  },
  PushPublicKeyResponse: {
    type: 'object',
    required: ['publicKey', 'configured'],
    properties: { publicKey: { type: 'string', nullable: true }, configured: { type: 'boolean' } },
  },
  PushStatusResponse: {
    type: 'object',
    required: ['configured', 'subscriptions'],
    properties: {
      configured: { type: 'boolean' },
      subscriptions: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'installationId', 'environment'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            installationId: { type: 'string' },
            environment: { type: 'string' },
            lastSuccessAt: { type: 'string', format: 'date-time', nullable: true },
            endpointHashPrefix: {
              type: 'string',
              description:
                'First 12 hex characters of the SHA-256 of the installed browser endpoint, used to detect a rotated subscription.',
            },
          },
        },
      },
    },
  },
  PushSubscriptionResponse: {
    type: 'object',
    required: ['id', 'active'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      active: { type: 'boolean' },
    },
  },
  NotificationPage: {
    type: 'object',
    required: ['items', 'nextCursor'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'type', 'title', 'body', 'readAt', 'createdAt'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            type: { type: 'string' },
            title: { type: 'string' },
            body: { type: 'string' },
            deepLink: { type: 'string', nullable: true },
            readAt: { type: 'string', format: 'date-time', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
      },
      nextCursor: { type: 'string', nullable: true },
    },
  },
  VoiceListItem: {
    type: 'object',
    required: ['id', 'displayId', 'visibility', 'area', 'title', 'severity', 'status', 'updatedAt'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayId: { type: 'string' },
      visibility: baseVoiceProperties.visibility,
      area: baseVoiceProperties.area,
      title: { type: 'string' },
      category: baseVoiceProperties.category,
      categoryNameSnapshot: baseVoiceProperties.categoryNameSnapshot,
      severity: baseVoiceProperties.severity,
      status: baseVoiceProperties.status,
      // PIC display name; only present on work-item/general lists for
      // authorized responders, leadership, and Union (absent on reporter lists).
      currentHandlerName: { type: 'string', nullable: true },
      // Per-Voice reporter alias; only present on Union private inbox lists.
      reporterAlias: { type: 'string', nullable: true },
      // Review state of the latest closure cycle; null for voices without one.
      closureReviewState: {
        type: 'string',
        enum: ['PENDING', 'ACCEPTED', 'REJECTED'],
        nullable: true,
      },
      closureReviewDeadline: { type: 'string', format: 'date-time', nullable: true },
      // The live handling target has passed while the Voice is still Diproses.
      targetOverdue: { type: 'boolean' },
      specialHandling: { type: 'boolean' },
      legacySource: baseVoiceProperties.legacySource,
      // The Voice's ID on the platform it was migrated from; null for CARE Voices.
      legacyId: { type: 'string', nullable: true },
      // Dashboard preview of General Voices only: end of the current tier
      // holder's window and the reporter shown to authorized responders.
      tierDueAt: { type: 'string', format: 'date-time', nullable: true },
      // The live handling target while Diproses; drives Sisa/Terlambat on cards.
      targetDueAt: { type: 'string', format: 'date-time', nullable: true },
      reporterName: { type: 'string', nullable: true },
      reporterDepartment: { type: 'string', nullable: true },
      ratingScore: {
        type: 'integer',
        minimum: 1,
        maximum: 5,
        nullable: true,
        description: "Reporter's rating of the latest closure",
      },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  AdminVoiceSummary: {
    type: 'object',
    additionalProperties: false,
    required: [
      'total',
      'overdue',
      'migrated',
      'status',
      'severity',
      'area',
      'category',
      'averageResponseSeconds',
      'responseSampleCount',
      'averageCompletionSeconds',
      'completionSampleCount',
      'averageFeedbackScore',
      'feedbackSampleCount',
    ],
    properties: {
      total: { type: 'integer', minimum: 0 },
      // Not closed and past the deadline that applies to them.
      overdue: { type: 'integer', minimum: 0 },
      // Migrated Voices count as volume only; the averages leave them out.
      migrated: { type: 'integer', minimum: 0 },
      status: { type: 'array', items: { $ref: '#/components/schemas/AdminVoiceBucket' } },
      severity: { type: 'array', items: { $ref: '#/components/schemas/AdminVoiceBucket' } },
      area: { type: 'array', items: { $ref: '#/components/schemas/AdminVoiceBucket' } },
      // General Voices only; Private Voices carry no category.
      category: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['key', 'label', 'value'],
          properties: {
            key: { type: 'string' },
            label: { type: 'string' },
            value: { type: 'integer', minimum: 0 },
          },
        },
      },
      averageResponseSeconds: { type: 'number', nullable: true },
      responseSampleCount: { type: 'integer', minimum: 0 },
      averageCompletionSeconds: { type: 'number', nullable: true },
      completionSampleCount: { type: 'integer', minimum: 0 },
      averageFeedbackScore: { type: 'number', nullable: true },
      feedbackSampleCount: { type: 'integer', minimum: 0 },
    },
  },
  AdminVoiceBucket: {
    type: 'object',
    additionalProperties: false,
    required: ['key', 'value'],
    properties: { key: { type: 'string' }, value: { type: 'integer', minimum: 0 } },
  },
  AccountOverviewSummary: {
    type: 'object',
    additionalProperties: false,
    required: ['total', 'loggedIn', 'status', 'kind', 'role'],
    properties: {
      total: { type: 'integer', minimum: 0 },
      loggedIn: { type: 'integer', minimum: 0 },
      status: { type: 'array', items: { $ref: '#/components/schemas/AccountSummaryBucket' } },
      kind: { type: 'array', items: { $ref: '#/components/schemas/AccountSummaryBucket' } },
      // Workforce accounts by position: Member, then the responder levels.
      role: { type: 'array', items: { $ref: '#/components/schemas/AccountSummaryBucket' } },
    },
  },
  AccountSummaryBucket: {
    type: 'object',
    additionalProperties: false,
    required: ['key', 'label', 'total', 'loggedIn'],
    properties: {
      key: { type: 'string' },
      label: { type: 'string' },
      total: { type: 'integer', minimum: 0 },
      loggedIn: { type: 'integer', minimum: 0 },
    },
  },
  VoiceListResponse: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/VoiceListItem' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  VoiceDraftResponse: {
    type: 'object',
    required: ['id', 'visibility', 'area', 'locationDetail', 'title', 'detail', 'version'],
    properties: {
      positionSection: { type: 'string', nullable: true },
      positionLine: { type: 'string', nullable: true },
      id: { type: 'string', format: 'uuid' },
      visibility: baseVoiceProperties.visibility,
      area: baseVoiceProperties.area,
      locationDetail: { type: 'string' },
      title: { type: 'string' },
      detail: { type: 'string' },
      showReporterIdentity: { type: 'boolean', nullable: true },
      privateContactConsent: { type: 'boolean', nullable: true },
      version: { type: 'integer', minimum: 1 },
      classificationContentHash: { type: 'string' },
      locationContentHash: { type: 'string' },
      classification: { $ref: '#/components/schemas/ClassificationPreview' },
      locationReview: { $ref: '#/components/schemas/LocationReviewSnapshot' },
      attachments: { type: 'array', items: { $ref: '#/components/schemas/AttachmentResponse' } },
    },
  },
  VoiceDraftPreview: {
    allOf: [
      { $ref: '#/components/schemas/VoiceDraftResponse' },
      {
        type: 'object',
        required: ['routeReadiness'],
        properties: {
          categoryNameSnapshot: { type: 'string', nullable: true },
          routeReadiness: {
            type: 'object',
            required: ['ready'],
            properties: {
              ready: { type: 'boolean' },
              reason: { type: 'string' },
              targetLabel: { type: 'string' },
              remediationCode: { type: 'string' },
            },
          },
          routeTarget: { type: 'string', nullable: true },
          shopResolution: {
            allOf: [{ $ref: '#/components/schemas/ShopResolutionPreview' }],
            nullable: true,
          },
        },
      },
    ],
  },
  ShopOption: {
    type: 'object',
    required: ['id', 'department'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      department: { type: 'string' },
    },
  },
  ShopResolutionPreview: {
    type: 'object',
    required: ['applies', 'status', 'source', 'shop', 'candidates', 'areaShops'],
    additionalProperties: false,
    properties: {
      applies: {
        type: 'boolean',
        description: 'True when the classified category routes by incident location owner.',
      },
      status: { type: 'string', enum: ['RESOLVED', 'NOT_SHOP', 'NEEDS_CONFIRMATION'] },
      source: {
        type: 'string',
        nullable: true,
        enum: ['ALIAS', 'AI', 'REPORTER_CONFIRMED', 'REPORTER_NOT_SHOP', 'NO_MATCH', null],
      },
      shop: { allOf: [{ $ref: '#/components/schemas/ShopOption' }], nullable: true },
      candidates: { type: 'array', items: { $ref: '#/components/schemas/ShopOption' } },
      areaShops: { type: 'array', items: { $ref: '#/components/schemas/ShopOption' } },
    },
  },
  ShopConfirmationRequest: {
    type: 'object',
    required: ['shopLocationId', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      shopLocationId: {
        type: 'string',
        format: 'uuid',
        nullable: true,
        description: 'Confirmed incident shop, or null when the incident is not in a shop.',
      },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  ShopLocationCreateRequest: {
    type: 'object',
    required: ['organizationUnitId', 'areas', 'aliases'],
    additionalProperties: false,
    properties: {
      organizationUnitId: { type: 'string', format: 'uuid' },
      areas: { type: 'array', minItems: 1, items: baseVoiceProperties.area },
      aliases: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 60 } },
    },
  },
  ShopLocationUpdateRequest: {
    type: 'object',
    required: ['areas', 'aliases', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      areas: { type: 'array', minItems: 1, items: baseVoiceProperties.area },
      aliases: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 60 } },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  ShopLocationStatusRequest: {
    type: 'object',
    required: ['status', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      status: { type: 'string', enum: ['ACTIVE', 'ARCHIVED'] },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  ShopLocationAdmin: {
    type: 'object',
    required: [
      'id',
      'status',
      'version',
      'updatedAt',
      'areas',
      'aliases',
      'organizationUnit',
      'pic',
      'health',
    ],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['ACTIVE', 'ARCHIVED'] },
      version: { type: 'integer' },
      updatedAt: { type: 'string', format: 'date-time' },
      areas: { type: 'array', items: baseVoiceProperties.area },
      aliases: { type: 'array', items: { type: 'string' } },
      organizationUnit: {
        type: 'object',
        required: ['id', 'directorate', 'division', 'department'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          directorate: { type: 'string' },
          division: { type: 'string' },
          department: { type: 'string' },
        },
      },
      pic: {
        type: 'object',
        nullable: true,
        required: ['id', 'name', 'noReg'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          noReg: { type: 'string', nullable: true },
        },
      },
      health: { type: 'string', enum: ['HEALTHY', 'GAP'] },
    },
  },
  EscalationSettings: {
    type: 'object',
    required: ['calendar', 'deadlines'],
    additionalProperties: false,
    properties: {
      calendar: {
        type: 'object',
        required: ['useStandard', 'version', 'updatedAt', 'exceptions'],
        additionalProperties: false,
        properties: {
          useStandard: {
            type: 'boolean',
            description: 'Monday-Friday working days; exceptions are ignored while true.',
          },
          version: { type: 'integer' },
          updatedAt: { type: 'string', format: 'date-time' },
          exceptions: {
            type: 'array',
            items: { $ref: '#/components/schemas/CalendarException' },
          },
        },
      },
      deadlines: {
        type: 'array',
        items: { $ref: '#/components/schemas/EscalationDeadline' },
      },
    },
  },
  CalendarException: {
    type: 'object',
    required: ['id', 'date', 'kind', 'label'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      date: { type: 'string', format: 'date' },
      kind: { type: 'string', enum: ['HOLIDAY', 'WORKDAY'] },
      label: { type: 'string' },
    },
  },
  EscalationDeadline: {
    type: 'object',
    required: ['severity', 'respondAmount', 'processAmount', 'unit', 'version', 'updatedAt'],
    additionalProperties: false,
    properties: {
      severity: baseVoiceProperties.severity,
      respondAmount: { type: 'integer', minimum: 1 },
      processAmount: { type: 'integer', minimum: 1 },
      unit: { type: 'string', enum: ['WORKING_DAY', 'CALENDAR_HOUR'] },
      version: { type: 'integer' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  WorkingCalendarUpdateRequest: {
    type: 'object',
    required: ['useStandard', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      useStandard: { type: 'boolean' },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  CalendarExceptionRequest: {
    type: 'object',
    required: ['date', 'kind', 'label'],
    additionalProperties: false,
    properties: {
      date: { type: 'string', format: 'date' },
      kind: { type: 'string', enum: ['HOLIDAY', 'WORKDAY'] },
      label: { type: 'string', minLength: 1, maxLength: 120 },
    },
  },
  EscalationDeadlinesRequest: {
    type: 'object',
    required: ['deadlines'],
    additionalProperties: false,
    properties: {
      deadlines: {
        type: 'array',
        minItems: 4,
        maxItems: 4,
        items: {
          type: 'object',
          required: ['severity', 'respondAmount', 'processAmount', 'unit', 'expectedVersion'],
          additionalProperties: false,
          properties: {
            severity: baseVoiceProperties.severity,
            respondAmount: { type: 'integer', minimum: 1 },
            processAmount: { type: 'integer', minimum: 1 },
            unit: { type: 'string', enum: ['WORKING_DAY', 'CALENDAR_HOUR'] },
            expectedVersion: { type: 'integer', minimum: 1 },
          },
        },
      },
    },
  },
  ShopLocationAdminList: {
    type: 'array',
    items: { $ref: '#/components/schemas/ShopLocationAdmin' },
  },
  ShopLocationUnmatchedList: {
    type: 'array',
    items: {
      type: 'object',
      required: ['area', 'locationDetail', 'count'],
      additionalProperties: false,
      properties: {
        area: baseVoiceProperties.area,
        locationDetail: { type: 'string' },
        count: { type: 'integer', minimum: 1 },
      },
    },
  },
  VoiceSubmittedResponse: {
    type: 'object',
    required: ['id', 'displayId', 'status'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayId: { type: 'string' },
      status: baseVoiceProperties.status,
    },
  },
  VoiceMutationResponse: {
    type: 'object',
    required: ['id', 'displayId', 'status', 'version'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayId: { type: 'string' },
      status: baseVoiceProperties.status,
      version: { type: 'integer', minimum: 1 },
      currentHandlerId: { type: 'string', format: 'uuid', nullable: true },
      handlerType: { type: 'string' },
      handoverId: { type: 'string', format: 'uuid' },
      handlingTarget: { $ref: '#/components/schemas/HandlingTarget' },
    },
  },
  TimelineEvent: {
    type: 'object',
    required: ['id', 'type', 'occurredAt', 'payload'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      type: { type: 'string' },
      occurredAt: { type: 'string', format: 'date-time' },
      payload: { type: 'object', additionalProperties: true },
      actorName: { type: 'string', description: 'Who did it; CARE Admin and Division Admin only' },
    },
  },
  TimelinePage: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/TimelineEvent' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  AttachmentResponse: {
    type: 'object',
    required: ['id', 'purpose', 'mimeType', 'size', 'state', 'createdAt'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      purpose: { type: 'string', enum: ['VOICE', 'CHAT', 'CLOSURE_EVIDENCE'] },
      mimeType: { type: 'string' },
      size: { type: 'integer' },
      state: { type: 'string' },
      width: { type: 'integer', nullable: true },
      height: { type: 'integer', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      readyAt: { type: 'string', format: 'date-time', nullable: true },
    },
  },
  MessageResponse: {
    type: 'object',
    required: ['id', 'createdAt', 'senderAccountKind', 'sender', 'attachments'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      text: { type: 'string', nullable: true },
      kind: { type: 'string', enum: ['USER', 'SYSTEM'] },
      createdAt: { type: 'string', format: 'date-time' },
      senderId: { type: 'string', format: 'uuid', nullable: true },
      senderAccountKind: { type: 'string' },
      sender: {
        type: 'object',
        required: ['kind'],
        properties: {
          kind: { type: 'string' },
          alias: { type: 'string' },
          displayName: { type: 'string' },
        },
      },
      attachments: {
        type: 'array',
        items: { $ref: '#/components/schemas/AttachmentResponse' },
      },
      receipt: { $ref: '#/components/schemas/MessageReceipt' },
    },
  },
  MessageReceipt: {
    type: 'object',
    description:
      "Read state of the requester's own message across the current chat members; names follow the participant masking.",
    required: ['readBy', 'unread'],
    additionalProperties: false,
    properties: {
      readBy: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'displayName', 'role', 'readAt'],
          additionalProperties: false,
          properties: {
            id: { type: 'string' },
            displayName: { type: 'string' },
            role: { type: 'string' },
            readAt: { type: 'string', format: 'date-time' },
          },
        },
      },
      unread: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'displayName', 'role'],
          additionalProperties: false,
          properties: {
            id: { type: 'string' },
            displayName: { type: 'string' },
            role: { type: 'string' },
          },
        },
      },
    },
  },
  QuickReplyItem: {
    type: 'object',
    required: ['id', 'label', 'text'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      label: { type: 'string', maxLength: 30 },
      text: { type: 'string', maxLength: 500 },
    },
  },
  QuickReplyGroups: {
    type: 'object',
    description: 'Active quick replies per responder action, in display order.',
    required: ['REPLY', 'PROCESS', 'ASSIGN', 'ESCALATE', 'HANDOVER', 'CLOSE'],
    additionalProperties: false,
    properties: Object.fromEntries(
      ['REPLY', 'PROCESS', 'ASSIGN', 'ESCALATE', 'HANDOVER', 'CLOSE'].map((placement) => [
        placement,
        { type: 'array', items: { $ref: '#/components/schemas/QuickReplyItem' } },
      ]),
    ),
  },
  AdminQuickReply: {
    type: 'object',
    required: ['id', 'placement', 'label', 'text', 'active', 'sortOrder', 'version', 'updatedAt'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', format: 'uuid' },
      placement: {
        type: 'string',
        enum: ['REPLY', 'PROCESS', 'ASSIGN', 'ESCALATE', 'HANDOVER', 'CLOSE'],
      },
      label: { type: 'string', maxLength: 30 },
      text: { type: 'string', maxLength: 500 },
      active: { type: 'boolean' },
      sortOrder: { type: 'integer' },
      version: { type: 'integer', minimum: 1 },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  AdminQuickReplyList: {
    type: 'object',
    required: ['items'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/AdminQuickReply' } },
    },
  },
  QuickReplyCreateRequest: {
    type: 'object',
    required: ['placement', 'label', 'text', 'active'],
    additionalProperties: false,
    properties: {
      placement: {
        type: 'string',
        enum: ['REPLY', 'PROCESS', 'ASSIGN', 'ESCALATE', 'HANDOVER', 'CLOSE'],
      },
      label: { type: 'string', minLength: 1, maxLength: 30 },
      text: { type: 'string', minLength: 1, maxLength: 500 },
      active: { type: 'boolean' },
    },
  },
  QuickReplyUpdateRequest: {
    type: 'object',
    required: ['placement', 'label', 'text', 'active', 'expectedVersion'],
    additionalProperties: false,
    properties: {
      placement: {
        type: 'string',
        enum: ['REPLY', 'PROCESS', 'ASSIGN', 'ESCALATE', 'HANDOVER', 'CLOSE'],
      },
      label: { type: 'string', minLength: 1, maxLength: 30 },
      text: { type: 'string', minLength: 1, maxLength: 500 },
      active: { type: 'boolean' },
      expectedVersion: { type: 'integer', minimum: 1 },
    },
  },
  QuickReplyOrderRequest: {
    type: 'object',
    required: ['placement', 'ids'],
    additionalProperties: false,
    properties: {
      placement: {
        type: 'string',
        enum: ['REPLY', 'PROCESS', 'ASSIGN', 'ESCALATE', 'HANDOVER', 'CLOSE'],
      },
      ids: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'string', format: 'uuid' } },
    },
  },
  MessagePage: {
    type: 'object',
    required: ['items', 'nextCursor'],
    additionalProperties: false,
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/MessageResponse' } },
      nextCursor: { type: 'string', nullable: true, description: 'Signed opaque cursor' },
    },
  },
  ConversationList: {
    type: 'array',
    items: {
      type: 'object',
      required: ['id', 'voiceId'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        voiceId: { type: 'string', format: 'uuid' },
        createdAt: { type: 'string', format: 'date-time' },
        voice: { $ref: '#/components/schemas/VoiceListItem' },
        messages: { type: 'array', items: { $ref: '#/components/schemas/MessageResponse' } },
      },
    },
  },
  ClosureResponse: {
    type: 'object',
    required: ['id', 'voiceId', 'cycleNumber', 'note'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      voiceId: { type: 'string', format: 'uuid' },
      cycleNumber: { type: 'integer' },
      note: { type: 'string' },
    },
  },
  RatingResponse: {
    type: 'object',
    required: ['id', 'closureCycleId', 'score'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      closureCycleId: { type: 'string', format: 'uuid' },
      score: { type: 'integer' },
      feedback: { type: 'string', nullable: true },
      reopen: { type: 'boolean' },
    },
  },
  MediaBinary: { type: 'string', format: 'binary' },
};
