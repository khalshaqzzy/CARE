# ADR-0045: Patched npm Dependency Resolution for High-Severity Advisories

- Status: Accepted
- Date: 9 September 2026

## Context

The dependency audit gate (`pnpm audit --audit-level high`) began failing after
GitHub advisories were published for three packages resolved by the API and the
root ESLint configuration:

- `sharp` (direct dependency of the API) resolved `0.35.3`; patched in `0.35.4`
  (vendored libheif fixes, GHSA-rgj7-g3m4-5g8c).
- `js-yaml@4.3.1` was resolved transitively through `eslint` →
  `@eslint/eslintrc`; patched in `4.3.2` (GHSA-2883-xcg3-v3hh).
- `multer@2.2.0` was resolved transitively through `@nestjs/platform-express`,
  which declares an exact `multer: 2.2.0` dependency; patched in `2.3.0`
  (three DoS advisories: GHSA-wc9g-mqfw-jrwm, GHSA-535w-7cp7-47q4, and
  GHSA-qfvm-cv95-jqjf).

All advisories were published on 8–9 September 2026, so the audit gate passed on
earlier releases. The API does not use Nest's multer interceptors; uploads are
streamed by the media module itself, but the audit gate evaluates resolved
versions rather than call paths.

## Decision

Dependency versions are updated to the patched revisions:

- The API's direct `sharp` pin is advanced to `0.35.4`.
- The workspace override list in `pnpm-workspace.yaml` gains two scoped
  overrides: `js-yaml@^4.1.0: 4.3.2` and `multer@^2.0.0: 2.3.0`. The `js-yaml`
  selector is range-scoped so `js-yaml@5.x` consumers are unaffected, and the
  `multer` selector keeps working if `@nestjs/platform-express` widens its
  declaration later.

No audit exceptions or scanner suppressions are introduced. The pre-existing
moderate advisories remain below the High gate and are unchanged.

## Rationale

Resolving actual patched versions is the only durable correction; a scanner
exception would suppress the finding while shipping vulnerable versions, which
the repository's exception policy does not permit. Scoped overrides keep the
correction minimal and avoid unrelated dependency upgrades, consistent with the
existing override entries (`deepmerge-ts`, `path-to-regexp`).

## Consequences

- Fresh and frozen installs resolve patched versions and the audit gate passes
  at the High threshold.
- Overrides must be revisited when upstream declarations are widened or the
  packages receive further advisories; package-wide exact overrides are
  intentionally avoided.
- `sharp` is a native module; future pin changes must re-run build, media, and
  image-scanning checks.

## Validation

- `pnpm install` (then `pnpm install --frozen-lockfile`) succeeded with
  `strict-peer-dependencies=true`; resolved lockfile versions verified.
- `pnpm security:audit` reports zero High findings.
- Full local quality parity re-run on the corrected tree: Prisma generation,
  format, lint, typecheck, unit suites, destructive migration check, OpenAPI
  drift check, production build, PWA compatibility gate, Compose config,
  integration (88), security (14), performance (2), fullstack (5), and the
  complete browser suite (310, including media/attachment paths that exercise
  `sharp`).
- Gitleaks directory scan and `git diff --check` passed.

## Transitive audit refresh — 30 September 2026

The dependency-security job for PR #60 failed on 11 High advisories in the
existing lockfile. The same failure was reproduced with the pinned local
Node/pnpm runtime. Dependency review found no new vulnerable packages in the
original deployment diff; the repository-wide audit still evaluates all resolved
versions against the current advisory feed.

Range-scoped workspace overrides advance only the affected installed lines:

- `fast-uri@^3.0.0` to `3.1.7`, addressing authority injection and malformed
  IPv6-bracket host confusion ([maintainer advisory](https://github.com/fastify/fast-uri/security/advisories/GHSA-58mr-gqgx-xq4g)).
- `undici@^8.0.0` to `8.10.2`, addressing WebSocket subprotocol DoS,
  BalancedPool TLS-option forwarding and cache origin isolation. Its Node
  requirement is compatible with the pinned Node 22.23.2 runtime.
- `brace-expansion@^1.0.0` to `1.1.20`, `@^2.0.0` to `2.1.6`, and
  `@^5.0.0` to `5.0.11`, addressing both recursion/stack-exhaustion advisory
  families ([nested-group advisory](https://github.com/advisories/GHSA-qhr7-859c-m2p7),
  [comma-parser advisory](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p)).

Major versions are preserved; no unused 4.x override or blanket latest-version
upgrade is introduced. These packages are used through ESLint/minimatch,
ExcelJS/archiver, OpenAPI generation, Workbox/Ajv and jsdom test infrastructure.
Audit thresholds, workflow coverage and exceptions remain unchanged. Initial
fresh/frozen installs and audit passed with zero High/Critical and ten Moderate
findings. Final regression and hosted evidence is recorded in the session handoff.

## effect 3.22.5 — 27 November 2026

`pnpm audit --audit-level high` began failing on 26 November with one High:
`effect` <= 3.22.0, ReDoS in `Schema.TemplateLiteral`
([GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw)),
fixed in 3.22.1. It comes only through `@prisma/config` 6.19.3, which pins
`effect` 3.21.0. The workspace overrides `effect` to `3.22.5`, the newest 3.x
release, so the major version is unchanged. After the override, `prisma validate`
loads the config and the audit reports zero High/Critical findings.

## cross-spawn 7.1.2 and React Router 7.18.7 — 1 December 2026

`pnpm audit --audit-level high` began failing on 1 December, between two attempts
of the same staging run, with three findings:

- `cross-spawn` >= 7.0.0 < 7.1.0, Critical: command injection on Windows when
  spawning batch files ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)).
  It arrives transitively through ESLint and fifteen other tooling paths, all
  pinned to 7.0.6. The workspace overrides `cross-spawn@^7.0.0` to `7.1.2`, the
  newest 7.x release, so the major version is unchanged and the range stays
  compatible with every dependant.
- `react-router` >= 7.0.0 < 7.18.5, two High: route-manifest path expansion DoS
  during SSR ([GHSA-2rq8-3rm6-2w8f](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f))
  and prototype pollution in the vendored turbo-stream deserializer
  ([GHSA-qhgm-jj2j-75wj](https://github.com/advisories/GHSA-qhgm-jj2j-75wj)).
  Both workforce and Admin clients render on the client only, so neither path is
  reachable in CARE, but the audit gate is honoured rather than excepted.
  `react-router-dom` is pinned to `7.18.7` in `web-voice` and `web-admin`, a
  patch release on the same minor; the 8.x major was not adopted.

Both releases were older than the default minimum release age. After the change
the audit reports zero High/Critical findings (16 Moderate, 3 Low). Typecheck,
build, frontend unit tests and the PWA compatibility budget (main gzip
149,160 bytes) pass. Audit thresholds, workflow coverage and exceptions remain
unchanged.

## 3 December 2026: ws advisory

`pnpm audit --audit-level high` started failing on a new High advisory in `ws`

> = 8.0.0 < 8.23.0, memory exhaustion through unbounded automatic pong responses
> ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)). The
> only path is `@care/api` > `openai@7.5.0` > `ws@8.21.3`. `pnpm-workspace.yaml`
> overrides `ws@^8.0.0` to `8.23.1`, which stays inside the `^8.18.0` range that
> `openai` declares and is older than the default minimum release age. After the
> change the audit reports zero High/Critical findings (18 Moderate, 3 Low). The
> API typecheck and the 176 API unit tests pass. Audit thresholds, workflow
> coverage and exceptions remain unchanged.
