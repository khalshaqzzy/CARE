import { Inject, Injectable } from '@nestjs/common';
import { AccountKind, AccountStatus, RouteKind } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthActor } from '../auth/auth.types';
import { normalizedPosition } from '../auth/capabilities';
import { loadConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { tftActivity, type TftActivityId } from './rules/tft-activities';
import { jakartaInstant } from './rules/tft-datetime';
import type { TftOrgLevel } from './rules/tft-monitoring-types';
import { nameKey } from './rules/tft-options';

/**
 * One unit TFT monitors. Departments are CARE OrganizationUnits; Sections are
 * the membership `section` values inside one (CARE has no Section table, so
 * their id is a stable hash); Divisions group Departments by name.
 */
export type TftUnit = {
  id: string;
  name: string;
  level: TftOrgLevel;
  parentId: string | null;
  /** Division unit id; the PAD division is always `div-pad` (location rule). */
  divisionId: string;
  divisionName: string;
  directorate: string;
  /** The CARE OrganizationUnit (Department and Section units). */
  organizationUnitId: string | null;
  sectionName: string | null;
};

export type OrgModel = {
  snapshotId: string | null;
  units: TftUnit[];
  byId: Map<string, TftUnit>;
  /** Department unit id → accounts that report for it (Department Head, Default PIC). */
  departmentReporters: Map<string, Set<string>>;
  /** Section unit id → its Section Heads' accounts. */
  sectionHeads: Map<string, Set<string>>;
  builtAt: number;
};

export const PAD_DIVISION_ID = 'div-pad';
const CACHE_MS = 60_000;
const hash = (text: string, length: number) =>
  createHash('sha256').update(text).digest('hex').slice(0, length);

export const sectionUnitId = (organizationUnitId: string, section: string) =>
  `sec_${hash(`${organizationUnitId}|${nameKey(section)}`, 24)}`;

export function divisionUnitId(directorate: string, division: string) {
  if (nameKey(division) === nameKey(loadConfig().TFT_PAD_DIVISION)) return PAD_DIVISION_ID;
  return `div_${hash(`${nameKey(directorate)}|${nameKey(division)}`, 16)}`;
}

/** The lowest level allowed to report each activity, as the refusal names it. */
export const REQUIRED_LEVEL: Record<TftActivityId, string> = {
  'manager-lunch': 'Manager',
  'casual-talk': 'Section Head',
  'jumat-bersih': 'Manager',
};

/**
 * TFT's view of CARE's organization (INT-01, INT-02, INT-09), built from the
 * active Organization snapshot and the live route mappings:
 * - A Department takes part when someone reports for it: a Department Head
 *   member or a Department Head / Default PIC route owner. Its sections come
 *   with it; a Section with its own Section Head takes part as well.
 * - Reporting: a Department Head and a Default PIC report for their
 *   Department and its Sections; a Division Head (or Deputy) for the
 *   Division's units, a Director for the Directorate's; a Section Head for
 *   their own Section (Casual 5 Minute Talk only). Global PIC, away
 *   substitutes, Union and Admin accounts have no TFT reporting scope.
 * - A unit missing from the snapshot effective on a date owes nothing then.
 */
@Injectable()
export class TftOrgService {
  private cache?: OrgModel;
  private readonly history = new Map<string, Set<string>>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  invalidate() {
    this.cache = undefined;
  }

  async model(): Promise<OrgModel> {
    const active = await this.prisma.organizationSnapshot.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { effectiveAt: 'desc' },
      select: { id: true },
    });
    const snapshotId = active?.id ?? null;
    if (
      this.cache &&
      this.cache.snapshotId === snapshotId &&
      Date.now() - this.cache.builtAt < CACHE_MS
    )
      return this.cache;
    this.cache = await this.build(snapshotId);
    return this.cache;
  }

  private async build(snapshotId: string | null): Promise<OrgModel> {
    const [memberships, routes] = await Promise.all([
      snapshotId
        ? this.prisma.organizationMembership.findMany({
            where: { snapshotId },
            select: {
              organizationUnitId: true,
              structuralPosition: true,
              section: true,
              organizationUnit: { select: { directorate: true, division: true, department: true } },
              employee: {
                select: { account: { select: { id: true, status: true, accountKind: true } } },
              },
            },
          })
        : [],
      this.prisma.routeMapping.findMany({
        where: {
          effectiveTo: null,
          kind: { in: [RouteKind.DEPARTMENT_HEAD, RouteKind.DEFAULT_DEPARTMENT] },
          organizationUnitId: { not: null },
          owner: { status: AccountStatus.ACTIVE, accountKind: AccountKind.WORKFORCE },
        },
        select: {
          organizationUnitId: true,
          ownerAccountId: true,
          organizationUnit: { select: { directorate: true, division: true, department: true } },
        },
      }),
    ]);
    type DeptInfo = { directorate: string; division: string; department: string };
    const departments = new Map<string, DeptInfo>();
    const sections = new Map<string, Map<string, string>>(); // dept → key → display name
    const departmentReporters = new Map<string, Set<string>>();
    const sectionHeads = new Map<string, Set<string>>();
    const add = (map: Map<string, Set<string>>, key: string, value: string) => {
      const set = map.get(key) ?? new Set<string>();
      set.add(value);
      map.set(key, set);
    };
    for (const member of memberships) {
      const unitId = member.organizationUnitId;
      departments.set(unitId, member.organizationUnit);
      const section = member.section.trim();
      if (section) {
        const list = sections.get(unitId) ?? new Map<string, string>();
        if (!list.has(nameKey(section))) list.set(nameKey(section), section);
        sections.set(unitId, list);
      }
      const account = member.employee.account;
      const usable =
        account?.status === AccountStatus.ACTIVE && account.accountKind === AccountKind.WORKFORCE;
      const position = normalizedPosition(member.structuralPosition);
      if (usable && position === 'department head') add(departmentReporters, unitId, account.id);
      if (usable && position === 'section head' && section)
        add(sectionHeads, sectionUnitId(unitId, section), account.id);
    }
    for (const route of routes) {
      if (!route.organizationUnitId || !route.organizationUnit) continue;
      departments.set(route.organizationUnitId, route.organizationUnit);
      add(departmentReporters, route.organizationUnitId, route.ownerAccountId);
    }

    const units: TftUnit[] = [];
    const divisions = new Map<string, TftUnit>();
    for (const [unitId, info] of departments) {
      const ownSections = [...(sections.get(unitId) ?? new Map<string, string>()).values()];
      const reportable = departmentReporters.has(unitId);
      const headedSections = ownSections.filter((name) =>
        sectionHeads.has(sectionUnitId(unitId, name)),
      );
      if (!reportable && !headedSections.length) continue;
      const divisionId = divisionUnitId(info.directorate, info.division);
      if (!divisions.has(divisionId))
        divisions.set(divisionId, {
          id: divisionId,
          name: info.division || 'Tanpa Divisi',
          level: 'Divisi',
          parentId: null,
          divisionId,
          divisionName: info.division,
          directorate: info.directorate,
          organizationUnitId: null,
          sectionName: null,
        });
      const base = {
        divisionId,
        divisionName: info.division,
        directorate: info.directorate,
        organizationUnitId: unitId,
      };
      units.push({
        ...base,
        id: unitId,
        name: info.department,
        level: 'Department',
        parentId: divisionId,
        sectionName: null,
      });
      for (const name of reportable ? ownSections : headedSections)
        units.push({
          ...base,
          id: sectionUnitId(unitId, name),
          name,
          level: 'Section',
          parentId: unitId,
          sectionName: name,
        });
    }
    const all = [...divisions.values(), ...units].sort(
      (a, b) => a.name.localeCompare(b.name, 'id-ID') || a.id.localeCompare(b.id),
    );
    return {
      snapshotId,
      units: all,
      byId: new Map(all.map((unit) => [unit.id, unit])),
      departmentReporters,
      sectionHeads,
      builtAt: Date.now(),
    };
  }

  /** Department and Section units the actor reports for, for one activity. */
  async reportableUnits(actor: AuthActor, activityId: TftActivityId): Promise<TftUnit[]> {
    if (actor.accountKind !== AccountKind.WORKFORCE) return [];
    const model = await this.model();
    const departments = new Set<string>();
    const depts = model.units.filter((unit) => unit.level === 'Department');
    if (actor.capabilities.includes('DIRECTOR') && actor.directorate)
      for (const unit of depts)
        if (unit.directorate === actor.directorate) departments.add(unit.id);
    if (actor.capabilities.includes('DIVISION_LEADERSHIP') && actor.division)
      for (const unit of depts)
        if (unit.directorate === actor.directorate && unit.divisionName === actor.division)
          departments.add(unit.id);
    if (
      normalizedPosition(actor.structuralPosition) === 'department head' &&
      actor.organizationUnitId &&
      model.byId.has(actor.organizationUnitId)
    )
      departments.add(actor.organizationUnitId);
    for (const unitId of actor.routeUnitIds)
      if (model.byId.get(unitId)?.level === 'Department') departments.add(unitId);

    if (tftActivity(activityId).level === 'Department')
      return depts.filter((unit) => departments.has(unit.id));
    const result = model.units.filter(
      (unit) => unit.level === 'Section' && unit.parentId && departments.has(unit.parentId),
    );
    if (actor.capabilities.includes('SECTION_HEAD') && actor.organizationUnitId && actor.section) {
      const own = model.byId.get(sectionUnitId(actor.organizationUnitId, actor.section));
      if (own && !result.includes(own)) result.push(own);
    }
    return result;
  }

  async reportableUnit(actor: AuthActor, activityId: TftActivityId, unitId: string) {
    return (await this.reportableUnits(actor, activityId)).find((unit) => unit.id === unitId);
  }

  async unit(unitId: string) {
    return (await this.model()).byId.get(unitId);
  }

  /** Accounts reminded about one unit's obligation (BL-09). */
  async reminderRecipients(unitId: string): Promise<string[]> {
    return TftOrgService.recipientsIn(await this.model(), unitId);
  }

  /** `reminderRecipients` on a model already loaded (one lookup per run, not per unit). */
  static recipientsIn(model: OrgModel, unitId: string): string[] {
    const unit = model.byId.get(unitId);
    if (!unit) return [];
    if (unit.level === 'Section') {
      const heads = model.sectionHeads.get(unit.id);
      if (heads?.size) return [...heads];
      return [...(model.departmentReporters.get(unit.parentId ?? '') ?? [])];
    }
    return [...(model.departmentReporters.get(unit.id) ?? [])];
  }

  /**
   * Whether `unitId` existed on `date` (INT-09): obligations of a date follow
   * the snapshot effective that day. Dates before the first snapshot use it.
   */
  async existedOn(unitId: string, date: string) {
    return (await this.existence())(unitId, date);
  }

  /** A synchronous `existedOn` for many checks (Monitoring), loaded once. */
  async existence(): Promise<(unitId: string, date: string) => boolean> {
    const snapshots = await this.snapshotTimeline();
    if (snapshots.length <= 1) return () => true;
    for (const snapshot of snapshots) {
      if (snapshot.status === 'ACTIVE' || this.history.has(snapshot.id)) continue;
      const rows = await this.prisma.organizationMembership.findMany({
        where: { snapshotId: snapshot.id },
        distinct: ['organizationUnitId', 'section'],
        select: { organizationUnitId: true, section: true },
      });
      const keys = new Set<string>();
      for (const row of rows) {
        keys.add(row.organizationUnitId);
        if (row.section.trim()) keys.add(sectionUnitId(row.organizationUnitId, row.section.trim()));
      }
      this.history.set(snapshot.id, keys);
    }
    return (unitId, date) => {
      const end = new Date(jakartaInstant(date, 0).getTime() + 86_400_000);
      const effective =
        [...snapshots].reverse().find((snapshot) => snapshot.effectiveAt < end) ?? snapshots[0];
      if (effective.status === 'ACTIVE') return true;
      return this.history.get(effective.id)?.has(unitId) ?? true;
    };
  }

  private timeline?: { at: number; rows: { id: string; status: string; effectiveAt: Date }[] };
  private async snapshotTimeline() {
    if (this.timeline && Date.now() - this.timeline.at < CACHE_MS) return this.timeline.rows;
    const rows = await this.prisma.organizationSnapshot.findMany({
      where: { status: { in: ['ACTIVE', 'SUPERSEDED'] } },
      orderBy: { effectiveAt: 'asc' },
      select: { id: true, status: true, effectiveAt: true },
    });
    this.timeline = { at: Date.now(), rows };
    return rows;
  }
}
