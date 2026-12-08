/**
 * LOCAL DEVELOPMENT ONLY: a synthetic organization with Time for Team history,
 * for the integrated TFT preview. Every name, unit and number is fictional (no
 * real NoReg, no HR workbook). Refuses to run unless the database is on this
 * machine and NODE_ENV is development or test. It REPLACES the organization,
 * accounts and TFT data of that local database.
 *
 *   CARE_ENV_FILE=../../.cache/tft-api.env npx tsx scripts/seed-tft-local.ts
 *
 * Test sign-in for every seeded account: the username below and
 * TFT_LOCAL_PASSWORD (default "tft-lokal-2026"). Accounts:
 *   99000001 Director          99000002 Division Head PAD
 *   99000003 Division Head PRD 99000004 Division Head QLT
 *   99000010 Dept Head GA      99000011 Section Head GA Service
 *   99000012 Section Head Facility  99000013 Group Leader GA  99000014 Member GA
 *   99000020 Default PIC Safety & Health (no Department Head there)
 *   99000021 Section Head Safety
 *   99000030 Dept Head Assembly     99000031 Section Head Assy Line 1
 *   99000032 Member Assy Line 2 (section without a Section Head)
 *   99000040 Dept Head Painting     99000041 Section Head Paint Shop
 *   99000050 Dept Head Quality      99000051 Section Head Inspection
 *   99000060 Global PIC (no TFT scope)
 *   tft-admin    CARE Admin          tft-divadmin  Division Admin (PAD, read-only)
 */
import {
  AccountKind,
  AttachmentPurpose,
  AttachmentState,
  PrismaClient,
  RouteKind,
  TftActivity,
  TftAssessmentOutcome,
  TftHistoryAction,
  TftRecordKind,
  TftShift,
  TftUnitLevel,
} from '@prisma/client';
import { hash } from 'argon2';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { loadLocalEnv } from '../src/load-local-env';

loadLocalEnv();

const PASSWORD = process.env.TFT_LOCAL_PASSWORD ?? 'tft-lokal-2026';
const DIRECTORATE = 'Direktorat Contoh Manufaktur';
const PAD = 'Plant Administration Div';
const PRD = 'Divisi Produksi Contoh';
const QLT = 'Divisi Mutu Contoh';
const FIRST_WEEK = '2026-09-28';

function stableUuid(value: string) {
  const hex = createHash('sha256').update(`tft-local:${value}`).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}
const hashNumber = (text: string) =>
  Number.parseInt(createHash('sha256').update(text).digest('hex').slice(0, 8), 16);
const sectionKey = (unitId: string, section: string) =>
  `sec_${createHash('sha256')
    .update(`${unitId}|${section.replace(/\s+/g, ' ').trim().toLocaleLowerCase('id-ID')}`)
    .digest('hex')
    .slice(0, 24)}`;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return iso(date);
};
const jakartaToday = () => iso(new Date(Date.now() + 7 * 3_600_000));

type Person = {
  noReg: string;
  name: string;
  position: string;
  unit: string;
  section?: string;
};

const UNITS: Record<string, { division: string; department: string }> = {
  director: { division: '', department: 'Kantor Direktorat Contoh' },
  padOffice: { division: PAD, department: 'Kantor Divisi PAD' },
  prdOffice: { division: PRD, department: 'Kantor Divisi Produksi' },
  qltOffice: { division: QLT, department: 'Kantor Divisi Mutu' },
  ga: { division: PAD, department: 'General Affairs Contoh Dept' },
  she: { division: PAD, department: 'Safety & Health Contoh Dept' },
  assy: { division: PRD, department: 'Assembly Contoh Dept' },
  paint: { division: PRD, department: 'Painting Contoh Dept' },
  qc: { division: QLT, department: 'Quality Control Contoh Dept' },
};

const PEOPLE: Person[] = [
  { noReg: '99000001', name: 'Hendra Wiratama', position: 'Director', unit: 'director' },
  { noReg: '99000002', name: 'Ratna Kusumawati', position: 'Division Head', unit: 'padOffice' },
  { noReg: '99000003', name: 'Agus Prasetyo', position: 'Division Head', unit: 'prdOffice' },
  { noReg: '99000004', name: 'Melati Anggraini', position: 'Division Head', unit: 'qltOffice' },
  { noReg: '99000010', name: 'Dimas Saputra', position: 'Department Head', unit: 'ga' },
  {
    noReg: '99000011',
    name: 'Sari Lestari',
    position: 'Section Head',
    unit: 'ga',
    section: 'GA Service',
  },
  {
    noReg: '99000012',
    name: 'Bayu Nugroho',
    position: 'Section Head',
    unit: 'ga',
    section: 'Facility',
  },
  {
    noReg: '99000013',
    name: 'Wulan Pertiwi',
    position: 'Group Leader',
    unit: 'ga',
    section: 'GA Service',
  },
  {
    noReg: '99000014',
    name: 'Rizky Ramadhan',
    position: 'Member',
    unit: 'ga',
    section: 'Facility',
  },
  {
    noReg: '99000020',
    name: 'Contoh Pelapor Dua',
    position: 'Member',
    unit: 'she',
    section: 'Safety',
  },
  {
    noReg: '99000021',
    name: 'Intan Permata',
    position: 'Section Head',
    unit: 'she',
    section: 'Safety',
  },
  { noReg: '99000030', name: 'Yoga Firmansyah', position: 'Department Head', unit: 'assy' },
  {
    noReg: '99000031',
    name: 'Nadia Puspita',
    position: 'Section Head',
    unit: 'assy',
    section: 'Assy Line 1',
  },
  {
    noReg: '99000032',
    name: 'Contoh Pelapor Tiga',
    position: 'Member',
    unit: 'assy',
    section: 'Assy Line 2',
  },
  { noReg: '99000040', name: 'Contoh Pelapor Satu', position: 'Department Head', unit: 'paint' },
  {
    noReg: '99000041',
    name: 'Citra Maharani',
    position: 'Section Head',
    unit: 'paint',
    section: 'Paint Shop',
  },
  { noReg: '99000050', name: 'Contoh Pelapor Empat', position: 'Department Head', unit: 'qc' },
  {
    noReg: '99000051',
    name: 'Putri Handayani',
    position: 'Section Head',
    unit: 'qc',
    section: 'Inspection',
  },
  {
    noReg: '99000060',
    name: 'Gilang Pratama',
    position: 'Member',
    unit: 'qc',
    section: 'Inspection',
  },
];

const PLACES = {
  kantin: [
    {
      areaId: 'krw12',
      areaName: 'Karawang 1 & 2',
      placeId: 'canteen-krw1-staff',
      placeName: 'Kantin Staff',
    },
    {
      areaId: 'krw3',
      areaName: 'Karawang 3',
      placeId: 'canteen-krw3-staff',
      placeName: 'Kantin Staff',
    },
    {
      areaId: 'str1',
      areaName: 'Sunter 1',
      placeId: 'canteen-str1-cevd',
      placeName: 'Kantin CEVD',
    },
  ],
  lokasi: [
    {
      areaId: 'krw12',
      areaName: 'Karawang 1 & 2',
      placeId: 'location-krw12-assy-1',
      placeName: 'Assy 1',
    },
    { areaId: 'krw3', areaName: 'Karawang 3', placeId: 'location-krw3-cmk', placeName: 'CMK' },
    { areaId: 'str2', areaName: 'Sunter 2', placeId: 'location-str2-press', placeName: 'Press' },
  ],
  pad: [
    {
      areaId: 'krw12',
      areaName: 'Karawang 1 & 2',
      placeId: 'location-krw12-pad-office',
      placeName: 'PAD Office',
    },
    { areaId: 'str1', areaName: 'Sunter 1', placeId: 'common-area', placeName: 'Common Area' },
  ],
};
const TOPICS: Record<string, string[]> = {
  CASUAL_TALK: ['Apresiasi', 'Kebersamaan', 'Kolaborasi', 'Keselamatan', 'Kesehatan'],
  JUMAT_BERSIH: ['Kebersihan', '5R', 'Pemilahan', 'Perawatan', 'Sampah'],
};
const SUMMARIES = [
  'Diskusi santai bersama tim tentang target minggu ini.',
  'Tim berbagi cerita dan apresiasi atas kerja sama di lini.',
  'Area kerja dirapikan dan alat dikembalikan ke tempatnya.',
  '',
];
const COLORS = ['#e8f0fe', '#fde7d9', '#e6f4ea', '#f3e8fd', '#fff4d6'];

async function photoFile(seed: string, label: string) {
  const color = COLORS[hashNumber(seed) % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <rect width="100%" height="100%" fill="${color}"/>
    <circle cx="${300 + (hashNumber(`${seed}x`) % 600)}" cy="${250 + (hashNumber(`${seed}y`) % 400)}" r="180" fill="#ffffff" opacity="0.6"/>
    <text x="60" y="820" font-family="Arial" font-size="56" fill="#33415c">${label.replace(/&/g, '&amp;')}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
}

async function main() {
  const url = process.env.DATABASE_URL ?? '';
  const host = /@([^:/]+)/.exec(url)?.[1];
  if (!host || !['127.0.0.1', 'localhost'].includes(host))
    throw new Error('seed-tft-local only runs against a database on this machine');
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? 'development'))
    throw new Error('seed-tft-local is for development and test only');
  const mediaRoot = resolve(process.env.MEDIA_ROOT ?? './media', 'objects');
  const prisma = new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "TftRecordTopic","TftAssessment","TftRecordHistory","TftRecord","TftTopic","TftDraft","Notification","OutboxEvent","Session","IdempotencyRecord","AuditEvent","Attachment","RouteMapping","OrganizationMembership","OrganizationUnit","OrganizationSnapshot","UserAccount","Employee" CASCADE',
    );
    const passwordHash = await hash(PASSWORD);
    const snapshot = await prisma.organizationSnapshot.create({
      data: {
        id: stableUuid('snapshot'),
        status: 'ACTIVE',
        checksum: 'f'.repeat(64),
        rowCount: PEOPLE.length,
        effectiveAt: new Date('2026-09-01T00:00:00+07:00'),
      },
    });
    const unitIds: Record<string, string> = {};
    for (const [key, unit] of Object.entries(UNITS)) {
      const created = await prisma.organizationUnit.create({
        data: { id: stableUuid(`unit:${key}`), directorate: DIRECTORATE, ...unit },
      });
      unitIds[key] = created.id;
    }
    const accounts: Record<string, { id: string; name: string; unit: string; section?: string }> =
      {};
    for (const [index, person] of PEOPLE.entries()) {
      const employee = await prisma.employee.create({
        data: {
          id: stableUuid(`employee:${person.noReg}`),
          noReg: person.noReg,
          name: person.name,
        },
      });
      const account = await prisma.userAccount.create({
        data: {
          id: stableUuid(`account:${person.noReg}`),
          employeeId: employee.id,
          username: person.noReg,
          displayName: person.name,
          passwordHash,
          accountKind: AccountKind.WORKFORCE,
          passwordChangeRequired: false,
          firstLoginAt: new Date(),
        },
      });
      await prisma.organizationMembership.create({
        data: {
          snapshotId: snapshot.id,
          employeeId: employee.id,
          organizationUnitId: unitIds[person.unit],
          employeeName: person.name,
          structuralPosition: person.position,
          section: person.section ?? '',
          sourceRow: index + 2,
        },
      });
      accounts[person.noReg] = {
        id: account.id,
        name: person.name,
        unit: person.unit,
        section: person.section,
      };
    }
    for (const [username, displayName, kind] of [
      ['tft-admin', 'Admin CARE (Lokal)', AccountKind.CARE_ADMIN],
      ['tft-divadmin', 'Admin Divisi PAD (Lokal)', AccountKind.DIVISION_ADMIN],
    ] as const)
      await prisma.userAccount.create({
        data: {
          id: stableUuid(`account:${username}`),
          username,
          displayName,
          passwordHash,
          accountKind: kind,
          passwordChangeRequired: false,
          ...(kind === AccountKind.DIVISION_ADMIN
            ? { adminDirectorate: DIRECTORATE, adminDivision: PAD }
            : {}),
        },
      });
    const routes: [RouteKind, string | null, string][] = [
      [RouteKind.DEPARTMENT_HEAD, unitIds.ga, '99000010'],
      [RouteKind.DEFAULT_DEPARTMENT, unitIds.she, '99000020'],
      [RouteKind.DEPARTMENT_HEAD, unitIds.assy, '99000030'],
      [RouteKind.DEPARTMENT_HEAD, unitIds.paint, '99000040'],
      [RouteKind.DEPARTMENT_HEAD, unitIds.qc, '99000050'],
      [RouteKind.GLOBAL_SPECIAL, null, '99000060'],
    ];
    for (const [kind, organizationUnitId, noReg] of routes)
      await prisma.routeMapping.create({
        data: {
          kind,
          organizationUnitId,
          ownerAccountId: accounts[noReg].id,
          reason: 'Data lokal TFT',
        },
      });

    // Topics: the approved defaults, then reports reference them.
    const topicIds = new Map<string, string>();
    for (const [activity, names] of Object.entries(TOPICS))
      for (const [index, name] of names.entries()) {
        const topic = await prisma.tftTopic.create({
          data: {
            activity: activity as TftActivity,
            name,
            nameKey: name.toLocaleLowerCase('id-ID'),
            approved: true,
            sortOrder: index,
          },
        });
        topicIds.set(`${activity}|${name}`, topic.id);
      }

    // Units that owe TFT: Departments with a reporter, and their Sections.
    const departments = ['ga', 'she', 'assy', 'paint', 'qc'];
    const sections: Record<string, string[]> = {
      ga: ['GA Service', 'Facility'],
      she: ['Safety'],
      assy: ['Assy Line 1', 'Assy Line 2'],
      paint: ['Paint Shop'],
      qc: ['Inspection'],
    };
    const reporterFor: Record<string, string> = {
      ga: '99000010',
      she: '99000020',
      assy: '99000030',
      paint: '99000040',
      qc: '99000050',
    };
    const sectionHead: Record<string, string> = {
      'GA Service': '99000011',
      Facility: '99000012',
      Safety: '99000021',
      'Assy Line 1': '99000031',
      'Paint Shop': '99000041',
      Inspection: '99000051',
    };
    const today = jakartaToday();
    let records = 0;
    for (let week = FIRST_WEEK; addDays(week, 0) <= today; week = addDays(week, 7)) {
      for (const activity of [
        TftActivity.MANAGER_LUNCH,
        TftActivity.CASUAL_TALK,
        TftActivity.JUMAT_BERSIH,
      ]) {
        const offset =
          activity === TftActivity.MANAGER_LUNCH ? 2 : activity === TftActivity.CASUAL_TALK ? 3 : 4;
        const scheduled = addDays(week, offset);
        if (scheduled >= today) continue;
        const targets =
          activity === TftActivity.CASUAL_TALK
            ? departments.flatMap((dept) => sections[dept].map((section) => ({ dept, section })))
            : departments.map((dept) => ({ dept, section: null as string | null }));
        for (const { dept, section } of targets) {
          const seed = `${activity}|${dept}|${section}|${week}`;
          const roll = hashNumber(seed) % 100;
          const quality = 60 + (hashNumber(dept) % 35);
          const ownerNoReg = section
            ? (sectionHead[section] ?? reporterFor[dept])
            : reporterFor[dept];
          const owner = accounts[ownerNoReg];
          const unitKey = section ? sectionKey(unitIds[dept], section) : unitIds[dept];
          const base = {
            activity,
            unitLevel: section ? TftUnitLevel.SECTION : TftUnitLevel.DEPARTMENT,
            unitKey,
            organizationUnitId: unitIds[dept],
            sectionName: section,
            unitName: section ?? UNITS[dept].department,
            divisionName: UNITS[dept].division,
            directorate: DIRECTORATE,
            organizationSnapshotId: snapshot.id,
            weekStart: new Date(`${week}T00:00:00Z`),
            ownerId: owner.id,
            ownerName: owner.name,
            ownerUnitName: UNITS[dept].department,
          };
          if (roll < quality) {
            const dayShift =
              activity === TftActivity.MANAGER_LUNCH ? 0 : (hashNumber(`${seed}d`) % 3) - 1;
            const date = addDays(scheduled, dayShift);
            const submittedAt = new Date(
              `${date}T${String(9 + (roll % 8)).padStart(2, '0')}:15:00+07:00`,
            );
            const pad = UNITS[dept].division === PAD && activity === TftActivity.JUMAT_BERSIH;
            const list =
              activity === TftActivity.MANAGER_LUNCH
                ? PLACES.kantin
                : pad
                  ? PLACES.pad
                  : PLACES.lokasi;
            const place = list[hashNumber(`${seed}p`) % list.length];
            const summary = SUMMARIES[hashNumber(`${seed}s`) % SUMMARIES.length];
            const names = TOPICS[activity] ?? [];
            const picked = names.length
              ? [
                  names[hashNumber(`${seed}t1`) % names.length],
                  names[hashNumber(`${seed}t2`) % names.length],
                ]
              : [];
            const id = stableUuid(`record:${seed}`);
            await prisma.tftRecord.create({
              data: {
                id,
                kind: TftRecordKind.REPORT,
                ...base,
                activityDate: new Date(`${date}T00:00:00Z`),
                weekStart: new Date(`${week}T00:00:00Z`),
                shift:
                  activity === TftActivity.MANAGER_LUNCH
                    ? null
                    : roll % 5 === 0
                      ? TftShift.MALAM
                      : TftShift.SIANG,
                ...place,
                summary,
                showSummary: Boolean(summary),
                submittedAt,
                topics: {
                  create: [...new Set(picked)].map((name, position) => ({
                    topicId: topicIds.get(`${activity}|${name}`)!,
                    position,
                  })),
                },
                history: {
                  create: {
                    at: submittedAt,
                    actorId: owner.id,
                    actorName: owner.name,
                    action: TftHistoryAction.SUBMITTED,
                  },
                },
              },
            });
            const count = 1 + (hashNumber(`${seed}n`) % 3);
            for (let index = 0; index < count; index += 1) {
              const image = await photoFile(`${seed}${index}`, `${base.unitName} · ${date}`);
              const key = `tft-seed/${id}-${index}.webp`;
              const path = resolve(mediaRoot, key);
              await mkdir(dirname(path), { recursive: true });
              await writeFile(path, image.data);
              await prisma.attachment.create({
                data: {
                  tftRecordId: id,
                  uploaderId: owner.id,
                  purpose: AttachmentPurpose.TFT_PHOTO,
                  state: AttachmentState.REFERENCED,
                  storageKey: key,
                  mimeType: 'image/webp',
                  size: image.data.length,
                  width: image.info.width,
                  height: image.info.height,
                  checksum: createHash('sha256').update(image.data).digest('hex'),
                  createdAt: new Date(submittedAt.getTime() + index),
                  readyAt: submittedAt,
                },
              });
            }
            records += 1;
          } else if (roll < quality + 8) {
            const submittedAt = new Date(`${scheduled}T16:00:00+07:00`);
            const assessed = hashNumber(`${seed}a`) % 3;
            const id = stableUuid(`record:${seed}`);
            const outcome = [
              TftAssessmentOutcome.PENGECUALIAN,
              TftAssessmentOutcome.TIDAK_TERLAKSANA,
              null,
            ][assessed];
            await prisma.tftRecord.create({
              data: {
                id,
                kind: TftRecordKind.EXPLANATION,
                ...base,
                activityDate: new Date(`${scheduled}T00:00:00Z`),
                reason:
                  assessed === 0
                    ? 'Libur nasional, kegiatan tidak dijadwalkan.'
                    : 'Line berhenti untuk perbaikan mesin.',
                submittedAt,
                history: {
                  create: [
                    {
                      at: submittedAt,
                      actorId: owner.id,
                      actorName: owner.name,
                      action: TftHistoryAction.SUBMITTED,
                      next: 'Menunggu Peninjauan',
                    },
                    ...(outcome
                      ? [
                          {
                            at: new Date(submittedAt.getTime() + 86_400_000),
                            actorId: stableUuid('account:tft-admin'),
                            actorName: 'Admin CARE (Lokal)',
                            actorAdmin: true,
                            action: TftHistoryAction.ASSESSED,
                            previous: 'Menunggu Peninjauan',
                            next:
                              outcome === TftAssessmentOutcome.PENGECUALIAN
                                ? 'Pengecualian'
                                : 'Tidak Terlaksana',
                            reason: 'Sudah dicek dengan jadwal produksi.',
                          },
                        ]
                      : []),
                  ],
                },
                ...(outcome
                  ? {
                      assessments: {
                        create: {
                          outcome,
                          reason: 'Sudah dicek dengan jadwal produksi.',
                          actorId: stableUuid('account:tft-admin'),
                          actorName: 'Admin CARE (Lokal)',
                          assessedAt: new Date(submittedAt.getTime() + 86_400_000),
                        },
                      },
                    }
                  : {}),
              },
            });
            records += 1;
          }
        }
      }
    }
    process.stdout.write(
      `${JSON.stringify({ accounts: PEOPLE.length + 2, units: Object.keys(UNITS).length, records, mediaRoot })}\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
