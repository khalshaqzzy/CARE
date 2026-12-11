import type { INestApplication } from '@nestjs/common';
import { AccountKind, PrismaClient } from '@prisma/client';
import { hash } from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/bootstrap';

// Lets each request carry its own client IP through X-Forwarded-For.
process.env.TRUST_PROXY_HOPS = '1';

const db = new PrismaClient();
let app: INestApplication;
const username = '00990101';
const strong = 'kopipagiline3';

const login = (password: string, ip: string) =>
  request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ username, password });

async function csrf(cookies: string[]) {
  return (
    await request(app.getHttpServer()).get('/api/v1/auth/csrf').set('Cookie', cookies).expect(200)
  ).body.token as string;
}

describe('Login hardening (ADR-0089)', () => {
  beforeAll(async () => {
    app = await createApp();
    await app.init();
  });
  beforeEach(async () => {
    await db.requestThrottle.deleteMany();
    const employee = await db.employee.upsert({
      where: { noReg: username },
      create: {
        noReg: username,
        name: 'Sinta Lestari',
        birthDate: new Date('1991-07-14T00:00:00Z'),
      },
      update: { name: 'Sinta Lestari', birthDate: new Date('1991-07-14T00:00:00Z') },
    });
    const data = {
      displayName: 'Sinta Lestari',
      passwordHash: await hash(strong),
      accountKind: AccountKind.WORKFORCE,
      passwordChangeRequired: false,
      weakPasswordAt: null,
      status: 'ACTIVE' as const,
      employeeId: employee.id,
    };
    await db.userAccount.upsert({
      where: { username },
      create: { username, ...data },
      update: data,
    });
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it('locks failed passwords per (account, IP): another IP still signs in', async () => {
    for (let i = 0; i < 10; i += 1) await login('wrong-password', '203.0.113.10').expect(401);
    await login(strong, '203.0.113.10').expect(429);
    const other = await login(strong, '203.0.113.20').expect(201);
    expect(other.body.passwordUpdateSuggested).toBe(false);
  });

  it('gives successful attempts back so a user is not locked by their own sign-ins', async () => {
    for (let i = 0; i < 9; i += 1) await login('wrong-password', '203.0.113.30').expect(401);
    for (let i = 0; i < 3; i += 1) await login(strong, '203.0.113.30').expect(201);
  });

  it('answers unknown accounts like wrong passwords', async () => {
    const unknown = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '203.0.113.40')
      .send({ username: 'no-such-account', password: strong })
      .expect(401);
    const wrong = await login('wrong-password', '203.0.113.40').expect(401);
    expect(unknown.body.code).toBe(wrong.body.code);
  });

  it('refuses new passwords that break the policy and flags weak sign-in passwords', async () => {
    await db.userAccount.update({
      where: { username },
      data: { passwordHash: await hash('sinta123') },
    });
    const signedIn = await login('sinta123', '203.0.113.50').expect(201);
    expect(signedIn.body.passwordUpdateSuggested).toBe(true);
    const cookies = signedIn.headers['set-cookie'] as unknown as string[];
    const token = await csrf(cookies);
    const change = (newPassword: string) =>
      request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Cookie', cookies)
        .set('X-CSRF-Token', token)
        .send({ currentPassword: 'sinta123', newPassword });
    for (const [newPassword, code] of [
      ['short7x', 'PASSWORD_TOO_SHORT'],
      ['kopi pagi line3', 'PASSWORD_HAS_WHITESPACE'],
      ['Password123!', 'PASSWORD_TOO_COMMON'],
      [`reg${username}`, 'PASSWORD_HAS_PERSONAL_DATA'],
      ['lahir14071991', 'PASSWORD_HAS_PERSONAL_DATA'],
      ['lestari#2026', 'PASSWORD_HAS_PERSONAL_DATA'],
    ] as const)
      expect((await change(newPassword).expect(400)).body.code, newPassword).toBe(code);
    await change('Mawar-Biru-77').expect(201);
    const session = await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Cookie', cookies)
      .expect(200);
    expect(session.body.passwordUpdateSuggested).toBe(false);
    const account = await db.userAccount.findUniqueOrThrow({ where: { username } });
    expect(account.weakPasswordAt).toBeNull();
  });
});
