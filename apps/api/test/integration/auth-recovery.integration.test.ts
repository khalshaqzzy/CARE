import type { INestApplication } from '@nestjs/common';
import { AccountKind, PrismaClient } from '@prisma/client';
import { hash, verify } from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/bootstrap';

const db = new PrismaClient();
let app: INestApplication;
const noReg = '00990001';
const dob = '1990-02-28';
const cookie = (result: { headers: Record<string, unknown> }) =>
  result.headers['set-cookie'] as string[];
async function csrf(cookies: string[]) {
  return (
    await request(app.getHttpServer()).get('/api/v1/auth/csrf').set('Cookie', cookies).expect(200)
  ).body.token as string;
}
async function start(identifier = noReg, birthDate: string | null = dob) {
  return request(app.getHttpServer())
    .post('/api/v1/auth/login/start')
    .send(birthDate === null ? { noReg: identifier } : { noReg: identifier, birthDate })
    .expect(201);
}
describe('Registration-first authentication and recovery', () => {
  beforeAll(async () => {
    app = await createApp();
    await app.init();
  });
  beforeEach(async () => {
    await db.requestThrottle.deleteMany();
    for (const [username, kind] of [
      [noReg, AccountKind.WORKFORCE],
      ['tm990001', AccountKind.WORKFORCE],
      ['recovery-union', AccountKind.UNION],
      ['recovery-admin', AccountKind.CARE_ADMIN],
    ] as const) {
      const employee =
        kind === AccountKind.WORKFORCE
          ? await db.employee.upsert({
              where: { noReg: username },
              create: {
                noReg: username,
                name: 'Synthetic Member',
                birthDate: new Date(`${dob}T00:00:00Z`),
              },
              update: { birthDate: new Date(`${dob}T00:00:00Z`) },
            })
          : null;
      const data = {
        displayName: 'Synthetic Account',
        passwordHash: await hash(username),
        accountKind: kind,
        passwordChangeRequired: true,
        firstLoginWindowUntil: null,
        status: 'ACTIVE' as const,
        employeeId: employee?.id ?? null,
      };
      await db.userAccount.upsert({
        where: { username },
        create: { username, ...data },
        update: data,
      });
    }
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });
  it('keeps default sessions restricted until a new password is set without the current one', async () => {
    const initial = await start();
    expect(initial.body.next).toBe('CHANGE_PASSWORD');
    expect(initial.headers['cache-control']).toBe('no-store');
    const cookies = cookie(initial);
    for (const path of [
      '/api/v1/voices',
      '/api/v1/notifications',
      '/api/v1/general-voice-categories',
    ])
      await request(app.getHttpServer()).get(path).set('Cookie', cookies).expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/auth/defer-password-change')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', await csrf(cookies))
      .expect(404);
    // A session previously unrestricted through "Lain kali" is restricted by the account flag.
    await db.session.update({
      where: { id: initial.body.session.sessionId },
      data: { passwordRestricted: false },
    });
    await request(app.getHttpServer()).get('/api/v1/voices').set('Cookie', cookies).expect(404);
    expect(
      (await request(app.getHttpServer()).get('/api/v1/auth/session').set('Cookie', cookies)).body
        .passwordChangeRequired,
    ).toBe(true);
    const next = await start();
    const nextCookies = cookie(next);
    expect(next.body.session.passwordChangeRequired).toBe(true);
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', await csrf(cookies))
      .send({ newPassword: 'changed-secret' })
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/v1/general-voice-categories')
      .set('Cookie', cookies)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Cookie', nextCookies)
      .expect(401);
    expect((await start()).body).toEqual({ next: 'PASSWORD_REQUIRED' });
    const account = await db.userAccount.findUniqueOrThrow({ where: { username: noReg } });
    expect(await verify(account.passwordHash, 'changed-secret')).toBe(true);
  });
  it('never opens a session from the No. Reg alone: the birth date on file is required (ADR-0088)', async () => {
    const sessionsBefore = await db.session.count({ where: { account: { username: noReg } } });
    const bare = await start(noReg, null);
    expect(bare.body).toEqual({ next: 'BIRTH_DATE_REQUIRED' });
    expect(bare.headers['set-cookie']).toBeUndefined();
    const wrong = await request(app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .send({ noReg, birthDate: '1990-03-01' })
      .expect(400);
    expect(wrong.body.code).toBe('FIRST_LOGIN_VERIFICATION_FAILED');
    expect(wrong.headers['set-cookie']).toBeUndefined();
    for (const birthDate of ['28-02-1990', '1990-02-30', '2999-01-01', 19900228])
      await request(app.getHttpServer())
        .post('/api/v1/auth/login/start')
        .send({ noReg, birthDate })
        .expect(400);
    // The default password is the public No. Reg, so password login refuses it too.
    const viaPassword = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: noReg, password: noReg })
      .expect(400);
    expect(viaPassword.body.code).toBe('FIRST_LOGIN_REQUIRED');
    expect(viaPassword.headers['set-cookie']).toBeUndefined();
    expect(await db.session.count({ where: { account: { username: noReg } } })).toBe(
      sessionsBefore,
    );
    const ok = await start();
    expect(ok.body.next).toBe('CHANGE_PASSWORD');
    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: 'USER_LOGIN', result: 'SUCCESS', resourceId: ok.body.session.account.id },
      orderBy: { occurredAt: 'desc' },
    });
    expect(audit.summary).toMatchObject({ method: 'DEFAULT_PASSWORD', verification: 'BIRTH_DATE' });
  });
  it('limits birth-date guesses to 5 per account per 15 minutes', async () => {
    for (let i = 0; i < 5; i += 1)
      await request(app.getHttpServer())
        .post('/api/v1/auth/login/start')
        .send({ noReg, birthDate: `1980-01-0${i + 1}` })
        .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .send({ noReg, birthDate: dob })
      .expect(429);
  });
  it('treats accounts without a birth date like any other failure; an Admin reset window allows the No. Reg alone once', async () => {
    const account = await db.userAccount.findUniqueOrThrow({ where: { username: noReg } });
    await db.employee.update({ where: { id: account.employeeId! }, data: { birthDate: null } });
    // No ADMIN_REQUIRED hint: the account looks like every other never-activated one (VAPT N3).
    expect((await start(noReg, null)).body).toEqual({ next: 'BIRTH_DATE_REQUIRED' });
    const missing = await request(app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .send({ noReg, birthDate: dob })
      .expect(400);
    expect(missing.body.code).toBe('FIRST_LOGIN_VERIFICATION_FAILED');
    await db.userAccount.update({
      where: { username: noReg },
      data: { firstLoginWindowUntil: new Date(Date.now() - 1_000) },
    });
    expect((await start(noReg, null)).body).toEqual({ next: 'BIRTH_DATE_REQUIRED' });
    await db.userAccount.update({
      where: { username: noReg },
      data: { firstLoginWindowUntil: new Date(Date.now() + 60_000) },
    });
    const opened = await start(noReg, null);
    expect(opened.body.next).toBe('CHANGE_PASSWORD');
    const after = await db.userAccount.findUniqueOrThrow({ where: { username: noReg } });
    expect(after.firstLoginWindowUntil).toBeNull();
    expect(after.version).toBe(account.version);
    expect((await start(noReg, null)).body).toEqual({ next: 'BIRTH_DATE_REQUIRED' });
    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: 'USER_LOGIN', result: 'SUCCESS', resourceId: account.id },
      orderBy: { occurredAt: 'desc' },
    });
    expect(audit.summary).toMatchObject({ verification: 'ADMIN_WINDOW' });
  });
  it('requires Union passwords, accepts TM casing and denies Admin and inactive identifiers', async () => {
    const union = await start('recovery-union');
    expect(union.body).toEqual({ next: 'PASSWORD_REQUIRED' });
    expect(union.headers['set-cookie']).toBeUndefined();
    const logged = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'recovery-union', password: 'recovery-union' })
      .expect(201);
    const cookies = cookie(logged);
    const token = await csrf(cookies);
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', token)
      .send({ newPassword: 'union-secret' })
      .expect(400);
    expect((await start(' TM990001 ')).body.next).toBe('CHANGE_PASSWORD');
    await db.userAccount.update({ where: { username: noReg }, data: { status: 'INACTIVE' } });
    // Admin, unknown and inactive identifiers answer exactly like a never-activated
    // account, then fail with the same generic error (VAPT N3).
    for (const identifier of ['recovery-admin', 'missing-account', noReg]) {
      expect((await start(identifier, null)).body).toEqual({ next: 'BIRTH_DATE_REQUIRED' });
      const failed = await request(app.getHttpServer())
        .post('/api/v1/auth/login/start')
        .send({ noReg: identifier, birthDate: dob })
        .expect(400);
      expect(failed.body.code).toBe('FIRST_LOGIN_VERIFICATION_FAILED');
      expect(failed.headers['set-cookie']).toBeUndefined();
    }
  });
  it('shares one birth-date budget between first login and reset, with a daily cap', async () => {
    const wrong = (path: string, i: number) =>
      request(app.getHttpServer())
        .post(`/api/v1/auth/${path}`)
        .send({ noReg, birthDate: `1980-01-0${i + 1}` })
        .expect(400);
    for (let i = 0; i < 3; i += 1) await wrong('password-reset', i);
    for (let i = 3; i < 5; i += 1) await wrong('login/start', i);
    await request(app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .send({ noReg, birthDate: dob })
      .expect(429);
    // A new 15-minute window gives 5 more guesses, but the day allows 10 in total.
    const expireWindow = () =>
      db.requestThrottle.updateMany({
        where: { bucket: 'birth-date-account' },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
    await expireWindow();
    for (let i = 0; i < 5; i += 1) await wrong('login/start', i);
    await expireWindow();
    await request(app.getHttpServer())
      .post('/api/v1/auth/login/start')
      .send({ noReg, birthDate: dob })
      .expect(429);
  });
  it('counts only failed birth dates: a correct first login gives its attempt back', async () => {
    for (let i = 0; i < 4; i += 1)
      await request(app.getHttpServer())
        .post('/api/v1/auth/login/start')
        .send({ noReg, birthDate: `1980-01-0${i + 1}` })
        .expect(400);
    expect((await start()).body.next).toBe('CHANGE_PASSWORD');
    expect((await start()).body.next).toBe('CHANGE_PASSWORD');
  });
  it('resets only matching DOB, revokes all sessions/push, and never returns DOB or a login cookie', async () => {
    const initial = await start();
    await db.pushSubscription.create({
      data: {
        accountId: initial.body.session.account.id,
        sessionId: initial.body.session.sessionId,
        installationId: crypto.randomUUID(),
        environment: 'test',
        endpointHash: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'),
        endpoint: 'https://example.invalid/push',
        p256dh: 'synthetic',
        auth: 'synthetic',
        active: true,
      },
    });
    const eligible = await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset/eligibility')
      .send({ noReg })
      .expect(201);
    expect(eligible.body).toEqual({ eligible: true });
    await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset')
      .send({ noReg, birthDate: '1990-02-27' })
      .expect(400);
    const reset = await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset')
      .send({ noReg, birthDate: dob })
      .expect(201);
    expect(reset.body).toEqual({ success: true });
    expect(reset.headers['set-cookie']).toBeUndefined();
    await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Cookie', cookie(initial))
      .expect(401);
    expect(
      await db.pushSubscription.count({
        where: { accountId: initial.body.session.account.id, active: true },
      }),
    ).toBe(0);
    expect((await start()).body.next).toBe('CHANGE_PASSWORD');
    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: 'SELF_SERVICE_PASSWORD_RESET', resourceId: initial.body.session.account.id },
    });
    expect(JSON.stringify(audit)).not.toContain(dob);
  });
  it('rejects direct TM/Union resets even with valid DOB and returns unavailable for missing DOB', async () => {
    for (const identifier of ['tm990001', 'recovery-union']) {
      expect(
        (
          await request(app.getHttpServer())
            .post('/api/v1/auth/password-reset/eligibility')
            .send({ noReg: identifier })
            .expect(201)
        ).body,
      ).toEqual({ eligible: false });
      const result = await request(app.getHttpServer())
        .post('/api/v1/auth/password-reset')
        .send({ noReg: identifier, birthDate: dob })
        .expect(400);
      expect(result.body.code).toBe('PASSWORD_RESET_UNAVAILABLE');
    }
    await db.employee.update({ where: { noReg }, data: { birthDate: null } });
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/auth/password-reset/eligibility')
          .send({ noReg })
          .expect(201)
      ).body.eligible,
    ).toBe(false);
  });
  it('limits failed reset guesses and rejects cross-origin mutations', async () => {
    for (let i = 0; i < 5; i++)
      await request(app.getHttpServer())
        .post('/api/v1/auth/password-reset')
        .send({ noReg, birthDate: '1990-02-27' })
        .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/auth/password-reset')
      .send({ noReg, birthDate: dob })
      .expect(429);
    for (const path of ['login/start', 'password-reset/eligibility', 'password-reset'])
      await request(app.getHttpServer())
        .post(`/api/v1/auth/${path}`)
        .set('Origin', 'https://evil.invalid')
        .send({ noReg, birthDate: dob })
        .expect(400);
  });
  it('serializes credential changes: a concurrent request cannot reuse a revoked default session', async () => {
    const first = await start();
    const second = await start();
    const a = cookie(first);
    const b = cookie(second);
    const ta = await csrf(a);
    const tb = await csrf(b);
    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Cookie', a)
        .set('X-CSRF-Token', ta)
        .send({ newPassword: 'secret-one' }),
      request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Cookie', b)
        .set('X-CSRF-Token', tb)
        .send({ newPassword: 'secret-two' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 401]);
    expect((await start()).body.next).toBe('PASSWORD_REQUIRED');
  });
  it('a reset racing with personal-password login leaves no authenticated personal session', async () => {
    await db.userAccount.update({
      where: { username: noReg },
      data: { passwordHash: await hash('personal-secret'), passwordChangeRequired: false },
    });
    const [reset, login] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/password-reset')
        .send({ noReg, birthDate: dob }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username: noReg, password: 'personal-secret' }),
    ]);
    expect(reset.status).toBe(201);
    expect([201, 401]).toContain(login.status);
    if (login.status === 201)
      await request(app.getHttpServer())
        .get('/api/v1/auth/session')
        .set('Cookie', cookie(login))
        .expect(401);
    expect((await start()).body.next).toBe('CHANGE_PASSWORD');
  });
  it('a reset racing with password change cannot be undone by a stale session', async () => {
    const initial = await start();
    const cookies = cookie(initial);
    const token = await csrf(cookies);
    const [reset, change] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/password-reset')
        .send({ noReg, birthDate: dob }),
      request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Cookie', cookies)
        .set('X-CSRF-Token', token)
        .send({ newPassword: 'new-personal-secret' }),
    ]);
    expect(reset.status).toBe(201);
    expect([201, 401]).toContain(change.status);
    const account = await db.userAccount.findUniqueOrThrow({ where: { username: noReg } });
    expect(account.passwordChangeRequired).toBe(true);
    expect(await verify(account.passwordHash, noReg)).toBe(true);
    await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Cookie', cookies)
      .expect(401);
  });
});
