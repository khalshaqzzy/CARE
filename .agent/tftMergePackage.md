# Time for Team — merge package

Prepared 8 December 2026 for Main Developer review, after Product Owner UAT acceptance (8 December 2026) on the local real-data preview. Nothing in this package has been committed, pushed, merged or deployed. Background: ADR-0087, `.agent/tftIntegrationPlan.md` §8b.

## 1. State of the work

- Worktree `CARE-tft-home-v2`, branch `feat/tft-home-v2`, all changes uncommitted on top of `775d430`.
- `origin/staging` is now `c3d368e`, 20 commits ahead (PRs #138–#145). The TFT branch has not been brought up to date; §3 is the rehearsal of that merge.
- TFT ships closed: the launch setting (migration default) has access Closed and no start date. Employees get 404 on `/api/v1/tft/*` (except `GET /tft/access`), the Home card stays Coming Soon, Division Admin does not see TFT, and no reminders are sent. CARE Admin sees Time for Team to prepare the launch (Peluncuran tab). No build flag or environment variable is involved.

## 2. Pull requests

Three PRs, in this order, each with base `staging` (PR 2 and 3 rebased on staging after PR 1 merges). Each branch starts from current `staging`, not from `775d430`.

| PR  | Branch               | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Depends on          |
| --- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | `feat/tft-api`       | `apps/api/prisma/schema.prisma`, migration `20261204090000_time_for_team`, `apps/api/src/tft/**`, `app.module.ts`, `config.ts`, `media/media.service.ts`, `notifications/notifications.service.ts`, `scripts/tft-openapi.ts`, `scripts/enrich-openapi.ts`, regenerated `apps/api/openapi.json` and `packages/contracts/src/generated.ts`, `scripts/seed-tft-local.ts`, `test/integration/tft.integration.test.ts`, `.env.example`, `docs/adr/0087-time-for-team-integration.md`, `.agent/tftIntegrationPlan.md`, this file | —                   |
| 2   | `feat/tft-admin`     | `apps/web-admin/src/features/tft/**`, `apps/web-admin/src/App.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                         | PR 1 (runtime only) |
| 3   | `feat/tft-workforce` | `apps/web-voice/src/features/team/**` (TFT app, logo, assets, tests), `apps/web-voice/src/App.tsx`, `TimeForTeam.tsx`; `.agent/PRD.md`, `.agent/implementationPhases.md`, `.agent/sessionHandoff.md`                                                                                                                                                                                                                                                                                                                       | PR 1 (runtime only) |

Size (lines): API about 5,600 new and 400 changed; workforce about 21,400 new (TFT screens, rules and 10 test files) and 70 changed; CARE Admin about 800 new and 50 changed.

Neither frontend imports TFT types from `@care/contracts`, so PR 2 and PR 3 compile without PR 1; they stay invisible until the API answers.

## 3. Merge rehearsal on current staging

Rehearsed in a temporary detached worktree: `origin/staging` (`c3d368e`) plus the full TFT change set, nothing committed.

**Conflicts (2, both mechanical):**

1. `apps/api/prisma/schema.prisma`, model `VoiceHandlingTarget`: staging added `overdueRemindedAt` (ADR-0086); the TFT side only re-aligned the `voice` relation line. Take staging's lines. Do not run `prisma format` on the whole file: staging's schema is not format-clean and it would re-align about 150 unrelated lines; the PR 1 schema diff is additions only.
2. `.agent/sessionHandoff.md`: both sides added entries at the top. Keep both (TFT entries first, then staging's), then Prettier.

**Migrations:** staging's `20261127090000_overdue_daily_reminder` sorts before `20261204090000_time_for_team`; both applied cleanly to an empty database. `prisma migrate diff` (migrations against schema) reports the same pre-existing differences on plain staging and on the merge, none on TFT tables. The TFT migration only creates types, tables, indexes and foreign keys, adds three enum values and two nullable `Attachment` columns; no `DROP`, `TRUNCATE` or type change.

**Generated contract:** CI's `openapi:check` failed: TFT endpoints had no explicit OpenAPI response schemas (`Missing explicit OpenAPI response schema for TftController_permissions`). Fixed in `apps/api/scripts/tft-openapi.ts` (schemas, request bodies, query parameters for the 38 TFT operations), wired into `enrich-openapi.ts` with small hooks like `dashboard-openapi.ts`. On the merge, the regenerated contract adds 35 TFT paths and 32 `Tft*` schemas; everything else is byte-identical to staging. Regenerate (`pnpm openapi:generate`) after the branch is on staging, since staging's contract also moved.

**Gates on the merged tree:** see §6.

## 4. Migration and rollback

**Deploy order:** PR 1 deploys closed (launch setting default). The migration runs with the normal release; TFT tables stay empty; no behavior change for CARE users (CARE's in-app notification list and unread count leave out the two TFT notification types, of which none exist yet).

**Rollback, by severity:**

1. Close access: CARE Admin > Time for Team > Peluncuran > Tutup akses (no redeploy). Employee endpoints answer 404 and reminders stop; CARE Admin keeps read access. Data stays.
2. Code revert: revert PR 3, PR 2, PR 1 in reverse order. The migration stays applied (CARE never rolls migrations down); the unused TFT tables and enum values are harmless to CARE code.
3. Data removal (only if the Product Owner asks, with a backup first): delete TFT rows, then drop the TFT tables and the six `Tft*` types in a new forward migration. `AttachmentPurpose.TFT_PHOTO` and `NotificationType.TFT_REMINDER` / `TFT_REVIEW` cannot be removed from a Postgres enum without rebuilding the type; leave them.

## 5. Launch (no deploy change)

Launch controls replace the earlier `TFT_ENABLED` / `TFT_START_DATE` variables and build flags (ADR-0087 decision 1), so the deploy allowlist, compose files and workforce build need no TFT changes. `TFT_PAD_DIVISION` keeps its code default.

A CARE Admin opens or closes access and sets the start date (a Monday; INT-04, still the Product Owner's decision) independently, in either order (revised 14 December 2026). Every change asks for confirmation and appears in the Peluncuran history and in Audit (`TFT_LAUNCH`). Open without a reached start date is browse-only:

| Access | Start date | Employees          | Reporting                     | KPI and reminders                          |
| ------ | ---------- | ------------------ | ----------------------------- | ------------------------------------------ |
| Closed | Unset      | Coming Soon        | Disabled                      | Not started                                |
| Closed | Set        | Coming Soon        | Disabled                      | Reminders suppressed; historical data kept |
| Open   | Unset      | Browse and explore | Disabled                      | Not started                                |
| Open   | Future     | Browse and explore | Disabled until the start date | Not started until the start date           |
| Open   | Reached    | Available          | Enabled (existing rules)      | Count from the start date (existing rules) |

Once the start date has arrived (Open or Closed) it needs a reason and the phrase `UBAH TANGGAL MULAI` to change.

## 6. Verification evidence

Local evidence, not production integration. Sign-in, notification delivery, Admin permissions and persistence were exercised against a local CARE API and Postgres only.

- UAT: accepted by the Product Owner on 8 December 2026 (local real-data preview, 8,484 employees).
- Real-data checks (7–8 December): multi-user E2E 30/30; Default PIC 9/9; data isolation; 30 concurrent users p95 0.57 s (1.6 s right after a write); reminder runner 622 reminders in 1.0 s, repeat runs 0.06 s with no writes. Details in `.agent/tftIntegrationPlan.md` §8b.
- Merged tree (staging `c3d368e` + TFT, 8 December), CI's static, build and database jobs run by hand:
  - Prettier check (whole repo) and ESLint (whole repo): pass, after formatting `tft-drafts.service.ts`, `tft-shift.ts`, the new `tft-openapi.ts` and the merged handoff.
  - Type checks (API, workforce, Admin, three packages): pass. API build, workforce and Admin production builds: pass.
  - Unit tests: API 177/177, workforce 313/313, Admin 2/2, frontend-core 16/16, ui 26/26.
  - API integration 210/210 (27 files), organization routing 5/5, security 16/16, on a fresh database migrated from zero.
  - Generated contract: regenerated, TFT-only additions (§3).
  - PWA compatibility gate: pass; workforce main chunk 148,792 bytes gzip (staging baseline 144,904; TFT screens are lazy-loaded).
  - `scripts/validation` tests: 6/10 here; the 4 failures are local-environment only (no `pnpm` on this machine, no sealed CI build artifact, CRLF checkout of `ci.yml`) and test files TFT does not touch.
  - Not run locally: Playwright suites (browser, legacy iOS, visual, fullstack), migration-upgrade scripts, Docker image builds and Trivy, `security:audit`. TFT changes no dependencies, Dockerfiles, deploy files or E2E tests; CI runs these on the PRs.

## 7. Open before merge

- Main Developer review of the shared changes (`notifications.service.ts`, `media.service.ts`, `enrich-openapi.ts`, `app.module.ts`, `config.ts`, schema) and of the shared issues in §8b (unguarded CARE timers, 75 incomplete organization rows, no login return path, push badge counting TFT).
- INT-04 start date (set in CARE Admin at launch, §5); BL-07 stays unless a new reporting-lock rule is approved.
- Create the three branches from staging, apply the rehearsal resolutions, regenerate the contract, commit and open the PRs (needs the user's go-ahead).
- After UAT: delete the local real-data copies (`.cache/tft-real/`, database `care_tft_real`, scratchpad account lists).
