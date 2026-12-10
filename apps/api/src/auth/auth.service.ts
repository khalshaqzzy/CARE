import { Inject, Injectable } from '@nestjs/common';
import { AccountKind, AccountStatus, Prisma, UserAccount } from '@prisma/client';
import { hash, verify } from 'argon2';
import type { Response } from 'express';
import { z } from 'zod';
import { hmac256, randomToken } from '../common/crypto';
import { badRequest, unauthorized } from '../common/errors';
import { parseBirthDate } from '../common/birth-date';
import { loadConfig } from '../config';
import { PrismaService } from '../prisma.service';
import type { AuthActor } from './auth.types';
import { PolicyService } from './policy.service';
import { initialSessionExpiry, setSessionCookie } from './session-policy';
import { passwordPolicyMessages, passwordPolicyViolation } from './password-policy';
import { type ThrottleRule, ThrottleService } from './throttle.service';

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});
// Length and content rules live in password-policy.ts so they can name the owner.
const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z.string().min(1).max(256),
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Password guesses: per IP, per (account, IP) and a looser cap per account (ADR-0089). */
function passwordRules(username: string, ip: string): ThrottleRule[] {
  return [
    { bucket: 'login-ip', identifier: ip, limit: 50, windowMs: 15 * MINUTE },
    {
      bucket: 'login-account-ip',
      identifier: `${username}:${ip}`,
      limit: 10,
      windowMs: 15 * MINUTE,
    },
    { bucket: 'login-account', identifier: username, limit: 50, windowMs: HOUR },
  ];
}

/** Birth-date guesses share one budget across first login and reset (ADR-0089, VAPT N1). */
function birthDateRules(username: string): ThrottleRule[] {
  return [
    { bucket: 'birth-date-account', identifier: username, limit: 5, windowMs: 15 * MINUTE },
    { bucket: 'birth-date-account-day', identifier: username, limit: 10, windowMs: DAY },
  ];
}

// Unknown accounts still pay for one argon2 verify, so response time does not
// reveal whether an account exists (VAPT F3).
let dummyHash: Promise<string> | undefined;
const dummyPasswordHash = () =>
  (dummyHash ??= hash(randomToken(), {
    type: 2,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  }));

const identifierSchema = z.object({ noReg: z.string().trim().min(1).max(64) });

// Admin-app accounts sign in with a password only and have no self-service reset.
const adminKinds = new Set<AccountKind>([AccountKind.CARE_ADMIN, AccountKind.DIVISION_ADMIN]);

type LoginAttempt = {
  method: 'PASSWORD' | 'DEFAULT_PASSWORD';
  verification?: 'BIRTH_DATE' | 'ADMIN_WINDOW';
  ip: string;
  userAgent?: string | undefined;
  correlationId: string;
};

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ThrottleService) private readonly throttle: ThrottleService,
    @Inject(PolicyService) private readonly policy: PolicyService,
  ) {}
  async login(
    input: unknown,
    response: Response,
    ip: string,
    userAgent?: string,
    correlationId = 'unknown',
  ) {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) throw badRequest('VALIDATION_ERROR', 'Invalid credentials');
    const username = parsed.data.username.toLocaleLowerCase('en-US');
    const rules = passwordRules(username, ip);
    await this.throttle.consumeAll(rules);
    const login = { method: 'PASSWORD' as const, ip, userAgent, correlationId };
    const result = await this.prisma.$transaction(async (tx) => {
      const account = await this.lockAccount(tx, username);
      const valid = await verify(
        account?.passwordHash ?? (await dummyPasswordHash()),
        parsed.data.password,
      );
      if (!account || account.status === AccountStatus.INACTIVE || !valid)
        return { failedAccountId: account?.id ?? null };
      // A never-activated employee's default password is the public No. Reg:
      // they must go through login/start and prove their birth date (ADR-0088).
      if (await this.firstLoginPending(account)) return { firstLoginAccountId: account.id };
      // Flag a sign-in password that the new policy would refuse; the PWA then
      // suggests a change. The plaintext is checked here only (ADR-0089 §7).
      const weak = passwordPolicyViolation(parsed.data.password, this.passwordOwner(account));
      if (!!weak !== !!account.weakPasswordAt) {
        account.weakPasswordAt = weak ? new Date() : null;
        await tx.$executeRaw`UPDATE "UserAccount" SET "weakPasswordAt" = ${account.weakPasswordAt} WHERE "id" = ${account.id}::uuid`;
      }
      const created = await this.createSession(tx, account, ip, userAgent);
      await this.recordLogin(tx, created, login);
      return created;
    });
    if (!('failedAccountId' in result) && !('firstLoginAccountId' in result))
      await this.throttle.refund(rules);
    if ('failedAccountId' in result) {
      await this.auditLoginFailure(result.failedAccountId ?? null, login);
      throw unauthorized();
    }
    if ('firstLoginAccountId' in result) {
      await this.auditLoginFailure(result.firstLoginAccountId ?? null, login);
      throw badRequest(
        'FIRST_LOGIN_REQUIRED',
        'Masuk pertama kali memakai No. Reg dan tanggal lahir.',
      );
    }
    return this.completeLogin(result, response);
  }

  private async lockAccount(tx: Prisma.TransactionClient, username: string) {
    await tx.$queryRaw`SELECT "id" FROM "UserAccount" WHERE "username" = ${username} FOR UPDATE`;
    return tx.userAccount.findUnique({ where: { username }, include: { employee: true } });
  }

  private identifier(input: unknown) {
    const parsed = identifierSchema.safeParse(input);
    if (!parsed.success) throw badRequest('VALIDATION_ERROR', 'Registration number is required');
    return parsed.data.noReg.toLocaleLowerCase('en-US');
  }

  async startLogin(
    input: unknown,
    response: Response,
    ip: string,
    userAgent?: string,
    correlationId = 'unknown',
  ) {
    const username = this.identifier(input);
    const rawBirthDate = (input as { birthDate?: unknown }).birthDate;
    const birthDate = rawBirthDate === undefined ? undefined : parseBirthDate(rawBirthDate);
    if (birthDate === null) throw badRequest('VALIDATION_ERROR', 'Pilih tanggal lahir yang valid.');
    // A generous per-IP cap on identifier probes; birth-date guesses also count
    // against the shared per-account budget and the per-IP failure budget.
    await this.throttle.consume('login-start-ip', ip, 300, 15 * MINUTE);
    const rules: ThrottleRule[] = birthDate
      ? [
          ...birthDateRules(username),
          { bucket: 'login-ip', identifier: ip, limit: 50, windowMs: 15 * MINUTE },
        ]
      : [];
    await this.throttle.consumeAll(rules);
    const login: LoginAttempt = { method: 'DEFAULT_PASSWORD', ip, userAgent, correlationId };
    const result = await this.prisma.$transaction(async (tx) => {
      const account = await this.lockAccount(tx, username);
      // Unknown, inactive and Admin identifiers, and accounts without a birth
      // date on file, all look like a never-activated account: they are asked
      // for a birth date and then fail with the same error (VAPT N3).
      const usable =
        account && account.status !== AccountStatus.INACTIVE && !adminKinds.has(account.accountKind)
          ? account
          : null;
      if (usable && !(await this.firstLoginPending(usable)))
        return { next: 'PASSWORD_REQUIRED' as const };
      if (usable?.firstLoginWindowUntil && usable.firstLoginWindowUntil > new Date()) {
        login.verification = 'ADMIN_WINDOW';
      } else {
        if (!birthDate) return { next: 'BIRTH_DATE_REQUIRED' as const };
        const onFile = usable?.employee?.birthDate?.toISOString().slice(0, 10);
        if (!usable || !onFile || birthDate !== onFile)
          return { failedAccountId: account?.id ?? null };
        login.verification = 'BIRTH_DATE';
      }
      // The Admin window is single-use. Raw SQL keeps the account version unchanged.
      if (usable.firstLoginWindowUntil)
        await tx.$executeRaw`UPDATE "UserAccount" SET "firstLoginWindowUntil" = NULL WHERE "id" = ${usable.id}::uuid`;
      const created = await this.createSession(tx, usable, ip, userAgent);
      await this.recordLogin(tx, created, login);
      return created;
    });
    if ('failedAccountId' in result) {
      await this.auditLoginFailure(result.failedAccountId ?? null, login);
      throw badRequest(
        'FIRST_LOGIN_VERIFICATION_FAILED',
        'Data tidak sesuai. Butuh bantuan? Hubungi Admin.',
      );
    }
    await this.throttle.refund(rules);
    if ('next' in result) return { next: result.next };
    return {
      next: 'CHANGE_PASSWORD' as const,
      session: await this.completeLogin(result, response),
    };
  }

  /** A workforce account that still carries its imported or Admin-reset default password. */
  private async firstLoginPending(account: UserAccount & { employee?: { noReg: string } | null }) {
    return (
      account.accountKind === AccountKind.WORKFORCE &&
      account.status === AccountStatus.ACTIVE &&
      account.passwordChangeRequired &&
      (await this.hasDefaultPassword(account))
    );
  }

  private async hasDefaultPassword(account: UserAccount & { employee?: { noReg: string } | null }) {
    // Older Admin resets used the source's original casing for alphanumeric No. Reg.
    return (
      (await verify(account.passwordHash, account.username)) ||
      (!!account.employee &&
        account.employee.noReg !== account.username &&
        (await verify(account.passwordHash, account.employee.noReg)))
    );
  }

  private async createSession(
    tx: Prisma.TransactionClient,
    account: UserAccount,
    ip: string,
    userAgent?: string,
  ) {
    const config = loadConfig();
    const token = randomToken();
    const csrfSecret = randomToken();
    const now = Date.now();
    const session = await tx.session.create({
      data: {
        accountId: account.id,
        tokenHash: hmac256(config.SESSION_HASH_SECRET, token),
        csrfSecret: hmac256(config.SESSION_CSRF_SECRET, csrfSecret),
        ipHash: hmac256(config.AUTH_THROTTLE_SECRET, ip),
        userAgent: userAgent?.slice(0, 300),
        passwordRestricted: account.passwordChangeRequired,
        ...initialSessionExpiry(now),
      },
    });
    return { account, session, token };
  }

  // Raw SQL so a login does not bump the account's optimistic version or updatedAt.
  private async recordLogin(
    tx: Prisma.TransactionClient,
    { account, session }: Awaited<ReturnType<AuthService['createSession']>>,
    login: LoginAttempt,
  ) {
    await tx.$executeRaw`UPDATE "UserAccount" SET "lastLoginAt" = ${session.createdAt}, "firstLoginAt" = COALESCE("firstLoginAt", ${session.createdAt}) WHERE "id" = ${account.id}::uuid`;
    const config = loadConfig();
    await tx.auditEvent.create({
      data: {
        actorId: account.id,
        actorAccountKind: account.accountKind,
        action: 'USER_LOGIN',
        result: 'SUCCESS',
        resourceType: 'USER_ACCOUNT',
        resourceId: account.id,
        summary: {
          method: login.method,
          firstLogin: !account.firstLoginAt,
          ...(login.verification ? { verification: login.verification } : {}),
        },
        correlationId: login.correlationId,
        ipHash: hmac256(config.AUTH_THROTTLE_SECRET, login.ip),
        userAgent: login.userAgent?.slice(0, 300),
        sessionRef: hmac256(config.SESSION_HASH_SECRET, session.id),
        releaseSha: config.RELEASE_SHA,
      },
    });
  }

  // The submitted identifier is never stored: an unknown account leaves resourceId empty.
  private async auditLoginFailure(accountId: string | null, login: LoginAttempt) {
    const config = loadConfig();
    await this.prisma.auditEvent.create({
      data: {
        action: 'USER_LOGIN',
        result: 'FAILED',
        resourceType: 'USER_ACCOUNT',
        resourceId: accountId,
        summary: { method: login.method },
        correlationId: login.correlationId,
        ipHash: hmac256(config.AUTH_THROTTLE_SECRET, login.ip),
        userAgent: login.userAgent?.slice(0, 300),
        releaseSha: config.RELEASE_SHA,
      },
    });
  }

  private async completeLogin(
    result: Awaited<ReturnType<AuthService['createSession']>>,
    response: Response,
  ) {
    const { account, session, token } = result;
    setSessionCookie(response, token, session.absoluteExpiresAt);
    const principal = await this.policy.resolvePrincipal(account, session);
    return this.sessionShape(account, principal);
  }

  private resetEligible(
    account: UserAccount & { employee: { noReg: string; birthDate: Date | null } | null },
  ) {
    return (
      account.accountKind === AccountKind.WORKFORCE &&
      account.status === AccountStatus.ACTIVE &&
      !!account.employee?.birthDate &&
      !/^tm/i.test(account.employee.noReg)
    );
  }

  async resetEligibility(input: unknown, ip: string) {
    const username = this.identifier(input);
    await Promise.all([
      this.throttle.consume('reset-eligibility-ip', ip, 50, 15 * 60_000),
      this.throttle.consume('reset-eligibility-account', username, 10, 15 * 60_000),
    ]);
    const account = await this.prisma.userAccount.findUnique({
      where: { username },
      include: { employee: true },
    });
    if (!account || account.status !== AccountStatus.ACTIVE || adminKinds.has(account.accountKind))
      throw badRequest('RESET_IDENTIFIER_INVALID', 'Periksa No. Reg atau username Anda.');
    return { eligible: this.resetEligible(account) };
  }

  async resetPassword(input: unknown, ip: string, correlationId: string) {
    const username = this.identifier(input);
    const rules: ThrottleRule[] = [
      { bucket: 'password-reset-ip', identifier: ip, limit: 30, windowMs: 15 * MINUTE },
      ...birthDateRules(username),
    ];
    await this.throttle.consumeAll(rules);
    const birthDate = parseBirthDate((input as { birthDate?: unknown }).birthDate);
    if (!birthDate) throw badRequest('VALIDATION_ERROR', 'Pilih tanggal lahir yang valid.');
    await this.prisma.$transaction(async (tx) => {
      const account = await this.lockAccount(tx, username);
      if (
        !account ||
        account.status !== AccountStatus.ACTIVE ||
        adminKinds.has(account.accountKind)
      )
        throw badRequest('RESET_VERIFICATION_FAILED', 'No. Reg atau tanggal lahir tidak sesuai.');
      if (!this.resetEligible(account))
        throw badRequest(
          'PASSWORD_RESET_UNAVAILABLE',
          'Reset Password belum tersedia untuk akun Anda.',
        );
      if (account.employee!.birthDate!.toISOString().slice(0, 10) !== birthDate)
        throw badRequest('RESET_VERIFICATION_FAILED', 'No. Reg atau tanggal lahir tidak sesuai.');
      const passwordHash = await hash(account.username, {
        type: 2,
        memoryCost: 19_456,
        timeCost: 2,
        parallelism: 1,
      });
      await tx.userAccount.update({
        where: { id: account.id },
        data: { passwordHash, passwordChangeRequired: true },
      });
      await tx.session.updateMany({
        where: { accountId: account.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.pushSubscription.updateMany({
        where: { accountId: account.id, active: true },
        data: { active: false },
      });
      await tx.auditEvent.create({
        data: {
          action: 'SELF_SERVICE_PASSWORD_RESET',
          result: 'SUCCESS',
          resourceType: 'USER_ACCOUNT',
          resourceId: account.id,
          correlationId,
          releaseSha: loadConfig().RELEASE_SHA,
          summary: { verification: 'BIRTH_DATE' },
        },
      });
    });
    await this.throttle.refund(rules);
    return { success: true };
  }
  async logout(actor: AuthActor, response: Response) {
    await this.prisma.$transaction([
      this.prisma.session.update({
        where: { id: actor.sessionId },
        data: { revokedAt: new Date() },
      }),
      this.prisma.pushSubscription.updateMany({
        where: { sessionId: actor.sessionId },
        data: { active: false },
      }),
    ]);
    response.clearCookie(loadConfig().SESSION_COOKIE_NAME, { path: '/' });
    return { success: true };
  }
  async session(actor: AuthActor) {
    const account = await this.prisma.userAccount.findUniqueOrThrow({
      where: { id: actor.accountId },
      include: { employee: true },
    });
    const principal = await this.policy.resolvePrincipal(account, {
      id: actor.sessionId,
      passwordRestricted: actor.passwordRestricted,
    });
    return {
      ...this.sessionShape(account, principal),
      employee: account.employee
        ? {
            noReg: account.employee.noReg,
            name: account.employee.name,
            directorate: principal.directorate,
            division: principal.division,
            department: principal.department,
            section: principal.section,
            structuralPosition: principal.structuralPosition,
          }
        : null,
    };
  }
  async csrf(actor: AuthActor) {
    const session = await this.prisma.session.findUniqueOrThrow({ where: { id: actor.sessionId } });
    return {
      token: hmac256(loadConfig().SESSION_CSRF_SECRET, `${session.csrfSecret}:${actor.sessionId}`),
    };
  }
  async changePassword(actor: AuthActor, input: unknown) {
    const parsed = passwordSchema.safeParse(input);
    if (!parsed.success) throw badRequest('VALIDATION_ERROR', 'Password validation failed');
    await this.prisma.$transaction(async (tx) => {
      const account = await this.lockAccount(tx, actor.username);
      const session = await tx.session.findUnique({ where: { id: actor.sessionId } });
      if (
        !account ||
        !session ||
        session.revokedAt ||
        account.status === AccountStatus.INACTIVE ||
        session.expiresAt <= new Date() ||
        session.absoluteExpiresAt <= new Date()
      )
        throw unauthorized();
      const canOmitCurrent =
        account.accountKind === AccountKind.WORKFORCE &&
        account.passwordChangeRequired &&
        (await this.hasDefaultPassword(account));
      if (
        parsed.data.currentPassword === undefined
          ? !canOmitCurrent
          : !(await verify(account.passwordHash, parsed.data.currentPassword))
      )
        throw badRequest('CURRENT_PASSWORD_INVALID', 'Current password is incorrect');
      const violation = passwordPolicyViolation(
        parsed.data.newPassword,
        this.passwordOwner(account),
      );
      if (violation) throw badRequest(violation, passwordPolicyMessages[violation]);
      if (
        parsed.data.newPassword.toLocaleLowerCase('en-US') === account.username ||
        (await verify(account.passwordHash, parsed.data.newPassword))
      )
        throw badRequest(
          'PASSWORD_REUSE',
          'New password must differ from username and current password',
        );
      const passwordHash = await hash(parsed.data.newPassword, {
        type: 2,
        memoryCost: 19_456,
        timeCost: 2,
        parallelism: 1,
      });
      await tx.userAccount.update({
        where: { id: account.id },
        data: { passwordHash, passwordChangeRequired: false, weakPasswordAt: null },
      });
      await tx.session.updateMany({
        where: { accountId: account.id, id: { not: actor.sessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.pushSubscription.updateMany({
        where: { accountId: account.id, sessionId: { not: actor.sessionId }, active: true },
        data: { active: false },
      });
      await tx.session.update({
        where: { id: actor.sessionId },
        data: { passwordRestricted: false },
      });
    });
    return { success: true };
  }

  private passwordOwner(
    account: UserAccount & {
      employee?: { noReg: string; name: string; birthDate: Date | null } | null;
    },
  ) {
    return {
      accountKind: account.accountKind,
      username: account.username,
      noReg: account.employee?.noReg ?? null,
      employeeName: account.employee?.name ?? null,
      birthDate: account.employee?.birthDate ?? null,
    };
  }

  private sessionShape(
    account: {
      id: string;
      username: string;
      displayName: string;
      accountKind: AccountKind;
      status: AccountStatus;
      weakPasswordAt?: Date | null;
    },
    principal: AuthActor,
  ) {
    return {
      account: {
        id: account.id,
        username: account.username,
        displayName: account.displayName,
        accountKind: account.accountKind,
        status: account.status,
      },
      workforceProfile:
        account.accountKind === AccountKind.WORKFORCE
          ? {
              structuralPosition: principal.structuralPosition,
              organizationSnapshotId: principal.organizationSnapshotId,
              organizationUnitId: principal.organizationUnitId,
            }
          : null,
      unionProfile: principal.unionSlot ? { slot: principal.unionSlot } : null,
      capabilities: principal.capabilities,
      scopes: {
        overview: this.overviewScopes(principal),
        detail: this.detailScopes(principal),
        action: this.actionScopes(principal),
      },
      sessionId: principal.sessionId,
      passwordChangeRequired: principal.passwordRestricted,
      // The last password sign-in used a password the policy now refuses (ADR-0089 §7).
      passwordUpdateSuggested: !!account.weakPasswordAt,
    };
  }

  private overviewScopes(actor: AuthActor) {
    if (
      actor.capabilities.some((value) =>
        ['DIRECTOR', 'DIVISION_LEADERSHIP', 'UNION_HEAD', 'UNION_OFFICER'].includes(value),
      )
    )
      return ['GENERAL_GLOBAL'];
    if (actor.capabilities.includes('CARE_ADMIN')) return ['ADMIN_OPERATIONAL'];
    if (actor.capabilities.some((value) => ['MANAGER', 'DIVISION_ADMIN'].includes(value)))
      return ['GENERAL_OWN_DIVISION'];
    return ['OWN'];
  }

  private detailScopes(actor: AuthActor) {
    if (actor.capabilities.some((value) => ['CARE_ADMIN', 'DIRECTOR'].includes(value)))
      return ['GENERAL_ALL', 'PRIVATE_ALL_READ_ONLY'];
    if (actor.capabilities.some((value) => ['UNION_HEAD', 'UNION_OFFICER'].includes(value)))
      return ['GENERAL_ALL'];
    if (
      actor.capabilities.some((value) => ['DIVISION_LEADERSHIP', 'DIVISION_ADMIN'].includes(value))
    )
      return ['GENERAL_OWN_DIVISION'];
    if (actor.capabilities.includes('MANAGER'))
      return ['GENERAL_OWN_DEPARTMENT', 'EXPLICIT_WORK_ITEMS'];
    if (actor.capabilities.some((value) => ['SECTION_HEAD', 'GROUP_LEADER'].includes(value)))
      return ['ASSIGNED', 'OWN'];
    return ['OWN'];
  }

  private actionScopes(actor: AuthActor) {
    const result = ['REPORTER_OWN'];
    if (actor.capabilities.includes('MANAGER')) result.push('ROUTE_OWNED_GENERAL');
    if (actor.capabilities.some((value) => ['SECTION_HEAD', 'GROUP_LEADER'].includes(value)))
      result.push('ASSIGNED_GENERAL');
    if (actor.capabilities.includes('UNION_HEAD')) result.push('PRIVATE_ALL');
    if (actor.capabilities.includes('UNION_OFFICER')) result.push('PRIVATE_ASSIGNED');
    return result;
  }
}
