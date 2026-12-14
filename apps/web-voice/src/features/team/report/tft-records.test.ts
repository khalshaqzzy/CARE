import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TftReportForbiddenError } from './tft-authorization';
import {
  ACCESS_MESSAGES,
  TftAccessError,
  TftObligationTakenError,
  exceptionDateProblem,
  obligationState,
  recordAccess,
} from './tft-records';
import { SAMPLE_UNITS } from './tft-report-options';
import { createMockTftReportService } from './tft-report-service';
import type { TftReportInput } from './tft-report-types';

/** The signed-in account plus the simulated Admin flag (`TftViewer`). */
type TftViewer = { id: string; admin: boolean };

// Wednesday 25 November 2026, 10:00 local: Manager Lunch's scheduled day.
const START = new Date(2026, 10, 25, 10, 0);
const HOUR = 3_600_000;
const DEPT1 = SAMPLE_UNITS['manager-lunch'][0]!;
const DEPT2 = SAMPLE_UNITS['manager-lunch'][1]!;
const OWNER: TftViewer = { id: 'account-owner', admin: false };
const OTHER: TftViewer = { id: 'account-other', admin: false };
const ADMIN: TftViewer = { id: 'account-admin', admin: true };

const photo = () => new File(['x'], 'foto.jpg', { type: 'image/jpeg' });
const lunch = (overrides: Partial<TftReportInput> = {}): TftReportInput => ({
  activityId: 'manager-lunch',
  unit: DEPT1,
  date: '2026-11-25',
  shift: null,
  location: {
    areaId: 'krw12',
    areaName: 'Karawang 1 & 2',
    placeId: 'canteen-krw1-staff',
    placeName: 'Kantin Staff',
  },
  topics: [],
  summary: 'Makan siang bersama tim.',
  showSummaryInFeed: true,
  photos: [photo()],
  ...overrides,
});

function setup(role: 'manager' | 'member' = 'manager') {
  let clock = START;
  let viewer: TftViewer | null = OWNER;
  const service = createMockTftReportService({
    delayMs: 0,
    role,
    sampleParticipation: false,
    now: () => clock,
    viewer: () => viewer,
    reporter: () => ({ name: viewer?.admin ? 'Admin CARE' : 'Pelapor', unitName: null }),
  });
  return {
    service,
    as: (next: TftViewer | null) => {
      viewer = next;
    },
    at: (date: Date) => {
      clock = date;
    },
    later: (hours: number) => {
      clock = new Date(clock.getTime() + hours * HOUR);
    },
  };
}

/** Manager Lunch obligations of Plant GA & S-HE Dept on 25 November. */
const dept1Lunch = async (service: ReturnType<typeof setup>['service']) => {
  const result = await service.getMonitoring({
    period: { kind: 'range', from: '2026-11-25', to: '2026-11-25' },
    unitId: DEPT1.id,
    activities: ['manager-lunch'],
  });
  return { totals: result.totals, rate: result.rate };
};

beforeEach(() => {
  let next = 0;
  URL.createObjectURL = vi.fn(() => `blob:photo-${(next += 1)}`);
});
afterEach(() => vi.restoreAllMocks());

describe('recordAccess (ownership and the 24-hour window)', () => {
  const record = { ownerId: OWNER.id, submittedAt: START.toISOString(), kind: 'report' as const };

  it('lets the owner act until 24 hours after the ORIGINAL submission', () => {
    expect(recordAccess('edit', record, OWNER, new Date(START.getTime() + 23.9 * HOUR))).toEqual({
      allowed: true,
    });
    expect(recordAccess('edit', record, OWNER, new Date(START.getTime() + 24 * HOUR))).toEqual({
      allowed: false,
      reason:
        'Laporan hanya dapat diubah dalam waktu 24 jam setelah dikirim. Hubungi Admin untuk melakukan perubahan.',
    });
    expect(recordAccess('delete', record, OWNER, new Date(START.getTime() + 30 * HOUR))).toEqual({
      allowed: false,
      reason: ACCESS_MESSAGES.deleteWindow,
    });
  });

  it('refuses other people, allows Admin, and closes assessed explanations to their owner', () => {
    expect(recordAccess('edit', record, OTHER, START).allowed).toBe(false);
    expect(recordAccess('edit', record, null, START).allowed).toBe(false);
    expect(recordAccess('edit', record, ADMIN, new Date(START.getTime() + 99 * HOUR))).toEqual({
      allowed: true,
    });
    const assessed = {
      ...record,
      kind: 'exception' as const,
      assessment: { outcome: 'terlaksana' as const, reason: 'Oke', by: 'Admin', at: '' },
    };
    expect(recordAccess('edit', assessed, OWNER, START)).toEqual({
      allowed: false,
      reason: ACCESS_MESSAGES.assessed,
    });
    expect(recordAccess('edit', { ...record, deleted: true }, ADMIN, START).allowed).toBe(false);
  });
});

describe('Edit Laporan (service guard)', () => {
  it('keeps identity, activity, owner and submission time, and records what changed', async () => {
    const { service, later } = setup();
    const receipt = await service.submit(lunch());
    later(5);
    const updated = await service.updateReport(receipt.id, {
      unit: DEPT2,
      date: '2026-11-24',
      shift: null,
      location: lunch().location,
      topics: [],
      summary: 'Diskusi rencana kerja.',
      showSummaryInFeed: true,
      keptPhotos: [],
      newPhotos: [photo(), photo()],
    });
    expect(updated).toMatchObject({
      id: receipt.id,
      submittedAt: receipt.submittedAt,
      edited: true,
    });
    const item = await service.getFeedItem(receipt.id);
    expect(item).toMatchObject({
      id: receipt.id,
      activityId: 'manager-lunch',
      ownerId: OWNER.id,
      submittedAt: receipt.submittedAt,
      unitName: DEPT2.name,
      date: '2026-11-24',
      summary: 'Diskusi rencana kerja.',
    });
    expect(item?.photos).toHaveLength(2);
    const record = service.records.find((entry) => entry.id === receipt.id)!;
    expect(record.history.map((entry) => entry.action)).toEqual(['dikirim', 'diubah']);
    expect(record.history[1]!.changes?.map((change) => change.field)).toEqual([
      'Unit',
      'Tanggal',
      'Ringkasan',
      'Foto',
    ]);
  });

  it('refuses the owner after 24 hours with the agreed message, even when the edit started earlier', async () => {
    const { service, later } = setup();
    const receipt = await service.submit(lunch());
    const editable = await service.getEditable(receipt.id);
    later(24);
    await expect(
      service.updateReport(receipt.id, {
        ...lunch(),
        keptPhotos: editable!.photos,
        newPhotos: [],
      }),
    ).rejects.toThrow(ACCESS_MESSAGES.editWindow);
  });

  it('refuses another person and keeps the photo limit and the owner’s reporting authority', async () => {
    const { service, as } = setup();
    const receipt = await service.submit(lunch());
    const kept = (await service.getEditable(receipt.id))!.photos;
    as(OTHER);
    await expect(
      service.updateReport(receipt.id, { ...lunch(), keptPhotos: kept, newPhotos: [] }),
    ).rejects.toBeInstanceOf(TftAccessError);
    as(OWNER);
    await expect(
      service.updateReport(receipt.id, {
        ...lunch(),
        keptPhotos: kept,
        newPhotos: [photo(), photo(), photo()],
      }),
    ).rejects.toThrow('Photo count out of range');
  });

  it('lets Admin correct after the window, with a mandatory reason in the history', async () => {
    const { service, as, later } = setup();
    const receipt = await service.submit(lunch());
    const kept = (await service.getEditable(receipt.id))!.photos;
    later(48);
    as(ADMIN);
    const update = { ...lunch(), summary: 'Dikoreksi Admin.', keptPhotos: kept, newPhotos: [] };
    await expect(service.updateReport(receipt.id, update)).rejects.toThrow('Alasan wajib diisi.');
    await service.updateReport(receipt.id, { ...update, reason: 'Salah ketik ringkasan.' });
    const record = service.records.find((entry) => entry.id === receipt.id)!;
    expect(record.history.at(-1)).toMatchObject({
      action: 'diubah',
      actor: { id: ADMIN.id, admin: true },
      reason: 'Salah ketik ringkasan.',
    });
  });

  it('refuses a member without reporting authority even on their own report', async () => {
    const { service } = setup('member');
    await expect(service.submit(lunch())).rejects.toBeInstanceOf(TftReportForbiddenError);
  });
});

describe('Hapus Laporan (soft delete) and completion', () => {
  it('hides a deleted report everywhere but keeps it, with its history, for Admin', async () => {
    const { service, as } = setup();
    const receipt = await service.submit(lunch());
    await service.deleteRecord(receipt.id);
    expect(await service.getFeedItem(receipt.id)).toBeNull();
    expect((await service.listFeed()).some((item) => item.id === receipt.id)).toBe(false);
    expect((await service.listFeed({ scope: 'mine' })).length).toBe(0);
    await expect(service.deleteRecord(receipt.id)).rejects.toBeInstanceOf(TftAccessError);
    await expect(service.listRecords()).rejects.toBeInstanceOf(TftAccessError);
    as(ADMIN);
    const [record] = await service.listRecords({ includeDeleted: true });
    expect(record).toMatchObject({ id: receipt.id, deleted: { by: 'Pelapor', reason: null } });
    expect(record!.history.map((entry) => entry.action)).toEqual(['dikirim', 'dihapus']);
    expect(await service.listRecords()).toHaveLength(0);
  });

  it('refuses the owner after 24 hours; Admin deletes with a reason', async () => {
    const { service, as, later } = setup();
    const receipt = await service.submit(lunch());
    later(25);
    await expect(service.deleteRecord(receipt.id)).rejects.toThrow(ACCESS_MESSAGES.deleteWindow);
    as(ADMIN);
    await expect(service.deleteRecord(receipt.id)).rejects.toThrow('Alasan wajib diisi.');
    await service.deleteRecord(receipt.id, 'Laporan ganda.');
    expect(service.records[0]!.deleted).toMatchObject({ reason: 'Laporan ganda.' });
  });

  it('counts one completion per unit and week, and keeps it while another valid report remains', async () => {
    const { service } = setup();
    expect(await dept1Lunch(service)).toMatchObject({ totals: { dueToday: 1 }, rate: null });
    const first = await service.submit(lunch());
    const second = await service.submit(lunch({ date: '2026-11-23' }));
    expect(await dept1Lunch(service)).toMatchObject({ totals: { done: 1, dueToday: 0 }, rate: 1 });
    await service.deleteRecord(first.id);
    expect(await dept1Lunch(service)).toMatchObject({ totals: { done: 1 }, rate: 1 });
    await service.deleteRecord(second.id);
    // Back to the scheduled-date rule: due today, not yet in the rate.
    expect(await dept1Lunch(service)).toMatchObject({
      totals: { done: 0, dueToday: 1 },
      rate: null,
    });
  });
});

describe('Tidak Ada Kegiatan and Admin assessment', () => {
  const explanation = {
    activityId: 'manager-lunch' as const,
    unit: DEPT1,
    date: '2026-11-25',
    reason: 'Seluruh tim mengikuti pelatihan di luar plant.',
  };

  it('validates the reason, the scheduled date and the authority', async () => {
    const { service } = setup();
    await expect(service.submitException({ ...explanation, reason: '   ' })).rejects.toThrow(
      'Tuliskan alasan',
    );
    await expect(
      service.submitException({ ...explanation, reason: 'x'.repeat(301) }),
    ).rejects.toThrow('Alasan maksimal 300 karakter.');
    await expect(service.submitException({ ...explanation, date: '2026-11-24' })).rejects.toThrow(
      'Pilih tanggal hari Rabu.',
    );
    await expect(service.submitException({ ...explanation, date: '2026-12-09' })).rejects.toThrow(
      'sampai jadwal berikutnya',
    );
    const member = setup('member').service;
    await expect(member.submitException(explanation)).rejects.toBeInstanceOf(
      TftReportForbiddenError,
    );
  });

  it('accepts a short reason (BL-06) and any past scheduled date (BL-05)', async () => {
    const { service } = setup();
    // No minimum length; 300 characters exactly is allowed.
    await expect(
      service.submitException({ ...explanation, reason: 'Libur' }),
    ).resolves.toMatchObject({ status: 'PENDING_REVIEW' });
    // Far beyond 12 weeks back.
    await expect(
      service.submitException({ ...explanation, date: '2026-01-07', reason: 'x'.repeat(300) }),
    ).resolves.toMatchObject({ status: 'PENDING_REVIEW' });
  });

  it('limits advance explanations to the next scheduled date', () => {
    expect(exceptionDateProblem('manager-lunch', '2026-11-25', '2026-11-25')).toBeNull();
    expect(exceptionDateProblem('jumat-bersih', '2026-12-04', '2026-11-28')).toBeNull();
    expect(exceptionDateProblem('jumat-bersih', '2026-12-11', '2026-11-28')).toMatch(
      'sampai jadwal berikutnya',
    );
    expect(exceptionDateProblem('jumat-bersih', null, '2026-11-28')).toMatch('DD/MM/YYYY');
  });

  it('sends a moved assessed explanation back to review, keeping the old assessment (BL-02)', async () => {
    const { service, as } = setup();
    const receipt = await service.submitException(explanation);
    as(ADMIN);
    await service.assessException(receipt.id, { outcome: 'pengecualian', reason: 'Plant tutup.' });
    expect((await dept1Lunch(service)).rate).toBeNull();
    // A reason-only correction keeps the assessment.
    await service.updateException(receipt.id, {
      unit: DEPT1,
      date: explanation.date,
      reason: 'Plant tutup karena banjir.',
      adminReason: 'Perjelas alasan.',
    });
    expect((await service.getRecord(receipt.id))!.assessment?.outcome).toBe('pengecualian');
    // Moving it to another unit never transfers the assessment.
    const moved = await service.updateException(receipt.id, {
      unit: DEPT2,
      date: explanation.date,
      reason: 'Plant tutup karena banjir.',
      adminReason: 'Salah unit.',
    });
    expect(moved.status).toBe('PENDING_REVIEW');
    const record = (await service.getRecord(receipt.id))!;
    expect(record.assessment).toBeNull();
    expect(record.history.at(-1)).toMatchObject({
      action: 'diubah',
      previous: 'Pengecualian',
      next: 'Menunggu Peninjauan',
      reason: 'Salah unit.',
    });
    // DEPT1 no longer exempt: back to the scheduled-date rule (due today).
    expect(await dept1Lunch(service)).toMatchObject({ totals: { dueToday: 1 }, rate: null });
    expect((await service.listRecords({ review: 'menunggu' })).map((item) => item.id)).toContain(
      receipt.id,
    );
  });

  it('waits for review without completing; every outcome then follows the agreed table', async () => {
    const { service, as } = setup();
    const receipt = await service.submitException(explanation);
    expect(receipt).toMatchObject({ status: 'PENDING_REVIEW', kind: 'exception' });
    const item = await service.getFeedItem(receipt.id);
    expect(item?.exception).toMatchObject({ status: 'menunggu', assessment: null });
    // Pending: the scheduled-date rule still applies (due today, not in the rate).
    expect(await dept1Lunch(service)).toMatchObject({
      totals: { done: 0, dueToday: 1 },
      rate: null,
    });
    // Explanations stay out of Semua Aktivitas and away from other people.
    expect((await service.listFeed()).some((entry) => entry.id === receipt.id)).toBe(false);
    expect((await service.listFeed({ scope: 'mine' }))[0]?.id).toBe(receipt.id);
    as(OTHER);
    expect(await service.getFeedItem(receipt.id)).toBeNull();

    as(ADMIN);
    await expect(
      service.assessException(receipt.id, { outcome: 'terlaksana', reason: ' ' }),
    ).rejects.toThrow('Alasan wajib diisi.');
    await service.assessException(receipt.id, { outcome: 'terlaksana', reason: 'Terbukti.' });
    expect(await dept1Lunch(service)).toMatchObject({ totals: { done: 1, overdue: 0 }, rate: 1 });
    await service.assessException(receipt.id, {
      outcome: 'tidak-terlaksana',
      reason: 'Tidak sah.',
    });
    // Counted as applicable even before the scheduled day ends.
    expect(await dept1Lunch(service)).toMatchObject({
      totals: { done: 0, overdue: 1, dueToday: 0 },
      rate: 0,
    });
    await service.assessException(receipt.id, { outcome: 'pengecualian', reason: 'Plant tutup.' });
    // Removed from the target: nothing applicable, so N/A (not 100 %).
    expect(await dept1Lunch(service)).toEqual({
      totals: { done: 0, overdue: 0, dueToday: 0, upcoming: 0 },
      rate: null,
    });
    const history = (await service.getRecord(receipt.id))!.history;
    expect(history.map((entry) => [entry.action, entry.previous, entry.next])).toEqual([
      ['dikirim', undefined, 'Menunggu Peninjauan'],
      ['dinilai', 'Menunggu Peninjauan', 'Terlaksana'],
      ['dinilai', 'Terlaksana', 'Tidak Terlaksana'],
      ['dinilai', 'Tidak Terlaksana', 'Pengecualian'],
    ]);
  });

  it('never counts one obligation twice: a valid report decides it over any explanation', async () => {
    const { service, as } = setup();
    const exception = await service.submitException(explanation);
    await expect(service.submitException(explanation)).rejects.toBeInstanceOf(
      TftObligationTakenError,
    );
    as(ADMIN);
    await service.assessException(exception.id, {
      outcome: 'tidak-terlaksana',
      reason: 'Tidak sah.',
    });
    as(OWNER);
    const report = await service.submit(lunch());
    expect(await dept1Lunch(service)).toMatchObject({ totals: { done: 1, overdue: 0 }, rate: 1 });
    await service.deleteRecord(report.id);
    // The assessment applies again once the report is gone.
    expect(await dept1Lunch(service)).toMatchObject({ totals: { done: 0, overdue: 1 }, rate: 0 });
    // A report already in the week blocks a new explanation.
    await service.submit(lunch({ unit: DEPT2 }));
    await expect(service.submitException({ ...explanation, unit: DEPT2 })).rejects.toBeInstanceOf(
      TftObligationTakenError,
    );
  });

  it('obligationState ignores deleted records and other weeks', () => {
    const base = {
      kind: 'report' as const,
      unitId: 'u',
      activityId: 'manager-lunch' as const,
      date: '2026-11-25',
      deleted: false,
      assessment: null,
    };
    expect(obligationState([base], 'u', 'manager-lunch', '2026-11-27')).toBe('done');
    expect(obligationState([{ ...base, deleted: true }], 'u', 'manager-lunch', '2026-11-25')).toBe(
      null,
    );
    expect(obligationState([base], 'u', 'manager-lunch', '2026-12-02')).toBe(null);
    expect(
      obligationState([{ ...base, kind: 'exception' }], 'u', 'manager-lunch', '2026-11-25'),
    ).toBe('pending');
  });

  it('closes an assessed explanation to its owner; edits keep it pending otherwise', async () => {
    const { service, as } = setup();
    const receipt = await service.submitException(explanation);
    await service.updateException(receipt.id, {
      unit: DEPT1,
      date: '2026-11-18',
      reason: 'Tim sedang audit eksternal sepanjang minggu.',
    });
    expect((await service.getFeedItem(receipt.id))?.exception?.status).toBe('menunggu');
    as(ADMIN);
    await service.assessException(receipt.id, { outcome: 'pengecualian', reason: 'Audit resmi.' });
    as(OWNER);
    await expect(
      service.updateException(receipt.id, {
        unit: DEPT1,
        date: '2026-11-18',
        reason: 'Ubah lagi alasannya.',
      }),
    ).rejects.toThrow(ACCESS_MESSAGES.assessed);
    await expect(service.deleteRecord(receipt.id)).rejects.toThrow(ACCESS_MESSAGES.assessed);
  });
});

describe('TFT notifications', () => {
  const remindersFor = async (service: ReturnType<typeof setup>['service'], date: string) =>
    (await service.listNotifications()).filter(
      (item) => item.category === 'pengingat' && item.body.includes(date),
    );

  it('creates due reminders for authorized units once, and stops when answered', async () => {
    const { service, at } = setup();
    const today = await remindersFor(service, '25/11/2026');
    const lunchDept1 = today.filter((item) => item.body.startsWith(DEPT1.name));
    expect(lunchDept1.map((item) => item.title)).toEqual([
      'Hari ini: Manager Lunch with Team',
      'Besok: Manager Lunch with Team',
    ]);
    // Reading again never duplicates.
    expect(await remindersFor(service, '25/11/2026')).toHaveLength(today.length);
    await service.submit(lunch());
    at(new Date(2026, 10, 26, 8, 0));
    const next = await remindersFor(service, '25/11/2026');
    expect(
      next.filter((item) => item.title.includes('belum dilaporkan')).map((item) => item.body),
    ).toEqual([expect.stringContaining(DEPT2.name)]);
  });

  it('reassesses H+1 after a deletion', async () => {
    const { service, at } = setup();
    const report = await service.submit(lunch());
    await service.deleteRecord(report.id);
    at(new Date(2026, 10, 26, 8, 0));
    const overdue = (await remindersFor(service, '25/11/2026')).filter(
      (item) => item.title === 'Manager Lunch with Team belum dilaporkan',
    );
    expect(overdue.map((item) => item.body.split(' · ')[0]).sort()).toEqual(
      [DEPT1.name, DEPT2.name].sort(),
    );
  });

  it('sends no reminders to people without reporting authority', async () => {
    const { service } = setup('member');
    expect(await service.listNotifications()).toHaveLength(0);
  });

  it('keeps read state per notification and marks all as read', async () => {
    const { service } = setup();
    const [first] = await service.listNotifications();
    await service.setNotificationRead(first!.id, true);
    expect(
      (await service.listNotifications()).find((item) => item.id === first!.id)?.readAt,
    ).toBeTruthy();
    await service.setNotificationRead(first!.id, false);
    expect(
      (await service.listNotifications()).find((item) => item.id === first!.id)?.readAt,
    ).toBeNull();
    await service.markAllNotificationsRead();
    expect((await service.listNotifications()).every((item) => item.readAt)).toBe(true);
  });

  it('tells Admin about new explanations and changes to assessed ones, and the owner about the result', async () => {
    const { service, as } = setup();
    const receipt = await service.submitException({
      activityId: 'manager-lunch',
      unit: DEPT1,
      date: '2026-11-25',
      reason: 'Seluruh tim mengikuti pelatihan di luar plant.',
    });
    expect((await service.listNotifications()).some((item) => item.category === 'peninjauan')).toBe(
      false,
    );
    as(ADMIN);
    const review = (await service.listNotifications()).filter(
      (item) => item.category === 'peninjauan',
    );
    expect(review.map((item) => [item.title, item.link])).toEqual([
      ['Keterangan baru menunggu peninjauan', `/time-for-team/admin/${receipt.id}`],
    ]);
    await service.assessException(receipt.id, {
      outcome: 'pengecualian',
      reason: 'Pelatihan resmi.',
    });
    as(OWNER);
    const result = (await service.listNotifications()).filter(
      (item) => item.category === 'peninjauan',
    );
    expect(result.map((item) => item.title)).toEqual(['Keterangan Anda ditinjau: Pengecualian']);
    expect(result[0]!.link).toBe(`/time-for-team/aktivitas/${receipt.id}`);
    // A report for the same obligation now overrides Admin's assessment: Admin hears of it.
    await service.submit(lunch());
    as(ADMIN);
    expect((await service.listNotifications()).map((item) => item.title)).toContain(
      'Perubahan memengaruhi penilaian',
    );
  });
});
