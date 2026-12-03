import { describe, expect, it } from 'vitest';
import type { HandlerType, VoiceStatus, VoiceVisibility } from '@prisma/client';
import {
  actingTierLevel,
  computeAvailableActions,
  type ActionActor,
  type ActionableVoice,
} from '../../src/voices/actions';

function actor(capabilities: string[], accountId = 'actor'): ActionActor {
  return { accountId, capabilities };
}

function voice(overrides: Partial<ActionableVoice> = {}): ActionableVoice {
  return {
    reporterId: 'reporter',
    routeOwnerId: 'owner',
    currentHandlerId: null,
    visibility: 'GENERAL',
    status: 'OPEN',
    handlerType: 'MANAGER',
    closureCycles: [],
    ...overrides,
  };
}

describe('Penanganan Khusus', () => {
  const processing = (overrides: Partial<ActionableVoice> = {}) =>
    voice({
      status: 'IN_PROGRESS' as VoiceStatus,
      currentHandlerId: 'handler',
      hasHandlingTarget: true,
      hasConversation: true,
      ...overrides,
    });

  it('keeps the PIC on Tetapkan target and hides Tutup while the cycle is special', () => {
    const result = computeAvailableActions(
      actor(['SECTION_HEAD'], 'handler'),
      processing({ specialHandling: true }),
    );
    expect(result).toContain('SET_TARGET');
    expect(result).not.toContain('CLOSE');
    expect(result).toContain('MESSAGE');
  });

  it('offers Tutup and no target change once a day target exists', () => {
    const result = computeAvailableActions(actor(['SECTION_HEAD'], 'handler'), processing());
    expect(result).toContain('CLOSE');
    expect(result).not.toContain('SET_TARGET');
  });

  it('still lets a cycle without any target close', () => {
    const result = computeAvailableActions(
      actor(['SECTION_HEAD'], 'handler'),
      processing({ hasHandlingTarget: false }),
    );
    expect(result).toEqual(expect.arrayContaining(['SET_TARGET', 'CLOSE']));
  });
});

describe('computeAvailableActions', () => {
  it('gives a route owner monitor on OPEN General', () => {
    const result = computeAvailableActions(actor(['MANAGER'], 'owner'), voice());
    expect(result).toContain('RESPOND');
    expect(result).not.toContain('PROCEED');
    expect(result).not.toContain('MESSAGE');
    expect(result).toContain('ASSIGN');
    expect(result).toContain('HANDOVER');
  });

  it('offers reassign only in RESPONDED for a managing route owner', () => {
    const result = computeAvailableActions(
      actor(['MANAGER'], 'owner'),
      voice({ status: 'RESPONDED' as VoiceStatus, currentHandlerId: 'handler' }),
    );
    expect(result).toContain('REASSIGN');
    expect(result).not.toContain('PROCEED');
    expect(result).not.toContain('ASSIGN');
    expect(result).not.toContain('HANDOVER');
  });

  it('lets only the tier holders act on a tiered Voice below the Manager', () => {
    const atGroupLeader = voice({ tierLevel: 'GROUP_LEADER', tierHolderIds: ['leader'] });
    expect(computeAvailableActions(actor(['GROUP_LEADER'], 'leader'), atGroupLeader)).toEqual([
      'RESPOND',
      'CHANGE_SEVERITY',
    ]);
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), atGroupLeader)).toEqual([]);
    const atManager = voice({ tierLevel: 'MANAGER', tierHolderIds: ['owner'] });
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), atManager)).toEqual(
      expect.arrayContaining(['RESPOND', 'ASSIGN', 'HANDOVER']),
    );
    const atDivision = voice({ tierLevel: 'DIVISION', tierHolderIds: ['ddh', 'dh'] });
    expect(computeAvailableActions(actor(['DIVISION_LEADERSHIP'], 'dh'), atDivision)).toEqual([
      'RESPOND',
      'ASSIGN',
      'CHANGE_SEVERITY',
    ]);
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), atDivision)).toEqual([]);
  });

  it('keeps Handover for a Manager whose window passed to the Division', () => {
    const late = voice({
      tierLevel: 'DIVISION',
      tierPath: ['MANAGER', 'DIVISION'],
      tierHolderIds: ['owner', 'ddh', 'dh'],
      tierLowerHolderIds: ['owner'],
    });
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), late)).toContain('HANDOVER');
    expect(
      computeAvailableActions(actor(['MANAGER'], 'owner'), {
        ...late,
        status: 'RESPONDED' as VoiceStatus,
      }),
    ).toContain('HANDOVER');
    // The Division Heads beside it do not hand it over, and an assignment ends it.
    expect(computeAvailableActions(actor(['DIVISION_LEADERSHIP'], 'dh'), late)).not.toContain(
      'HANDOVER',
    );
    expect(
      computeAvailableActions(actor(['MANAGER'], 'owner'), { ...late, currentHandlerId: 'pic' }),
    ).not.toContain('HANDOVER');
    // Still not before the Voice reaches the Manager.
    const atSection = voice({ tierLevel: 'SECTION_HEAD', tierHolderIds: ['head'] });
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), atSection)).not.toContain(
      'HANDOVER',
    );
  });

  it('offers Naikkan to the newest tier while a later level exists and nobody is assigned', () => {
    const tiered = (overrides: Partial<ActionableVoice> = {}) =>
      voice({
        tierLevel: 'GROUP_LEADER',
        tierHolderIds: ['leader'],
        tierPath: ['GROUP_LEADER', 'SECTION_HEAD'],
        ...overrides,
      });
    const leader = actor(['GROUP_LEADER'], 'leader');
    expect(computeAvailableActions(leader, tiered())).toContain('ESCALATE');
    expect(computeAvailableActions(leader, tiered({ tierPath: ['GROUP_LEADER'] }))).not.toContain(
      'ESCALATE',
    );
    expect(
      computeAvailableActions(
        leader,
        tiered({ status: 'RESPONDED' as VoiceStatus, currentHandlerId: 'other' }),
      ),
    ).not.toContain('ESCALATE');
  });

  it('lets the upper tier remind the holder below and assign, without going up again', () => {
    const joined = voice({
      status: 'RESPONDED' as VoiceStatus,
      tierLevel: 'SECTION_HEAD',
      tierHolderIds: ['leader', 'head'],
      tierLowerHolderIds: ['leader'],
      tierHolderResponded: true,
      tierPath: ['GROUP_LEADER', 'SECTION_HEAD', 'MANAGER'],
      sectionHasGroupLeader: true,
      hasConversation: true,
    });
    expect(computeAvailableActions(actor(['SECTION_HEAD'], 'head'), joined)).toEqual([
      'PROCEED',
      'ASSIGN',
      'REMIND',
      'MESSAGE',
      'CHANGE_SEVERITY',
    ]);
    expect(computeAvailableActions(actor(['GROUP_LEADER'], 'leader'), joined)).toEqual([
      'PROCEED',
      'MESSAGE',
      'CHANGE_SEVERITY',
    ]);
    // A Section Head only assigns when their Section has a Group Leader.
    expect(
      computeAvailableActions(actor(['SECTION_HEAD'], 'head'), {
        ...joined,
        sectionHasGroupLeader: false,
      }),
    ).not.toContain('ASSIGN');
  });

  it('keeps every level the Voice went past acting at its own level, except Naikkan', () => {
    // Nobody answered at the Group Leader or the Section Head: now at the Manager.
    const missed = voice({
      status: 'OPEN' as VoiceStatus,
      tierLevel: 'MANAGER',
      tierHolderIds: ['leader', 'head', 'manager'],
      tierLowerHolderIds: ['leader', 'head'],
      tierHolderResponded: false,
      tierPath: ['GROUP_LEADER', 'SECTION_HEAD', 'MANAGER', 'DIVISION'],
      sectionHasGroupLeader: true,
    });
    expect(computeAvailableActions(actor(['MANAGER'], 'manager'), missed)).toEqual([
      'RESPOND',
      'ASSIGN',
      'HANDOVER',
      'ESCALATE',
      'REMIND',
      'CHANGE_SEVERITY',
    ]);
    expect(computeAvailableActions(actor(['SECTION_HEAD'], 'head'), missed)).toEqual([
      'RESPOND',
      'ASSIGN',
      'CHANGE_SEVERITY',
    ]);
    expect(computeAvailableActions(actor(['GROUP_LEADER'], 'leader'), missed)).toEqual([
      'RESPOND',
      'CHANGE_SEVERITY',
    ]);
    expect(actingTierLevel(actor(['SECTION_HEAD'], 'head'), missed)).toBe('SECTION_HEAD');
    expect(actingTierLevel(actor(['MANAGER'], 'manager'), missed)).toBe('MANAGER');
  });

  it('keeps a leader who raised the Voice by hand in the chat without lifecycle actions', () => {
    const raised = voice({
      status: 'RESPONDED' as VoiceStatus,
      tierLevel: 'SECTION_HEAD',
      tierHolderIds: ['head'],
      tierParticipantIds: ['leader'],
      hasConversation: true,
    });
    expect(computeAvailableActions(actor(['GROUP_LEADER'], 'leader'), raised)).toEqual(['MESSAGE']);
    expect(
      computeAvailableActions(actor(['GROUP_LEADER'], 'leader'), {
        ...raised,
        status: 'CLOSED' as VoiceStatus,
      }),
    ).toEqual([]);
  });

  it('gives a substitute the away leader’s actions, including closing as PIC', () => {
    const substitute = { ...actor(['SECTION_HEAD'], 'head'), actingFor: ['leader'] };
    expect(
      computeAvailableActions(
        substitute,
        voice({ tierLevel: 'GROUP_LEADER', tierHolderIds: ['leader'] }),
      ),
    ).toEqual(['RESPOND', 'CHANGE_SEVERITY']);
    expect(
      computeAvailableActions(
        substitute,
        voice({ status: 'IN_PROGRESS' as VoiceStatus, currentHandlerId: 'leader' }),
      ),
    ).toContain('CLOSE');
    expect(
      computeAvailableActions(
        actor(['SECTION_HEAD'], 'head'),
        voice({ currentHandlerId: 'leader' }),
      ),
    ).toEqual([]);
  });

  it('allows a severity change only before the Voice is processed and never to the reporter', () => {
    const owner = actor(['MANAGER'], 'owner');
    expect(computeAvailableActions(owner, voice())).toContain('CHANGE_SEVERITY');
    expect(computeAvailableActions(owner, voice({ status: 'RESPONDED' as VoiceStatus }))).toContain(
      'CHANGE_SEVERITY',
    );
    expect(
      computeAvailableActions(
        owner,
        voice({ status: 'IN_PROGRESS' as VoiceStatus, currentHandlerId: 'owner' }),
      ),
    ).not.toContain('CHANGE_SEVERITY');
    expect(
      computeAvailableActions(actor(['MEMBER'], 'reporter'), voice({ reporterId: 'reporter' })),
    ).not.toContain('CHANGE_SEVERITY');
  });

  it('keeps handover available after the response until someone processes or is assigned', () => {
    const responded = computeAvailableActions(
      actor(['MANAGER'], 'owner'),
      voice({ status: 'RESPONDED' as VoiceStatus, hasConversation: true }),
    );
    expect(responded).toEqual(expect.arrayContaining(['PROCEED', 'ASSIGN', 'HANDOVER', 'MESSAGE']));
    expect(
      computeAvailableActions(
        actor(['MANAGER'], 'owner'),
        voice({ status: 'IN_PROGRESS' as VoiceStatus, currentHandlerId: 'owner' }),
      ),
    ).not.toContain('HANDOVER');
    expect(
      computeAvailableActions(
        actor(['SECTION_HEAD'], 'owner'),
        voice({ status: 'RESPONDED' as VoiceStatus }),
      ),
    ).not.toContain('HANDOVER');
  });

  it('offers close to the processing PIC and message when a conversation exists', () => {
    const result = computeAvailableActions(
      actor(['MANAGER'], 'owner'),
      voice({
        status: 'IN_PROGRESS' as VoiceStatus,
        currentHandlerId: 'owner',
        hasConversation: true,
      }),
    );
    expect(result).toContain('CLOSE');
    expect(result).toContain('MESSAGE');
    expect(result).not.toContain('PROCEED');
  });

  it('keeps close away from a superior when a Section Head is the PIC', () => {
    const inProgress = voice({
      status: 'IN_PROGRESS' as VoiceStatus,
      currentHandlerId: 'handler',
      handlerType: 'SECTION_HEAD' as HandlerType,
      hasConversation: true,
    });
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), inProgress)).not.toContain('CLOSE');
    expect(computeAvailableActions(actor(['SECTION_HEAD'], 'handler'), inProgress)).toContain(
      'CLOSE',
    );
  });

  it('keeps older Voices without a recorded PIC closable by the route owner', () => {
    const legacy = voice({ status: 'IN_PROGRESS' as VoiceStatus });
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), legacy)).toContain('CLOSE');
    expect(computeAvailableActions(actor(['MANAGER'], 'other'), legacy)).not.toContain('CLOSE');
  });

  it('lets the assigning superior take over only from an inactive PIC', () => {
    const assigned = (handlerInactive: boolean, status = 'IN_PROGRESS') =>
      voice({
        status: status as VoiceStatus,
        currentHandlerId: 'handler',
        handlerType: 'SECTION_HEAD' as HandlerType,
        handlerInactive,
      });
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), assigned(true))).toContain(
      'TAKE_OVER',
    );
    expect(
      computeAvailableActions(actor(['MANAGER'], 'owner'), assigned(true, 'RESPONDED')),
    ).toContain('TAKE_OVER');
    expect(computeAvailableActions(actor(['MANAGER'], 'owner'), assigned(false))).not.toContain(
      'TAKE_OVER',
    );
    expect(
      computeAvailableActions(actor(['MANAGER'], 'owner'), assigned(true, 'CLOSED')),
    ).not.toContain('TAKE_OVER');
    expect(computeAvailableActions(actor(['SECTION_HEAD'], 'other'), assigned(true))).not.toContain(
      'TAKE_OVER',
    );
  });

  it('denies action to a manager who is not route owner or handler', () => {
    const result = computeAvailableActions(actor(['MANAGER'], 'stranger'), voice());
    expect(result).toEqual([]);
  });

  it.each([
    ['Section Head', actor(['SECTION_HEAD'], 'owner'), voice()],
    [
      'Union Head',
      actor(['UNION_HEAD'], 'owner'),
      voice({ visibility: 'PRIVATE' as VoiceVisibility }),
    ],
    ['reporter', actor(['MEMBER'], 'reporter'), voice()],
    ['unrelated Manager', actor(['MANAGER'], 'other'), voice()],
    [
      'Manager once a PIC is assigned',
      actor(['MANAGER'], 'owner'),
      voice({ status: 'RESPONDED' as VoiceStatus, currentHandlerId: 'handler' }),
    ],
    [
      'Manager while in progress',
      actor(['MANAGER'], 'owner'),
      voice({ status: 'IN_PROGRESS' as VoiceStatus }),
    ],
    [
      'Manager after closure',
      actor(['MANAGER'], 'owner'),
      voice({ status: 'CLOSED' as VoiceStatus }),
    ],
  ])('does not expose handover to %s', (_label, testActor, testVoice) => {
    expect(computeAvailableActions(testActor, testVoice)).not.toContain('HANDOVER');
  });

  it('gives the reporter message only after verification begins, and rate on an unrated closure', () => {
    const replyer = actor(['MEMBER'], 'reporter');
    const closed = computeAvailableActions(
      replyer,
      voice({
        status: 'CLOSED' as VoiceStatus,
        reporterId: 'reporter',
        closureCycles: [{ reopenedAt: null }],
      }),
    );
    expect(closed).toContain('RATE');
    // Reopen is never a standalone action: it rides atomically on a low rating.
    expect(closed).not.toContain('REOPEN');
    const open = computeAvailableActions(replyer, voice({ reporterId: 'reporter' }));
    expect(open).not.toContain('MESSAGE');
    const verification = computeAvailableActions(
      replyer,
      voice({ reporterId: 'reporter', status: 'RESPONDED' as VoiceStatus }),
    );
    expect(verification).not.toContain('MESSAGE');
  });

  it('stops offering rate once the closure cycle has a rating', () => {
    const pending = voice({
      status: 'CLOSED' as VoiceStatus,
      reporterId: 'reporter',
      closureCycles: [{ reopenedAt: null, rating: { score: 4 } }],
    });
    const result = computeAvailableActions(actor(['MEMBER'], 'reporter'), pending);
    expect(result).not.toContain('RATE');
    expect(result).not.toContain('REOPEN');
  });

  it('lets the Komite (Union Head) handle every Private Voice itself, without assigning', () => {
    const result = computeAvailableActions(
      actor(['UNION_HEAD'], 'unionHead'),
      voice({
        visibility: 'PRIVATE' as VoiceVisibility,
        routeOwnerId: 'unionHead',
        handlerType: 'UNION_HEAD' as HandlerType,
      }),
    );
    expect(result).toContain('RESPOND');
    expect(result).not.toContain('ASSIGN');
  });

  it('does not expose assign control to a Section Head', () => {
    const result = computeAvailableActions(
      actor(['SECTION_HEAD', 'MEMBER'], 'handler'),
      voice({
        status: 'OPEN' as VoiceStatus,
        currentHandlerId: 'handler',
      }),
    );
    expect(result).toContain('RESPOND');
    expect(result).not.toContain('ASSIGN');
  });

  it('returns no actions on CLOSED for a handler', () => {
    const result = computeAvailableActions(
      actor(['MANAGER'], 'owner'),
      voice({ status: 'CLOSED' as VoiceStatus }),
    );
    expect(result).toEqual([]);
  });
});

describe('Closure approval (ADR-0069)', () => {
  const processing = (overrides: Partial<ActionableVoice> = {}) =>
    voice({
      status: 'IN_PROGRESS' as VoiceStatus,
      currentHandlerId: 'handler',
      hasHandlingTarget: true,
      hasConversation: true,
      ...overrides,
    });

  it('lets the PIC close Low and report Medium and above done below the closing level', () => {
    const gl = actor(['GROUP_LEADER'], 'handler');
    expect(computeAvailableActions(gl, processing({ severity: 'LOW' }))).toContain('CLOSE');
    for (const severity of ['MEDIUM', 'HIGH', 'CRITICAL'] as const) {
      const result = computeAvailableActions(gl, processing({ severity }));
      expect(result).toContain('REPORT_DONE');
      expect(result).not.toContain('CLOSE');
    }
  });

  it('lets a PIC at or above the closing level close directly', () => {
    const manager = actor(['MANAGER'], 'handler');
    expect(computeAvailableActions(manager, processing({ severity: 'HIGH' }))).toContain('CLOSE');
    expect(computeAvailableActions(manager, processing({ severity: 'CRITICAL' }))).toContain(
      'REPORT_DONE',
    );
    const division = actor(['DIVISION_LEADERSHIP'], 'handler');
    expect(computeAvailableActions(division, processing({ severity: 'CRITICAL' }))).toContain(
      'CLOSE',
    );
  });

  it('waits for the approvers once reported, and only they approve or return', () => {
    const reported = processing({
      severity: 'MEDIUM',
      closureReportedById: 'handler',
      closureApproverIds: ['section-head'],
    });
    const pic = computeAvailableActions(actor(['GROUP_LEADER'], 'handler'), reported);
    expect(pic).not.toContain('REPORT_DONE');
    expect(pic).not.toContain('CLOSE');
    expect(pic).not.toContain('SET_TARGET');
    expect(computeAvailableActions(actor(['SECTION_HEAD'], 'section-head'), reported)).toEqual(
      expect.arrayContaining(['APPROVE_CLOSURE', 'RETURN_CLOSURE']),
    );
    expect(computeAvailableActions(actor(['MANAGER'], 'manager'), reported)).not.toContain(
      'APPROVE_CLOSURE',
    );
  });

  it('keeps Private closure with the Komite alone', () => {
    const privateVoice = processing({ visibility: 'PRIVATE' as VoiceVisibility, severity: 'HIGH' });
    expect(computeAvailableActions(actor(['UNION_HEAD'], 'komite'), privateVoice)).toContain(
      'CLOSE',
    );
    expect(
      computeAvailableActions(actor(['UNION_OFFICER'], 'handler'), privateVoice),
    ).not.toContain('CLOSE');
  });
});
