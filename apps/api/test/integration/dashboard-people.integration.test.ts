import { PrismaClient, type OrganizationUnit, type Prisma } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PolicyService, type Principal } from '../../src/auth/policy.service';
import { DashboardPeople } from '../../src/voices/dashboard-people';
import { OrganizationDashboard } from '../../src/voices/dashboard';
import { VoicesService } from '../../src/voices/voices.service';

const db = new PrismaClient();
const policy = new PolicyService(db as never);
const people = new DashboardPeople(db as never);
const dashboard = new OrganizationDashboard(db as never);
const voices = new VoicesService(db as never, {} as never, {} as never, policy);
const hour = 3_600_000;
let unit: OrganizationUnit;
let remote: OrganizationUnit;
let manager: Principal,
  director: Principal,
  divisionHead: Principal,
  sectionHead: Principal,
  otherSectionHead: Principal,
  groupLeader: Principal,
  otherGroupLeader: Principal,
  member: Principal,
  idle: Principal,
  pending: Principal;
let seq = 0;

async function voice(overrides: Partial<Prisma.VoiceUncheckedCreateInput> = {}) {
  seq++;
  return db.voice.create({
    data: {
      displayId: `CARE-PEOPLE-${String(seq).padStart(6, '0')}`,
      reporterId: member.accountId,
      visibility: 'GENERAL',
      area: 'KARAWANG_1',
      reporterNoRegSnapshot: 'PPL-R',
      reporterNameSnapshot: 'Rina Member',
      reporterOrganizationUnitId: unit.id,
      reporterDirectorateSnapshot: unit.directorate,
      reporterDivisionSnapshot: unit.division,
      reporterDepartmentSnapshot: unit.department,
      reporterSectionSnapshot: 'Assembly',
      handlingOrganizationUnitId: unit.id,
      handlingDirectorateSnapshot: unit.directorate,
      handlingDivisionSnapshot: unit.division,
      handlingDepartmentSnapshot: unit.department,
      handlingSectionSnapshot: 'Assembly',
      handlingOrganizationSource: 'ROUTE',
      routeOwnerId: manager.accountId,
      severity: 'MEDIUM',
      handlerType: 'MANAGER',
      title: 'Lampu jalur forklift redup',
      detail: 'Detail',
      locationDetail: 'Line 1',
      anonymousAlias: `Pelapor-${seq}`,
      status: 'OPEN',
      submittedAt: new Date('2026-08-10T01:00:00Z'),
      ...overrides,
    },
  });
}
async function event(
  voiceId: string,
  type: Prisma.VoiceEventUncheckedCreateInput['type'],
  actorId: string,
  occurredAt: Date,
  payload: Prisma.InputJsonValue = {},
) {
  await db.voiceEvent.create({
    data: {
      voiceId,
      type,
      actorId,
      actorAccountKind: 'WORKFORCE',
      actorCapabilities: [],
      payload,
      occurredAt,
    },
  });
}

describe('Dashboard people: handling performance and member participation', () => {
  beforeAll(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE TABLE "UserAccount", "Employee", "OrganizationSnapshot", "OrganizationUnit", "OrganizationMembership", "UnionAccountTerm" CASCADE',
    );
    const snapshot = await db.organizationSnapshot.create({
      data: { checksum: 'p'.repeat(64), rowCount: 12, status: 'ACTIVE' },
    });
    unit = await db.organizationUnit.create({
      data: { directorate: 'Production', division: 'Division A', department: 'GA & SHE' },
    });
    // Lines and Group Leaders belong to production shops.
    await db.shopLocation.create({ data: { organizationUnitId: unit.id, areas: [], aliases: [] } });
    remote = await db.organizationUnit.create({
      data: { directorate: 'Production', division: 'Division B', department: 'Logistics' },
    });
    let row = 0;
    const person = async (
      name: string,
      position: string,
      section: string,
      options: {
        line?: string;
        activated?: boolean;
        target?: OrganizationUnit;
        account?: boolean;
      } = {},
    ) => {
      const employee = await db.employee.create({ data: { noReg: `PPL-${++row}`, name } });
      await db.organizationMembership.create({
        data: {
          snapshotId: snapshot.id,
          employeeId: employee.id,
          organizationUnitId: (options.target ?? unit).id,
          employeeName: name,
          structuralPosition: position,
          section,
          lineName: options.line ?? null,
          sourceRow: row,
        },
      });
      if (options.account === false) return null;
      const account = await db.userAccount.create({
        data: {
          username: `ppl-${row}`,
          displayName: name,
          passwordHash: 'test',
          accountKind: 'WORKFORCE',
          employeeId: employee.id,
          passwordChangeRequired: options.activated === false,
        },
      });
      return policy.resolvePrincipal(account, {
        id: crypto.randomUUID(),
        passwordRestricted: false,
      });
    };
    manager = (await person('Dedi Manager', 'Department Head', 'Assembly'))!;
    director = (await person('Dina Director', 'Director', 'Assembly'))!;
    divisionHead = (await person('Dimas Division', 'Division Head', 'Assembly'))!;
    sectionHead = (await person('Andi SH', 'Section Head', 'Assembly'))!;
    otherSectionHead = (await person('Budi SH', 'Section Head', 'Welding'))!;
    groupLeader = (await person('Gita GL', 'Group Leader', 'Assembly', { line: 'Line 1' }))!;
    otherGroupLeader = (await person('Hadi GL', 'Group Leader', 'Welding', { line: 'Line 2' }))!;
    member = (await person('Rina Member', 'Member', 'Assembly', { line: 'Line 1' }))!;
    idle = (await person('Sari Member', 'Member', 'Assembly', { line: 'Line 1' }))!;
    pending = (await person('Tono Member', 'Member', 'Welding', { activated: false }))!;
    await person('Umar Kontrak', 'Member', 'Assembly', { account: false });
    await person('Remote Member', 'Member', 'Remote', { target: remote });
  });
  beforeEach(async () => {
    await db.rating.deleteMany();
    await db.closureCycle.deleteMany();
    await db.voiceHandlingTarget.deleteMany();
    await db.voiceEvent.deleteMany();
    await db.voiceAssignment.deleteMany();
    await db.voice.deleteMany();
  });
  afterAll(() => db.$disconnect());

  it('attributes held Voices, missed windows, response time, overdue work and ratings', async () => {
    const at = (h: number) => new Date(new Date('2026-08-10T01:00:00Z').getTime() + h * hour);
    // Group Leader answered two hours after the Voice reached them.
    const answered = await voice({ tierHolderIds: [groupLeader.accountId], status: 'RESPONDED' });
    await event(answered.id, 'RESPONDED', groupLeader.accountId, at(2));
    // The Group Leader missed the window; the Section Head answered an hour after it arrived.
    const raised = await voice({
      tierHolderIds: [sectionHead.accountId],
      tierObserverIds: [groupLeader.accountId],
      status: 'RESPONDED',
    });
    await event(raised.id, 'ESCALATED', groupLeader.accountId, at(5), {
      automatic: true,
      holders: [sectionHead.accountId],
      previousHolders: [groupLeader.accountId],
    });
    await event(raised.id, 'RESPONDED', sectionHead.accountId, at(6));
    // An escalation recorded before previousHolders existed falls back to its carrier.
    const legacy = await voice();
    await event(legacy.id, 'ESCALATED', otherGroupLeader.accountId, at(3), {
      automatic: true,
      holders: [otherSectionHead.accountId],
    });
    // Processing past the live target, and a rated closure.
    const late = await voice({
      status: 'IN_PROGRESS',
      currentHandlerId: sectionHead.accountId,
      handlingCycleNumber: 1,
    });
    await db.voiceHandlingTarget.create({
      data: {
        voiceId: late.id,
        cycleNumber: 1,
        days: 1,
        setById: sectionHead.accountId,
        dueAt: new Date(Date.now() - hour),
      },
    });
    const closed = await voice({ status: 'CLOSED', currentHandlerId: sectionHead.accountId });
    const cycle = await db.closureCycle.create({
      data: {
        voiceId: closed.id,
        cycleNumber: 1,
        actorId: sectionHead.accountId,
        note: 'Selesai',
        closedAt: at(30),
      },
    });
    await db.rating.create({
      data: { closureCycleId: cycle.id, reporterId: member.accountId, score: 4 },
    });

    const { items } = await people.handlers(manager, {});
    const byName = Object.fromEntries(items.map((item) => [item.name, item]));
    expect(items.map((item) => item.name)).toEqual(['Andi SH', 'Budi SH', 'Gita GL', 'Hadi GL']);
    expect(byName['Gita GL']).toMatchObject({
      role: 'GROUP_LEADER',
      unitLabel: 'Assembly · Line 1',
      held: 2,
      autoEscalated: 1,
      onTimeRate: 0.5,
      averageResponseSeconds: 7200,
      overdue: 0,
    });
    expect(byName['Andi SH']).toMatchObject({
      role: 'SECTION_HEAD',
      held: 3,
      autoEscalated: 0,
      overdue: 1,
      averageResponseSeconds: 3600,
      averageRating: 4,
      ratingCount: 1,
    });
    expect(byName['Andi SH']!.onTimeRate).toBeCloseTo(2 / 3);
    expect(byName['Hadi GL']).toMatchObject({ held: 1, autoEscalated: 1, onTimeRate: 0 });
    expect(byName['Budi SH']).toMatchObject({ held: 1, onTimeRate: 1 });
  });

  it('counts the first own action on an assigned or raised Voice as the response', async () => {
    const at = (h: number) => new Date(new Date('2026-08-10T01:00:00Z').getTime() + h * hour);
    // The Group Leader answered, then the Voice was raised to the Section Head,
    // who pressed Proses three hours after it arrived. No RESPONDED is written.
    const raised = await voice({
      tierHolderIds: [sectionHead.accountId],
      tierObserverIds: [groupLeader.accountId],
      status: 'IN_PROGRESS',
      currentHandlerId: sectionHead.accountId,
    });
    await event(raised.id, 'RESPONDED', groupLeader.accountId, at(1));
    await event(raised.id, 'ESCALATED', groupLeader.accountId, at(4), {
      automatic: true,
      holders: [sectionHead.accountId],
      previousHolders: [groupLeader.accountId],
    });
    await event(raised.id, 'PROCEEDED', sectionHead.accountId, at(7));
    // The Manager assigned the Section Head, whose first chat came an hour later.
    const assigned = await voice({
      status: 'RESPONDED',
      currentHandlerId: sectionHead.accountId,
      handlerType: 'SECTION_HEAD',
    });
    await db.voiceAssignment.create({
      data: {
        voiceId: assigned.id,
        handlerId: sectionHead.accountId,
        handlerType: 'SECTION_HEAD',
        actorId: manager.accountId,
        assignedAt: at(2),
      },
    });
    await event(assigned.id, 'ASSIGNED', manager.accountId, at(2));
    await event(assigned.id, 'RESPONDED', manager.accountId, at(2));
    await event(assigned.id, 'MESSAGE_SENT', member.accountId, at(2.5));
    await event(assigned.id, 'MESSAGE_SENT', sectionHead.accountId, at(3));
    await event(assigned.id, 'PROCEEDED', sectionHead.accountId, at(5));
    // Closing on behalf of the Group Leader is not the Section Head's own answer.
    const onBehalf = await voice({ status: 'CLOSED', currentHandlerId: groupLeader.accountId });
    await event(onBehalf.id, 'CLOSED', sectionHead.accountId, at(9), { onBehalf: true });

    expect(await people.mine(sectionHead, {})).toMatchObject({
      averageResponseSeconds: 2 * 3600,
      responseSampleCount: 2,
    });
    const row = (await people.handlers(manager, {})).items.find((item) => item.name === 'Andi SH');
    expect(row).toMatchObject({ averageResponseSeconds: 2 * 3600 });
    // The Group Leader keeps their own answer; the automatic escalation is not one.
    expect(await people.mine(groupLeader, {})).toMatchObject({
      averageResponseSeconds: 3600,
      responseSampleCount: 1,
    });
  });

  it('limits each viewer to the leaders below them and refuses the rest', async () => {
    expect((await people.handlers(sectionHead, {})).items.map((item) => item.name)).toEqual([
      'Gita GL',
    ]);
    for (const viewer of [groupLeader, member])
      await expect(people.handlers(viewer, {})).rejects.toThrow();
    await expect(people.participation(groupLeader, {})).rejects.toThrow();
    // Director reads every unit's leaders and members, and the Division Heads too.
    await voice({ tierHolderIds: [divisionHead.accountId], status: 'RESPONDED' });
    const directorRows = (await people.handlers(director, {})).items;
    expect(directorRows.map((item) => item.name)).toEqual(
      expect.arrayContaining(['Dimas Division', 'Dedi Manager', 'Andi SH', 'Gita GL']),
    );
    expect(directorRows[0]).toMatchObject({
      name: 'Dimas Division',
      role: 'DIVISION',
      unitLabel: 'Division A',
      held: 1,
    });
    // Below the Director, Division Heads are not listed as responders.
    for (const viewer of [manager, divisionHead])
      expect((await people.handlers(viewer, {})).items.map((item) => item.role)).not.toContain(
        'DIVISION',
      );
    expect((await people.participation(director, {})).memberCount).toBeGreaterThan(0);
  });

  it('gives each leader their own figures with the attribution their leader sees', async () => {
    const at = (h: number) => new Date(new Date('2026-08-10T01:00:00Z').getTime() + h * hour);
    // Answered by the Group Leader two hours after it reached them.
    const answered = await voice({ tierHolderIds: [groupLeader.accountId], status: 'RESPONDED' });
    await event(answered.id, 'RESPONDED', groupLeader.accountId, at(2));
    // Closed by the Section Head a day after submit, rated 4.
    const closed = await voice({ status: 'CLOSED', currentHandlerId: sectionHead.accountId });
    const cycle = await db.closureCycle.create({
      data: {
        voiceId: closed.id,
        cycleNumber: 1,
        actorId: sectionHead.accountId,
        note: 'Selesai',
        closedAt: at(24),
      },
    });
    await db.rating.create({
      data: { closureCycleId: cycle.id, reporterId: member.accountId, score: 4 },
    });

    // Group Leaders have no people cards but do see their own figures.
    expect(await people.mine(groupLeader, {})).toMatchObject({
      held: 1,
      onTime: 1,
      onTimeRate: 1,
      averageResponseSeconds: 7200,
      responseSampleCount: 1,
      completionSampleCount: 0,
    });
    // The Section Head row matches what the Manager sees in Performa Responder.
    const own = await people.mine(sectionHead, {});
    expect(own).toMatchObject({
      held: 1,
      averageCompletionSeconds: 24 * 3600,
      completionSampleCount: 1,
      averageRating: 4,
      ratingCount: 1,
    });
    const row = (await people.handlers(manager, {})).items.find((p) => p.name === 'Andi SH');
    expect(row).toMatchObject({ held: own.held, averageRating: own.averageRating });
    for (const viewer of [director, member])
      await expect(people.mine(viewer, {})).rejects.toThrow();
  });

  it('leaves Group Leaders out of a department that is not an active shop', async () => {
    const shop = { organizationUnitId: unit.id };
    await db.shopLocation.update({ where: shop, data: { status: 'ARCHIVED' } });
    try {
      expect((await people.handlers(manager, {})).items.map((item) => item.name)).toEqual([
        'Andi SH',
        'Budi SH',
      ]);
      expect((await people.handlers(sectionHead, {})).items).toEqual([]);
    } finally {
      await db.shopLocation.update({ where: shop, data: { status: 'ACTIVE' } });
    }
  });

  it('counts every Voice a member sent in the period, including Private, without content', async () => {
    await voice({ submittedAt: new Date('2026-08-05T01:00:00Z') });
    await voice({ visibility: 'PRIVATE', submittedAt: new Date('2026-08-12T01:00:00Z') });
    await voice({ submittedAt: new Date('2026-06-01T01:00:00Z') });
    const result = await people.participation(manager, {
      basis: 'REPORTER',
      from: '2026-08-01T00:00:00Z',
      to: '2026-08-31T23:59:59.999Z',
    });
    const byName = Object.fromEntries(result.members.map((m) => [m.name, m]));
    expect(result.members.some((m) => m.name === 'Dedi Manager')).toBe(false);
    expect(result.members.some((m) => m.name === 'Remote Member')).toBe(false);
    expect(byName['Rina Member']).toMatchObject({
      voiceCount: 2,
      lastSubmittedAt: '2026-08-12T01:00:00.000Z',
      activated: true,
      unitLabel: 'Assembly · Line 1',
    });
    expect(byName['Sari Member']).toMatchObject({ voiceCount: 0, activated: true });
    expect(byName['Tono Member']).toMatchObject({ voiceCount: 0, activated: false });
    expect(byName['Umar Kontrak']).toMatchObject({ voiceCount: 0, activated: false });
    expect(JSON.stringify(result)).not.toContain('Lampu jalur');
    // A Section Head sees the members of their own Section only.
    const own = await people.participation(sectionHead, { basis: 'REPORTER' });
    expect(own.members.every((m) => m.unitLabel.startsWith('Assembly'))).toBe(true);
    expect(own.members.some((m) => m.name === 'Tono Member')).toBe(false);
    expect(idle.accountId).toBeTruthy();
    expect(pending.accountId).toBeTruthy();
  });

  it('adds today, timeliness, origins, overdue team Voices and the other basis total', async () => {
    const now = new Date();
    await voice({ submittedAt: now, reporterDepartmentSnapshot: 'Logistics' });
    const answered = await voice({ status: 'RESPONDED', submittedAt: now });
    await event(answered.id, 'RESPONDED', groupLeader.accountId, now);
    const missed = await voice({ status: 'RESPONDED', submittedAt: now });
    await event(missed.id, 'ESCALATED', groupLeader.accountId, now, { automatic: true });
    await voice({ status: 'OPEN', tierDueAt: new Date(now.getTime() - hour) });

    const handling = await dashboard.aggregate(manager, { basis: 'HANDLING' });
    expect(handling.statusToday?.find((b) => b.label === 'OPEN')?.value).toBe(3);
    expect(handling.statusToday?.find((b) => b.label === 'RESPONDED')?.value).toBe(1);
    expect(handling.onTime).toEqual({ onTime: 1, total: 2 });
    expect(handling.reporterOrigins?.[0]).toMatchObject({ label: 'GA & SHE', value: 3 });
    expect(handling.reporterOrigins?.find((b) => b.label === 'Logistics')?.value).toBe(1);
    // The Logistics reporter's Voice is outside this unit's Voice Tim Saya scope.
    expect(handling.otherBasisTotal).toBe(3);
    expect(handling.previousPerformance).toBeNull();
    expect('teamOverdue' in handling).toBe(false);

    const team = await dashboard.aggregate(manager, { basis: 'REPORTER' });
    expect(team.teamOverdue).toBe(1);
    expect('reporterOrigins' in team).toBe(false);

    const ranged = await dashboard.aggregate(manager, {
      basis: 'HANDLING',
      from: new Date(now.getTime() - 24 * hour).toISOString(),
      to: new Date(now.getTime() + hour).toISOString(),
    });
    expect(ranged.previousPerformance).toEqual({
      averageResponseSeconds: null,
      averageCompletionSeconds: null,
    });
    // Director keeps one handling dashboard without the switcher total, with the
    // same today counts and timeliness as unit heads.
    const directorView = await dashboard.aggregate(director, {});
    expect('otherBasisTotal' in directorView).toBe(false);
    expect(directorView.onTime).toEqual(expect.objectContaining({ total: expect.any(Number) }));
    expect(directorView.statusToday).toBeDefined();
  });

  it('keeps Penanganan Khusus out of timeliness and counts it apart', async () => {
    const before = await dashboard.aggregate(manager, { basis: 'HANDLING' });
    const beforeHeld = (await people.handlers(manager, {})).items.find(
      (item) => item.accountId === sectionHead.accountId,
    );
    const special = await voice({
      status: 'IN_PROGRESS',
      currentHandlerId: sectionHead.accountId,
      handlingCycleNumber: 1,
    });
    await db.voiceHandlingTarget.create({
      data: {
        voiceId: special.id,
        cycleNumber: 1,
        kind: 'SPECIAL',
        specialReason: 'Menunggu budget',
        setById: sectionHead.accountId,
      },
    });
    const after = await dashboard.aggregate(manager, { basis: 'HANDLING' });
    expect(after.specialHandling).toBe((before.specialHandling ?? 0) + 1);
    expect(after.onTime).toEqual(before.onTime);
    const afterRow = (await people.handlers(manager, {})).items.find(
      (item) => item.accountId === sectionHead.accountId,
    );
    expect(afterRow?.specialHandling).toBe((beforeHeld?.specialHandling ?? 0) + 1);
    expect(afterRow?.held).toBe(beforeHeld?.held);
    expect(afterRow?.overdue).toBe(beforeHeld?.overdue);
  });

  it('counts a Voice reported done as Selesai and says how many wait for verification', async () => {
    const count = (view: { status: Array<{ label: string; value: number }> }, label: string) =>
      view.status.find((bucket) => bucket.label === label)?.value ?? 0;
    const before = await dashboard.aggregate(manager, { basis: 'HANDLING' });
    await voice({
      status: 'IN_PROGRESS',
      currentHandlerId: sectionHead.accountId,
      closureReportedById: sectionHead.accountId,
    });
    const after = await dashboard.aggregate(manager, { basis: 'HANDLING' });
    expect(count(after, 'CLOSED')).toBe(count(before, 'CLOSED') + 1);
    expect(count(after, 'IN_PROGRESS')).toBe(count(before, 'IN_PROGRESS'));
    expect(after.closedVerifying).toBe((before.closedVerifying ?? 0) + 1);
    expect(after.total).toBe(before.total + 1);
  });

  it('orders General preview by the deadline that applies and shows the reporter', async () => {
    const now = Date.now();
    await voice({ title: 'Tanpa batas', severity: 'CRITICAL' });
    await voice({ title: 'Batas nanti', tierDueAt: new Date(now + 4 * hour) });
    await voice({ title: 'Batas terdekat', tierDueAt: new Date(now + hour), severity: 'LOW' });
    const preview = await voices.dashboardPreview(manager, { basis: 'HANDLING' });
    expect(preview.items.map((item) => item.title)).toEqual([
      'Batas terdekat',
      'Batas nanti',
      'Tanpa batas',
    ]);
    expect(preview.items[0]).toMatchObject({
      tierDueAt: new Date(now + hour).toISOString(),
      reporterName: 'Rina Member',
      reporterDepartment: 'GA & SHE',
    });
    expect('reporterAlias' in preview.items[0]!).toBe(false);
  });

  it('summarizes what needs action, and Voice Member filters and orders to match', async () => {
    const now = Date.now();
    await voice({
      title: 'Lewat',
      severity: 'CRITICAL',
      tierDueAt: new Date(now - hour),
    });
    await voice({ title: 'Segera', status: 'RESPONDED', tierDueAt: new Date(now + 3 * hour) });
    await voice({
      title: 'Baru',
      severity: 'LOW',
      tierDueAt: new Date(now + 30 * hour),
      submittedAt: new Date(now),
    });
    const target = await voice({
      title: 'Target lewat',
      status: 'IN_PROGRESS',
      currentHandlerId: manager.accountId,
      handlingCycleNumber: 1,
    });
    await db.voiceHandlingTarget.create({
      data: {
        voiceId: target.id,
        cycleNumber: 1,
        days: 1,
        setById: manager.accountId,
        dueAt: new Date(now - hour),
      },
    });
    const closed = await voice({ title: 'Tutup', status: 'CLOSED' });
    // Closed by the Manager: counted once, until it is reopened.
    await db.closureCycle.create({
      data: { voiceId: closed.id, cycleNumber: 1, actorId: manager.accountId, note: 'Selesai' },
    });
    const reopened = await voice({ title: 'Dibuka lagi', status: 'CLOSED' });
    await db.closureCycle.create({
      data: {
        voiceId: reopened.id,
        cycleNumber: 1,
        actorId: manager.accountId,
        note: 'Selesai',
        reopenedAt: new Date(),
      },
    });
    await db.closureCycle.create({
      data: { voiceId: reopened.id, cycleNumber: 2, actorId: sectionHead.accountId, note: 'Ulang' },
    });

    const preview = await voices.dashboardPreview(manager, { basis: 'HANDLING' });
    expect(preview.summary).toEqual({
      total: 4,
      open: 2,
      responded: 1,
      inProgress: 1,
      overdue: 2,
      dueSoon: 1,
      critical: 1,
      closedByMe: 1,
      toApprove: 0,
      approves: true,
      // Everything here waits for the Manager, so the unit shows the same urgency.
      attention: { overdue: 2, dueSoon: 1, critical: 1 },
      // Same cohort as the counts, closed included.
      status: [
        { label: 'OPEN', value: 2 },
        { label: 'RESPONDED', value: 1 },
        { label: 'IN_PROGRESS', value: 1 },
        { label: 'CLOSED', value: 2 },
      ],
    });
    const titles = async (query: Parameters<VoicesService['workItems']>[1]) =>
      (await voices.workItems(manager, query)).items.map((item) => item.title);
    // Each summary tile opens exactly the Voices it counts.
    expect(await titles({ action: 'closed' })).toEqual(['Tutup']);
    expect((await titles({ due: 'OVERDUE' })).sort()).toEqual(['Lewat', 'Target lewat']);
    expect(await titles({ due: 'SOON' })).toEqual(['Segera']);
    // Perlu tindakan: Terbuka first, nearest deadline first; a new low Voice is not buried.
    expect(await titles({ statusGroup: 'ACTIVE' })).toEqual([
      'Lewat',
      'Baru',
      'Segera',
      'Target lewat',
    ]);
    expect((await titles({ statusGroup: 'ACTIVE', sort: 'newest' }))[0]).toBe('Baru');
    const [first] = (await voices.workItems(manager, { statusGroup: 'ACTIVE' })).items;
    expect(first).toMatchObject({ tierDueAt: new Date(now - hour) });
    await expect(voices.workItems(manager, { due: 'LATER' })).rejects.toThrow();
  });

  it('keeps migrated Voices out unless asked for, and lists Penanganan Khusus', async () => {
    const care = await voice({ title: 'Tutup CARE', status: 'CLOSED' });
    await db.closureCycle.create({
      data: { voiceId: care.id, cycleNumber: 1, actorId: manager.accountId, note: 'Selesai' },
    });
    const old = await voice({
      title: 'Tutup migrasi',
      status: 'CLOSED',
      legacySource: 'Voice Lama',
      legacyId: `OLD-${seq}`,
    });
    await db.closureCycle.create({
      data: { voiceId: old.id, cycleNumber: 1, actorId: manager.accountId, note: 'Selesai' },
    });
    // Reported done by a substitute: still the PIC's own finished work.
    await voice({
      title: 'Dilaporkan pengganti',
      status: 'IN_PROGRESS',
      currentHandlerId: manager.accountId,
      closureReportedById: sectionHead.accountId,
    });
    const special = await voice({
      title: 'Khusus',
      status: 'IN_PROGRESS',
      currentHandlerId: sectionHead.accountId,
      handlingCycleNumber: 1,
    });
    await db.voiceHandlingTarget.create({
      data: {
        voiceId: special.id,
        cycleNumber: 1,
        kind: 'SPECIAL',
        specialReason: 'Menunggu anggaran',
        setById: sectionHead.accountId,
      },
    });
    const closedCount = (preview: Awaited<ReturnType<VoicesService['dashboardPreview']>>) =>
      preview.summary.status.find((row) => row.label === 'CLOSED')?.value;

    // By default only CARE Voices count, everywhere on the dashboard.
    const care1 = await voices.dashboardPreview(manager, { basis: 'HANDLING' });
    expect(care1.summary.closedByMe).toBe(2);
    expect(closedCount(care1)).toBe(1);
    const view = await dashboard.aggregate(manager, { basis: 'HANDLING' });
    expect(view.total).toBe(3);
    expect(view.specialHandling).toBe(1);
    expect(view.organization.some((bucket) => bucket.label.startsWith('Migrasi'))).toBe(false);

    // Switched on, migrated Voices join the counts.
    const all = await voices.dashboardPreview(manager, { basis: 'HANDLING', migrated: 'true' });
    expect(all.summary.closedByMe).toBe(3);
    expect(closedCount(all)).toBe(2);
    expect(
      (await dashboard.aggregate(manager, { basis: 'HANDLING', migrated: 'true' })).total,
    ).toBe(4);

    const titles = async (query: Parameters<VoicesService['workItems']>[1]) =>
      (await voices.workItems(manager, query)).items.map((item) => item.title).sort();
    expect(await titles({ action: 'closed', origin: 'CARE' })).toEqual([
      'Dilaporkan pengganti',
      'Tutup CARE',
    ]);
    expect(await titles({ action: 'closed' })).toEqual([
      'Dilaporkan pengganti',
      'Tutup CARE',
      'Tutup migrasi',
    ]);
    // The Penanganan Khusus chip opens exactly the Voices it counts.
    expect(await titles({ scope: 'unit', due: 'SPECIAL' })).toEqual(['Khusus']);
    await expect(voices.workItems(manager, { origin: 'OLD' })).rejects.toThrow();
  });

  it('lists the unit the dashboard counts when Voice Member asks for scope=unit', async () => {
    // Held by the Section Head below: in the unit, not in the Manager's own work list.
    await voice({
      title: 'Dipegang Section Head',
      tierLevel: 'SECTION_HEAD',
      tierHolderIds: [sectionHead.accountId],
    });
    await voice({ title: 'Route Manager' });
    await voice({ title: 'Selesai unit', status: 'CLOSED' });
    const titles = async (query: Parameters<VoicesService['workItems']>[1]) =>
      (await voices.workItems(manager, query)).items.map((item) => item.title).sort();
    expect(await titles({ statusGroup: 'ACTIVE' })).toEqual(['Route Manager']);
    const unit = await titles({ statusGroup: 'ALL', scope: 'unit' });
    expect(unit).toEqual(['Dipegang Section Head', 'Route Manager', 'Selesai unit']);
    // The status strip counts the unit; Butuh Tindakan Saya only what waits for
    // the Manager, which the action list shows.
    const preview = await voices.dashboardPreview(manager, { basis: 'HANDLING' });
    const counted = preview.summary.status.reduce((sum, row) => sum + row.value, 0);
    expect(counted).toBe(unit.length);
    expect(await titles({ action: 'me' })).toEqual(['Route Manager']);
    expect(preview.summary.total).toBe(1);
    expect(preview.actionItems.map((item) => item.title)).toEqual(['Route Manager']);
  });

  it('lists the Voices the team sent when Voice Member asks for scope=team', async () => {
    const elsewhere = {
      handlingOrganizationUnitId: remote.id,
      handlingDirectorateSnapshot: remote.directorate,
      handlingDivisionSnapshot: remote.division,
      handlingDepartmentSnapshot: remote.department,
      handlingSectionSnapshot: 'Remote',
      routeOwnerId: otherSectionHead.accountId,
    };
    // Sent by the team to another department, past its deadline.
    await voice({
      ...elsewhere,
      title: 'Dikirim ke Logistics',
      reporterLineSnapshot: 'Line 1',
      tierDueAt: new Date(Date.now() - hour),
    });
    await voice({ title: 'Dari tim, di unit', reporterLineSnapshot: 'Line 1' });
    await voice({
      ...elsewhere,
      title: 'Dari Welding',
      reporterSectionSnapshot: 'Welding',
      reporterLineSnapshot: 'Line 2',
      status: 'CLOSED',
    });
    // Handled here but sent from Logistics: the unit's, not the team's.
    await voice({
      title: 'Masuk dari Logistics',
      reporterOrganizationUnitId: remote.id,
      reporterDivisionSnapshot: remote.division,
      reporterDepartmentSnapshot: remote.department,
      reporterSectionSnapshot: 'Remote',
    });
    await voice({ ...elsewhere, title: 'Private tim', visibility: 'PRIVATE' });
    const titles = async (who: Principal, query: Parameters<VoicesService['workItems']>[1]) =>
      (await voices.workItems(who, query)).items.map((item) => item.title).sort();

    const team = await titles(manager, { statusGroup: 'ALL', scope: 'team' });
    expect(team).toEqual(['Dari Welding', 'Dari tim, di unit', 'Dikirim ke Logistics']);
    expect(await titles(manager, { statusGroup: 'ALL', scope: 'unit' })).toEqual([
      'Dari tim, di unit',
      'Masuk dari Logistics',
    ]);
    // The tab total and the Home "Pantau" count list exactly these Voices.
    const preview = await voices.dashboardPreview(manager, { basis: 'REPORTER' });
    expect(preview.summary.status.reduce((sum, row) => sum + row.value, 0)).toBe(team.length);
    expect((await dashboard.aggregate(manager, { basis: 'REPORTER' })).teamOverdue).toBe(1);
    expect(await titles(manager, { statusGroup: 'ACTIVE', scope: 'team', due: 'OVERDUE' })).toEqual(
      ['Dikirim ke Logistics'],
    );
    // A Group Leader's team is their own Line.
    expect(await titles(groupLeader, { statusGroup: 'ALL', scope: 'team' })).toEqual([
      'Dari tim, di unit',
      'Dikirim ke Logistics',
    ]);
    await expect(voices.workItems(manager, { scope: 'everyone' })).rejects.toThrow();
  });

  it('narrows people to their Pers Area when the dashboard filters an area', async () => {
    const setArea = (name: string, area: 'SUNTER_1' | null) =>
      db.organizationMembership.updateMany({ where: { employeeName: name }, data: { area } });
    await setArea('Gita GL', 'SUNTER_1');
    await setArea('Rina Member', 'SUNTER_1');
    try {
      const held = await voice({
        area: 'SUNTER_1',
        tierHolderIds: [groupLeader.accountId],
        status: 'RESPONDED',
      });
      await event(held.id, 'RESPONDED', groupLeader.accountId, new Date('2026-08-10T02:00:00Z'));
      await voice({ area: 'KARAWANG_1', tierHolderIds: [groupLeader.accountId] });
      const sunter = { area: 'SUNTER_1' } as const;
      const rows = (await people.handlers(director, sunter)).items;
      expect(rows.map((row) => row.name)).toEqual(['Gita GL']);
      // Only the Voice in Sunter 1 counts toward the person.
      expect(rows[0]).toMatchObject({ held: 1 });
      const participation = await people.participation(director, sunter);
      expect(participation.members.map((m) => m.name)).toEqual(['Gita GL', 'Rina Member']);
      expect(participation.members.find((m) => m.name === 'Rina Member')).toMatchObject({
        voiceCount: 1,
      });
      // Without an area, everyone in the organization stays listed.
      expect((await people.handlers(director, {})).items.length).toBeGreaterThan(1);
    } finally {
      await setArea('Gita GL', null);
      await setArea('Rina Member', null);
    }
  });
});
