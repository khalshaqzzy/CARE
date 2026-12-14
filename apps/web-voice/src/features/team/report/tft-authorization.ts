import type { TftActivityId } from '../home/tft-activities';

/*
 * Reporting authorization by MINIMUM organizational level (PRD §49.10,
 * confirmed in §49.11). An activity names the lowest level allowed to report
 * it; that level and every higher one may report. Manager Lunch with Team and
 * Jum'at Bersih: Manager Up (Section Head excluded). Casual 5 Minute Talk:
 * Section Head Up. Everyone can view TFT.
 *
 * The preview uses a SIMULATED level, chosen with `?simulasi-peran=`, because
 * how CARE capabilities or positions map to these levels, and which units a
 * higher-level person reports for, are not confirmed. A real CARE API decides
 * permissions on the server; the client only asks.
 */

/** Organizational levels, lowest first. */
export const TFT_LEVELS = [
  'member',
  'group-leader',
  'section-head',
  'manager',
  'division-head',
  'director',
] as const;
export type TftSimulatedRole = (typeof TFT_LEVELS)[number];

export const SIMULATED_ROLES: Record<TftSimulatedRole, string> = {
  member: 'Member',
  'group-leader': 'Group Leader',
  'section-head': 'Section Head',
  manager: 'Manager',
  'division-head': 'Division Head',
  director: 'Director',
};

/** The lowest level that may report each activity; null = everyone. */
export const MINIMUM_REPORTING_LEVEL: Record<TftActivityId, TftSimulatedRole | null> = {
  'manager-lunch': 'manager',
  'casual-talk': 'section-head',
  'jumat-bersih': 'manager',
};

export type TftReportPermission =
  | { allowed: true }
  /** `requiredLevel` is the display name of the lowest level allowed. */
  | { allowed: false; requiredLevel: string };
export type TftReportingPermissions = Record<TftActivityId, TftReportPermission> & {
  /** Set while the permissions come from a simulated level, for an honest label. */
  simulatedRole?: string;
  /** Set while reporting waits for the effective start date (null = not set yet). */
  notStarted?: { startDate: string | null };
};

export function isSimulatedRole(value: string | null): value is TftSimulatedRole {
  return value !== null && (TFT_LEVELS as readonly string[]).includes(value);
}

/** Whether `level` is at or above `minimum`. */
export const meetsLevel = (level: TftSimulatedRole, minimum: TftSimulatedRole | null) =>
  minimum === null || TFT_LEVELS.indexOf(level) >= TFT_LEVELS.indexOf(minimum);

export function simulatedPermissions(role: TftSimulatedRole): TftReportingPermissions {
  const permission = (activityId: TftActivityId): TftReportPermission => {
    const minimum = MINIMUM_REPORTING_LEVEL[activityId];
    return meetsLevel(role, minimum)
      ? { allowed: true }
      : { allowed: false, requiredLevel: SIMULATED_ROLES[minimum!] };
  };
  return {
    'manager-lunch': permission('manager-lunch'),
    'casual-talk': permission('casual-talk'),
    'jumat-bersih': permission('jumat-bersih'),
    simulatedRole: SIMULATED_ROLES[role],
  };
}

/** Thrown by a service when the server refuses a report for lack of permission. */
export class TftReportForbiddenError extends Error {
  constructor(readonly activityId: TftActivityId) {
    super(`Not authorized to report ${activityId}`);
    this.name = 'TftReportForbiddenError';
  }
}
