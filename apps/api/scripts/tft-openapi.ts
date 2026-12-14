/* Time for Team (ADR-0087) OpenAPI contract: response, request and query shapes for
 * `/api/v1/tft/*` and `/api/v1/admin/tft/*`, kept apart from the Voice contract. */

const string = { type: 'string' };
const nullableString = { type: 'string', nullable: true };
const number = { type: 'number' };
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };
const uuid = { type: 'string', format: 'uuid' };
const dateTime = { type: 'string', format: 'date-time' };
const date = { type: 'string', format: 'date' };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const arrayOf = (items: object) => ({ type: 'array', items });
const object = (properties: Record<string, object>, optional: string[] = []) => ({
  type: 'object',
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
  properties,
});
const nullable = (schema: object) => ({ ...schema, nullable: true });

const activityId = { type: 'string', enum: ['manager-lunch', 'casual-talk', 'jumat-bersih'] };
const kind = { type: 'string', enum: ['report', 'exception'] };
const shift = { type: 'string', enum: ['siang', 'malam'], nullable: true };
const outcome = { type: 'string', enum: ['terlaksana', 'tidak-terlaksana', 'pengecualian'] };
const exceptionStatus = { type: 'string', enum: ['menunggu', ...outcome.enum] };
const access = object({ allowed: boolean, reason: string }, ['reason']);
const assessment = nullable(object({ outcome, reason: string, by: string, at: dateTime }));
const unitOption = object({
  id: string,
  name: string,
  level: { type: 'string', enum: ['Department', 'Section'] },
  divisionId: string,
});
const orgUnit = object({ id: string, name: string, level: string, parentId: nullableString });
const rate = number;
const optionalRate = nullable(number);
const place = object({ id: string, name: string, group: string, label: string }, [
  'group',
  'label',
]);
const placeLists = {
  type: 'object',
  description: 'Places per area id.',
  additionalProperties: object({ source: string, places: arrayOf(place) }),
};
const photoUrls = arrayOf(string);

export const tftSchemas: Record<string, object> = {
  TftPermissions: {
    type: 'object',
    description:
      'Reporting permission per activity id. `notStarted` is present while reporting waits for the effective start date (none may report).',
    required: activityId.enum,
    properties: {
      ...Object.fromEntries(activityId.enum.map((id) => [id, access])),
      notStarted: object({ startDate: nullable(date) }),
    },
  },
  TftUnitOptions: arrayOf(unitOption),
  TftOrganization: arrayOf(orgUnit),
  TftLocationCatalog: object({
    areas: arrayOf(object({ id: string, name: string })),
    lists: object({ kantin: placeLists, lokasi: placeLists }),
    padOnlyNames: arrayOf(string),
    commonArea: object({ id: string, name: string }),
  }),
  TftTopics: object({
    entries: arrayOf(object({ id: uuid, name: string, approved: boolean })),
    usage: {
      type: 'object',
      description: 'How often each topic id was used.',
      additionalProperties: integer,
    },
  }),
  TftFeedItem: object(
    {
      id: uuid,
      activityId,
      unitName: string,
      date,
      shift,
      areaName: nullableString,
      locationName: string,
      topics: arrayOf(string),
      summary: nullableString,
      photos: photoUrls,
      reporter: object({ name: string, unitName: string }),
      submittedAt: dateTime,
      origin: { type: 'string', enum: ['live'] },
      kind,
      ownerId: uuid,
      editedAt: nullable(dateTime),
      exception: object({ reason: string, status: exceptionStatus, assessment }),
    },
    ['exception'],
  ),
  TftFeed: arrayOf(ref('TftFeedItem')),
  TftMonitoring: object({
    scope: nullable(orgUnit),
    rate: optionalRate,
    previousRate: optionalRate,
    activities: arrayOf(
      object({
        activityId,
        done: integer,
        overdue: integer,
        dueToday: integer,
        upcoming: integer,
        applicable: integer,
        rate: optionalRate,
      }),
    ),
    totals: object({ done: integer, overdue: integer, dueToday: integer, upcoming: integer }),
    children: arrayOf(object({ unit: orgUnit, rate: optionalRate })),
  }),
  TftTrend: object({
    year: integer,
    months: arrayOf(
      object({
        month: string,
        rate: optionalRate,
        activities: {
          type: 'object',
          description: 'Completion rate per activity id.',
          additionalProperties: optionalRate,
        },
      }),
    ),
  }),
  TftLeaderboard: object({
    level: string,
    entries: arrayOf(
      object({ unit: orgUnit, rate, done: integer, applicable: integer, rank: integer }),
    ),
    unranked: integer,
  }),
  TftReceipt: object(
    {
      id: uuid,
      status: { type: 'string', enum: ['COMPLETED', 'PENDING_REVIEW'] },
      submittedAt: dateTime,
      activityId,
      kind,
      edited: boolean,
    },
    ['edited'],
  ),
  TftEditableRecord: object({
    id: uuid,
    kind,
    activityId,
    ownerId: uuid,
    submittedAt: dateTime,
    unit: unitOption,
    date,
    shift,
    location: nullable(
      object({ areaId: string, areaName: string, placeId: string, placeName: string }),
    ),
    topics: arrayOf(object({ id: uuid, name: string })),
    summary: nullableString,
    showSummaryInFeed: boolean,
    photos: photoUrls,
    reason: string,
    assessment,
  }),
  TftAdminRecord: object({
    id: uuid,
    kind,
    activityId,
    unitName: string,
    divisionName: string,
    date,
    shift,
    submittedAt: dateTime,
    editedAt: nullable(dateTime),
    origin: { type: 'string', enum: ['live'] },
    owner: object({ id: uuid, name: string, unitName: string }),
    deleted: nullable(object({ at: dateTime, by: string, reason: nullableString })),
    locationName: nullableString,
    topics: arrayOf(string),
    summary: nullableString,
    showSummaryInFeed: boolean,
    photos: photoUrls,
    unit: unitOption,
    reason: nullableString,
    status: nullable(exceptionStatus),
    assessment,
    history: arrayOf(
      object(
        {
          at: dateTime,
          actor: object({ id: string, name: string, admin: boolean }),
          action: { type: 'string', enum: ['dikirim', 'diubah', 'dihapus', 'dinilai'] },
          changes: arrayOf(object({ field: string, from: string, to: string })),
          previous: string,
          next: string,
          reason: string,
        },
        ['changes', 'previous', 'next', 'reason'],
      ),
    ),
  }),
  TftAdminRecordList: arrayOf(ref('TftAdminRecord')),
  TftAdminSummary: object({ waiting: integer, unreadNotifications: integer }),
  TftAccess: object({ open: boolean, startDate: nullable(date), reportingActive: boolean }),
  TftLaunchSettings: object({
    open: boolean,
    startDate: nullable(date),
    launched: boolean,
    reportingActive: boolean,
    version: integer,
    updatedAt: dateTime,
    canEdit: boolean,
    startChangePhrase: string,
    history: arrayOf(
      object({
        id: uuid,
        action: {
          type: 'string',
          enum: ['TFT_ACCESS_OPENED', 'TFT_ACCESS_CLOSED', 'TFT_START_DATE_CHANGED'],
        },
        at: dateTime,
        by: string,
        summary: { type: 'object', additionalProperties: true },
        reason: nullableString,
      }),
    ),
  }),
  TftLaunchUpdateRequest: object(
    {
      expectedVersion: integer,
      open: boolean,
      startDate: nullable(date),
      reason: string,
      confirmation: string,
    },
    ['reason', 'confirmation'],
  ),
  TftDraft: object({
    key: string,
    payload: { type: 'object', additionalProperties: true },
    photos: arrayOf(ref('TftDraftPhoto')),
    updatedAt: dateTime,
    expiresAt: dateTime,
  }),
  TftDraftPhoto: object({ id: uuid, url: string }),
  TftNotificationList: arrayOf(
    object({
      id: uuid,
      category: string,
      title: string,
      body: string,
      createdAt: dateTime,
      readAt: nullable(dateTime),
      link: nullableString,
    }),
  ),
  TftUnreadCount: object({ count: integer }),
  TftUpdatedCount: object({ updated: integer }),

  TftReportRequest: object(
    {
      activityId,
      unitId: string,
      date,
      shift,
      location: object({ areaId: string, placeId: string }),
      topics: arrayOf(object({ id: nullable(uuid), name: string })),
      summary: string,
      showSummaryInFeed: boolean,
      draftPhotos: arrayOf(uuid),
    },
    ['draftPhotos'],
  ),
  TftReportUploadRequest: object(
    {
      data: {
        type: 'string',
        description: 'JSON TftReportRequest (TftReportUpdateRequest on PATCH).',
      },
      photos: arrayOf({ type: 'string', format: 'binary' }),
    },
    ['photos'],
  ),
  TftReportUpdateRequest: object(
    {
      unitId: string,
      date,
      shift,
      location: object({ areaId: string, placeId: string }),
      topics: arrayOf(object({ id: nullable(uuid), name: string })),
      summary: string,
      showSummaryInFeed: boolean,
      keptPhotos: arrayOf(string),
      draftPhotos: arrayOf(uuid),
    },
    ['draftPhotos'],
  ),
  TftExplanationRequest: object({ activityId, unitId: string, date, reason: string }),
  TftExplanationUpdateRequest: object({ unitId: string, date, reason: string }),
  TftDraftRequest: object({ payload: { type: 'object', additionalProperties: true } }),
  TftDraftPhotoUploadRequest: object({ photo: { type: 'string', format: 'binary' } }),
  TftNotificationReadRequest: object({ read: boolean }, ['read']),
  TftAssessmentRequest: object({ outcome, reason: string }),
  TftAdminReportCorrectionRequest: object({
    unitId: string,
    date,
    shift,
    summary: string,
    showSummaryInFeed: boolean,
    reason: string,
  }),
  TftAdminExplanationCorrectionRequest: object({
    unitId: string,
    date,
    reason: string,
    adminReason: string,
  }),
  TftAdminDeleteRequest: object({ reason: string }, ['reason']),
};

export const tftResponses: Record<string, string> = {
  TftAccessController_access: 'TftAccess',
  TftController_permissions: 'TftPermissions',
  TftController_units: 'TftUnitOptions',
  TftController_locations: 'TftLocationCatalog',
  TftController_topics: 'TftTopics',
  TftController_feed: 'TftFeed',
  TftController_feedItem: 'TftFeedItem',
  TftController_organization: 'TftOrganization',
  TftController_monitoring: 'TftMonitoring',
  TftController_trend: 'TftTrend',
  TftController_leaderboard: 'TftLeaderboard',
  TftController_submit: 'TftReceipt',
  TftController_editable: 'TftEditableRecord',
  TftController_updateReport: 'TftReceipt',
  TftController_delete: 'SuccessResponse',
  TftController_submitExplanation: 'TftReceipt',
  TftController_updateExplanation: 'TftReceipt',
  TftController_photo: 'MediaBinary',
  TftController_draft: 'TftDraft',
  TftController_saveDraft: 'TftDraft',
  TftController_removeDraft: 'SuccessResponse',
  TftController_addDraftPhoto: 'TftDraftPhoto',
  TftController_removeDraftPhoto: 'SuccessResponse',
  TftController_listNotifications: 'TftNotificationList',
  TftController_unread: 'TftUnreadCount',
  TftController_readAll: 'TftUpdatedCount',
  TftController_setRead: 'SuccessResponse',
  AdminTftController_launchSettings: 'TftLaunchSettings',
  AdminTftController_updateLaunch: 'TftLaunchSettings',
  AdminTftController_summary: 'TftAdminSummary',
  AdminTftController_list: 'TftAdminRecordList',
  AdminTftController_get: 'TftAdminRecord',
  AdminTftController_units: 'TftUnitOptions',
  AdminTftController_assess: 'TftAdminRecord',
  AdminTftController_correctReport: 'TftAdminRecord',
  AdminTftController_correctExplanation: 'TftAdminRecord',
  AdminTftController_delete: 'TftAdminRecord',
  AdminTftController_listNotifications: 'TftNotificationList',
  AdminTftController_readAll: 'TftUpdatedCount',
  AdminTftController_setRead: 'SuccessResponse',
  AdminTftController_photo: 'MediaBinary',
};

const json = (schema: string) => ({
  required: true,
  content: { 'application/json': { schema: ref(schema) } },
});
const multipart = (schema: string) => ({
  required: true,
  content: { 'multipart/form-data': { schema: ref(schema) } },
});

/** Explicit request bodies; TFT handlers take `unknown` and validate with zod. */
export const tftRequestBodies: Record<string, object> = {
  TftController_submit: multipart('TftReportUploadRequest'),
  TftController_updateReport: multipart('TftReportUploadRequest'),
  TftController_addDraftPhoto: multipart('TftDraftPhotoUploadRequest'),
  TftController_submitExplanation: json('TftExplanationRequest'),
  TftController_updateExplanation: json('TftExplanationUpdateRequest'),
  TftController_saveDraft: json('TftDraftRequest'),
  TftController_setRead: json('TftNotificationReadRequest'),
  AdminTftController_setRead: json('TftNotificationReadRequest'),
  AdminTftController_updateLaunch: json('TftLaunchUpdateRequest'),
  AdminTftController_assess: json('TftAssessmentRequest'),
  AdminTftController_correctReport: json('TftAdminReportCorrectionRequest'),
  AdminTftController_correctExplanation: json('TftAdminExplanationCorrectionRequest'),
  AdminTftController_delete: json('TftAdminDeleteRequest'),
};

export const tftNoBodyOperations = new Set(['TftController_readAll', 'AdminTftController_readAll']);

/** Retries with the same key return the first result instead of a duplicate. */
export const tftOptionalIdempotency = new Set([
  'TftController_submit',
  'TftController_submitExplanation',
]);

const month = { type: 'string', pattern: '^\\d{4}-\\d{2}$' };
const year = { type: 'integer', minimum: 2000, maximum: 2100 };
const activities = { type: 'string', description: 'Comma-separated activity ids.' };
const periodParameters = {
  period: { type: 'string', enum: ['month', 'year', 'range'] },
  month,
  year,
  from: date,
  to: date,
  unitId: string,
  activities,
};

export const tftQueryParameters: Record<
  string,
  { name: string; required?: boolean; schema: object }[]
> = Object.fromEntries(
  Object.entries({
    TftController_units: { activity: activityId },
    TftController_topics: { activity: activityId },
    AdminTftController_units: { activity: activityId },
    TftController_feed: {
      month,
      year,
      from: date,
      to: date,
      activities,
      scope: { type: 'string', enum: ['all', 'mine'] },
    },
    TftController_monitoring: periodParameters,
    TftController_trend: { year, unitId: string, activities },
    TftController_leaderboard: periodParameters,
    AdminTftController_list: {
      kind,
      review: { type: 'string', enum: ['menunggu', 'dinilai'] },
      includeDeleted: { type: 'string', enum: ['true', 'false'] },
    },
  }).map(([operationId, parameters]) => [
    operationId,
    Object.entries(parameters).map(([name, schema]) => ({
      name,
      required:
        name === 'activity' ||
        (name === 'period' && operationId !== 'TftController_trend') ||
        (name === 'year' && operationId === 'TftController_trend'),
      schema,
    })),
  ]),
);
