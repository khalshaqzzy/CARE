import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// Type-aware ESLint keeps every TypeScript program it opens in memory, so one
// `eslint .` over the whole monorepo outgrows the default heap on 2-core CI
// runners. Lint each area in its own process instead; together they cover
// exactly what `eslint .` covers.
const eslint = join(
  dirname(createRequire(import.meta.url).resolve('eslint/package.json')),
  'bin/eslint.js',
);
const areas = [
  ['apps/api'],
  ['apps/web-voice'],
  ['apps/web-admin'],
  ['packages'],
  ['.', '--ignore-pattern', 'apps/**', '--ignore-pattern', 'packages/**'],
];
const extra = process.argv.slice(2);
let failed = false;
for (const area of areas) {
  console.log(`> eslint ${area.join(' ')}`);
  const result = spawnSync(
    process.execPath,
    ['--max-old-space-size=4096', eslint, ...area, ...extra],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
