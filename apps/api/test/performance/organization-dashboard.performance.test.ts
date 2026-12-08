import { availableParallelism, cpus } from 'node:os';
import { PrismaClient } from '@prisma/client';
import { afterAll, expect, it } from 'vitest';
import { PolicyService } from '../../src/auth/policy.service';
import { OrganizationDashboard } from '../../src/voices/dashboard';
// Prisma's default pool is 2 x CPUs + 1, so on a 2-core runner 50 concurrent
// dashboard transactions queue past their 5 s maxWait (P2028). Fix the pool at
// the size this benchmark was calibrated with (4-core runner) so the result
// measures the queries, not the runner's CPU count.
const url = new URL(process.env.DATABASE_URL!);
url.searchParams.set('connection_limit', '9');
const db = new PrismaClient({ datasourceUrl: url.toString() });
const policy = new PolicyService(db as never);
const dashboard = new OrganizationDashboard(db as never);
afterAll(() => db.$disconnect());
it('serves the full organization aggregate at p95 under three seconds on 50k voices', async () => {
  expect(await db.voice.count()).toBeGreaterThanOrEqual(50000);
  const account = await db.userAccount.findUniqueOrThrow({ where: { username: 'perf_00000' } });
  const actor = await policy.resolvePrincipal(account, {
    id: crypto.randomUUID(),
    passwordRestricted: false,
  });
  const statistics = await db.$queryRaw<Array<{ table: string; rows: number }>>`
    SELECT relname AS "table", reltuples::float8 AS rows FROM pg_class
    WHERE oid IN ('"Voice"'::regclass, '"VoiceEvent"'::regclass, '"ClosureCycle"'::regclass, '"Rating"'::regclass)
    ORDER BY relname`;
  expect(statistics).toHaveLength(4);
  expect(
    statistics.every((table) => table.rows >= 0),
    'Bulk fixture must be analyzed before timing',
  ).toBe(true);
  process.stdout.write(
    `Dashboard benchmark environment: ${JSON.stringify({ platform: process.platform, architecture: process.arch, cpus: cpus().length, availableParallelism: availableParallelism(), statistics })}\n`,
  );
  const durations: number[] = [];
  for (let round = 0; round < 3; round++)
    await Promise.all(
      Array.from({ length: 50 }, async (_, i) => {
        const start = performance.now();
        const data = await dashboard.aggregate(
          i % 3 === 0
            ? {
                ...actor,
                capabilities: ['MEMBER', i % 6 === 0 ? 'DIRECTOR' : 'DIVISION_LEADERSHIP'],
              }
            : actor,
          {
            basis: i % 2 ? 'HANDLING' : 'REPORTER',
            level: i % 3 === 0 ? 'division' : 'department',
          },
        );
        expect(data.total).toBeGreaterThan(0);
        durations.push(performance.now() - start);
      }),
    );
  const p95 = durations.sort((a, b) => a - b)[Math.floor(durations.length * 0.95)]!;
  process.stdout.write(
    `Organization dashboard p95: ${Math.round(p95)}ms (150 requests / 50 concurrent)\n`,
  );
  expect(p95).toBeLessThan(3000);
}, 120000);
