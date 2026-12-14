import type { INestApplication } from '@nestjs/common';
import { AccountKind, PrismaClient, RouteKind } from '@prisma/client';
import { hash } from 'argon2';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/bootstrap';
import { TftNotifyService } from '../../src/tft/tft-notify.service';

const db = new PrismaClient();
let app: INestApplication;
const cookies: Record<string, string[]> = {};
let photo: Buffer;

const http = () => request(app.getHttpServer());
const login = async (username: string) =>
  http()
    .post('/api/v1/auth/login')
    .send({ username, password: 'secret-pass' })
    .expect(201)
    .then((response) => response.headers['set-cookie'] as unknown as string[]);
const csrf = async (who: string) =>
  (await http().get('/api/v1/auth/csrf').set('Cookie', cookies[who]!).expect(200)).body
    .token as string;
const get = (who: string, path: string) =>
  http().get(`/api/v1${path}`).set('Cookie', cookies[who]!);
const send = async (
  who: string,
  method: 'post' | 'patch' | 'put' | 'delete',
  path: string,
  body?: object,
) => {
  const agent = http();
  const call = agent[method](`/api/v1${path}`)
    .set('Cookie', cookies[who]!)
    .set('X-CSRF-Token', await csrf(who));
  return body ? call.send(body) : call;
};
const report = async (
  who: string,
  data: object,
  photos = 1,
  path = '/tft/reports',
  method: 'post' | 'patch' = 'post',
) => {
  const agent = http();
  const call = agent[method](`/api/v1${path}`)
    .set('Cookie', cookies[who]!)
    .set('X-CSRF-Token', await csrf(who))
    .field('data', JSON.stringify(data));
  for (let index = 0; index < photos; index += 1)
    call.attach('photos', photo, { filename: `p${index}.png`, contentType: 'image/png' });
  return call;
};

/** The latest date on or before today (WIB) falling on `weekday` (0 = Sunday). */
const lastWeekday = (weekday: number) => {
  const today = new Date(Date.now() + 7 * 3_600_000);
  today.setUTCDate(today.getUTCDate() - ((today.getUTCDay() - weekday + 7) % 7));
  return today.toISOString().slice(0, 10);
};
const daysBefore = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

describe('Time for Team', () => {
  beforeAll(async () => {
    app = await createApp();
    await app.init();
    photo = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#88aaff' },
    })
      .png()
      .toBuffer();
    await db.$executeRawUnsafe(
      'TRUNCATE TABLE "TftLaunchSetting","TftRecordTopic","TftAssessment","TftRecordHistory","TftRecord","TftTopic","TftDraft","Notification","OutboxEvent","Attachment","RouteMapping","UserAccount","Employee","OrganizationMembership","OrganizationSnapshot","OrganizationUnit","AuditEvent","RequestThrottle","IdempotencyRecord" CASCADE',
    );
    const snapshot = await db.organizationSnapshot.create({
      data: {
        status: 'ACTIVE',
        checksum: 't'.repeat(64),
        rowCount: 5,
        effectiveAt: new Date('2025-01-01'),
      },
    });
    const pad = await db.organizationUnit.create({
      data: {
        directorate: 'Dir A',
        division: 'Plant Administration Div',
        department: 'GA Dept',
      },
    });
    const prod = await db.organizationUnit.create({
      data: { directorate: 'Dir A', division: 'Produksi', department: 'Assy Dept' },
    });
    const passwordHash = await hash('secret-pass');
    const people = [
      ['head', 'Department Head', pad.id, ''],
      ['section', 'Section Head', pad.id, 'Seksi Satu'],
      ['member', 'Member', pad.id, 'Seksi Satu'],
      ['pic', 'Member', prod.id, 'Line'],
      ['global', 'Member', prod.id, 'Line'],
      ['admin', null, null, null],
      ['divadmin', null, null, null],
    ] as const;
    for (const [key, position, unitId, section] of people) {
      const employee = position
        ? await db.employee.create({ data: { noReg: `tft-${key}`, name: `Nama ${key}` } })
        : null;
      const account = await db.userAccount.create({
        data: {
          username: `tft-${key}`,
          displayName: `Nama ${key}`,
          passwordHash,
          accountKind: position
            ? AccountKind.WORKFORCE
            : key === 'admin'
              ? AccountKind.CARE_ADMIN
              : AccountKind.DIVISION_ADMIN,
          passwordChangeRequired: false,
          employeeId: employee?.id ?? null,
          ...(key === 'divadmin' ? { adminDirectorate: 'Dir A', adminDivision: 'Produksi' } : {}),
        },
      });
      if (employee && unitId)
        await db.organizationMembership.create({
          data: {
            snapshotId: snapshot.id,
            employeeId: employee.id,
            organizationUnitId: unitId,
            employeeName: `Nama ${key}`,
            structuralPosition: position!,
            section: section!,
            sourceRow: 2,
          },
        });
      if (key === 'pic')
        await db.routeMapping.create({
          data: {
            kind: RouteKind.DEFAULT_DEPARTMENT,
            organizationUnitId: prod.id,
            ownerAccountId: account.id,
          },
        });
      if (key === 'global')
        await db.routeMapping.create({
          data: { kind: RouteKind.GLOBAL_SPECIAL, ownerAccountId: account.id },
        });
      cookies[key] = await login(`tft-${key}`);
    }
  });

  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  const status = <T extends { status: number }>(response: T, code: number) => {
    expect(response.status).toBe(code);
    return response;
  };
  const launch = async (who: string, body: object) => {
    const version = (
      (await get('admin', '/admin/tft/launch').expect(200)).body as { version: number }
    ).version;
    return send(who, 'put', '/admin/tft/launch', { expectedVersion: version, ...body });
  };

  /** Monday `weeks` weeks after the current week's Monday (WIB). */
  const mondayIn = (weeks: number) => daysBefore(lastWeekday(1), -7 * weeks);
  const notStarted = async (who: string) => {
    const permissions = (await get(who, '/tft/permissions').expect(200)).body;
    expect(
      ['manager-lunch', 'casual-talk', 'jumat-bersih'].map((id) => permissions[id].allowed),
    ).toEqual([false, false, false]);
    return permissions.notStarted as { startDate: string | null } | undefined;
  };
  const tryReporting = async () => {
    const unit = (await get('head', '/tft/units?activity=manager-lunch').expect(200)).body[0];
    const sent = await report('head', {
      activityId: 'manager-lunch',
      unitId: unit.id,
      date: lastWeekday(3),
      shift: null,
      location: { areaId: 'krw12', placeId: 'canteen-krw1-staff' },
      topics: [],
      summary: 'Belum mulai.',
      showSummaryInFeed: true,
    });
    const explained = await send('head', 'post', '/tft/explanations', {
      activityId: 'manager-lunch',
      unitId: unit.id,
      date: lastWeekday(3),
      reason: 'Libur nasional.',
    });
    return [sent, explained] as const;
  };
  const remindersOn = (day: string) =>
    app.get(TftNotifyService).sendDueReminders(new Date(`${day}T08:00:00+07:00`));

  it('keeps access and the start date independent (INT-04 revision)', async () => {
    // Closed + unset (default): Coming Soon, nothing runs.
    expect((await get('head', '/tft/access').expect(200)).body).toEqual({
      open: false,
      startDate: null,
      reportingActive: false,
    });
    await get('head', '/tft/permissions').expect(404);
    await get('divadmin', '/admin/tft/summary').expect(404);
    const prepared = (await get('admin', '/admin/tft/launch').expect(200)).body;
    expect(prepared).toMatchObject({
      open: false,
      startDate: null,
      launched: false,
      reportingActive: false,
      canEdit: true,
      history: [],
    });
    await get('admin', '/admin/tft/summary').expect(200);

    status(await launch('divadmin', { open: true, startDate: null }), 404);
    status(await launch('admin', { open: false, startDate: '2025-01-07' }), 400);
    status(
      await send('admin', 'put', '/admin/tft/launch', {
        expectedVersion: 99,
        open: true,
        startDate: null,
      }),
      409,
    );

    // Open + unset: employees browse; reporting, obligations and reminders wait.
    const browsing = status(await launch('admin', { open: true, startDate: null }), 200).body;
    expect(browsing).toMatchObject({ open: true, startDate: null, reportingActive: false });
    expect((await get('member', '/tft/access').expect(200)).body).toEqual({
      open: true,
      startDate: null,
      reportingActive: false,
    });
    await get('member', '/tft/feed').expect(200);
    await get('divadmin', '/admin/tft/summary').expect(200);
    expect(await notStarted('head')).toEqual({ startDate: null });
    for (const refused of await tryReporting()) {
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('TFT_REPORTING_NOT_STARTED');
      expect(refused.body.message).toMatch(/belum dimulai/);
    }
    const month = lastWeekday(3).slice(0, 7);
    const idle = (await get('member', `/tft/monitoring?period=month&month=${month}`).expect(200))
      .body;
    expect(idle.rate).toBeNull();
    expect(idle.activities.every((item: { applicable: number }) => item.applicable === 0)).toBe(
      true,
    );
    expect(await remindersOn(lastWeekday(4))).toBe(0);

    // Open + future start: still browse-only until the date.
    const future = mondayIn(2);
    status(await launch('admin', { open: true, startDate: future }), 200);
    expect((await get('member', '/tft/access').expect(200)).body).toEqual({
      open: true,
      startDate: future,
      reportingActive: false,
    });
    expect(await notStarted('head')).toEqual({ startDate: future });
    const [early] = await tryReporting();
    expect(early.status).toBe(403);
    expect(early.body.message).toMatch(/dimulai/);
    expect(await remindersOn(lastWeekday(4))).toBe(0);

    // Closed + set: Coming Soon again; reminders suppressed.
    status(await launch('admin', { open: false, startDate: future }), 200);
    await get('head', '/tft/feed').expect(404);
    await get('head', '/tft/permissions').expect(404);
    status(await launch('admin', { open: false, startDate: '2025-01-06' }), 200);
    const closedSet = (await get('admin', '/admin/tft/launch').expect(200)).body;
    // The start date has arrived, so it is locked even while access is Closed.
    expect(closedSet).toMatchObject({ open: false, launched: true, reportingActive: false });
    expect(await remindersOn(lastWeekday(4))).toBe(0);

    // Reopened + reached: reporting follows the existing rules.
    const opened = status(await launch('admin', { open: true, startDate: '2025-01-06' }), 200).body;
    expect(opened).toMatchObject({
      open: true,
      startDate: '2025-01-06',
      launched: true,
      reportingActive: true,
    });
    expect(opened.history.map((event: { action: string }) => event.action)).toEqual([
      'TFT_ACCESS_OPENED',
      'TFT_START_DATE_CHANGED',
      'TFT_ACCESS_CLOSED',
      'TFT_START_DATE_CHANGED',
      'TFT_ACCESS_OPENED',
    ]);
    expect(await notStarted('member')).toBeUndefined();
    expect((await get('member', '/tft/access').expect(200)).body).toEqual({
      open: true,
      startDate: '2025-01-06',
      reportingActive: true,
    });
  });

  it('maps CARE positions and routes to reporting scope (INT-01, INT-02)', async () => {
    const allowed = async (who: string) =>
      Object.entries(
        (await get(who, '/tft/permissions').expect(200)).body as Record<
          string,
          { allowed: boolean }
        >,
      )
        .filter(([, value]) => value.allowed)
        .map(([key]) => key)
        .sort();
    expect(await allowed('head')).toEqual(['casual-talk', 'jumat-bersih', 'manager-lunch']);
    expect(await allowed('section')).toEqual(['casual-talk']);
    expect(await allowed('pic')).toEqual(['casual-talk', 'jumat-bersih', 'manager-lunch']);
    expect(await allowed('member')).toEqual([]);
    expect(await allowed('global')).toEqual([]);
    const units = (await get('head', '/tft/units?activity=manager-lunch').expect(200)).body;
    expect(units).toEqual([
      expect.objectContaining({ name: 'GA Dept', level: 'Department', divisionId: 'div-pad' }),
    ]);
    const sections = (await get('section', '/tft/units?activity=casual-talk').expect(200)).body;
    expect(sections.map((unit: { name: string }) => unit.name)).toEqual(['Seksi Satu']);
  });

  it('records a report, keeps the owner window, and hides explanations from others', async () => {
    const unit = (await get('head', '/tft/units?activity=manager-lunch').expect(200)).body[0];
    const wednesday = lastWeekday(3);
    const data = {
      activityId: 'manager-lunch',
      unitId: unit.id,
      date: wednesday,
      shift: null,
      location: { areaId: 'krw12', placeId: 'canteen-krw1-staff' },
      topics: [],
      summary: 'Makan siang tim.',
      showSummaryInFeed: true,
    };
    expect((await report('member', data)).status).toBe(403);
    expect((await report('head', data, 0)).status).toBe(400);
    expect(
      (
        await report('head', {
          ...data,
          location: { areaId: 'krw12', placeId: 'location-krw12-press' },
        })
      ).status,
    ).toBe(400);
    const created = await report('head', data, 2);
    expect(created.status).toBe(201);
    // A retry sent while the first request is still running gets the same record.
    const token = await csrf('head');
    const keyed = () =>
      http()
        .post('/api/v1/tft/reports')
        .set('Cookie', cookies.head!)
        .set('X-CSRF-Token', token)
        .set('Idempotency-Key', 'same-tap')
        .field('data', JSON.stringify(data))
        .attach('photos', photo, { filename: 'p.png', contentType: 'image/png' });
    const [first, retry] = await Promise.all([keyed(), keyed()]);
    expect([first.status, retry.status]).toEqual([201, 201]);
    expect(retry.body.id).toBe(first.body.id);
    expect((await keyed()).body.id).toBe(first.body.id);
    expect(await db.idempotencyRecord.count({ where: { key: 'same-tap', statusCode: 201 } })).toBe(
      1,
    );
    await db.tftRecord.delete({ where: { id: first.body.id } });
    const feed = (await get('member', '/tft/feed').expect(200)).body;
    const item = feed.find((entry: { id: string }) => entry.id === created.body.id);
    expect(item).toMatchObject({ summary: 'Makan siang tim.', origin: 'live', kind: 'report' });
    expect(item.photos).toHaveLength(2);
    await get('member', item.photos[0].replace('/api/v1', '')).expect(200);

    // Only the owner edits, and only within 24 hours of the ORIGINAL submission.
    expect(
      (
        await report(
          'section',
          { ...data, keptPhotos: item.photos },
          0,
          `/tft/reports/${item.id}`,
          'patch',
        )
      ).status,
    ).toBe(403);
    await db.tftRecord.update({
      where: { id: item.id },
      data: { submittedAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const late = await report(
      'head',
      { ...data, keptPhotos: item.photos },
      0,
      `/tft/reports/${item.id}`,
      'patch',
    );
    expect(late.status).toBe(403);
    expect(late.body.code).toBe('TFT_ACCESS_DENIED');

    // An explanation for another week is the owner's alone and never in the feed.
    const friday = daysBefore(lastWeekday(5), 7);
    const explanation = await send('head', 'post', '/tft/explanations', {
      activityId: 'jumat-bersih',
      unitId: unit.id,
      date: friday,
      reason: 'Area direnovasi.',
    });
    expect(explanation.status).toBe(201);
    expect(explanation.body.status).toBe('PENDING_REVIEW');
    const again = await send('head', 'post', '/tft/explanations', {
      activityId: 'jumat-bersih',
      unitId: unit.id,
      date: friday,
      reason: 'Lagi.',
    });
    expect(again.status).toBe(409);
    await get('member', `/tft/feed/${explanation.body.id}`).expect(404);
    const blocked = await send('head', 'post', '/tft/explanations', {
      activityId: 'manager-lunch',
      unitId: unit.id,
      date: wednesday,
      reason: 'Sudah ada laporan.',
    });
    expect(blocked.status).toBe(409);
  });

  it('keeps one private server draft per form and sends its photos by id (BL-13)', async () => {
    const key = 'new:manager-lunch';
    const put = async (who: string, path: string, body: object) =>
      http()
        .put(`/api/v1${path}`)
        .set('Cookie', cookies[who]!)
        .set('X-CSRF-Token', await csrf(who))
        .send(body);
    const upload = async (who: string, draftKey: string) =>
      http()
        .post(`/api/v1/tft/drafts/${encodeURIComponent(draftKey)}/photos`)
        .set('Cookie', cookies[who]!)
        .set('X-CSRF-Token', await csrf(who))
        .attach('photo', photo, { filename: 'd.png', contentType: 'image/png' });

    expect((await put('head', '/tft/drafts/bukan-kunci', { payload: {} })).status).toBe(400);
    const saved = await put('head', `/tft/drafts/${key}`, { payload: { summary: 'Draf.' } });
    expect(saved.status).toBe(200);
    expect(saved.body.payload).toEqual({ summary: 'Draf.' });
    expect(
      (await put('head', `/tft/drafts/${key}`, { payload: { summary: 'x'.repeat(20_000) } }))
        .status,
    ).toBe(400);
    // Another account never sees it, not even on the same device.
    await get('section', `/tft/drafts/${key}`).expect(404);
    expect((await get('head', `/tft/drafts/${key}`).expect(200)).body.payload).toEqual({
      summary: 'Draf.',
    });

    const first = (await upload('head', key)).body as { id: string; url: string };
    await get('head', first.url.replace('/api/v1', '')).expect(200);
    await get('member', first.url.replace('/api/v1', '')).expect(404);
    await upload('head', key);
    await upload('head', key);
    expect((await upload('head', key)).status).toBe(400);
    const photos = (await get('head', `/tft/drafts/${key}`).expect(200)).body.photos as {
      id: string;
    }[];
    expect(photos).toHaveLength(3);

    const unit = (await get('head', '/tft/units?activity=manager-lunch').expect(200)).body[0];
    const data = {
      activityId: 'manager-lunch',
      unitId: unit.id,
      date: daysBefore(lastWeekday(3), 7),
      shift: null,
      location: { areaId: 'krw12', placeId: 'canteen-krw1-staff' },
      topics: [],
      summary: 'Dari draf.',
      showSummaryInFeed: false,
    };
    // Someone else, reporting for their own unit, cannot attach these photos.
    const picUnit = (await get('pic', '/tft/units?activity=manager-lunch').expect(200)).body[0];
    const theft = await report(
      'pic',
      { ...data, unitId: picUnit.id, draftPhotos: [photos[0]!.id] },
      0,
    );
    expect(theft.status).toBe(400);
    // Too many: 2 draft photos + 2 new files.
    expect(
      (await report('head', { ...data, draftPhotos: [photos[0]!.id, photos[1]!.id] }, 2)).status,
    ).toBe(400);
    const sent = await report('head', { ...data, draftPhotos: [photos[0]!.id] }, 0);
    expect(sent.status).toBe(201);
    const moved = await db.attachment.findUniqueOrThrow({ where: { id: photos[0]!.id } });
    expect(moved).toMatchObject({ tftRecordId: sent.body.id, tftDraftId: null });
    // A used draft photo cannot be attached twice.
    expect((await report('head', { ...data, draftPhotos: [photos[0]!.id] }, 0)).status).toBe(400);

    await send('head', 'delete', `/tft/drafts/${key}`).then((r) => expect(r.status).toBe(200));
    await get('head', `/tft/drafts/${key}`).expect(404);
    const leftover = await db.attachment.findUniqueOrThrow({ where: { id: photos[1]!.id } });
    expect(leftover).toMatchObject({ state: 'ORPHANED', tftDraftId: null });

    // Drafts expire 30 days after their last change.
    await put('head', '/tft/drafts/exception:casual-talk', { payload: { reason: 'Lama.' } });
    await db.tftDraft.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await get('head', '/tft/drafts/exception:casual-talk').expect(404);
    const { TftDraftService } = await import('../../src/tft/tft-drafts.service');
    expect(await app.get(TftDraftService).purgeExpired()).toBe(1);
    expect(await db.tftDraft.count()).toBe(0);
  });

  it('lets CARE Admin assess, correct and delete with reasons; Division Admin only reads', async () => {
    const waiting = (await get('admin', '/admin/tft/records?review=menunggu').expect(200)).body;
    expect(waiting).toHaveLength(1);
    const id = waiting[0].id as string;
    await get('member', '/admin/tft/records').expect(404);
    expect((await get('divadmin', '/admin/tft/records').expect(200)).body).toEqual([]);
    expect(
      (
        await send('divadmin', 'post', `/admin/tft/records/${id}/assessment`, {
          outcome: 'terlaksana',
          reason: 'Sudah dicek.',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await send('admin', 'post', `/admin/tft/records/${id}/assessment`, {
          outcome: 'terlaksana',
          reason: 'ok',
        })
      ).status,
    ).toBe(400);
    const assessed = await send('admin', 'post', `/admin/tft/records/${id}/assessment`, {
      outcome: 'pengecualian',
      reason: 'Renovasi terjadwal.',
    });
    expect(assessed.status).toBe(201);
    expect(assessed.body.status).toBe('pengecualian');

    const ownerNotices = (await get('head', '/tft/notifications').expect(200)).body;
    expect(
      ownerNotices.some((notice: { title: string }) => notice.title.includes('Pengecualian')),
    ).toBe(true);
    // CARE's own notification list and count leave TFT out.
    expect((await get('head', '/notifications').expect(200)).body.items).toEqual([]);
    expect((await get('head', '/notifications/unread-count').expect(200)).body.count).toBe(0);

    // BL-02: moving an assessed explanation to another date voids the assessment.
    const record = assessed.body;
    const moved = await send('admin', 'patch', `/admin/tft/explanations/${id}`, {
      unitId: record.unit.id,
      date: daysBefore(record.date, 7),
      reason: record.reason,
      adminReason: 'Tanggal dikoreksi.',
    });
    expect(moved.status).toBe(200);
    expect(moved.body.status).toBe('menunggu');
    expect(moved.body.history.at(-1)).toMatchObject({
      action: 'diubah',
      previous: 'Pengecualian',
      next: 'Menunggu Peninjauan',
    });

    expect(
      (await send('admin', 'post', `/admin/tft/records/${id}/delete`, { reason: '' })).status,
    ).toBe(400);
    const deleted = await send('admin', 'post', `/admin/tft/records/${id}/delete`, {
      reason: 'Data uji.',
    });
    expect(deleted.body.deleted.reason).toBe('Data uji.');
    expect(
      (await get('admin', '/admin/tft/records').expect(200)).body.some(
        (row: { id: string }) => row.id === id,
      ),
    ).toBe(false);
    expect(
      (await get('admin', '/admin/tft/records?includeDeleted=true').expect(200)).body.some(
        (row: { id: string }) => row.id === id,
      ),
    ).toBe(true);
  });

  it('computes completion from records and sends each reminder once', async () => {
    const month = lastWeekday(3).slice(0, 7);
    const monitoring = (
      await get('member', `/tft/monitoring?period=month&month=${month}`).expect(200)
    ).body;
    expect(
      monitoring.activities.find(
        (item: { activityId: string }) => item.activityId === 'manager-lunch',
      ).done,
    ).toBeGreaterThanOrEqual(1);
    const board = (await get('member', `/tft/leaderboard?period=month&month=${month}`).expect(200))
      .body;
    expect(board.level).toBe('Divisi');

    const reminders = app.get(TftNotifyService);
    const thursday = new Date(`${lastWeekday(4)}T08:00:00+07:00`);
    const first = await reminders.sendDueReminders(thursday);
    expect(first).toBeGreaterThan(0);
    expect(await reminders.sendDueReminders(thursday)).toBe(0);
    const early = new Date(`${lastWeekday(4)}T06:00:00+07:00`);
    expect(await reminders.sendDueReminders(early)).toBe(0);
  });

  it('locks the start date after launch and keeps records when closed (INT-04)', async () => {
    const monday = lastWeekday(1);
    const before = (await get('admin', '/admin/tft/records').expect(200)).body.length;
    expect(before).toBeGreaterThan(0);
    const locked = await launch('admin', { open: true, startDate: monday });
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe('TFT_START_LOCKED');
    expect(
      (
        await launch('admin', {
          open: true,
          startDate: monday,
          reason: 'pendek',
          confirmation: 'UBAH TANGGAL MULAI',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await launch('admin', {
          open: true,
          startDate: monday,
          reason: 'Mulai dihitung dari minggu ini.',
          confirmation: 'ubah',
        })
      ).status,
    ).toBe(409);
    const moved = status(
      await launch('admin', {
        open: true,
        startDate: monday,
        reason: 'Mulai dihitung dari minggu ini.',
        confirmation: 'UBAH TANGGAL MULAI',
      }),
      200,
    ).body;
    expect(moved.history[0]).toMatchObject({
      action: 'TFT_START_DATE_CHANGED',
      reason: 'Mulai dihitung dari minggu ini.',
      summary: { from: '2025-01-06', to: monday, afterLaunch: true },
    });

    const unit = (await get('head', '/tft/units?activity=manager-lunch').expect(200)).body[0];
    const early = await report('head', {
      activityId: 'manager-lunch',
      unitId: unit.id,
      date: daysBefore(monday, 5),
      shift: null,
      location: { areaId: 'krw12', placeId: 'canteen-krw1-staff' },
      topics: [],
      summary: 'Sebelum mulai.',
      showSummaryInFeed: true,
    });
    expect(early.status).toBe(400);
    expect(early.body.message).toMatch(/sebelum Time for Team dimulai/);

    status(await launch('admin', { open: false, startDate: monday }), 200);
    await get('head', '/tft/feed').expect(404);
    await get('divadmin', '/admin/tft/summary').expect(404);
    expect(
      await app.get(TftNotifyService).sendDueReminders(new Date(`${monday}T08:00:00+07:00`)),
    ).toBe(0);
    expect((await get('admin', '/admin/tft/records').expect(200)).body.length).toBe(before);
    // Closing does not unlock the start date: history keeps its treatment.
    const closedMove = await launch('admin', { open: false, startDate: daysBefore(monday, 7) });
    expect(closedMove.status).toBe(409);
    expect(closedMove.body.code).toBe('TFT_START_LOCKED');

    // Reopening restores reporting with the same records and start date.
    const reopened = status(await launch('admin', { open: true, startDate: monday }), 200).body;
    expect(reopened).toMatchObject({ open: true, startDate: monday, reportingActive: true });
    expect((await get('admin', '/admin/tft/records').expect(200)).body.length).toBe(before);
    expect(await notStarted('member')).toBeUndefined();
    const audit = await db.auditEvent.count({ where: { resourceType: 'TFT_LAUNCH' } });
    expect(audit).toBe(8);
  });
});
