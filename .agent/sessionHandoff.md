# CARE Session Handoff

## TFT launch controls: access and start date independent — 14 December 2026

**Problem:** CARE Admin could not open Time for Team without an effective start date ("Buka akses" disabled), so employees could not explore TFT before the INT-04 date was decided.

**Change (`feat/tft-launch-independent`, from `staging` `f43d697`, ADR-0087 decision 1 amended):**

- `TftLaunchService`: the "open requires a start date" rule is gone. New `reportingActive` (Open and the start date has arrived) on `GET /tft/access` and the admin view; `launched` (start-date lock) no longer depends on access, so closing TFT cannot unlock a started date. `requireReportingActive()` refuses employee report, explanation, edit and delete with 403 `TFT_REPORTING_NOT_STARTED`. Admin corrections are unchanged.
- `GET /tft/permissions`: nobody may report while reporting is inactive; the answer carries `notStarted: { startDate }`.
- Monitoring, trend and leaderboard count no obligation while the start date is unset (before, they would have counted all past weeks). Reminders already required Open + a reached date.
- CARE Admin Peluncuran: "Buka akses" always available, new "Pelaporan" row (Aktif / Belum aktif), open dialog explains browse-only. web-voice: the restricted popup reads "Pelaporan belum dimulai" with the start date.
- OpenAPI (`TftAccess`, `TftLaunchSettings`, `TftPermissions`) and contracts regenerated. PRD, ADR-0087, `tftIntegrationPlan.md`, `tftMergePackage.md` updated.

**Checks (local, Windows):** API typecheck; ESLint and Prettier on changed files; TFT integration 7/7 on a throwaway Postgres (all five access/date combinations, closing and reopening, lock while Closed, reminders); web-voice TFT unit tests 150/150; manual walk-through of all five combinations in local CARE Admin and the workforce app (synthetic seed only).

**Open (Product Owner):** whether weeks while access is Closed after the start date should still count as obligations (unchanged: they count); the INT-04 date itself. Staging stays Closed with no start date.

## Account hardening, step 1 — 10 December 2026

**Problem:** VAPT retest (9–10 December): birth-date guesses had two independent budgets (about 960 per account per day, N1); pre-authentication answers revealed account state (N3); `login()` skipped argon2 for unknown accounts (F3); account buckets let anyone lock another employee out (F6); passwords needed only 6 characters (F5).

**Change (`feat/auth-recovery-hardening`, from `origin/staging` c4398a0, ADR-0089 step 1):**

- Throttle: one birth-date budget shared by `login/start` and `password-reset` (5 per 15 minutes, 10 per day per account); password login limited per (account, IP) 10/15 min plus 50 per hour per account and 50/15 min per IP. Attempts are counted up front and given back on success, and a refused attempt uses no other budget.
- `login()` verifies a dummy argon2 hash for unknown accounts. `login/start` answers unknown, inactive and Admin identifiers, and accounts without a birth date, like a never-activated account (`BIRTH_DATE_REQUIRED`, then 400 `FIRST_LOGIN_VERIFICATION_FAILED` "Data tidak sesuai. Butuh bantuan? Hubungi Admin."). `ADMIN_REQUIRED` is no longer sent. `PASSWORD_REQUIRED` still marks activated accounts until the login screen changes in a later step.
- Password policy (`auth/password-policy.ts`): 8 characters (12 for Admin app accounts), no whitespace, no common passwords or variants, no trivial patterns, no No. Reg, birth date or employee name. New error codes `PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG`, `PASSWORD_HAS_WHITESPACE`, `PASSWORD_TOO_COMMON`, `PASSWORD_HAS_PERSONAL_DATA`.
- Weak existing passwords are never reset: a password sign-in that fails the policy sets `UserAccount.weakPasswordAt` (migration `20261210090000_weak_password_flag`), the session reports `passwordUpdateSuggested`, and the PWA Home shows a dismissable popup ("Nanti saja" = 7 days). The change-password form shows a strength bar and a rule checklist.

**Checks (local, Windows):** typecheck and lint all packages; unit tests: API 182, web-voice 169, frontend-core 16, ui 26, web-admin 2; API integration + security 240/241 (the one failure is the known local `admin-safety` reset-replay transaction-start timeout); PWA compatibility gate passes (main gzip 150,766 bytes). Previews in the main checkout `docs/preview-weak-password/` (not committed).

**Next:** PR to `staging`. ADR-0089 steps 2–4 (Browser ID risk scoring, CARE Admin activation codes and removal of the birth-date reset, passkeys).

## API OpenSSL 3.5.10 — 9 December 2026

**Problem:** two Trivy exceptions (CVE-2026-107494, CVE-2026-124709, OpenSSL QUIC denial of service) expired on 31 December 2026; Debian has now published the fix.

**Change (`fix/api-openssl-3510`, from `staging` `5ee11ff`, ADR-0057 addendum of 9 December):** the API patch stage overlays `libssl3t64`/`openssl-provider-legacy` 3.5.10-1~deb13u1; both IDs leave `.trivyignore` and `.agent/securityExceptions.json`. The go-jose exception (CVE-2026-116587) stays because Trivy still reports no fix.

**Checks (local Docker):** API image builds; dpkg status lists OpenSSL 3.5.10-1~deb13u1 and `libc6` 2.41-12+deb13u6; Prisma queries PostgreSQL 16.15; Trivy 0.70.0 reports 0 High/Critical with the repository `.trivyignore`.

**Next:** decide on the go-jose exception before 31 December 2026 (extend with rationale, or a Caddy release without go-jose v3).

## API glibc overlay — 9 December 2026

**Problem:** CI "Production containers and routing" failed on every pull request: Trivy found CVE-2026-136270 (High) in the distroless API runtime's `libc6` 2.41-12+deb13u4.

**Change (`fix/api-libc6-cve`, from `staging` `625e984`, ADR-0057 addendum of 9 December):** the API patch stage also overlays Debian security `libc6` 2.41-12+deb13u6.

**Checks (local Docker):** API image builds; `libc6` 2.41-12+deb13u6 in the image; Prisma queries PostgreSQL 16.15; Trivy 0.70.0 (HIGH/CRITICAL, repo `.trivyignore`) reports 0. After merge, open PRs (e.g. #146) need `staging` merged in or a rerun.

## First login needs the birth date — 7 December 2026

**Problem:** a never-activated Workforce account opened a session with only its No. Reg (`login/start`, or `login` with the default password).

**Change (`feat/first-login-birthdate`, from `origin/staging` c3d368e, ADR-0088):**

- API: `login/start` takes an optional `birthDate`; while the account is on its default password it answers `BIRTH_DATE_REQUIRED`, `ADMIN_REQUIRED` (no birth date on file) or 400 `FIRST_LOGIN_VERIFICATION_FAILED`; `login` with the default password answers 400 `FIRST_LOGIN_REQUIRED`. 5 birth-date guesses per account per 15 minutes.
- Admin reset of a Workforce account opens a single-use 30-minute No. Reg-only window (`UserAccount.firstLoginWindowUntil`, migration `20261205090000_first_login_birth_date`). Audit summary records `verification`.
- PWA: login shows the birth-date step (shared `BirthDateFields`, also used by Lupa password) or an "Aktivasi belum tersedia" alert. Admin reset copy mentions the 30 minutes.
- Accounts that already set a password are unchanged.

**Checks (local, Windows):** typecheck all packages; API unit 177, integration/security 227/228 (one transaction-budget flake in org routing passes alone); web-voice 166, frontend-core 16, ui 26, web-admin 2; Playwright `auth-recovery` 15/15, a11y/journeys/consent 102/102, fullstack 6/6; validation inventory 511.

**Next:** PR to `staging`; after deploy, owner checks how many never-activated accounts have no birth date (they need an Admin reset). Follow-up: email OTP on first login and recovery (design of 17 November).

## Time for Team launch controls — 8 December 2026

**Objective:** let TFT merge and deploy without reaching employees, and let CARE Admin launch it without code changes or redeploy (user request, 8 December). Not merged or deployed.

**Changes:** `TftLaunchSetting` (single row in the TFT migration; access Closed, no start date) and `TftLaunchService`; `TFT_ENABLED` / `TFT_START_DATE` removed from `config.ts` and `.env.example`; guards: employee routes 404 while closed except `GET /tft/access`, Admin routes for CARE Admin always and Division Admin only while open; reports and explanations before the start date refused; completion, Monitoring, Trend, Leaderboard (cache key includes the date) and reminders count from the start date, reminders off while closed; `GET/PUT /admin/tft/launch` with Monday rule, open-needs-date, version check, post-launch lock (reason ≥10 + `UBAH TANGGAL MULAI`) and `TFT_LAUNCH` audit. CARE Admin: Peluncuran tab (`TftLaunchPanel.tsx`). Workforce: `tft-access.ts`; production builds always use the API; the Home card asks the API on each tap (Coming Soon while closed); `/time-for-team` shows not-available while closed; sample data only in development. ADR-0087 decision 1, integration plan and merge package updated.

**Checks:** TFT integration 7/7 (new launch tests), API unit, Admin unit 2/2, workforce 313/313, type checks, ESLint, Prettier, workforce build and PWA gate (main 151,073 bytes gzip). Browser (local real-data preview): Peluncuran tab, Monday rule, confirmation, locked date dialog, history; employee `GET /tft/access` on the preview API. The local preview is open with start date 30 November 2026.

## Time for Team merge readiness on real organization data (local) — 7 December 2026

**Objective:** finish multi-user E2E and technical verification on real employee data, fix TFT defects, document shared CARE issues, and deliver a real-data preview for Product Owner UAT. Nothing committed, pushed, merged or deployed.

**Changes (uncommitted, on top of 4 December):** server drafts (`tft-drafts.service.ts`, `TftDraft`, draft photo routes, web-voice `TftReportDraft.tsx` + `TftServerDrafts.test.ts`); INT-11 in `tft-shift.ts`; Home card opens TFT in integrated preview builds (`TimeForTeam.tsx`); `TFT_PAD_DIVISION` default `Plant Administration Div`; `tft.service.ts` idempotency claim-before-run and shared Monitoring/Trend/Leaderboard results; integration test for a simultaneous retry; two web tests given load-safe timeouts; fictional names in `seed-tft-local.ts`. Official TFT logo (user decision, 7 December): the orange `#f97316` heart-handshake outline, drawn by `features/team/TftLogo.tsx` on the CARE Home card and the TFT header; CARE Admin's TFT menu uses the same shape. The old heart-with-diamond `TFT_Logo.png` is retired to `.cache/retired-assets/`.

**Local stack:** after the 5 December reboot Windows reserves ports 54304–54803, so Postgres now runs as `care-tft-pg2` on 127.0.0.1:55349 (same data volume as the stopped `care-tft-pg`; databases `care_tft`, `care_tft_test`, `care_tft_real`, `care_tft_ci`). Portable Node 22.23.4 is in this session's scratchpad (reboots clear it). Launchers in `.cache/tft-dev/`: `api-real.cmd` (port 3000, `care_tft_real`, held to 127.0.0.1 by `bind-localhost.cjs`), `web-live.cmd` (http://127.0.0.1:4183), `admin.cmd` (http://localhost:4184). Real accounts sign in with their registration number as the first password (CARE's import default). Later on 7 December the API crashed on the shared `ImportsService.processNext` P2028 timer bug and another session's CARE API took port 3000, so the preview moved to the `-3010` launchers: API 127.0.0.1:3010 (restarts itself after a crash), web-voice http://127.0.0.1:4185, CARE Admin http://localhost:4186.

**8 December:** reminder runner stability fix in `tft-notify.service.ts` (organization loaded once per run via `TftOrgService.recipientsIn`; sent reminders skipped by one key lookup; new ones written in batches of 100). Before, every 10-minute run retried all of the day's reminders, about 540 failing transactions per run. Measured on a copy of the real data: 622 reminders in 1.0 s, repeat runs 0.06 s with no writes. API unit 176/176 and TFT integration 6/6 rerun after the fix. Logo checked in the browser on both screens and the Admin menu. The 4183/4184 servers are stopped (they talked to the other session's API on 3000); `care-tft-pg2` now restarts by itself (`unless-stopped`) after it stopped overnight.

**Checks:** see `.agent/tftIntegrationPlan.md` §8b.

**UAT:** Product Owner accepted on 8 December 2026.

**Open:** INT-04 start date; release switch; Main Developer review (timer crash and other shared issues in §8b); creating the three PR branches from staging and opening the PRs (needs go-ahead). Merge package: `.agent/tftMergePackage.md` (8 December; also added `apps/api/scripts/tft-openapi.ts` and hooks in `enrich-openapi.ts`, because CI's generated-contract check failed on the TFT endpoints). Delete the real-data copies in `.cache/tft-real/`, `care_tft_real` and the scratchpad account lists now that UAT has ended (waiting for the user's go-ahead).

## Time for Team end-to-end CARE integration (local) — 4 December 2026

**Objective:** run TFT on the real CARE API, database, authorization and CARE Admin in the isolated worktree, with a synthetic organization (no real HR data). Nothing committed, pushed or deployed.

**Changes (uncommitted):** migration `20261204090000_time_for_team`; `apps/api/src/tft/` (module, controllers, services, `rules/` server copies); `config.ts` (`TFT_ENABLED`, `TFT_START_DATE`, `TFT_PAD_DIVISION`), `app.module.ts`, `media.service.ts`, `notifications.service.ts` (TFT types excluded); `apps/api/scripts/seed-tft-local.ts`; `apps/api/test/integration/tft.integration.test.ts`; web-voice `tft-api-service.ts` (+ test), `tft-data-mode.ts`, `tft-preview-service.ts`, "Data contoh"/"Simulasi" labels hidden in live mode; web-admin `features/tft/` and `App.tsx` menu; ADR-0087; `.env.example`.

**Local stack:** Postgres container `care-tft-pg` (127.0.0.1:54349, `care_tft`, `care_tft_test`); launchers in `.cache/tft-dev/` (`api.cmd` port 3000, `web-live.cmd` http://127.0.0.1:4183/time-for-team, `admin.cmd` http://localhost:4184/tft). Accounts 99000001–99000060, `tft-admin`, `tft-divadmin`; password in the seed file. Stop the API before reseeding.

**Checks:** see the session's final report (API integration 5/5, smoke 54/54, browser end-to-end, web-voice and web-admin suites).

**Found, not fixed (shared CARE code):** `NotificationsService` runs `void this.drain()` every 2 s with no catch; one Prisma transaction timeout (P2028) crashes the whole API process. Happened twice locally under load.

**Open:** INT-08 server drafts; INT-11; INT-04 start date value; Main Developer review; PR split.

## Time for Team business rules alignment and integration plan — 3 December 2026

**Objective:** read `TFT_BUSINESS_RULES_MASTER.md` V1.0, propose the CARE integration plan, then implement its slice 1 (preview rule fixes). Nothing is committed or approved by the main developer.

**Changes (uncommitted):**

- New `.agent/tftIntegrationPlan.md`: reuse map of existing CARE pieces (PolicyService capabilities, OrganizationUnit/snapshots, Notification + Outbox + Web Push, MediaService/Attachment, AuditEvent, IdempotencyRecord, WorkingCalendarException, web-admin), gaps (no Section table, TFT area "Karawang 1 & 2" vs `Area` enum, notification module split, login `returnTo`), proposed additive schema, API module, seven delivery slices and the INT decisions each needs.
- Slice 1, under `apps/web-voice/src/features/team/`: `report/tft-records.ts` (`exceptionDateProblem`, no reason minimum, `exceptionDates` removed, reminder comments), `report/tft-report-service.ts` (date check, BL-02 reassessment in `updateException`), `report/TftExceptionPage.tsx` (date via `TftDateField`), `report/TftReportDraft.tsx` (explanation draft date as DD/MM/YYYY), `admin/TftAdminPages.tsx` (no duplicate desktop title), `notifications/TftNotificationCenter.tsx` + CSS (icon-only back button on the Time for Team tab: previous page, or Time for Team when opened from a deep link), tests in `report/tft-records.test.ts` and `aktivitas/TftV4.test.ts`.
- PRD §49.13; §49.12 conflict paragraph now points to the approved decisions.

**Checks:** TFT 138/138; typecheck/ESLint/Prettier clean; browser spot checks. Prettier on Windows rewrote line endings of three untouched tracked files; they were restored with `git checkout`.

**Integration readiness (4 Dec 2026):** `.agent/tftIntegrationPlan.md` §8 now holds the INT decision register. Product Owner decided INT-02 (own and subordinate units), INT-05 (CARE Admin only; Division Admin read-only for its division), INT-14 (topic required). Resolved from CARE architecture: INT-01 (PolicyService positions; Default PIC reports for its department; Global PIC and away substitutes get no TFT scope), 03, 06, 08, 09, 10, 12, 13, 16. Recommended defaults: INT-07 (send on holidays), INT-11 (Siang 06:30–18:29, Malam 18:30–06:29, night date = shift start), INT-15 (explanations never in Semua Aktivitas). BL-03 advance limit stays at the next scheduled date. No code changed for this step; the preview already matches the decided items.

**Open:** INT-04 TFT start date (the Product Owner skipped it; planned as `TFT_START_DATE` setting, needed before release); Main Developer review of the plan and shared-code touch points; INT-11 suggestion change not yet applied to the preview. Earlier build snapshot ZIP (`.cache/tft-snapshots/`) predates these changes.

## Time for Team Refinement V4 — 2 December 2026

**Objective:** implement `TFT_Refinement_V4.md` (PRD §49.12). Nothing is committed or approved by the main developer.

**Changes (uncommitted), under `apps/web-voice/src/features/team/` unless noted:**

- Rules and data: `report/tft-records.ts` (new: ownership, 24-hour window, history, obligation state, explanation limits, reminder config), `report/tft-report-service.ts` (records with owner/history/soft delete, explanations, assessments, admin queries, notifications, `subscribe`; options `viewer`, `records`, `now`, `reminders`, `sampleParticipation`), `report/tft-report-types.ts`, `monitoring/tft-completion.ts` (`DoneCheck` may return done/missed/exempt).
- Preview wiring: `tft-preview-service.ts` (new: one service per account shared with notifications; `?simulasi-peran`, `?simulasi-admin=ya`), `aktivitas/tft-preview-records.ts` (new demo records), `TftApp.tsx` (viewer + routes), `report/tft-viewer.tsx` (new), `tft-routes.ts` (edit, exception, admin, notifications).
- Screens: `aktivitas/TftRecordActions.tsx` (new menu, share, delete), feed/detail/parts, `report/TftEditReportPage.tsx`, `report/TftExceptionPage.tsx` (new), details/photos/success pages, `report/TftReportDraft.tsx` (store outside React), `admin/` (new), `notifications/` (new), `home/TftLayout.tsx` (form keys, real bell), `home/TftHomePage.tsx` (admin entry); `home/TftComingSoonDialog.tsx` removed (unused). Outside TFT: `src/App.tsx` lazily wraps the notifications route only when the preview flag is on.
- Tests: new `report/tft-records.test.ts`, `aktivitas/TftV4.test.ts`; Home test updated for the bell.

**Checks:** TFT 136/136; web-voice 302/302; typecheck/ESLint/Prettier clean; flag-OFF main gzip 148,291 bytes, no V4 strings.

**Review in the preview:** `http://127.0.0.1:4183/time-for-team` (terminal tabs "TFT mock API" and "TFT web V4"). Admin: add `?simulasi-admin=ya` once (`tidak` turns it off). Seeded records are in November: `/time-for-team/aktivitas?tab=saya&periode=2026-11`. Notifications: `/notifications?tab=tft`.

**Open:** PRD §49.12 conflicts and pending list; the holistic TFT audit and every earlier deferred item.

## Time for Team Refinement V3 — 2 December 2026

**Objective:** implement `TFT_Refinement_V3.md` and Master Data V1.0 as one batch (PRD §49.11). Nothing is committed or approved by the main developer.

**Changes (uncommitted), under `apps/web-voice/src/features/team/`:**

- Desktop: `home/tft-desktop.css` (new; every rule inside the 1280 px query, scoped to `.tft-v2[data-desktop]`), `home/TftLayout.tsx` (`TftTopNav`, `TftPageTitle`, `useBackTarget`; desktop header always shows the brand), `tft-routes.ts` (`backLinkLabel`), `report/TftReportChrome.tsx` (`PageHeading desktop`), page wrappers in Aktivitas, Detail, Monitoring, Trend, Leaderboard and the report pages; `home/tft-home.css` provisional desktop block removed.
- Master data: `report/tft-locations.ts` rewritten (`MASTER_CANTEENS`, `MASTER_LOCATIONS`, `masterLocationCatalog`, `groupPlaces`, `placeLabel`); `report/tft-report-service.ts`, `report/tft-report-validation.ts`, `report/TftReportDetailsPage.tsx` (plant optgroups).
- Authorization: `report/tft-authorization.ts` (Casual = `section-head`).
- Period: `monitoring/TftPeriodSelect.tsx` (`MONTHS`, all 12, bold Semua), `aktivitas/TftActivityFeedPage.tsx` + `report/tft-report-types.ts` (`from`/`to` range), `leaderboard/TftLeaderboardPage.tsx` (no "Peringkat Divisi"), CSS in `aktivitas/`.
- Tests updated: validation, report flow, Aktivitas, Home (clock pinned), Monitoring, Leaderboard. `.cache/tft-preview` specs updated; new `desktop-v3.spec.ts` + `v3.config.ts`.

**Checks:** TFT 101/101; web-voice 267/267; typecheck/ESLint/Prettier clean; flag-OFF main gzip 147,928 bytes; journeys 8/8 and V3 checks 4/4, overflow 0, axe 0.

**Review in the preview:** `http://127.0.0.1:4183/time-for-team` at ≥ 1280 px for desktop, narrower for mobile. Populated Monitoring/Leaderboard: `?periode=2026-11` (December has nothing due yet).

**Open:** PRD §49.11 pending list; breakpoint remount loses a draft; the holistic TFT audit and every earlier deferred item.

## Time for Team Refinement V2 — 30 November 2026

**Objective:** implement `TFT_REFINEMENT_V2_2026-11-30.md` as one batch (PRD §49.10). Nothing is committed or approved by the main developer.

**Changes (uncommitted), under `apps/web-voice/src/features/team/`:**

- `report/tft-authorization.ts` rewritten (`TFT_LEVELS`, `MINIMUM_REPORTING_LEVEL`, `meetsLevel`, `requiredLevel`); `home/TftRestrictedDialog.tsx` copy; `TftApp.tsx` role doc.
- `home/tft-activities.ts` (Jum’at Bersih level Department; `TftOrganizationLevel` drops Group), `home/TftActivityCard.tsx`, `report/tft-report-options.ts` (Department units for Jum’at Bersih; `PHOTO_MAX = 3`), `monitoring/tft-sample-org.ts` (no Group units), `report/tft-report-service.ts` (photo-count and unit checks on submit; year feed query; Division-only leaderboard), `report/TftReportPhotosPage.tsx` (n/3 counter), `report/tft-shift.ts` (`OFFICIAL_SHIFT_HOURS`, convention comment).
- `monitoring/tft-monitoring-types.ts` (range period; simplified leaderboard query/result), `monitoring/tft-monitoring-params.ts` (range parsing, `periodKey`, `periodYear`), `monitoring/tft-completion.ts` (range bounds, attribution rule comment, `leaderboardResult(inputs, level = 'Divisi')`), `monitoring/TftPeriodSelect.tsx` (shared `TftPeriodFields`, top-bar `TftPeriodSelect`), `monitoring/TftMonitoringFilter.tsx` (shared `TftFilterDialog` with optional organization and date range), `monitoring/TftMonitoringPage.tsx`, `monitoring/useMonitoringParams.ts`, `leaderboard/TftLeaderboardPage.tsx` (Division only), `aktivitas/TftActivityFeedPage.tsx` (`periode` param, shared filter), `aktivitas/tft-feed.ts` (`recentMonths` removed), CSS in `aktivitas/`, `monitoring/`, `leaderboard/`.
- Tests updated: validation, report flow, Monitoring, Leaderboard, Aktivitas, Home. `.cache/tft-preview/*.spec.ts` updated.

**Checks:** TFT 97/97; web-voice 263/263 twice; typecheck/ESLint/Prettier/diff clean; flag-OFF main gzip 148,518 bytes; 64 journey steps clean at 390 and 360 px. A 360 px clip of the Filter button found during review was fixed (month field shrinks; select right padding trimmed).

**Review in the preview:** `http://127.0.0.1:4183/time-for-team` (Manager). Levels: append `?simulasi-peran=` with `member`, `group-leader`, `section-head`, `manager`, `division-head` or `director` (remembered per browser tab).

**Open:** PRD §49.10 pending list; the holistic TFT audit and every earlier deferred item.

## Time for Team stakeholder revisions (locations, shift, authorization) — 27–30 November 2026

**Objective:** implement `TFT_POST_S_REQUIREMENTS_IMPLEMENTATION_V1_2026-11-27.md` as one batch (PRD §49.9). Nothing is committed or approved by the main developer. Earlier the same day a 43-screenshot reference capture was delivered (`D:\data c23\download\Time for Team (TFT) - CARE\TFT_Actual_UI_Reference_2026-11-27.zip`; script `.cache/tft-preview/capture.spec.ts`, now out of date for the form fields).

**Interruptions:** the session dropped twice mid-command (26–27 and 27–30 November). Each time the last edit had not landed and was re-applied from a script saved in the session scratchpad; check that edits landed after any drop.

**Changes (uncommitted), under `apps/web-voice/src/features/team/`:**

- New `report/tft-locations.ts` (catalog types, `placeOptions`, PAD rule, `previewLocationCatalog`), `report/tft-shift.ts` (`suggestShift`, provisional `SHIFT_SUGGESTION`), `report/tft-authorization.ts` (`simulatedPermissions`, `TftReportForbiddenError`), `home/TftRestrictedDialog.tsx`.
- `report/tft-report-types.ts` (input/feed without times; `shift`, `location`, `areaName`; `divisionId` on units; `getReportingPermissions`, `getLocationCatalog`; `locationLabel`), `report/tft-report-validation.ts` (draft `shift`, `area`, `place`; new messages), `report/tft-report-service.ts` (role, catalog checks, permission check on submit; location creation removed), `report/tft-report-options.ts` (units with divisions, PAD and non-PAD sample groups; sample locations removed), `report/TftReportDetailsPage.tsx` (rewritten form; `RestrictedReport` guard), `report/TftReportPhotosPage.tsx` (guard, forbidden handling), `report/TftDateTimeFields.tsx` (time field removed), `report/tft-datetime.ts` (time helpers removed), `report/tft-report.css`.
- `home/TftLayout.tsx` (permissions context `useTftPermissions`, restricted dialog, intent check), `TftApp.tsx` (`?simulasi-peran=` role), `monitoring/tft-sample-org.ts` (sample group B1), `aktivitas/*` and `home/TftHomePage.tsx` (date · shift · place display via `ReportMeta`/`locationLabel`; `formatDuration` removed), `aktivitas/tft-sample-feed.ts` (no times; shift/area null).
- Tests rewritten or adapted: `report/tft-report-validation.test.ts`, `report/TftReportFlow.test.ts`, `aktivitas/TftAktivitas.test.ts`, `home/TftHomePage.test.ts`, `monitoring/TftMonitoring.test.ts`. `.cache/tft-preview/report-flow.spec.ts` updated.

**Checks:** TFT 88/88; web-voice 254/254 twice; typecheck/ESLint/Prettier/diff clean; flag-OFF main gzip 148,518 bytes (the only "Karawang" strings there are CARE's existing Voice area options); 60 journey steps clean at 390 and 360 px.

**Review in the preview:** `http://127.0.0.1:4183/time-for-team` (Manager role by default); `http://127.0.0.1:4183/time-for-team?simulasi-peran=section-head` for the restricted popup (`=manager` to switch back; remembered per browser tab).

**Open:** official location lists and shift boundaries; "Manager" role mapping and Casual permission; area alignment with CARE's area master; the holistic TFT audit and every earlier deferred item.

## Time for Team official assets and Monitoring refinements — 27 November 2026

**Requested by the Product Owner:** align the Jum'at Bersih tile, remove the Monitoring status boxes, and integrate three official assets unchanged.

**Changes (uncommitted):** new `apps/web-voice/src/features/team/assets/` (`TFT_Hero_Banner.png`, `TFT_Logo.png`, `TFT_Report_Completion.png`, SHA-1 identical to the files in `D:\data c23\download\`); `home/TftHomePage.tsx` (banner image, pill removed), `home/TftLayout.tsx` (`TftMark` image), `report/TftReportSuccessPage.tsx` (illustration), `home/tft-home.css`, `report/tft-report.css`, `monitoring/TftMonitoringPage.tsx` (status `dl` removed), `monitoring/tft-monitoring.css` (status styles removed; sparkle positioned in tile, feed-head and table icons), `home/TftHomePage.test.ts` (hero check).

**Checks:** TFT 78/78, web-voice 244/244, typecheck/ESLint/Prettier/diff clean, flag-OFF size unchanged with no TFT assets, 54 journey steps clean, screenshots reviewed.

**Open:** in TFT-enabled builds the PWA precaches the banner and the 1.57 MB illustration; decide before release. The approved sheet overlap still covers the banner's lowest ~1 rem, as in the locked V2 layout. Everything listed in earlier entries stays open.

## Time for Team Leaderboard — 26–27 November 2026

**Objective:** the Leaderboard milestone, the last core TFT feature; proposal approved with all defaults (PRD §49.7). Monitoring was accepted functionally first with the rule alignment recorded in the Monitoring entry below. Nothing is committed or approved by the main developer.

**Interruption:** the session ended mid-command on 26 November. On resume the page and CSS files existed but the route, intent and nav wiring had not been written; it was re-applied and verified. The preview servers had stopped and were restarted with the documented commands.

**Uncommitted changes (in addition to the entries below), under `apps/web-voice/src/features/team/`:**

- New `leaderboard/`: `TftLeaderboardPage.tsx` (tabs, podium, list, filter reuse, URL state), `tft-leaderboard.css`, `TftLeaderboard.test.ts`.
- `monitoring/tft-completion.ts`: `leaderboardResult`; `tft-monitoring-types.ts`: leaderboard query, entry and result; new `TftPeriodSelect.tsx`, now used by Monitoring as well.
- `report/tft-report-types.ts` and `tft-report-service.ts`: `getLeaderboard`. `TftApp.tsx`: route. `tft-routes.ts`: `leaderboard`. `home/tft-intents.ts`: only `notifications` is Coming Soon. `home/TftLayout.tsx`: Leaderboard navigates and is marked current. `home/TftHomePage.test.ts`: Leaderboard removed from the Coming Soon cases.

**Checks run:** TFT 78/78 and web-voice 244/244; `tsc -b`, ESLint, Prettier, `git diff --check` clean; flag-OFF main gzip 148,518 bytes, no TFT strings. `.cache/tft-preview/dev.config.ts` now also runs `leaderboard.spec.ts`: 8 runs, 54 steps at 390 and 360 px with overflow 0 and axe 0.

**Open for the audit (not fixed now, as agreed):** long names wrap to two lines in ranking rows; the "Departemen" tab label is tight at 360 px; plus the Product Owner's deferred improvements from each milestone.

**Next step:** the holistic TFT audit once the Product Owner starts it; still open are real CARE data as one source of truth, organizational drill-down and activity history requirements, permissions, completion-rule confirmation, desktop redesign, final assets, and main developer approvals with the ADR. Commit/PR remain separately gated.

## Time for Team Monitoring — 26 November 2026

**Objective:** the Monitoring milestone, proposal approved with all recommended defaults (PRD §49.6). Nothing is committed or approved by the main developer. Aktivitas was accepted functionally first (entry below); its improvement ideas wait for the holistic TFT audit.

**Uncommitted changes (in addition to the entries below), under `apps/web-voice/src/features/team/`:**

- New `monitoring/`: `tft-monitoring-types.ts` (org unit, period, query and result contracts), `tft-completion.ts` (pure rules: `weekStart`, `scheduledDates`, `completion`, `monitoringResult`, `trendResult`), `tft-sample-org.ts` (5 divisions; contains the report form's sample units), `tft-monitoring-params.ts` and `useMonitoringParams.ts` (URL state, rate formatting), `TftMonitoringPage.tsx` (TMMIN and unit view, ranking), `TftMonitoringFilter.tsx` (form mounted per opening), `TftMonitoringCharts.tsx` (SVG ring, bars, trend line; no new dependency), `TftTrendPage.tsx`, `tft-monitoring.css`, `TftMonitoring.test.ts`.
- `report/tft-report-types.ts` and `tft-report-service.ts`: `getOrganization`, `getMonitoring`, `getTrend`; the mock combines fixed sample participation (hash per unit and week) with simulated reports by unit id.
- `home/TftLayout.tsx`: `useTftBack` page override for the back arrow (used by Monitoring and the trend), Monitoring intent navigates, nav current state. `home/tft-intents.ts`: `monitoring` is no longer Coming Soon. `tft-routes.ts`: `monitoring`, `monitoringUnit`, `trend`, `inMonitoring`, trend header title. `TftApp.tsx`: the three routes. `home/TftHomePage.test.ts`: Monitoring removed from the Coming Soon cases.

**Checks run:** TFT 72/72 and web-voice 238/238; `tsc -b`, ESLint, Prettier, `git diff --check` clean; flag-OFF main gzip 148,518 bytes, no TFT strings. `.cache/tft-preview/dev.config.ts` now runs `report-flow`, `aktivitas` and the new `monitoring.spec.ts`: 6 runs, 46 steps at 390 and 360 px with overflow 0 and axe 0.

**Rule alignment (after the Product Owner's review, same day):** `completion` now classifies every obligation as completed, overdue, due today or not yet due; rate = completed ÷ (completed + overdue), also overall (the first version averaged activity rates and counted a week as due once started). `TftActivityCompletion` has `done`, `overdue`, `dueToday`, `upcoming`, `applicable`; `TftMonitoringResult` has `totals`. Monitoring shows the four counts; the "Bulan berjalan…" note is gone. Re-verified: TFT 73/73, web-voice 239/239, ESLint/Prettier/diff clean, journeys 46 steps clean. Rank names still wrap to two lines at 360–390 px (for the audit).

**Mock-only / not verified:** organization and participation are samples; all users see all of TMMIN; WebKit/iPhone, real API, cross-package unit tests and `test:validation` not run.

**Next step:** Leaderboard milestone (proposal first; it must reuse `completion`), then the holistic TFT audit; commit/PR remain separately gated. Still open: real CARE data as one source of truth, organizational drill-down and activity history, and every earlier deferred item.

## Time for Team Aktivitas: feed, detail and gallery — 26 November 2026

**Objective:** the "Aktivitas — Activity Feed & Detail" milestone from the 25 November resume point. The proposal was approved with all recommended defaults (recorded in PRD §49.5). Nothing is committed or approved by the main developer. Restart instructions in the end-of-day entry below still apply.

**Resume check:** worktree unchanged overnight (`feat/tft-home-v2` at 775d430, same uncommitted files, no fetch run). The preview restarted with the documented commands; the reporting journey passed at 390 and 360 px before any change.

**Uncommitted changes (in addition to the entries below), under `apps/web-voice/src/features/team/`:**

- New `aktivitas/`: `TftActivityFeedPage.tsx` (month select, filter dialog, cards), `TftActivityDetailPage.tsx` (facts, Deskripsi, thumbnails, "Dibuat oleh", `NotFound`), `TftActivityGalleryPage.tsx`, `TftFeedParts.tsx` (activity head, origin chip, photo alt), `useFeedItem.ts`, `tft-feed.ts` (month, duration and date formatting, filter parsing), `tft-sample-feed.ts` (three current-month "Contoh" reports with generated placeholder photos), `tft-aktivitas.css`, `TftAktivitas.test.ts`.
- `TftApp.tsx`: Aktivitas routes; without an injected service it builds the mock from the CARE session (`useAuth`) so simulated reports carry the reporter's name and unit.
- `tft-routes.ts`: `activities`, `activity(id)`, `gallery(id)`, `feedRoute`, `inActivities`, `headerTitle`, back targets for the new pages.
- `home/tft-intents.ts` (`activities` with `highlight`, `activity` with `from` and `feedSearch`, `opensComingSoon`), `home/TftLayout.tsx` (navigates for both, page titles in the header, Aktivitas nav current, back keeps the feed's search), `home/TftHomePage.tsx` (story uses `photos[0]`, opens the detail), `home/tft-story.ts` (sample moved out), `report/TftReportSuccessPage.tsx` ("Lihat Aktivitas" replaces the success screen with the feed), `report/tft-report-types.ts` and `tft-report-service.ts` (feed contract), and the updated Home, flow and validation tests.

**Checks run:** TFT 64/64 and web-voice 230/230 (`vitest run`); `tsc -b` in web-voice, ESLint, Prettier and `git diff --check` clean; flag-OFF build main gzip 148,518 bytes with no TFT strings. `.cache/tft-preview/dev.config.ts` now runs `report-flow.spec.ts` (ending updated: feed after sending, Home story, own detail) and the new `aktivitas.spec.ts`; 36 steps at 390 and 360 px with overflow 0 and axe 0 after giving loading placeholders `role="status"`.

**Mock-only / not verified:** every report is visible to everyone; reports vanish on reload (detail then shows "Aktivitas tidak ditemukan"); sample photos are generated frames; the "Dummy Stock Pictures" were not used because one carries an iStock watermark. WebKit/iPhone, real camera, real API, cross-package unit tests and `test:validation` not run.

**Decisions for the main developer and product owner:** who may see which reports and reporter names; the "…" menu contents; download/ZIP/share link; organisation filters and pagination; cleared sample photos; ADR for the feed contract together with the earlier pending items.

**Acceptance (26 November):** the Product Owner accepted Aktivitas functionally (not final). New improvement ideas from the review are deliberately held for a holistic TFT audit after Monitoring and Leaderboard exist; all outstanding items above stay open.

**Next step:** Monitoring milestone, proposal first (awaiting approval); commit/PR remain separately gated.

## Time for Team end of day: prototype accepted, resume at Aktivitas — 25 November 2026

**Checkpoint:** the Product Owner accepted the current local functional prototype as a development milestone (PRD §49.4). The scope is TFT Home V2 mobile, the reporting and documentation flow, the dynamic Cerita dari TMMIN, location search and add, date and time defaults, and multi-select topics. This is not final visual sign-off, main developer approval, backend approval or release authorization. This entry supersedes the next steps of the entries below; their technical detail still applies.

**State:**

- **Worktree:** `C:/Users/ASUS/Documents/GitHub/CARE-tft-home-v2`, branch `feat/tft-home-v2` at 775d430 (`origin/staging`), no upstream.
- **Uncommitted changes:** `.agent/PRD.md`, `implementationPhases.md`, this file, `apps/web-voice/src/App.tsx`; untracked `apps/web-voice/src/features/team/TftApp.tsx`, `tft-routes.ts`, `home/`, `report/`.
- Nothing is staged, committed or pushed. Other worktrees, including the main checkout and `../CARE-tft`, were not touched.
- **Verification:** the latest results are in the UX Audit V1 entry below.
- **Preview servers:** both TFT preview servers (mock API on 127.0.0.1:3000, Vite on 127.0.0.1:4183) were stopped at the end of the session.
- **ADR review:** no TFT ADR exists (the latest ADR is 0085, unrelated). Still pending main developer approval, with no ADR until then: the `VITE_TFT_PREVIEW` gate, the TFT contextual shell and navigation, the report data contract, and the shared catalog and feed contract.

**Restart the interactive preview (PowerShell, from the worktree root):**

1. In one Terminal tab: `& .\.cache\tft-dev\mock-api.cmd` and wait for "TFT mock CARE API on http://127.0.0.1:3000".
2. In a second Terminal tab: `& .\.cache\tft-dev\web.cmd` and wait for "VITE … ready" on `http://127.0.0.1:4183/`.
3. Open `http://127.0.0.1:4183/time-for-team` in the browser pane (`preview_start` with that `url`; never edit the main checkout's `.claude/launch.json`).
4. Both wrappers put portable Node 22.23.4 on `PATH` from `C:\Users\ASUS\AppData\Local\Temp\claude\b1248bae3df0a420\ffa8b858-a279-49f3-b97b-56965a6f1f3b\scratchpad\node-v22.23.4-win-x64`. If that folder has been cleaned, point both `.cmd` files at another Node 22. `web.cmd` sets `VITE_TFT_PREVIEW=true` and calls the root `node_modules\.bin\vite.CMD --port 4183 --strictPort --host 127.0.0.1` (no pnpm or Corepack).
5. The automated journey (`node node_modules/@playwright/test/cli.js test -c .cache/tft-preview/dev.config.ts`) reuses the running servers.
6. Stop both tabs with Ctrl-C when done. `.cache/` is git-ignored and must never be committed.

**Exact resume point:** the next milestone is **Aktivitas — activity feed and detail**. Do not start it without the user's go-ahead.

- Build it on `TftReportService.listFeed()` and `TftFeedItem`.
- Replace the Coming Soon handling of the `activities` and `activity` intents in `TftLayout`. Those intents come from the Aktivitas nav item, "Lihat Semua", the story card, and "Lihat Aktivitas" on the success page.
- Preserve the accepted Home and reporting behaviour.

**Still open:** backend integration and persistence, organizational mapping (units, Group, plants), reporting and feed permissions, shared catalog governance, desktop redesign, final assets, WebKit/iPhone and real-API verification, main developer approvals and the ADR, and then commit, push, PR to `staging` and merge, each separately approved.

## Time for Team UX Audit V1: story, location, date/time, topics — 25 November 2026

**Objective:** implement `TFT_UX_AUDIT_V1.md` (four targeted changes) as one local batch on the reporting slice below. Nothing is committed or approved by the main developer; the next steps of the reporting entry still apply.

**Uncommitted changes (in addition to the entries below), all under `apps/web-voice/src/features/team/`:**

- `report/tft-report-types.ts`: `TftCatalogEntry`, `TftCatalogRef` (`id: null` = pending new name), `TftTopicCatalog`, `TftFeedItem` with `origin`; `TftReportInput.location`/`topics[]` replace `topicCategory`; service adds `listTopics` and `listFeed`.
- New `report/tft-catalog.ts` (normalize, exact/similar search, `withPending`, `rankQuickTopics`), `report/tft-datetime.ts` (DD/MM/YYYY and HH:mm parse/mask), `report/TftCatalogCombobox.tsx` (one combobox for locations and topics), `report/TftDateTimeFields.tsx`, `report/TftTopicField.tsx`.
- `report/tft-report-validation.ts` (draft stores display strings plus captured `defaults`; new messages; `submittedFields`), `tft-report-options.ts` (`CATALOG_NAME_MAX`, `QUICK_TOPIC_COUNT`), `tft-report-service.ts` (catalogs resolved by normalized name only on accepted submit; feed with object-URL photo), `TftReportDetailsPage.tsx`, `TftReportPhotosPage.tsx`, `TftReportDraft.tsx`, `tft-report.css`.
- `home/tft-story.ts` replaces `home/tft-sample-story.ts` (`pickStory`, `TFT_SAMPLE_FEED`); `TftHomePage.tsx` (`LatestStory`, clickable card); `tft-intents.ts` (`activity` intent; `stories` removed, Lihat Semua → `activities`); `tft-home.css`; `TftApp.tsx` seeds the preview mock with the sample feed.
- Tests rewritten/extended: `tft-report-validation.test.ts`, `TftReportFlow.test.ts`, `TftHomePage.test.ts`. Shared `@care/ui` untouched (its `Combobox` cannot create entries, so a TFT-local one was built on its CSS classes).

**Checks run:** TFT 54/54 and web-voice 220/220 (`vitest run`); `tsc -b` in web-voice clean; ESLint, Prettier, `git diff --check` clean; flag-OFF build main gzip 148,518 bytes, no TFT strings; `.cache/tft-preview/report-flow.spec.ts` (updated; `dev.config.ts` now reuses the running servers) at 390/360 px: overflow 0, axe 0 on all 10 steps after fixing the "Baru" tag contrast. Not run this time: full `pnpm test:unit` across packages, `test:validation`.

**Mock-only / not verified:** one reporter and no access model (feed shows everything); catalogs and feed reset on reload; no plant data, so no plant priority; WebKit `showPicker` fallback; real API.

**Decisions for the main developer:** shared catalog contract (server-side normalized unique key, who may add entries, moderation of near-duplicates), feed access rules, plant mapping source; ADR still pending.

## Time for Team activity reporting: local vertical slice and dev preview — 25 November 2026

**Objective:** build the connected TFT reporting journey (Home → activity selection or preselected activity → details → photos → submit → success → Lihat Aktivitas) with sample data and a simulated submission, plus a local dev preview with HMR. Nothing is committed and nothing is approved by the main developer. This entry supersedes the next steps of the TFT Home V2 entry below.

**Direction from the user (25 November):** TFT Home V2 mobile is accepted in principle; final assets and minor visual polish are deferred; the desktop layout is not accepted and needs a separate redesign. The plan was approved with all recommended defaults; they are recorded in PRD §49.2.

**References:** the PDF `Time for Team UIUX - CARE.pdf` is image-based. Its 15 embedded images were extracted with a standard-library Python script into the session scratchpad (not the repo); screens 2–7 and "Bagian 2/3 (Updated)" define this slice. The PDF's top tabs and "Lainnya" nav item are not used; TFT keeps the V2 bottom navigation.

**Uncommitted changes (in addition to the TFT Home V2 files below):**

- `apps/web-voice/src/App.tsx`: the flag-gated lazy import is now `features/team/TftApp` and the route is `time-for-team/*`. Nothing else in the CARE shell changed.
- New `apps/web-voice/src/features/team/TftApp.tsx` (service and draft providers, `TftLayout`, nested routes) and `tft-routes.ts` (paths, `formActivity`, `backTarget`).
- `features/team/home/`: `TftActivityCard.tsx` (card shared by Home and selection; cards now navigate instead of opening Coming Soon); `TftHomePage.tsx` is content only; `TftLayout.tsx` handles report intents by navigation, marks `+` current during reporting, sends the back arrow to the right parent, clears the draft whenever the route is not one of the two form steps, and asks "Batalkan laporan?" before leaving a dirty report; `tft-intents.ts` adds `from` to the report intent; `tft-home.css` keeps `+` solid while current; `TftHomePage.test.ts` covers the new navigation.
- New `features/team/report/`: `tft-report-types.ts` (contract: `TftReportInput`, `TftReportReceipt`, `TftReportService`), `tft-report-options.ts` (locked categories, limits, sample units and locations marked "contoh"), `tft-report-validation.ts`, `tft-report-service.ts` (in-memory mock with `failNextSubmit`, React context), `TftReportDraft.tsx` (in-memory draft, photo object URLs), `TftReportChrome.tsx` (stepper, activity banner, focused page heading), `TftActivitySelectPage.tsx`, `TftReportDetailsPage.tsx`, `TftReportPhotosPage.tsx`, `TftReportSuccessPage.tsx`, `tft-report.css`, and tests `tft-report-validation.test.ts` and `TftReportFlow.test.ts`.
- Reused without modification: `@care/ui` `Field`, `Input`, `Textarea`, `Checkbox`, `Dialog`, `Button`, `Alert`; web-voice `PhotoSourceSheet`/`usePhotoSource` and `compressPhoto`.
- `.agent/PRD.md` §49.2, `implementationPhases.md` and this entry.

**Design notes:**

- React Router v7 runs navigations as transitions, so clearing the draft before navigating made step 2 redirect back to step 1. The draft is therefore cleared by `TftLayout` after the route changes, never by the pages.
- The browser's own back button is not guarded (`BrowserRouter` has no blocker); TFT's back arrow, Beranda and `+` are.
- The repository uses `exactOptionalPropertyTypes`, so optional `errorText` is passed through a small helper.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0):**

- TFT tests 38/38 (`vitest run src/features/team`): validation, options, routes, Home, and the flow: Manager Lunch from its card to success with the submitted payload checked; Casual 5 Minute Talk category required and "Kategori lain"; refused types and the five-photo cap; failed submission keeps the report and retries; leave confirmation; success and step-2 redirects.
- `pnpm test:unit`: 424 (web-voice 204, api 176, ui 26, frontend-core 16, web-admin 2). `pnpm typecheck` 6/6. ESLint and Prettier on `App.tsx`, `features/team` and `.agent`: pass. `git diff --check`: clean.
- Flag-OFF build and `pwa:compat-check`: pass, main gzip 148,518 bytes (unchanged); 0 matches for `time-for-team`, "Pilih Kegiatan", "Kirim Laporan", `tft-v2`, `TftApp`; Coming Soon dialog text present. Flag-ON build: `TftApp-*.js` 26.6 KB and `.css` 14.0 KB lazy chunks.
- Dev-preview journey (`.cache/tft-preview/dev.config.ts` + `report-flow.spec.ts`, real Vite dev server and mock API, no page mocks) at 390 and 360 px: select, details empty, details with errors (focus moves to the first invalid field), details filled, photos, success: overflow 0 and axe 0 on every step; "Lihat Aktivitas" lands on `/time-for-team` with the Aktivitas dialog.
- TFT Home preview (`.cache/tft-preview/playwright.config.ts`, now limited to `home-v2.spec.ts`) re-run on the flag-ON build: overflow 0 and axe 0 at 390, 360 and 1440 px; remaining dialogs, isolation and the CARE entryway unchanged; cards and `+` open the flow.
- Fixed during the preview: `+` lost its solid look while current; the photo-guidance list had no bullets; invalid selects had no danger border.
- Not verified: WebKit/iPhone, real camera capture, the real CARE API.

**Interactive dev preview (local only):**

- `.cache/tft-dev/mock-server.ts` replays `e2e/helpers/mock-api.ts` over HTTP on 127.0.0.1:3000 (Member session, no database); `mock-api.cmd` runs it with tsx. `web.cmd` runs the root `node_modules/.bin/vite.CMD --port 4183 --strictPort` in `apps/web-voice` with `VITE_TFT_PREVIEW=true` (no pnpm, so the user's shell needs no Corepack download); Vite's existing proxy sends `/api/v1` to port 3000. Open `http://127.0.0.1:4183/time-for-team`.
- Run both from the worktree in Terminal panel tabs (`& .\.cache\tft-dev\mock-api.cmd`, `& .\.cache\tft-dev\web.cmd`), then open the URL in the browser pane. The app's preview pane reads the main checkout's `.claude/launch.json`, which must not be changed for TFT, so no launch configuration is used. The wrappers point at portable Node in an earlier session scratchpad; repoint them if that folder is cleaned. Stop both tabs (Ctrl-C) when done.

**Exact next steps (each needs explicit approval):**

1. Review the slice in the dev preview; collect visual or copy changes.
2. Main developer sign-off on the preview gate, contextual shell and navigation, and the reporting data contract; then the ADR (number after a fresh fetch).
3. Backend design: report endpoint, photo storage, unit/Group and location sources, weekly obligation and duplicate rules, reporting permissions.
4. Activities feed and detail (the "Lihat Aktivitas" hook), official assets, desktop redesign.
5. Then, each separately: commit (not `.cache/`, `.claude/`), push, PR to `staging`, merge.

## Time for Team Home V2: local implementation, verification, lint fixes, visual preview — 23–25 November 2026

**Objective:** build TFT Home V2 (structure and interactions only) behind a preview-only gate, without changing what CARE users see. Nothing is committed, and nothing is approved by the main developer. On 25 November the approved lint, format and flag-OFF fixes were applied, the approved local visual preview ran, and the approved CSS sizing and contrast fixes were applied; all rerun checks pass. Remaining work waits on assets, sign-off and further approvals.

**Source of truth:**

- Locked visual: `TFT_Home_V2_2026-11-23.png` (outside the repo; on 25 November at `D:\data c23\download\Time for Team (TFT) - CARE\UIUX Designs Screenshots\`, 887×1774). It supersedes earlier Home mockups and the Home pages of `Time for Team UIUX - CARE.pdf`; the PDF stays a secondary reference for later flows. The PDF could not be rendered in this session.
- Product scope, locked and provisional decisions: PRD §49.1.

**Branch / worktree:**

- `feat/tft-home-v2` in worktree `C:/Users/ASUS/Documents/GitHub/CARE-tft-home-v2`, from `origin/staging` 775d430 (after PR #137), created without upstream tracking. Not pushed.
- The main checkout (`archive/time-for-team-pre-worktree-2026-11-11`, 59 unrelated uncommitted entries) and `../CARE-tft` (`feat/time-for-team`, merged in PR #135) were left unchanged; work only in the new worktree.

**Decisions (user, 23 November):**

- Mobile: TFT's own five-item bottom navigation (Beranda | Aktivitas | `+` | Monitoring | Leaderboard); CARE's bottom navigation is not used inside TFT and shared CARE navigation components stay unchanged.
- Desktop: CARE sidebar plus a centred TFT column — provisional, pending team approval, not final.
- Unbuilt destinations open one reusable Coming Soon dialog; no placeholder pages.
- Feed is sample-only and marked "Contoh"; the bell's red dot is visual only.
- Legacy `TimeForTeamPage` and its data stay unchanged; the CARE Home entryway stays Coming Soon.

**Pending main developer approval (no ADR written):** the `VITE_TFT_PREVIEW` build gate, the TFT contextual shell in `WorkforceShell`, and the TFT-local navigation. Record them in an ADR only after approval.

**Uncommitted changes:**

- `apps/web-voice/src/App.tsx` (+34/−3): `TFT_PREVIEW = import.meta.env.VITE_TFT_PREVIEW === 'true'` and the lazy `TftHomePage` are declared above `App`, so the bundler folds the flag; the `time-for-team` route is rendered only under `TFT_PREVIEW && TftHomePage`; `resolveCurrent` returns `'tft'` for that path; on mobile the shell renders a bare `<Outlet />` for `'tft'` (same as `submitted`); on desktop the topbar is hidden and the sidebar highlights Home.
- New `apps/web-voice/src/features/team/home/`:
  - `TftHomePage.tsx`: hero placeholder with the live CARE pill, "Pilih Kegiatan", the three activity cards, "Cerita dari TMMIN" with "Lihat Semua", and the sample story card.
  - `TftLayout.tsx`: TFT header (back to `/`, logo placeholder, title, bell with decorative dot), the TFT bottom navigation, the intent context and dialog state. Uses `<main>` on mobile and a `<div>` on desktop, where the CARE shell already provides `<main>`.
  - `TftComingSoonDialog.tsx`: CARE `Dialog` reusing the approved calendar-and-hourglass art and `.tft-soon*` styles from `time-for-team.css` (markup duplicated so the legacy file stays untouched).
  - `tft-intents.ts` (intent type, dialog copy, nav items), `tft-activities.ts`, `tft-sample-story.ts` (`isSample: true`), `tft-home.css` (scoped under `.tft-v2`; icon sizes are set here, overriding the lucide `size` props), `TftHomePage.test.ts` (jsdom, `createElement` without JSX, so the repository's `*.test.ts` ESLint override applies).
- Placeholders: neutral frames for the hero, the TFT mark and the story photo, labelled "menunggu file resmi". No asset was generated, redrawn or cropped.

**Checks run, 23 November (Windows, portable Node 22.23.4 / pnpm 11.8.0):**

- `pnpm install --frozen-lockfile`: done; `pnpm-lock.yaml` unchanged.
- `pnpm --filter @care/web-voice exec vitest run src/features/team/home`: 18/18 (jsdom only logs "scrollTo not implemented").
- `pnpm test:unit`: 404 passed (web-voice 184, api 176, ui 26, frontend-core 16, web-admin 2).
- `pnpm db:generate` then `pnpm typecheck`: 6/6 projects pass.
- `git diff --check`: clean.
- Flag OFF, `NODE_ENV=production vite build` (web-voice) and `pnpm pwa:compat-check`: pass, main gzip 148,544 bytes (budget 166,640). No "Pilih Kegiatan", "Cerita dari TMMIN", `tft-v2` or `TftHomePage` in `dist/`; the Coming Soon card and dialog text are present.
- Flag ON, `VITE_TFT_PREVIEW=true` build to `.cache/tft-preview-dist`: route `time-for-team` registered; `TftHomePage-*.js` (9.2 KB) and `TftHomePage-*.css` (8.5 KB) are separate lazy chunks; main bundle about 120 bytes gzip larger than flag OFF.
- `pnpm test:validation`: 6/9. Failures #4 (`spawnSync pnpm ENOENT`), #6 (build manifest paths use Windows backslashes) and #8 (CRLF `ci.yml`, "missing job quality") look Windows-only and touch no TFT file; not confirmed on Linux. Building the API and web-admin did not change #6. An earlier entry below (category corrections) already recorded #6 and #8 failing on clean staging code on Windows.
- Failing on 23 November and fixed on 25 November: 4 ESLint `no-unsafe-return` errors (the test was `*.test.tsx`, outside the `*.test.ts` override), 2 Prettier wrapping differences, and about 100 bytes of unreachable route markup in the flag-OFF output.

**Fixes and checks, 25 November (approved targeted fixes):**

- `TftHomePage.test.tsx` renamed to `TftHomePage.test.ts`.
- `prettier --write --end-of-line auto` on `App.tsx` and the test only; `App.tsx` keeps CRLF.
- Flag-OFF fold: the route is conditioned on `TFT_PREVIEW && TftHomePage`, and the flag block moved above `App`. Conditioning alone was not enough: the bundler would not inline a `const` used above its declaration.
- ESLint (`App.tsx`, `features/team/home`): 0 problems. Prettier on those files and the three `.agent` docs: pass. `git diff --check`: clean.
- TFT tests 18/18; web-voice unit 184/184; `pnpm typecheck` 6/6.
- Flag OFF build and `pwa:compat-check`: pass, main gzip 148,518 bytes (budget 166,640). `dist/` has 0 matches for `time-for-team`, "Pilih Kegiatan", "Cerita dari TMMIN", `tft-v2` and `TftHomePage`; the Coming Soon dialog text is present.
- Flag ON build: route `time-for-team` registered; lazy `TftHomePage-*.js` (9.2 KB) and `.css` (8.5 KB); main bundle about 140 bytes gzip larger than flag OFF.
- Not rerun (inputs unchanged): the other packages' unit tests and `test:validation`.

**Visual preview and CSS fixes, 25 November (approved):**

- Harness (temporary, git-ignored): `.cache/tft-preview/playwright.config.ts` and `home-v2.spec.ts`. Playwright's `webServer` serves the flag-ON build (`.cache/tft-preview-dist`) with `vite preview --port 4183 --strictPort --host 127.0.0.1` for the run only and stops it afterwards. Member session from `e2e/helpers/mock-api.ts`, service workers blocked, reduced motion. Run: `pnpm exec playwright test -c .cache/tft-preview/playwright.config.ts --output .cache/tft-preview/test-output`. `.cache/tft-preview/compare.mjs <V2 PNG> <capture> <out>` renders a side-by-side with Playwright Chromium (no server).
- First run (3/3 passed): behaviour and isolation correct, but type and spacing were about 20–25% larger than V2: the Manager Lunch meta row and "Cerita dari TMMIN" wrapped, "Leaderboard" was truncated at 390 and 360 px, and axe flagged `color-contrast` on the two placeholder captions.
- CSS fixes in `tft-home.css` only: type scaled down (headings 1.5→1.15rem, card titles 1.15→0.95rem, meta 0.92→0.75rem, header title 1.375→1.2rem, nav labels 0.86→0.7rem, story text smaller); icon sizes set in CSS (card 36 px, meta 14 px, nav 22 px, chevron 16 px, "Cerita" 26 px); tighter card padding and spacing; the `+` raised above the bar with a white ring; placeholder captions `#475569`. Two existing CSS bugs fixed: the Jum'at Bersih sparkle was never absolutely positioned (`.tft-v2-activity__icon > svg` outranked it), and the `.tft-v2 button { font: inherit }` reset overrode "Lihat Semua" (now `.tft-v2 .tft-v2-link`).
- After the fixes: ESLint, Prettier and `git diff --check` pass; TFT tests 18/18; web-voice typecheck pass; flag-OFF build and `pwa:compat-check` pass (main gzip 148,518 bytes, 0 TFT matches in `dist/`); flag-ON build pass (`TftHomePage-*.css` 8.9 KB).
- Final preview (3/3 passed):
  - 390×844: overflow 0, axe 0; no CARE bottom nav or topbar, one `<main>`; nav order Beranda | Aktivitas | Laporkan kegiatan | Monitoring | Leaderboard with Beranda current; cards in the locked order; all 9 triggers open the matching Coming Soon dialog, Escape closes it and focus returns; tapping outside closes it; axe on the open dialog 0; Beranda opens no dialog; back lands on `/` with the CARE bottom nav, and the entryway card still opens the original Coming Soon dialog.
  - 360×800: overflow 0, axe 0, no clipped nav labels, activity meta on one line. Each card's `scrollWidth` exceeds its width only because of the clipped corner swoosh; nothing is visibly cut.
  - 1440×900 (provisional): overflow 0, axe 0; CARE sidebar with Home highlighted, no topbar; TFT column 600 px.
- Captures in `.cache/tft-preview/shots/` (git-ignored): `tft-390-viewport.png`, `tft-390-full.png` (the fixed nav appears mid-page in full-page captures), `tft-390-dialog.png`, `tft-360-*.png`, `tft-1440-*.png`, `care-home-390-after-back.png`, `compare-v2-vs-390.png`, `results.json`.
- Remaining gaps against V2: the story meta row ("Plant GA & S-HE Dept • 12 Nov 2024") still wraps under the category pill at 390; V2's cards and activity icons are slightly larger; the `+` rises a little higher than in V2; lucide `UsersRound` shows two people where V2 shows three; hero, TFT mark and story photo are still placeholders.

**Not run / not verified:**

- Not run: `pnpm verify:local` (selects browser, legacy, capture and fullstack jobs that start servers and Docker and rewrite tracked `e2e/captures/local/`), `openapi:check` (regenerates tracked contracts), `test:openai:smoke` (external service).
- Not verified: WebKit/iPhone, tablet widths (768–1279 px use the mobile layout), real API or full-stack runs, and any visual review with the real assets.

**Local state:** ignored artifacts only (`node_modules/`, `apps/*/dist/`, `.cache/` including the preview harness and captures, `tsconfig.tsbuildinfo`, `test-results/`). An accidental `git add -N` on `features/team/home/` on 23 November was reverted at once; nothing is staged. No server or process is running; ports 4173, 4174 and 4183 were free at the end of the session.

**Exact next steps (each needs explicit approval):**

1. Done 25 November: targeted fixes and the check rerun.
2. Done 25 November: local visual preview, approved CSS sizing and contrast fixes, and the preview rerun (see above).
3. Optional, needs approval: polish the remaining visual gaps (story meta row on one line at 390, card and icon proportions, `+` height), then rerun the preview harness.
4. Obtain the hero artwork, the official TFT logo and the story photo; then wire them in and repeat the preview against the V2 PNG.
5. Obtain main developer sign-off on the gate, contextual shell and TFT navigation, then write the ADR (number after a fresh fetch) and get team approval of the desktop layout.
6. Then, each separately: commit, push, PR to `staging` (a merge deploys satucare.com; the flag stays off there), merge.

**Do not:** mark TFT complete or approved, change the CARE entryway, delete the legacy prototype, or commit `.cache/` preview builds.

## Handover after a late Manager — 3 December 2026

**Problem:** a structural Voice whose Manager missed the window moved to the Deputy/Division Heads, and the Manager then lost Handover. A wrongly routed Voice could not be sent to the right department by the Manager responsible for it.

**Change (`feat/handover-after-escalation`, from `staging` `466e981`, ADR-0059 amendment of 3 December):**

- `canHandover` (`apps/api/src/voices/actions.ts`) and `handoverAllowed` (`voices.service.ts`) allow the Division tier when the actor is the route Manager and still in `tierHolderIds`. Still only before Proses/assignment; still not below the Manager; not after a manual Naikkan.
- Handover now clears `tierLowerHolderIds` and `tierParticipantIds`; the destination restarts at its Manager (tiered) or without a tier (classic), with a full window, as before.

**Checks (local, Windows):** API unit 172 passed; integration `voice-handover`, `tiered-routing-foundation`, `voice-lifecycle` pass. Full integration: 208/209, the one failure (`exposes seeded defaults and edits the working calendar`) also fails on clean staging locally. `tsc`, ESLint and Prettier clean on changed files. Playwright not run (no UI change; the button follows `availableActions`).

**Next:** PR to `staging`, wait for green CI, merge, confirm `/ready` `releaseSha`.

## Private repository: remove checks that need GitHub Advanced Security — 3 December 2026

**Goal:** the repository is about to become private (personal account, GitHub Pro). Hosted checks that only work on public repositories must not block the release gate.

**Change (`ci/private-repository-checks`, from `origin/staging` 93c41df, ADR-0087):**

- `.github/workflows/ci.yml`: removed the `codeql` job and its `release-gate` dependency, the workflow-level `security-events: write` permission, and the PR-only `actions/dependency-review-action` step in `Dependency security` (`pnpm security:audit` stays).
- Kept on purpose: `gitleaks/gitleaks-action` (no license needed for a personal account), Trivy, `pnpm audit`, every application/browser/migration/deployment job, and the `staging` Environment secrets (supported on private repositories with GitHub Pro).
- `scripts/validation/validation.test.mjs`: new regression test that rejects CodeQL, SARIF upload, dependency review or `security-events` in any workflow, and checks that the release gate still requires `secrets`, `dependency-security`, `containers` and `deployment-quality`.
- Docs: ADR-0087 (new), ADR-0047 addendum, rules.md hosted contract, PRD §26.7 and the CI checklist, releaseExecutionChecklist, deploymentGuide §6, implementationPhases.
- Not changed: CI scope (no path skips). Estimated usage is ~45 runner minutes per CI run plus ~22 per staging deploy, about 52 runs in November, against 3,000 included minutes on Pro.

**Unrelated gate fixes on the same branch.** The first PR run failed for reasons that also block `staging`:

- `Dependency security`: new High advisory in `ws` (GHSA-37g9-w4hg-h9qr) via `openai`. `pnpm-workspace.yaml` overrides `ws@^8.0.0` to `8.23.1` (ADR-0045 addendum of 3 December). Audit: 0 High/Critical.
- `Production containers and routing`: Alpine v3.24 replaced OpenSSL 3.5.9-r2 with 3.5.10-r0. Both web Dockerfiles and `deploy/postgres/Dockerfile` now pin 3.5.10-r0 (ADR-0041 addendum of 3 December). Every other apk pin still matches the index.
- The next run's runtime-image Trivy scan found CVE-2026-140044 (High) in BusyBox 1.37.0-r31 shipped by the nginx and Postgres bases. All three Alpine runtimes now pin `busybox`, `busybox-binsh` and `ssl_client` 1.37.0-r32 (second ADR-0041 addendum). Rebuilt `care-web-admin` and `care-postgres` scan clean; `care-caddy` shows only the registered go-jose exception.

**Checks (local, macOS):**

- Actionlint 1.7.7 (pinned image): clean.
- `pnpm test:validation`: 10/10 pass.
- Prettier on changed files; Gitleaks directory and commit scans.
- Pinned `apk add` lines install 3.5.10-r0 on the pinned nginx and Postgres bases; Hadolint is clean.
- API typecheck passes and 176/176 API unit tests pass; `pnpm install --frozen-lockfile` is clean.
- Not run locally: browser, integration and full container jobs; hosted CI covers them.

**Next:** merge the PR to `staging` once CI is green (the `Release candidate gate` must pass without `codeql`), then promote to `main`. The owner then switches the repository to private in Settings → General → Danger Zone. After the switch, watch the first staging push to confirm that the deploy job still reads the `staging` environment secrets, and keep an eye on Actions minutes in Billing.

## Dependency security: cross-spawn and React Router advisories — 1 December 2026

**Problem:** the staging run for PR #142 (Section Head response time, merge `22c7d61`) did not deploy. Attempt 1 failed `API (performance)` marginally (organization aggregate p95 3,044 ms vs 3,000 ms, a code path the fix does not touch). Attempt 2 passed performance but failed `Dependency security`: new advisories were published in between. satucare.com stayed on `b38f898`.

**Change (`fix/dependency-advisories`, from `staging` `22c7d61`, ADR-0045 addendum of 1 December):**

- `pnpm-workspace.yaml` overrides `cross-spawn@^7.0.0` to `7.1.2` (Critical GHSA-ghv9-86vm-4v8m, transitive via ESLint and 15 other paths).
- `react-router-dom` `7.18.2` → `7.18.7` in `apps/web-voice` and `apps/web-admin` (two High: GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj). The 8.x major was not adopted.
- PR #143's first CI run then failed `Production containers and routing`: Alpine v3.24 replaced `libcrypto3`/`libssl3` 3.5.9-r1 with 3.5.9-r2 and dropped r1. Both web Dockerfiles and `deploy/postgres/Dockerfile` now pin 3.5.9-r2 (ADR-0041 addendum of 1 December). Every other apk pin was checked against the current v3.24 index and still matches.
- No application code changes.

**Checks (local, Windows):**

- `pnpm audit --audit-level high` exits 0 (16 Moderate, 3 Low); `pnpm install --frozen-lockfile` is clean.
- `pnpm typecheck` and `pnpm build` pass; web-voice 166, web-admin 2 and frontend-core 16 unit tests pass.
- `pnpm pwa:compat-check` passes (main gzip 149,160 bytes); prettier clean on changed files.
- The pinned `apk add` lines install 3.5.9-r2 on the pinned nginx and Postgres bases.
- Not run locally: Playwright browser/legacy/capture/fullstack and hosted-only gates; CI covers them.

**Next:** PR #143 to `staging`: wait for green CI, then merge. The staging deploy then also ships the Section Head response-time fix (`22c7d61`); confirm `/ready` `releaseSha`.

## Performa Responder: Section Head response time — 1 December 2026

**Problem:** some Section Heads showed "—" for average response time, in Performa Responder and in their own Kecepatan Respons card. Only `RESPONDED`/`MONITORED` counted as a response, and `RESPONDED` is written only while the Voice is Terbuka. Voices raised to a Section Head after the Group Leader answered, or assigned to them by the Manager, are already Direspon. So the Section Head's Proses or chat reply never counted.

**Change (`fix/sh-response-time`, from `staging` b38f898, ADR-0060 addendum of 30 November):**

- `DashboardPeople.measure()` (`apps/api/src/voices/dashboard-people.ts`) takes the person's **first own action** on the Voice as the response, including Proses, assign, chat message, raise, handover, report done and close.
- Automatic escalations, close or report done on behalf of the PIC (`onBehalf`), and the reporter's own actions are excluded.
- The clock starts at the latest arrival: submit, an escalation naming the person in `holders`, or a `VoiceAssignment` to them made by someone else.
- Applies to `GET /dashboard/handlers` and `GET /dashboard/me` alike. No migration and no contract change.
- The fix was first written and tested in a cloud session (commit `42ca889`, not pushable there) and re-applied locally on this branch.

**Checks (local, Windows, Docker `pgvector/pgvector:pg16`):**

- The new test fails on the old query and passes with the new one.
- `dashboard-people`, `dashboard-stored-timings` and `organization-dashboard`: 46/46.
- Full API integration: 207/208. The one failure is `organization-routing` "10,000-account monthly profile", which hit its 300 s timeout on this laptop. That test covers organization import, not the dashboard query. The cloud run (PostgreSQL 16) passed all 208.
- API `tsc`, eslint and prettier (changed files) are clean. Gitleaks finds nothing in the diff.
- Not run locally: browser/capture jobs (no frontend change) and the hosted-only gates (CodeQL, Trivy, deployment).

**Next:** push `fix/sh-response-time`, open a PR to `staging`, merge, then confirm `/ready`. Section Head rows should then show a figure wherever they acted on a Voice in the range.

## Status Voice: reported-done Voices count as Selesai — 28 November 2026

**Problem:** a PIC reports a Medium or higher Voice done and it waits for approval. On the dashboard it still counted as Diproses, so finished work looked unfinished.

**Change (`feat/selesai-menunggu-verifikasi`, from `origin/staging` 673dd60, ADR-0069 addendum):**

- `GET /dashboard/general` counts an `IN_PROGRESS` Voice with `closureReportedById` in the `CLOSED` status bucket, and returns `closedVerifying`.
- The Status Voice tile on Home shows a faint italic **verifikasi: n** under the Selesai figure.
- Badges, stepper and list labels are unchanged. The user dropped the yellow and green Selesai badges and kept only the dashboard tile.

**Checks:**

- New integration test in `dashboard-people` (dashboard files pass 42/42) and a new Playwright test; e2e inventory is now 509.
- web-voice unit tests pass, and so does the PWA gate (main gzip 148,716).

**Next:** open the PR to `staging`, merge it, confirm `/ready`.

## Tutup atas nama PIC and a daily overdue reminder — 27 November 2026

**Problem:** a PIC finishes the work and says so in the chat, but never presses Selesai or Lapor Sudah Selesai, so the Voice stays Diproses. Only the PIC could finish it. The target sent one reminder on the target day and one overdue notice, and nothing after that.

**Change (`feat/close-on-behalf`, from `origin/staging` e23f1e0, ADR-0086):**

- **Leaders above the PIC:** once the target passed, every level above the PIC in the chain and the route Manager get `CLOSE_ON_BEHALF`, via `POST /voices/:id/close-on-behalf`. The closure is credited to the PIC, and Medium and higher still go to approval at the PIC's level. The blue button "Tutup atas nama PIC" was chosen from preview variants.
- **CARE Admin:** gets the same action 2 working days after the target, via `POST /admin/voices/:id/close-on-behalf` (note only).
- **Daily reminder:** the PIC is reminded every working day at 08:00 WIB while overdue. New nullable column `VoiceHandlingTarget.overdueRemindedAt` (migration `20261127090000_overdue_daily_reminder`).

**Checks:**

- 2 new integration tests (leader, Admin and daily reminder); the `tiered-routing-foundation` integration file passes 20/20.
- 2 new Playwright tests; the e2e inventory is now 508.
- API, web-voice and web-admin unit tests pass. tsc and eslint are clean.
- The PWA gate passes (main gzip 148,666).

**Next:** open the PR to `staging` and merge it, then confirm `/ready`.

## CI gate: Alpine pin rollover, libxml2 and effect — 27 November 2026

**Problem:** PR #138 (`fix/admin-handover-tier-reset`) failed three CI jobs, all unrelated to its change. `staging` passed the same jobs on 17 November.

- **Production containers and routing:** Alpine v3.24 replaced `libcrypto3`/`libssl3` 3.5.9-r0 with 3.5.9-r1 and `libexpat` 2.10.0-r0 with 2.11.0-r0, so the pinned `apk add` failed in both nginx runtimes and the Postgres runtime. With the pins moved, Trivy also reported CVE-2026-86144 (High) in `libxml2` 2.13.9-r2.
- **Dependency security:** `pnpm audit` reported GHSA-7589-6fvf-x4pw (High) in `effect` 3.21.0, pulled in by `@prisma/config` 6.19.3.
- **Browser (legacy 1/1):** the known flaky `workforce-guide-webkit` soft-mask poll.
- The API image, scanned locally because CI stops at the first failure, had new Debian findings: OpenSSL QUIC CVE-2026-107494 and CVE-2026-124709 (no fix) and `libzstd1` CVE-2026-124851.
- The zlib exceptions CVE-2026-85091 and CVE-2026-76844 expire on 30 November.

**Change (`fix/alpine-pins-effect`, from `origin/staging` 775d430):**

- The web Dockerfiles and `deploy/postgres/Dockerfile` pin `libcrypto3`/`libssl3=3.5.9-r1`. Both web images pin `libexpat=2.11.0-r0`. All three pin `libxml2=2.13.9-r5` and `zlib=1.4-r0`.
- The API patch stage overlays OpenSSL 3.5.9-1~deb13u1, `libzstd1` 1.5.7+dfsg-1+deb13u1 and `zlib1g` 1:1.3.dfsg+really1.3.1-1+deb13u1.
- The two zlib exceptions are removed. The OpenSSL QUIC CVEs are registered as exceptions until 2026-12-31 (not reachable: Node.js bundles its own OpenSSL, and Prisma only uses TCP).
- `pnpm-workspace.yaml` overrides `effect: 3.22.5`.
- ADR-0041, ADR-0045 and ADR-0057 each get a dated section.

**Checks:**

- Pinned runtime stages built on `linux/amd64`. `nginx -t` passes and PostgreSQL 16.15 starts.
- Trivy 0.70.0 (High/Critical, unfixed included, `.trivyignore`) reports 0 for all five images: API, Caddy, web-voice, web-admin and Postgres. The Trivy fs scan also reports 0, and `check-security-exceptions.sh` passes.
- The API image queries PostgreSQL through Prisma. The Postgres image starts and answers `psql`.
- `pnpm audit --audit-level high` reports 0 High. `prisma validate`, `migrate status` and the `voice-handover` integration tests pass.

**Next:** open the PR to `staging` and merge it, then update PR #138 from `staging` and rerun its CI.

## Admin handover drops the old tier chain — 26 November 2026

**Problem:** Voice CARE-202611-000067 (Medium, tiered) was missed at Section Head and moved up to Department Head (Dedi Slamet Riyadi) automatically on 17 Nov. He handed it to Admin, and Admin routed it to Cahya Tri Kartika L. (Warehouse). `requestAdminHandover` and `resolveAdminHandover` changed only the route owner. `tierLevel` stayed `MANAGER`, `tierHolderIds` stayed with the old route (Supraiytno, Dedi) and the old `tierDueAt` kept running. Cahya never held the Voice, so it never appeared in her account. On 18 Nov the tier cron raised it to Division Head (Hendri Herdiyanto, Aji Sambodo), and it is still `OPEN`. In CARE Admin, Tahap penanganan shows Cahya as "Selesai": `DONE` only means the Voice is past that level.

**Change (`fix/admin-handover-tier-reset`, from `origin/staging` 775d430):** a shared `CLEARED_TIER` resets the tier fields, as Admin PIC handover already does.

- **Request to Admin:** the tier is reset and the clock stops (`tierDueAt` null), so the cron cannot raise the Voice while Admin decides.
- **Route by Admin:** the destination Manager holds the Voice alone on the classic route, with a fresh RESPOND window.
- **Return to the Manager:** same reset, with a fresh RESPOND window.

A new integration test covers a tiered Voice going through Admin.

**Checks:** `voice-handover` and `tiered-routing-foundation` integration tests pass (26). The new test fails without the change. tsc, eslint and prettier pass on the changed files.

**Next:** merge the PR, confirm `/ready`. Repair 000067 with the one-off SQL (backup table first), and check other Voices routed by Admin while tiered.

## Container gate: libxslt and krb5-libs pins — 12 November 2026

**Problem:** PR #135 (`feat/time-for-team` → `staging`, head `8cf0427`) failed "Production containers and routing", and so "Release candidate gate". Trivy found CVE-2026-87636 and CVE-2026-9947 (High) in `libxslt` 1.1.43-r3 in `care-web-voice`, fixed in 1.1.43-r4. `staging` 63cfece passed the same gate on 10 November, so these are new advisories against the frozen base images and unrelated to Time for Team. The scan stops at the first failing image, so the other Alpine runtimes were checked locally:

- the nginx base (web-admin) has the same `libxslt`;
- the Postgres runtime has it too, plus `krb5-libs` 1.22.2-r1 with 16 High findings, fixed in 1.22.3-r0;
- the distroless Caddy runtime has neither; `care-api` (Debian) scanned clean in the PR run.

**Change (`fix/pin-libxslt-1.1.43`, from `origin/staging` 63cfece):**

- `apps/web-voice/Dockerfile` and `apps/web-admin/Dockerfile` pin `libxslt=1.1.43-r4`.
- `deploy/postgres/Dockerfile` pins `libxslt=1.1.43-r4` and `krb5-libs=1.22.3-r0`.
- ADR-0041 section "12 November 2026: libxslt and krb5-libs". All other pins unchanged.

**Checks (Docker Desktop, `linux/amd64`):**

- On the pinned nginx base, the full pinned `apk add` exits 0 and moves `libxslt` from 1.1.43-r3 to 1.1.43-r4. `nginx -t` passes. Trivy 0.70.0 (High/Critical, repository `.trivyignore`) reports 0.
- On the pinned Postgres runtime base, the same pinned `apk add` installs `krb5-libs` 1.22.3-r0 and `libxslt` 1.1.43-r4, and PostgreSQL 16.15 starts its binary. Trivy reports 0 (16 High before the `krb5-libs` pin).
- Not run locally: a full image build of each Dockerfile (the app build stages and the pgvector download are unchanged). The hosted container and Trivy gates on the PR are the release checks.

**Next:**

1. Open the fix PR to `staging` and wait for CI.
2. Merge it; that deploys to satucare.com, so confirm `/ready` `releaseSha` afterwards.
3. Update `feat/time-for-team` with the new `staging` so PR #135 reruns CI.

## Time for Team: dedicated worktree, Coming Soon entryway on every Home, access decision — 11 November 2026

**Objective:** move the approved Time for Team (TFT) homepage entryway off the stale main checkout onto its own branch from current staging, record the main developer's access decisions, make the entryway reach every signed-in CARE user, and keep the unfinished feature behind a Coming Soon dialog. No TFT backend or real posting in this round.

**Confirmed decisions (main CARE developer):**

- Every signed-in CARE user (registered employee) can see and open TFT.
- TFT reuses CARE login, identity and the organization hierarchy. There is no separate registration or user store.
- Permissions to create, edit and monitor records will follow role and organizational scope. No universal edit or admin right is assumed.
- The entryway visual is approved; the reference is `docs/preview-time-for-team/entryway-home-390.png` (untracked).
- Mbak Caca approved the entryway and pushing it to GitHub, after a Coming Soon change: the card opens a Coming Soon dialog instead of the unfinished page. A later revision supersedes the first "words only" version: card and dialog follow the final mockup `Time for Team Coming Soon UI(1).png` (outside the repo). That covers a badge beside the title, the new description, and the illustrated dialog. Home layouts and role content stay as they are in CARE.

Recorded in PRD §49, which separates confirmed, proposed and unknown items.

**Phase:** Phase 13 stays the only `in_progress` phase; new entry at the top of implementationPhases.md.

**Branch / worktree:**

- `feat/time-for-team` in worktree `../CARE-tft`, from `origin/staging` 63cfece (after PR #134). Pushed; PR #135 to `staging`.
- Commit `5fb0f17` "feat: add the Time for Team home entryway and prototype page": `features/team/{TimeForTeam.tsx,time-for-team.css,time-for-team-data.ts}`, the route in `App.tsx`, and the card in `OpsDashboard.tsx`.
- Commit `8cf0427` "feat: show a Coming Soon Time for Team card on every workforce Home": the access follow-up, the Coming Soon card and dialog, the route removal, and these doc updates.
- PR #135's first CI run failed the container gate on new `libxslt` advisories (see the 12 November entry above). After PR #136 merged, `origin/staging` 1ef8b0d was merged into the branch so the PR reruns CI.

**Setup details:**

- The old local `feat/time-for-team` (9a5593d, no commits of its own, never pushed) was renamed to `archive/time-for-team-pre-worktree-2026-11-11`. The main checkout now sits on that archive branch with its uncommitted work unchanged.
- Backup of that working tree before any change: `C:\Users\ASUS\Documents\GitHub\CARE-backups\tft-setup-2026-11-11\` (patch, tar of 407 untracked files, copies of the 19 modified files, sha256 of all 426, verified by extract and re-hash).
- From the main checkout only the TFT files and the TFT lines in `App.tsx` and `OpsDashboard.tsx` were carried over, hand-applied on staging's versions. Not carried over: persistent sessions and the logout dialog (already on `fix/persistent-sessions`), push default-on (already on `feat/push-default-on`), the `?mh=` member-home preview, and the web-admin change.

**Access behaviour now (in `8cf0427`):**

Before, the card showed only on the unit-head operations dashboard. It was hidden for Director (`observer`) and missing on the Member and Komite/Union Homes. Now:

- `OpsDashboard.tsx`: the card renders for every viewer, Director included (the `!props.observer` check is removed).
- `DashboardHome.tsx`: the Komite/Union `organization-home` layout gets the card as the first item of its body.
- `HomePage.tsx`: `MemberHomePage` gets the card right after the hero.
- `/time-for-team` was already inside `SessionGate` / `WorkforceShell` with no capability check, so routing needed no change. Signed out → `/login`; the password-change and wrong-app (CARE Admin) gates apply as on every workforce page. No nav or dock item was added.

**Coming Soon (in `8cf0427`):** all changes are in the shared `TimeForTeamCard`, so every placement behaves the same: Member, Unit Head, Director, Komite/Union.

- `TimeForTeam.tsx`:
  - The card is a `<button aria-haspopup="dialog">` (was a `<Link>` to `/time-for-team`): orange `HeartHandshake` icon, **Time for Team** with a `.tft-badge` **Coming Soon** beside it, "Aktivitas kebersamaan untuk memperkuat tim.", and a chevron. The placement in each Home is unchanged.
  - A tap opens the CARE `Dialog` (`size="sm"`, `className="tft-soon-dialog"`), centred on phone and desktop.
  - The dialog header keeps only the CARE close X: its title stays in the DOM as the accessible name but is visually hidden.
  - The body shows `ComingSoonArt`, a CSS-drawn blue calendar with an orange lucide `Hourglass`, a soft blue blob and four rays. Under it come the visible title **Time for Team**, a larger **Coming Soon** badge, and "Fitur Time for Team akan segera hadir di CARE. Nantikan pembaruannya!". Radix focus trap, Escape, X and focus return are unchanged.
- `time-for-team.css`:
  - Card: 16 px radius, 100 px minimum height, 12 px gap, 18 px title, 15 px description. The description is limited to two lines on phones and runs on one line from 768 px.
  - Shared `.tft-badge`: white on `#c2410c`, because the mockup's brighter orange fails WCAG AA with white text and the a11y suite scans Home.
  - `button.tft-entry` reset, plus the `.tft-soon*` dialog and illustration styles. No new assets or dependencies.
- The card no longer links anywhere.

**Route closed while Coming Soon (in `8cf0427`):**

- `App.tsx`: the `time-for-team` route and the `TimeForTeamPage` import are removed, so `App.tsx` is again identical to `origin/staging`.
- A typed `/time-for-team` now falls through to the shell's existing catch-all (`path="*"` → `<Navigate to="/" replace />`) and lands on Home. Signed-out visitors still go to `/login` first.
- `TimeForTeamPage`, the sample data and the feed CSS stay in `features/team/` for later; restoring the route is one line plus the import. The unused page is tree-shaken out of the build: main gzip went from 150,568 to 148,491 bytes, and no TFT prototype text is left in the built JS.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0):**

- `@care/web-voice` typecheck: pass. ESLint (`App.tsx`, `features/home`, `features/team`) and Prettier (`--end-of-line auto`) on the changed files: pass.
- Build plus `pwa:compat-check`: pass (main gzip 148,491 bytes; budget 166,640). web-voice Vitest: 166/166.
- Coming Soon spec on the worktree build (`vite preview` on 4183, mocked API): 21/21 pass. For each of 7 roles, typing `/time-for-team` lands on `/` with the card and no prototype posts or composer. At 390×844 and 1440×900:
  - the card shows once with the badge and the new description, and there is no link to TFT;
  - a tap opens the "Time for Team" dialog with the exact message while the URL stays `/`;
  - axe on the card and the open dialog has no violations;
  - the X closes it and focus returns to the card; it reopens; Escape closes it.

  Roles: Member, Unit Head (Manager), Group Leader, Division Leadership, Director, Komite, Union Officer. The spec (`.tft-preview/coming-soon.spec.ts`) is a throwaway and stays untracked; screenshots are in the session scratchpad.

- Playwright Chromium (`foundation`, `workforce-journeys`, `dashboard`, `workforce-a11y` including axe on every Home, `member-voice`) with 3 workers: 131/131. An earlier run at default workers had 2 load-related timeouts, which passed when rerun alone.
- Before Coming Soon, the access spec (`.tft-preview/access.spec.ts`, 9/9) showed every role's card opening the page and a signed-out visitor sent to `/login`. Its card-to-page and deep-link steps no longer apply now that the route is removed.
- Not verified:
  - closing by tapping outside the dialog (Radix default, not exercised)
  - phones narrower than 390 px (the badge is allowed to wrap under the title there)
  - WebKit/iPhone
  - real API or full-stack runs
  - the stored capture `e2e/captures/local/workforce-shell-360.png`: it shows a Member Home without the card and will differ once regenerated (captures are artifacts, not assertions).

**Pending / risks:**

- **Silent redirect:** an old bookmark to `/time-for-team` opens Home with no message. Releasing TFT means restoring the route (and pointing the card at it again).
- **Placeholder visuals:** the logo is the lucide `HeartHandshake` icon, and photos are icon frames.
- **Undefined permissions:** who sees whose posts, and who may edit, delete or moderate. Record-level permissions need a backend design with role and organizational scope (PRD §49 "Usulan" / "Belum diketahui").
- **ADR not written.** An ADR for TFT access and identity is recommended by rules §7 but needs approval first (next free number 0085).
- **No committed e2e for TFT.** Adding one under `e2e/` means bumping the inventory total in `scripts/validation/validation.test.mjs`.
- **Keep out of commits:** `.tft-preview/` and `docs/preview-time-for-team/`.

**Next recommended action:** wait for PR #135's rerun CI to pass, then decide on merging it. A merge to `staging` deploys the Coming Soon card to satucare.com, so confirm `/ready` `releaseSha` afterwards. Before the real feature: agree the TFT data and permission model and write the ADR.

## Penanganan Khusus chip, closures credited to the PIC, Migrasi switch — 10 November 2026

**Objective:** three fixes requested by the product owner, agreed in discussion and through rendered mock variants before execution:

1. Voices in Penanganan Khusus could not be found as a list; only a badge and a small "Penanganan Khusus: N" text existed. Wanted on both Voice Untuk Saya and Voice Tim Saya. Picked: **variant B**, a chip in the Status Voice card (over variant A, a separate list card).
2. **Selesai oleh saya** must mean "Voices I handled as PIC that are finished", not "Voices whose Selesai button I pressed". Reported case: Y. Kristiawan (Section Head, Employee Satisfaction Service) saw 4 Voices on Voice Untuk Saya but 6 in Selesai oleh saya.
3. Migrated Voices made the figures confusing. Wanted: CARE Voices only by default, with a small, simple toggle to include migrated ones. Picked: **T1**, a small switch pill **Migrasi** in the hero filter row (over T2, a full-width "Termasuk Voice migrasi" line).

Decision record: ADR-0084 (`docs/adr/0084-special-handling-list-pic-credit-and-migrated-toggle.md`), PRD §48 (plus pointers in §15.5 and the §18.8.6 "Selesai oleh saya" bullet).

**Phase:** Phase 13 stays the only `in_progress` phase; new entry at the top of implementationPhases.md.

**Branch:** `feat/special-handling-and-migrated-toggle` from `origin/staging` 42473c8 (after PR #133), in a worktree in the session scratchpad. The main checkout on `feat/time-for-team` is far behind staging and holds unrelated uncommitted work, so it was not used. Mock and final screenshots are untracked in the main checkout under `docs/preview-special-migrasi/` (`1-…` to `7-…` are the mock variants; `chip-360`, `hero-360-*` and `dashboard-1440-*` show the implemented UI).

**Findings behind the decisions (from code, not production data):**

- `closedByScope` counted the latest unreopened `ClosureCycle.actorId`. Approved reports were already credited to the PIC (ADR-0069), but a direct close or a report done by a **substitute** (`actingFor`) was credited to the substitute.
- `closedByScope` had no migrated filter. The legacy import (ADR-0061) records the old platform's handler as the closure actor, so migrated Voices counted in Selesai oleh saya. Status Voice also included them; only timeliness and averages excluded them.
- Production data was not queried (the VPS is reachable only via the Hostinger console), so which of these explains the 6-vs-4 case is inferred, not confirmed.

**Behaviour now:**

- **Penanganan Khusus chip** (`OpsDashboard.tsx` StatusCard): amber chip "N Penanganan Khusus ›" (`aria-label` "N Voice Penanganan Khusus") under Perlu perhatian on Voice Untuk Saya and Voice Tim Saya when `specialHandling > 0`; hidden for the Director. It opens Voice Member on the current list with `due=SPECIAL` and the dashboard filters. `dueFilter('SPECIAL')` returns Diproses Voices whose current cycle has a SPECIAL target; Voice Member's Tenggat filter has the option "Penanganan Khusus".
- **PIC credit** (`voices.service.ts` `creditedPic`): `close` and `reportDone` credit `ClosureCycle.actorId`, `ClosureReport.actorId`, `Voice.closureReportedById` and the approver notification to `currentHandlerId` for General Voices. The actor is credited when no handler is recorded and for Private Voices. Events keep the real actor. The pending part of `closedByScope` is now "pending report and I am the handler". Migration `20261110090000_credit_closure_to_pic` re-credits existing open cycles of closed General CARE Voices, pending reports, and `closureReportedById` to `currentHandlerId`.
- **Migrasi switch:** the dashboard query `migrated=true|false` (default false) adds `legacySource IS NULL` to the cohort in `OrganizationDashboard.context`. Aggregate, preview, Performa Responder, Diri Saya and the other-basis total are therefore CARE-only by default; participation and Selesai oleh saya apply the same rule separately. UI: a `role="switch"` pill "Migrasi" after the filter button; URL state `migrated=1`, cleared by the filter reset. Links to Voice Member carry `migrated=1`. Voice Member sends `origin=CARE` (new on `GET /work-items`) unless `migrated=1` is set or a search is typed; its tab counts pass `migrated` to the preview.

**Files changed:**

- API: `src/voices/{dashboard,dashboard-people,voices.service}.ts`, `src/auth/policy.service.ts`, `scripts/{dashboard-openapi,enrich-openapi}.ts`, `openapi.json`, new migration `prisma/migrations/20261110090000_credit_closure_to_pic/`.
- Tests: `test/integration/dashboard-people.integration.test.ts` (new case), `tiered-routing-foundation.integration.test.ts` (substitute close), `legacy-voice-import.integration.test.ts` (default excludes, `migrated=true` includes).
- Contracts: `packages/contracts/src/generated.ts`.
- Web: `features/home/{DashboardHome,OpsDashboard}.tsx`, `features/work/WorkItemsPage.tsx`, `styles.css`.
- E2E: `e2e/dashboard.spec.ts` (new test), `e2e/helpers/dashboard-fixture.ts` (passes `specialHandling`), `scripts/validation/validation.test.mjs` (inventory 505 → 506).
- Docs: ADR-0084, PRD §48 (+ §15.5 and §18.8.6 pointers), implementationPhases.md, this handoff.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0, throwaway `pgvector/pgvector:pg16` on 54339):**

- Typecheck `@care/api`, `@care/web-voice`: pass. ESLint and Prettier (`--end-of-line auto`) on changed files: pass.
- `pnpm openapi:generate` run twice; the second run produced no diff. `generated-contract.mjs` cannot spawn `pnpm` on Windows (ENOENT), so that script itself was not run.
- API unit 176/176; web-voice Vitest 166/166.
- API integration + security (all files, sequential): 217/218. The one failure was `legacy-voice-import` asserting migrated Voices on the default dashboard, which is the intended change; the test was updated and passes alone (3/3). Changed suites `dashboard-people` + `tiered-routing-foundation`: 31/31. Migrations applied cleanly to a fresh database; the backfill ran on empty tables and was not exercised against existing rows.
- Playwright Chromium on a fresh web-voice build (`dashboard`, `member-voice`, `workforce-journeys`, `workforce-a11y`, `closure-approval`, `voice-lifecycle`): 144/145. The failure was the first test of `dashboard.spec.ts` timing out while the preview server warmed up under 6 workers; it passes on its own (twice, together with the new test).
- `pwa:compat-check`: pass (main gzip 148,123 bytes; budget 166,640).
- Not run: full `verify:local`, the legacy WebKit and visual projects, the validation inventory test itself (count raised by hand for one new test), `test:migration:upgrade`, hosted CI, and a real-device check.

**Next:**

1. Commit on the branch, run Gitleaks, open a PR to `staging`, wait for CI, merge, confirm `/ready` `releaseSha`.
2. After deploy, as Y. Kristiawan (or any Section Head): Selesai oleh saya should no longer exceed what they handled as PIC; switching **Migrasi** on should bring migrated volume back; the chip should appear when a Voice in the unit is in Penanganan Khusus.
3. If users miss the Migrasi pill on phones (it sits at the end of the scrolling filter row), move it before the area filter.

## Reporter profile for responders and location-first Voice detail header — 9 November 2026

**Objective:** on the Voice detail, responders saw only the reporter's name. They need the reporter's division → department → section → line (when present) without crowding the page. The product owner also asked for a tidier hero with the location highlighted, and a highlighted Detail Voice card. Agreed through rendered mock variants before execution:

1. Reporter profile: option **B** — the name in the hero opens a sheet (chosen over an inline path in the hero and over a collapsible row under the hero).
2. Hero: option **3** — title → Lokasi block → grid Severity | Kategori / PIC | Pelapor (chosen over pills + location box, and pills above the title).
3. Detail Voice: option **2** (tinted header band) with a stronger blue outline and a glow-like shadow.

Decision record: ADR-0083 (`docs/adr/0083-reporter-profile-and-voice-detail-header.md`), PRD §47 (plus short pointers in the §11 detail paragraph and §43.5).

**Phase:** Phase 13 stays the only `in_progress` phase; new entry at the top of implementationPhases.md.

**Branch:** `feat/responder-reporter-profile` in worktree `../CARE-reporter-profile`, from `origin/staging` 75ca3df (after PR #132). Not committed or pushed yet. The main checkout (`feat/time-for-team`, 96 commits behind staging with its own uncommitted work) was left as it was; the temporary prototype edits made there for the mockups were reverted. Mock screenshots are untracked in the main checkout at `docs/preview-reporter-profile/` (the `final-*` files show the approved design); the screenshot spec `.tft-preview/reporter.spec.ts` there is a throwaway.

**Behaviour now:**

- **Profil pelapor** (`apps/web-voice/src/components/ReporterProfileSheet.tsx`, new): for `GENERAL_RESPONDER` and `LEADERSHIP_GENERAL_READ_ONLY`, the Pelapor cell shows the name as a link-styled button (`aria-label` "Lihat profil pelapor <name>"); it opens a `BottomSheet` "Profil pelapor" with name, No. Reg, Divisi, Departemen, Section, Line. Empty Section/Line rows are skipped. Values come from the submit snapshot.
- **Hero** (`VoiceHero.tsx`): for a non-closed Voice, full variant, non-Komite audience: title → `.voice-hero__location` (LOKASI label, area bold, location detail) → `dl.voice-hero__people.voice-hero__facts` with Severity, Kategori (only when the Voice has a category), PIC, Pelapor (responder/leadership only). A last cell alone on its row spans both columns. The compact (chat) hero keeps its chip strip; the closed hero and both Komite heroes are unchanged. The old `.voice-hero__place` and dead `.voice-hero__location` rules were removed from `styles.css`.
- **Detail Voice card** (`VoiceDetailPage.tsx` + `styles.css`): header band on `--raw-brand-50` with a `FileText` badge, 1.5 px `--raw-brand-500` outline, 4 px translucent brand ring plus diffuse brand shadow. Text on light brand backgrounds uses `--raw-brand-700` (brand-600 failed axe at 4.43:1).
- **API:** `reporter.line` (`Voice.reporterLineSnapshot`) added to General detail (responder + leadership) and Admin private full-identity detail (`voice.contracts.ts`, `voices.service.ts`). OpenAPI (`scripts/enrich-openapi.ts`): `GeneralResponderVoiceDetail.reporter` now documents `directorate`, `section`, `position`, `line` (section/line required-nullable); Leadership and AdminPrivate gain `line`. Union and reporter-self audiences unchanged. `openapi.json` and `packages/contracts/src/generated.ts` regenerated (diff limited to these fields).

**Files changed (worktree `../CARE-reporter-profile`):**

- API: `src/voices/{voice.contracts,voices.service}.ts`, `scripts/enrich-openapi.ts`, `openapi.json`, `test/integration/responder-matrix.integration.test.ts` (seed has section/line snapshots; new case "shows responders the reporter organization path down to the line"; leadership case asserts `line`).
- Contracts: `packages/contracts/src/generated.ts`.
- Web: `src/components/{VoiceHero,ReporterProfileSheet(new)}.tsx`, `src/features/voice/VoiceDetailPage.tsx`, `src/styles.css`.
- E2E: `e2e/voice-consent.visual.spec.ts` (GENERAL_RESPONDER detail opens the profile sheet, checks No. Reg/department/section and that a null line is hidden; new capture `detail-reporter-profile-360`). No new test was added, so the browser inventory count is unchanged.
- Docs: ADR-0083, PRD §47 (+ §11/§43.5 pointers), implementationPhases.md, this handoff.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0):**

- Typecheck `@care/contracts`, `@care/api`, `@care/web-voice`, `@care/web-admin`: pass.
- Prettier `--check --end-of-line auto` on all changed files: pass.
- `pnpm openapi:generate`: regenerated; `scripts/validation/generated-contract.mjs` cannot spawn `pnpm` on Windows (ENOENT), so the generated-contract check was not run locally; the regenerated diff contains only the intended fields.
- Unit: web-voice 166/166, API unit 171/171.
- Integration (throwaway `pgvector/pgvector:pg16` on 54349, migrated, stopped afterwards): `responder-matrix` + `division-admin` 13/13.
- Playwright (builds of web-voice and web-admin): Chromium `voice-consent.visual`, `voice-consent`, `workforce-journeys`, `workforce-a11y`, `closure-approval`, `workforce-security`, `shop-routing.visual`, `workforce-handover` 115/115 after the contrast fix (first run: three axe failures from brand-600 on brand-50, fixed); `legacy-ios` + `visual` projects 191/191; reran detail-related Chromium + visual specs after the last CSS change 98/98. Captures `detail-identity-GENERAL_RESPONDER`, `detail-identity-REPORTER_SELF`, `detail-reporter-profile` reviewed; tracked `e2e/captures/local/` restored afterwards (Windows captures replace the darwin references).
- `scripts/check-pwa-compatibility.mjs`: pass (workforce main gzip 147,759 bytes).
- Not run: full `verify:local`, full browser suite, fullstack project, migration/performance harnesses (no schema or query change), Gitleaks (no commit yet), hosted CI.

**Next recommended action:** run Gitleaks, commit on `feat/responder-reporter-profile`, push, open a PR into `staging`, wait for green CI, merge, then confirm `/ready` releaseSha and check a real Voice detail as a responder on staging (including a Voice with and without a line).

## Private Voice also on low confidence — 5 November 2026

**Problem (staging after #128):** "member tidak ramah dan mengolok-olok" came back below the confidence threshold, and with "bullying" added the reporter still sent it as General into Kesejahteraan. Cause: a low-confidence result (including its `privateSuggested`) was never stored; Manual Fallback then let the reporter pick a category, and the manual record had no Private flag.

**Change (`fix/private-low-confidence`, from `origin/staging` 7221db7; ADR-0078 amendment, PRD §43.5):**

- `voices.service.classify`: General + `LOW_CONFIDENCE` + `candidate.privateSuggested` is stored as an AI classification (low confidence kept); `ai.service` returns model/prompt/response id with low-confidence results.
- Prompt `care-classification-v1.10`: mocking/insulting/humiliating/belittling/shouting/excluding counts as bullying or intimidation; confidence must not drop just because no General category fits.
- `DraftPreviewPage`: same lock; **Lanjut ke Private Voice** opens `/drafts/:id/edit` with `state.toPrivate`, which `useDraftWizard` turns into `switchToPrivate()` after the draft loads.

**Checks:** API/web typecheck; API unit 171/171; `organization-routing` (incl. new low-confidence case) 4/4 + 1 skipped (10k timing); Playwright `workforce-journeys` 55/55; inventory 496; ESLint/Prettier.

**Not verifiable locally:** whether the live model now flags "tidak ramah dan mengolok-olok" with enough confidence; re-test that sentence on staging after deploy.

**Same branch, 9 November 2026: General Voice offered for Private Voices about general issues** (product owner: suggestion only, not forced, because General shows the reporter's name to handlers).

- Branch merged with `origin/staging` 6ab61e2 (#130, #131) first; doc and inventory conflicts kept both sides.
- Prompt/tool: `generalSuggested` (required in the tool schema; true only for PRIVATE and clearly general, person-free issues; false when unsure). `AIClassification.generalSuggested` + migration `20261109090000_private_general_suggestion`; OpenAPI/contracts regenerated.
- Web: `GeneralSuggestionDialog.tsx` (stacked buttons under 400 px), used by `CreateVoicePage` review and `DraftPreviewPage`; `useDraftWizard.switchToGeneral` (scrolls to top; Private consent fields are not sent for General). The draft preview passes `state.toGeneral` / `state.toPrivate` to `/drafts/:id/edit`.
- Screenshots (untracked): main checkout `docs/preview-general-suggestion/`.
- Test note: on `/drafts/:id/edit` the page re-reads the saved draft after analysis, so the e2e mock draft must carry the same classification as the classify response.

Checks: API unit 171/171; Playwright `workforce-journeys` + `voice-consent` 76/76; pop-up test 5/5 repeated; inventory 505.

## CARE Admin menu sections and report dashboards — 8 November 2026

**Objective:** make CARE Admin usable for reporting and easier to navigate. Requests from the product owner, agreed through HTML mockups before execution:

1. Tidy the long Admin menu into clearly labelled sections.
2. Voice Explorer: a summary dashboard above the list (totals per status, category, severity, average response and completion) that follows the filters; separate migrated Voices from the explorer.
3. Akun: a dashboard above the list covering all accounts, not only responders.
4. Summaries must slide up (collapse) so the list has room; Voice Migrasi needs no summary; rename Union to **Komite**; pages with several sections (e.g. Route & Kategori) must separate them clearly.

ADR-0082 (`docs/adr/0082-admin-navigation-and-report-dashboards.md`) and PRD §11.5 / new §46 hold the rules.

**Phase:** Phase 13 stays the only `in_progress` phase; new entries at the top and bottom of implementationPhases.md.

**Branch:** `feat/admin-dashboards` in worktree `../CARE-admin-dash`, from `origin/staging` 5061bd2 (after PR #129). PR khalshaqzzy/CARE#130 merged to `staging` 8 November 2026 (PR CI green on 63718f3 after a test-type fix). The staging push run (d2a4a04) failed and skipped the deploy: `Production containers and routing` hit a transient GitHub 504 downloading pgvector, and the read-receipt e2e scanned the **Info pesan** sheet with axe while it was still fading in (blended colours, contrast 3.79). Follow-up branch `fix/read-receipt-axe-wait` waits for full opacity before the scan (`voice-read-quick-replies` 25/25 with 2 workers); after it merges, confirm the staging run deploys and `/ready` shows the new releaseSha. Mockups (v1, v2) and final screenshots of the built pages with mock data are untracked in the main checkout at `docs/preview-admin-redesign/` (`mock.html`, `final/*.png`). The `feat/time-for-team` working tree in the main checkout was not touched.

**Decisions (product owner, this session):**

- Menu sections approved as shown: Ringkasan · Voice · Akun & Akses · Konfigurasi · Sistem.
- Summaries on Voice Explorer and Akun only, collapsible ("Sembunyikan / Tampilkan"); Voice Migrasi has no summary.
- "Akun Union" becomes "Akun Komite".
- Pages with several jobs are split clearly (implemented as tabs).
- Follow-up the same day: Handover Admin and Koreksi Kategori become tabs inside Voice Explorer; Kalender & Eskalasi, Jawaban Cepat and Panduan become one menu, **Pengaturan Sistem**, with three tabs.

**Behaviour now:**

- **Menu** (`apps/web-admin/src/App.tsx`, `packages/ui/src/navigation.tsx` + `styles.css`): `Sidebar` items accept `group` (section heading; divider when collapsed) and `badge`. Admin items and labels: Overview | Voice Explorer, Voice Migrasi (`/voice-migrations`, new), Handover Admin (badge = pending queue first page, `N`/`N+`), Koreksi Kategori | Akun, Akun Komite, Admin Divisi | Data Organisasi, Route & Kategori, Kalender & Eskalasi, Jawaban Cepat, Panduan | Audit, Status Sistem. Routes unchanged. Division Admin menu unchanged.
- **Voice Explorer** (`features/voices/VoiceExplorerPage.tsx`, new `VoiceSummary.tsx`): always sends `origin=CARE`; category filter from `GET /admin/general-voice-categories`; date filter is **Dikirim dari / Sampai** as WIB day bounds (`wibRange`); warning alert replaced by "Akses Private diaudit"; **Unduh Excel** in the header. **Ringkasan Voice** below the filters: KPI tiles (status tiles toggle the status filter), Waktu penanganan, bars for Kategori / Severity / Area (click toggles the filter).
- **Collapsible summary** (`components/AdminSummary.tsx`): header with title, meta, and Sembunyikan/Tampilkan (`aria-expanded`); hidden = one line of chips, body folds via CSS grid rows; state in `localStorage` key `care-admin-summary:<id>` inside try/catch. Also `AdminBars` and `formatDuration` (`short` form "5j 12m" for tiles/chips).
- **Voice Migrasi** (`features/voices/VoiceMigrationPage.tsx`): `origin=MIGRATED`, newest first, columns ID CARE, platform / earlier ID, title (links to `/voices/:id`), category, severity, PIC; filters search/category/severity/dates; export.
- **API — Voice:**
  - `VoicesService.listWhere(query, scope)` now builds the browse filter for the list, the summary and the export; `VoiceListQuery.origin` (`CARE`/`MIGRATED`, else 400 `ORIGIN_FILTER_INVALID`); list items include `legacyId`.
  - New `AdminVoicesController` (`/admin/voices/summary`, `/admin/voices/export`, CARE_ADMIN) and `AdminVoiceReportService` (`apps/api/src/voices/admin-voice-report.service.ts`). Summary = Prisma `groupBy` counts on `listWhere` + `OrganizationDashboard.cohortPerformance(where)` (new public wrapper around `performanceFor` with `overdue: true`).
  - `dashboardSql` additionally serializes `{ not: null }` and `{ contains, mode: 'insensitive' }` (escaped `ILIKE`).
  - Export: one `Voice` sheet, limit 10 000 (400 `EXPORT_TOO_LARGE`), Private reporter/category redacted, audit `ADMIN_VOICE_EXPORT` (`resourceType VOICE`, `resourceId export`).
- **API — Akun:** `AdminService.accountWhere(params)` extracted from `accounts()`; new `accountSummary` + `GET /admin/accounts/summary` (status, kind, role = Member + responder levels, each with logged-in counts). OpenAPI: `AdminVoiceSummary`, `AdminVoiceBucket`, `AccountOverviewSummary`, `AccountSummaryBucket`; `origin` param on `VoicesController_list`.
- **Akun page** (`features/accounts/AccountsPage.tsx`, new `AccountsSummary.tsx`): Ringkasan Akun replaces `ResponderLoginSummary` (deleted) and, for CARE Admin, the per-unit `LoginSummary`; "Ekspor belum login" moved to the header; jenis akun option "Union" shown as "Komite". Division Admin keeps `LoginSummary`.
- **Overview** (`features/overview/OverviewPage.tsx`, rewritten): Voice bulan ini, Perlu tindakan, Akun workforce aktif, status line.
- **Tabs** (`components/AdminSections.tsx`, `?tab=`; keeps other params, drops `cursor`/`cursorHistory`): Route & Kategori (`remediation`/`categories`/`shops`, status strip above), Kalender & Eskalasi (`calendar`/`deadlines`), Data Organisasi (`import`/`history`), Status Sistem (`health`/`ai`).
- **Merged pages:** new `features/voices/VoiceHubPage.tsx` (CARE Admin `/voices`: tabs `voices` / `handovers` / `corrections`; Division Admin still gets `VoiceExplorerPage` directly via `VoicesPage` in `App.tsx`) and `features/settings/SystemSettingsPage.tsx` (`/settings`: tabs `escalation` / `quick-replies` / `guides`). Old routes redirect to the tab; `/handovers/:id` stays and returns to `/voices?tab=handovers`. `useHandoverCount` moved to `src/use-handover-count.ts`; menu highlighting via `navItemFor(path)`. `AdminSections` now provides a depth context: inner tabs use `?section=`, and `AdminPageHeader` inside a tab renders as a section header (`admin-pagehead--section`, h2, actions kept). The explorer tab's header reads "Semua Voice".
- **Komite naming:** Union page title/slots (Ketua Komite, Komite 1/2), remediation drawer links.
- `features/division/DivisionPages.tsx`: `ExportButton` takes an optional `download` function (reused for the Admin export).

**Files changed (worktree `../CARE-admin-dash`):**

- API: `src/voices/{voices.service,dashboard,voices.module}.ts`, new `src/voices/admin-voice-report.service.ts`, `src/voices/admin-voices.controller.ts`; `src/admin/{admin.service,admin.controller}.ts`; `scripts/enrich-openapi.ts`; `openapi.json`; `packages/contracts/src/generated.ts`.
- UI package: `packages/ui/src/navigation.tsx`, `styles.css`.
- Admin: `App.tsx`, `admin-api.ts`, `styles.css`, new `components/{AdminSummary,AdminSections}.tsx`, `features/accounts/{AccountsPage,AccountsSummary(new)}.tsx` (`ResponderLoginSummary.tsx` deleted), `features/voices/{VoiceExplorerPage,VoiceSummary(new),VoiceMigrationPage(new)}.tsx`, `features/overview/OverviewPage.tsx`, `features/remediation/RemediationPage.tsx`, `features/escalation/EscalationSettingsPage.tsx`, `features/imports/ImportsPage.tsx`, `features/system/SystemStatusPage.tsx`, `features/union/UnionPage.tsx`, `features/division/DivisionPages.tsx`.
- Merged-pages follow-up: `App.tsx`, `use-handover-count.ts` (new), `components/{AdminSections,AdminPageHeader}.tsx`, `features/voices/{VoiceHubPage(new),VoiceExplorerPage}.tsx`, `features/settings/SystemSettingsPage.tsx` (new), `features/handovers/AdminHandoverPage.tsx`, `features/overview/OverviewPage.tsx`, `styles.css`; specs `admin-dashboards` (menu/hub assertions), `admin-journeys`, `admin-guides`, `voice-read-quick-replies` (menu → tab navigation, plus a pinned clock: the read-receipt test showed "Kemarin, 08.25" once the fixture date of 7 November was in the past).
- Tests: new `apps/api/test/integration/admin-reports.integration.test.ts` (5), `apps/api/src/voices/dashboard.test.ts` (+1), new `e2e/admin-dashboards.spec.ts` (3); updated `e2e/helpers/mock-api.ts` (account/voice summary + export routes), `admin-a11y`, `admin-journeys`, `admin-improvements`, `admin-login-tracking`, `admin-fullstack`, `admin-pages.visual`, `design.visual`, `escalation-settings.visual`, `shop-routing.visual`, `foundation` specs (new headings, exact heading matches, tab navigation); `scripts/validation/validation.test.mjs` inventory 500 → 503.
- Docs: ADR-0082, PRD §11.5 + §46, implementationPhases.md, this handoff.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0; throwaway `pgvector/pgvector:pg16` on 54339, stopped afterwards):**

- `tsc` typecheck api, ui, web-admin; ESLint on changed admin/ui/api sources; Prettier `--check --end-of-line auto` on all changed files: pass.
- `pnpm openapi:generate` + `scripts/validation/generated-contract.mjs`: pass.
- Integration: `admin-reports` 5/5; voice-pagination, division-admin, login-tracking, admin-improvements, dashboard-filter, organization-dashboard, legacy-voice-import, responder-matrix 57/57.
- Unit: API 176/176 (incl. new `dashboardSql` case), UI 26/26, web-admin 2/2.
- Playwright: all `e2e/admin-*.spec.ts` on Chromium 66/66 plus new spec 3/3; design, escalation-settings, foundation, shop-routing, voice-read-quick-replies specs pass; visual project (admin-pages, design, escalation-settings, shop-routing) 27/27; full-stack `admin-fullstack` 1/1 (API pre-started, because it needs about 45 s to boot on this laptop and the web-server wait timed out when started by Playwright).
- `scripts/check-pwa-compatibility.mjs` after builds: pass (workforce main gzip 147,038).
- Validation test "actual CI browser partitions cover every test exactly once": pass with 503.
- Gitleaks v8.24.3 directory scan of the worktree: no leaks.
- After the merged-pages follow-up: web-admin typecheck, ESLint and Prettier pass; every admin-related spec (Chromium + visual) 110/111 in one parallel run; the single failure was a different `admin-a11y` case each run (30 s timeouts while loading under laptop load); `admin-a11y` repeated twice with 2 workers (CI setting) 42/42. `voice-read-quick-replies` 5/5 with the pinned clock. The full-stack journey does not visit the merged pages and was not rerun.
- Not run: full `verify:local`, legacy WebKit, workforce full browser suite, migration upgrade harness, performance gate (the summary endpoint is not part of it), Gitleaks commit scan (no commit yet), hosted CI, check against real staging data.

**Notes / gotchas:**

- `sed -i` over `e2e/*.spec.ts` on Windows rewrote every spec with LF line endings; files without content changes were restored with `git checkout`. Use targeted Python edits instead.
- The shared query client retries twice before surfacing an error, so error-state alerts can take about 7–14 s; the mocked error-state journey waits up to 20 s.
- The default `mockAdminApi` does not mock `/admin/escalation-settings`; that page shows an error in ad-hoc screenshots unless the spec routes it (as `escalation-settings.visual.spec.ts` does).

**Next recommended action:** review the final screenshots, then commit on `feat/admin-dashboards`, run the Gitleaks commit scan, push and open a PR to `staging`; after merge check `/ready` releaseSha and the Admin pages on satucare.com with real data (especially summary speed on the full Voice set and migrated Voices appearing only under Voice Migrasi).

---

## Voice read state, chat read receipts and Jawaban Cepat — 7 November 2026

**Objective:** three responder/member improvements requested by the product owner, designed with screenshot previews first and then executed:

1. A notification counts as read once its Voice/update has been seen from anywhere (Home, Voice Member, Voice Saya, Daftar Kerja, push), not only via **Buka** in the Notification Center; the bell, Notification Center and icon badge must drop.
2. WhatsApp-style read state in the chat: whether each own message was read, and by whom.
3. Quick answers when responding, handing over and finishing a Voice, managed by CARE Admin (place, name, text).

ADR-0081 (`docs/adr/0081-voice-read-state-and-quick-replies.md`) and PRD §45 (plus §11.5, §16, §19.1) hold the rules.

**Phase:** Phase 13 stays the only `in_progress` phase; new entry in implementationPhases.md.

**Branch:** `feat/voice-read-quick-answers` in worktree `../CARE-quick`, from `origin/staging` 7221db7. PR khalshaqzzy/CARE#129 to `staging` (opened 7 November 2026). The `feat/time-for-team` working tree in the main checkout was not changed; design and final screenshots plus the two prototype patches are untracked in the main checkout at `docs/preview-read-receipts/`.

**Decisions (product owner, this session):**

- Chat notifications (`MESSAGE`) become read only when the chat is opened. All other notification types for a Voice become read when its detail or chat is opened.
- Ticks: one grey = sent, two grey = read by some members, two blue = read by all members. Tap opens **Info pesan** with **Dibaca oleh** (name, role, time) and **Belum dibaca**.
- Quick replies are not hard-coded: CARE Admin adds/edits the place, the name (chip label) and the text. The approved starting set is seeded by the migration.

**Behaviour now:**

- **Notifications.**
  - `POST /api/v1/voices/{id}/seen` reads the actor's unread notifications for that Voice except `MESSAGE` (detail scope; 404 outside it); returns `{ updated }`.
  - `POST /voices/{id}/conversation/read` additionally reads that Voice's `MESSAGE` notifications.
  - Workforce hook `useMarkVoiceSeen` (`apps/web-voice/src/lib/useVoiceSeen.ts`) runs on the detail and chat pages when visible, when the Voice's `updatedAt` changes, when the unread count changes, and on return to the foreground. The chat page now also marks the chat read on return to the foreground. Both invalidate the notification queries, so the bell, the Notification Center and `AppBadgeSync` update at once.
- **Read receipts.**
  - New table `MessageRead (messageId, accountId, readAt)`; `markConversationRead` inserts first-read rows for others' `USER` messages (`ON CONFLICT DO NOTHING`, so the first read time is kept).
  - `GET /voices/{id}/messages` adds `receipt { readBy[], unread[] }` only on the requester's own `USER` messages. Counted members: reporter, route owner or tier participants/holders, current handler, minus the sender. Admin, Division Admin, leadership and tier observers never appear. Names use the participant masking (Komite, anonymous alias) via the new `conversationMembers` helper.
  - The migration backfills reads from `ConversationReadState.lastReadAt` (approximate times for old messages).
  - UI in `ConversationPage.tsx`: ticks next to the time of own messages (button with aria-label "08.35, Dibaca 1 dari 2. Info pesan"), `MessageInfo` sheet.
- **Jawaban Cepat.**
  - Enum `QuickReplyPlacement` (`REPLY`, `PROCESS`, `ASSIGN`, `ESCALATE`, `HANDOVER`, `CLOSE`) and table `QuickReply`; module `apps/api/src/quick-replies/`.
  - Workforce: `GET /quick-replies` (active entries per place).
  - Admin (CARE_ADMIN only): `GET/POST /admin/quick-replies`, `PATCH/DELETE /admin/quick-replies/{id}` (`expectedVersion`), `PUT /admin/quick-replies/order`. Limit 10 per place, unique name per place, advisory lock per place, audit `resourceType = QUICK_REPLY`.
  - Admin page `apps/web-admin/src/features/quick-replies/QuickRepliesPage.tsx`, nav item **Jawaban Cepat** (`/quick-replies`).
  - Responder chips (`apps/web-voice/src/components/QuickReplies.tsx`) in the Respons sheet (per option), the standalone Naikkan dialog, the Handover page and the Lapor Sudah Selesai / Tutup Voice dialog. Tap fills an empty note, swaps an untouched template, or appends on a new line.
- **Bundle budget.** The change put the workforce main chunk 11 bytes over the 166,640-byte gate. Handover and Handover history routes are now `React.lazy` in `apps/web-voice/src/App.tsx`; main chunk is 147,036 bytes.

**Files changed (worktree `../CARE-quick`):**

- API: `prisma/schema.prisma`, migration `20261107090000_message_reads_quick_replies`, `src/quick-replies/*` (new), `src/app.module.ts`, `src/voices/voices.service.ts` (`markConversationRead`, `markVoiceSeen`, `messageReceipts`, `conversationMembers`, `maskedMember`), `src/voices/voices.controller.ts`, `scripts/enrich-openapi.ts`, `openapi.json`; `packages/contracts/src/generated.ts`.
- Workforce: `workforce-api.ts`, `App.tsx` (lazy handover routes), `lib/useVoiceSeen.ts` (new), `components/QuickReplies.tsx` (new), `components/ActionPanel.tsx`, `features/voice/{VoiceDetailPage,ConversationPage,HandoverPage}.tsx`, `styles.css`.
- Admin: `admin-api.ts`, `App.tsx`, `features/quick-replies/QuickRepliesPage.tsx` (new), `styles.css`.
- Tests: `apps/api/test/integration/quick-replies.integration.test.ts` (new, 3), `voice-lifecycle.integration.test.ts` (+2), `e2e/voice-read-quick-replies.spec.ts` (new, 5), `e2e/helpers/mock-api.ts` (`quickReplies` option, `seen` and `/quick-replies` routes), `scripts/validation/validation.test.mjs` (inventory 495 → 500).
- Docs: ADR-0081, PRD, implementationPhases.md, this handoff.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0; throwaway `pgvector/pgvector:pg16` on 54339, stopped afterwards):**

- `prisma migrate deploy` on a fresh DB; `prisma migrate diff` from the migrated DB to the schema shows no drift for the new tables (the remaining diff lines are pre-existing and unrelated).
- Integration: `quick-replies` + `voice-lifecycle` 32/32 pass. API unit tests 175/175.
- `tsc --noEmit` for api, web-voice and web-admin; ESLint on changed files; Prettier `--check --end-of-line auto` on all changed files: pass.
- web-voice Vitest 166/166; web-admin Vitest 2/2.
- Playwright Chromium: new spec 5/5. Full Chromium project: 278 passed, 6 failed while API unit tests ran in parallel; the 6 (admin-explorer, admin-improvements ×3, workforce-guide ×2) passed 16/16 on a rerun, so they were load flakes. After the lazy-route change: workforce-handover, voice-lifecycle, closure-approval and the new spec 32/32.
- `pnpm pwa:compat-check` after a production build: pass (main gzip 147,036).
- Validation test "actual CI browser partitions cover every test exactly once": pass with 500.
- Gitleaks v8.24.3 directory scan of the worktree: no leaks.
- Not run: full `verify:local`, legacy WebKit, visual capture, fullstack, migration upgrade harness, Gitleaks commit scan (no commit yet), hosted CI, real-device check.

**Next:**

1. Review the diff, run Gitleaks, commit on `feat/voice-read-quick-answers`, push and open a PR to `staging`; merge after CI and confirm `/ready` `releaseSha`.
2. After deploy, on a phone: open a Voice from Voice Member with an unread status notification (bell drops; chat notification stays until the chat is opened); send a chat message and watch the ticks turn blue as the others open it; check **Info pesan**; edit a Jawaban Cepat in Admin and see it in the Respons sheet within five minutes (or after reopening the app).
3. **Trivy exceptions expire 30 November 2026:** the first PR run failed "Production containers and routing" on two new, unfixed `zlib1g` findings in the API Debian 13 runtime (CVE-2026-85091, CVE-2026-76844; staging passed on 5 November, before they were published). Both are exact entries in `.trivyignore` and `.agent/securityExceptions.json` (ADR-0057 addendum: Node bundles its own zlib, libcrypto never calls the gzFile API, and 76844 is a mis-attributed webpack-dev-middleware record). Remove them once Debian ships a fixed `zlib1g` (pin it in the API patch overlay) or re-justify before expiry. `security:exceptions:check` passed locally on LF copies.
4. **musl pin:** the next run (`88a627b`) failed the web-voice image scan on CVE-2026-107891 (`musl`/`musl-utils` 1.2.6-r2, fixed in 1.2.6-r3; also present in the Postgres base). Both web Dockerfiles and `deploy/postgres/Dockerfile` now pin `musl=1.2.6-r3 musl-utils=1.2.6-r3`; local Trivy 0.70.0 on the pinned nginx and Postgres bases: 0 High/Critical (ADR-0041, 7 November 2026).
5. **Caddy x/net pin:** the run for `dd6e3e3` then failed only the Caddy scan on CVE-2026-78661 (`golang.org/x/net` v0.60.0, fixed 0.62.0). `deploy/caddy/Dockerfile` now pins `x/net@v0.62.0`, `x/crypto@v0.58.0` and `x/text@v0.43.0` (required by the new x/net). Local build: Caddy v2.11.4, production Caddyfile valid, Trivy 0 High/Critical (ADR-0041, 7 November 2026).
6. Follow-ups: optional per-department quick replies; the receipts list current members only, so a former handler drops out after reassignment.

## Location-based categories and mandatory Private Voice — 5 November 2026

**Objective:** the product owner is tuning Voice categorisation. PGA-SHE handles safety and cleanliness only in shared facilities and offices; SPFM handles all building repairs and building electrics; everything else in a shop goes to the structure. Harassment-type reports must go to the Komite.

**Phase:** Phase 13 stays the only `in_progress` phase; new entry in implementationPhases.md.

**Branch:** `feat/voice-category-boundaries` in worktree `../CARE-categories`, from `origin/staging` 50598bc (upstream unset). Uncommitted, no PR yet. The `feat/time-for-team` working tree in the main checkout was not touched; screenshots are untracked in the main checkout at `docs/preview-private-required/`.

**Decisions (product owner, this session):**

- Safety → shared facilities and offices only; fire/smoke there is Safety whatever the source, fire/smoke in a shop is Kesulitan Kerja.
- Environment merged into Fasilitas Umum (cleanliness) and archived; other environment conditions in shops are Kesulitan Kerja.
- Facility Repair (SPFM) = all repairs and electrics of buildings, offices and shared facilities, including lights/AC in shop buildings; machine electrics stay in Kesulitan Kerja.
- Harassment, bullying, discrimination, retaliation: removed from Kesulitan Kerja and Kesejahteraan; must be Private. The system cannot pick identity/contact consent, so the reporter is moved to a prefilled Private form and only chooses those.

**Change (ADR-0078, PRD §13.3, §14.2, §43.1, §43.5):**

- `prompt.ts` → `care-classification-v1.9`: new Definitions/Examples for the five active categories, Environment dropped from the default catalog/schema, location and electrical boundary rules, `locationDetail` as untrusted input, mandatory Private rule (any actor).
- Migration `20261105100000_category_location_boundaries`: new revision for SAFETY, FACILITY, FACILITY_REPAIR, WORK_DIFFICULTY, WELFARE (supersedes any Admin edits; history kept), archives ENVIRONMENT. SQL generated from `prompt.ts`; `domain.test.ts` asserts they match. Generator script was a scratchpad file (not kept): if Definitions change again, regenerate the CASE lists from `DEFAULT_CATEGORY_CONTEXT`.
- `voices.service.ts`: General classification sends `locationDetail`, and the classification hash includes it; submit rejects a flagged General draft with `PRIVATE_VOICE_REQUIRED` (422), also after manual classification.
- Web: `useDraftWizard.switchToPrivate`; review screen shows **Kirim sebagai Private Voice** and **Lanjut ke Private Voice** instead of **Kirim Voice**; form scrolls to **Identitas kepada Komite**.

**Checks (Windows, Node 22.23.4):**

- API + web typecheck; API unit 171/171; web Vitest 166/166; ESLint and Prettier (`--end-of-line auto`) on changed files.
- Migrations from scratch on a throwaway pgvector container (port 54349): all applied; catalog shows five ACTIVE categories at revision 3 and ENVIRONMENT ARCHIVED.
- Integration: `voice-lifecycle`, `shop-location-routing`, and `organization-routing` (includes the new `PRIVATE_VOICE_REQUIRED` case): 41/42. The failure is the 10,000-account import transaction-budget test (5 s Prisma timeout), a known local-laptop limitation unrelated to this change.
- Playwright `workforce-journeys.spec.ts` (Chromium, build served on 4183 because 4173/4174 belonged to another session): 54/54. No new tests, so the inventory count is unchanged.
- Not run: full `verify:local`, capture, legacy WebKit, Gitleaks (run before commit), hosted CI.

### Same branch: category Examples from handover corrections (ADR-0080, PRD §13.7)

The product owner asked that the AI learn from handed-over Voices and from Admin catalog edits. Catalog edits already reach the AI on the next analysis. For handovers, option A (Admin approves) was chosen over automatic retrieval, and the dedicated page layout (B) over a section on Remediation & Route (A). Screenshots: main checkout `docs/preview-category-corrections/` (untracked). The product owner asked for this to ride the same PR; a separate worktree created first was removed after unlinking its `node_modules` junctions.

- Schema/migration `20261105100100_category_correction_reviews`: `CategoryCorrectionReview` + enum `CategoryCorrectionDecision`, unique `(voiceId, toCategoryKey)`. Written by hand: `prisma migrate diff` from the migrations also prints older unrelated drift (AuditEvent/ImportBatch/OrganizationUnit/UserAccount indexes and some FKs); only the new table was kept.
- `CategoriesService.corrections/acceptCorrection/dismissCorrection`, `AdminCategoryCorrectionsController` (`CARE_ADMIN`), OpenAPI schemas in `enrich-openapi.ts`, regenerated `openapi.json` + `generated.ts`.
- Admin: `features/remediation/CategoryCorrections.tsx` (`CategoryCorrectionsPage`), route `/category-corrections`, sidebar **Koreksi Kategori**, `.admin-correction*` styles; e2e mock + `categoryCorrectionsFixture`.

Checks for this part: API/Admin typecheck; API unit 171/171; Admin Vitest 2/2; `voice-handover.integration` 6/6 (new corrections case); Playwright `admin-journeys` 31/31 and `admin-a11y` 21/21 (Chromium); inventory test 494 (needs a `--require` preload that spawns `pnpm` through a shell on Windows); generated-contract check passes; ESLint/Prettier clean. `validation.test.mjs` "real build verification" and "Compose fixtures" fail here on clean staging code too (Windows environment), not from this change.

**Next:** Gitleaks → commit → PR into `staging` → after merge check `/ready`, the Admin category catalog (five active, Environment archived) and the Koreksi Kategori page. Then re-run the live evaluation set with shop/office pairs and peer harassment.

## Admin moves a General Voice to another PIC — 5 November 2026

**Objective:** in CARE Admin, let the admin hand a Voice from the Voice Explorer to any PIC by typing a name, so the Voice moves to the new PIC.

**Product decisions (asked and answered):** the new PIC replaces the **route owner**; scope is **General Voices not yet Selesai**; targets are **responders only** (Department Head, Section Head, Group Leader, or an active route owner); the reason is **optional**.

**Branch:** `feat/admin-pic-handover` in worktree `../CARE-admin-pic`, from `origin/staging` 50598bc. Uncommitted, no PR yet. The `feat/time-for-team` working tree in the main checkout was not touched; screenshots are in the main checkout `docs/preview-admin-pic-handover/` (untracked).

**Phase:** Phase 13 stays the only `in_progress` phase; new entry in implementationPhases.md. ADR-0079, PRD §44 (and §18.6 wording).

**Change:**

- API: `adminPicCandidates` and `adminPicHandover` in `voices.service.ts`; routes `GET /admin/voices/:id/pic-candidates?search=` and `POST /admin/voices/:id/pic-handover` (CARE_ADMIN, idempotent, `expectedVersion`, row lock). `adminHandoversForVoice` also returns `picItems`.
- Effect: `routeOwnerId` = target; Section Head/Group Leader targets also become `currentHandlerId` (their work list only reaches handled General Voices); `handlerType` follows the target; handling unit snapshot moves; tier chain and closure approvers cleared; fresh due window; `IN_PROGRESS` → `RESPONDED` with the cycle target deleted and a pending closure report returned; open assignments ended.
- Records: table `AdminPicHandover` (migration `20261105090000_admin_pic_handover`), event `ADMIN_HANDOVER_ROUTED` with `source: 'ADMIN_PIC_HANDOVER'` (names only, never the reason, because timeline payloads reach the reporter), audit `ADMIN_PIC_HANDOVER`, system chat note when a conversation exists, notifications to the new and old PICs.
- OpenAPI: `AdminPicCandidates`, `AdminPicHandoverRequest`, `AdminHandoverHistory.picItems`; `openapi.json` and `generated.ts` regenerated.
- Admin UI: `features/voices/PicHandover.tsx` inside the **Penanganan** card of `VoiceDetailPage.tsx` (search with 250 ms debounce, radio list, optional reason, success notice); handover history shows Admin moves; event labels for the three Admin handover events. Explorer copy no longer says Admin mutations are rejected (the Explorer page itself on staging has no drawer any more).
- Tests: integration case in `voice-handover.integration.test.ts`; e2e case in `admin-improvements.spec.ts`; mock `handover-history` returns `picItems`; Playwright inventory 493 → 494.

**Checks (Windows, Node 22.23.4, throwaway pgvector container on 54339):**

- API typecheck, admin typecheck, eslint and prettier (end-of-line auto) on changed files; `prisma validate`; `migrate diff` shows no drift for the new table (only pre-existing unrelated differences).
- `voice-handover.integration.test.ts` 6/6; API unit 170/170; full integration 180 passed, 1 failed + 1 hook timeout under load (`responder-matrix`, `organization-routing` 5 s transaction); both files pass 14/14 when rerun alone.
- Playwright `admin-improvements`, `admin-explorer`, `admin-journeys`: 36/36 with one worker (with default workers six timed out on this laptop, including untouched specs); inventory list 494.
- Not run locally: CodeQL, Trivy, hosted performance, capture gallery.

**Next:** product owner reviews the screenshots; then commit, PR into `staging`, wait for CI, merge, confirm `/ready` `releaseSha`.

## Panduan colours on Safari: pdf.js 6 — 4 November 2026

**Problem:** after PR #123/#124 reached staging (`ec44ef7`), search, zoom and download worked, but on an iPhone the in-app reader showed the Panduan Member guide's blue background as pink. **Unduh PDF** saved the correct file.

**Cause (reproduced with `Panduan-Member-CARE-2.pdf`):** the design tool draws each background glow as a `#ff69b4` layer behind a luminosity soft mask. pdf.js 4.10.38 applies luminosity masks through `ctx.filter`, which WebKit does not implement, so the mask was ignored and the pink layer covered the page. Chromium supports `ctx.filter`, so Chrome/Android looked right. The guide spec only ran in Chromium. Not a CMYK/ICC or JPEG problem: images were checked and render the same in both decoders.

**Change (`fix/guide-reader-pdfjs6`, rebased on `origin/staging` 7cd0b6c):** ADR-0075 amendment "pdf.js 6 for correct colours on Safari"; PRD §11.6.

- `apps/web-voice/package.json`: `pdfjs-dist` 4.10.38 → 6.4.299 (lockfile: also optional Node-only `@napi-rs/canvas` 0.1.100 → 1.1.0);
- `GuideViewerPage.tsx`: drop `isEvalSupported`, `loadingTask.destroy()`, render with `canvas`; `useWasm: false` + `wasmUrl` for the JavaScript JPEG 2000/JBIG2 decoders (the CSP blocks WebAssembly);
- `vite.config.ts`: vendors `wasm/openjpeg_nowasm_fallback.js` and `wasm/jbig2_nowasm_fallback.js`; dev middleware serves `.js` as JavaScript;
- `e2e/workforce-guide-webkit.spec.ts` (new, 2 tests, `legacy-ios` WebKit project): soft-masked glow colours and a JPEG 2000 image; `playwright.config.ts` routes it; CI inventory 491 → 493 (#125 had moved it to 491).

**Decisions:** upgrade instead of shimming `ctx.filter`; no `wasm-unsafe-eval`, no `.wasm`/ICC files (no visible difference on the current guides); the older-browser check is unchanged.

**Checks (Windows, Node 22.23.4, production build served on 127.0.0.1:4183 because 4173/4174 belonged to another session):**

- harness: the uploaded guide and a hand-built masked PDF render pink in WebKit with 4.10 and blue with 6.4.299; Chromium blue with both;
- WebKit spec 8/8 over four repeats; `workforce-guide` (Chromium 10) + new WebKit spec (2) + `workforce-legacy` (6): 18/18 with 2 workers. With many local workers some specs timed out on this laptop; CI uses 2;
- web-voice Vitest 166/166; typecheck; eslint; prettier; `pwa:compat-check` main 165,322 bytes gzip; inventory test 493.

**Next:** PR to `staging`, merge after CI, confirm `/ready` `releaseSha`; then open the Member guide in the installed app on an iPhone and confirm the blue background.

## Camera or gallery for photo attachments — 3 November 2026

**Objective:** on Android, a reporter could not take a photo directly from CARE when adding photos to a Voice. The fix had to keep the security posture and existing behaviour.

**Cause:** all three photo inputs (Create/Edit Voice, chat composer, closure evidence) were `<input type="file" accept="image/jpeg,image/png,image/webp" multiple>`. Since Android 14, Chrome sends image-only inputs to the system photo picker, which has no camera entry. iOS Safari still offers "Take Photo", so only Android was affected. Not a CARE header or permission issue: `Permissions-Policy: camera=(self)` is already set, and file inputs hand off to the camera app.

**Phase:** Phase 13 stays the only `in_progress` phase. The new entry is in implementationPhases.md.

**Branch:** `feat/android-camera-capture` in worktree `../CARE-camera`, from `origin/staging` ec44ef7. Uncommitted, no PR yet. The `feat/time-for-team` working tree in the main checkout was left as it was; the prototype edits used for the preview there were reverted.

**Design choice:** two layouts were rendered from the real app at 360 px (main checkout `docs/preview-camera/`, untracked): A, separate Kamera/Galeri buttons; B, one unchanged **Tambah foto** button that opens a sheet. The product owner chose **B**.

**Change (ADR-0077, PRD §12):**

- New `apps/web-voice/src/components/PhotoSource.tsx`:
  - `prefersSourceChoice()` uses `(pointer: coarse)`, read at tap time; missing or throwing `matchMedia` → `false`;
  - `usePhotoSource(galleryRef)` → `{ open, setOpen, start }`; `start` opens the sheet on touch devices, otherwise clicks the gallery input directly (desktop unchanged);
  - `PhotoSourceSheet`: a hidden camera input (`capture="environment"`, same accept allowlist, no `multiple`, `data-photo-source="camera"`) plus a `Dialog` sheet titled **Tambah foto** with **Ambil foto** and **Pilih dari galeri**. Each option closes the sheet and clicks its input synchronously, so the picker opens within the tap's user activation.
- `CreateVoicePage.tsx` (`MediaInput`), `ConversationPage.tsx` (`Composer`) and `ActionPanel.tsx` (closure evidence) call `source.start` from their existing buttons and pass their gallery input and handler to the sheet. `uploadEvidence` now accepts `FileList | File[]`.
- `styles.css`: `.photo-source`, `.photo-source__option`.
- No API, schema, migration, env, header or dependency change. Camera photos go through the same paths as gallery photos: five-file limit, `compressPhoto` before upload, and server checks for MIME allowlist, signature, 10 MB, 40 MP and 10,000 px.

**Decisions:**

- Not using `accept="image/*,text/plain"` or `android/allowCamera`: they bring back the old chooser but allow any file type.
- Not adding `capture` to the existing input: that would remove gallery and multi-select.
- Not using `getUserMedia`: it would need a custom viewfinder and would fail on legacy iOS.

**Tests:**

- Vitest `PhotoSource.test.ts` (3).
- Playwright `e2e/workforce-photo-source.spec.ts` (4):
  - touch on draft edit: sheet with Axe check, camera chooser has `capture`, the allowlist and no `multiple`, upload to the draft; gallery chooser has `multiple` and no `capture`;
  - touch chat: camera photo is added to the composer;
  - touch closure: camera photo is uploaded as evidence;
  - mouse: direct chooser, no sheet.
- `workforce-legacy.spec.ts` now targets `.chat-composer input[type="file"][multiple]`, because the composer has two file inputs.
- `validation.test.mjs` inventory goes from 487 to 491.
- No visual capture change: capture scenarios use a desktop pointer.

**Checks run (Windows, Node 22.23.4, worktree):**

- web-voice `tsc --noEmit`, eslint on changed files, prettier (`--end-of-line auto`) on changed files: pass;
- web-voice Vitest: 166/166;
- web-voice and web-admin builds: pass;
- Playwright:
  - new spec plus `workforce-legacy` (legacy-ios): 10/10;
  - `voice-consent`, `workforce-journeys`, `workforce-a11y`, `voice-lifecycle`: pass;
  - full `chromium` + `pwa`: 273 passed and 7 failed in admin-a11y, admin-journeys and workforce-guide, which this change does not touch. A rerun of those three specs showed different flaky failures; with `--workers=2` they passed 61/61. This is load flakiness on this laptop.
- `validation.test.mjs` "partitions cover every test exactly once" (491): pass;
- Gitleaks `dir` scan: no leaks.
- Not run locally: visual capture, fullstack, integration, performance and hosted-only gates. The hosted PR run is the authority.

**Next:**

1. Commit on `feat/android-camera-capture`, push, open a PR to `staging`, merge after CI passes, and check `/ready` `releaseSha`.
2. On a real Android 14+ phone (installed PWA and Chrome tab) and an iPhone Home Screen install, confirm that **Ambil foto** opens the rear camera and the photo uploads in Create Voice, chat and Tutup Voice. Installed phones may need the PWA update reload before the change shows.

## Staging container gate: libexpat 2.10.0 rollover — 3 November 2026

**Problem:** PR #123 (Panduan reader controls) merged into `staging` as `4debef3`, but run 41581160683 (and the PR run 41581041687) failed "Production containers and routing", so the release gate failed and nothing deployed (`/ready` stayed on `81c4410`). Cause: both nginx runtimes pin `libexpat=2.9.0-r0`; Alpine v3.24 main replaced it with `2.10.0-r0` and retired the old revision, so `apk add` could not select it. Unrelated to the Panduan change.

**Change (`fix/pin-libexpat-2.10`, from `origin/staging` 4debef3):** `apps/web-voice/Dockerfile` and `apps/web-admin/Dockerfile` pin `libexpat=2.10.0-r0`; ADR-0041 section "3 November 2026: libexpat 2.10.0 rollover". All other pins are still current in the index.

**Checks:** the full pinned `apk add` on the pinned nginx base (amd64) succeeds; Trivy 0.70.0 on that patched base with CI flags reports 0 High/Critical.

**Next:** merge the fix PR, confirm the staging run passes and `/ready` `releaseSha` moves past `81c4410` (it then also carries #123), then confirm a signed-out `GET /api/v1/guides/{id}/file` returns 401 and do the real-device reader checks listed below.

## Panduan reader: zoom, pages, download and access control — 2 November 2026

**Problem:** the in-app reader could search but not zoom, jump to a page or save the PDF, and `GET /api/v1/guides/{id}/file` was public. The user wanted original PDFs (no conversion to images), zoom and page navigation, a download of the original, responsive desktop/PWA display and access limited to authorised CARE accounts.

**Change (`feat/guide-viewer-controls`, from `origin/staging` 81c4410):** ADR-0075 amendment "page navigation, zoom, download and access control".

**Delivery (3 November 2026):**

- The code was written and validated in a cloud session that could not push (the Claude GitHub App is installed on `Candrikadewi`, the repo is owned by `khalshaqzzy`, so the push got 403). It was handed over as a `git am` patch.
- The patch applied cleanly on `origin/staging` 81c4410 (staging had not moved) in a separate worktree, `../CARE-guide-controls`, leaving the `feat/time-for-team` working tree untouched. Author reset to the local git user; `Co-Authored-By` kept.
- A follow-up docs commit:
  - PRD §11.6: the stale "file endpoint is public, opened in a new tab" line now states the session + audience rule, 401/404, `?download=1`, `private, no-store`, and that guides cannot be linked before sign-in;
  - ADR-0075: status/date updated; the old "link a public file URL from the login page" follow-up marked superseded; the amendment gains alternatives considered (server images, iframe/new tab, signed URLs, staying public, a third-party viewer, CSS-scaled zoom, a plain `download` link), implementation details (files; no migration, env var, dependency or proxy change) and risks/follow-up;
  - this handoff and implementationPhases point at the real branch.
- Deploy is the standard staging path: PR #123 to `staging`, required CI, merge, `deploy-staging`, then `/ready` `releaseSha`.

**Decisions:**

- PDFs stay byte-identical originals; image conversion stays rejected (ADR-0075).
- The file endpoint follows the session model; the iOS "viewer outside the PWA cookie jar" reason for keeping it public no longer applies because nothing in the workforce app opens the file outside the app.
- No signed URLs: one authorisation path (session + audience).

**Local re-check before push (Windows, Node 22.23.4, throwaway `pgvector/pgvector:pg16` on 54349):**

- prettier (`--end-of-line auto`) on every changed file, eslint on the guide API/reader/e2e files, `pnpm typecheck`: pass;
- web-voice Vitest 163/163; `guide-content-disposition.test.ts` 4/4;
- after `prisma migrate deploy`: `guides.integration.test.ts` 6/6, API security suite 15/15;
- `validation.test.mjs`: the CI-partition inventory test (487) passes; "stale SHA" (no API build in a fresh worktree) and "Compose fixtures" (`missing job quality`, CRLF `ci.yml`) fail locally only, as on any unbuilt Windows checkout;
- Gitleaks `dir` scan: no leaks;
- Playwright was not rerun locally (the cloud session ran the full chromium suite 274/274); the hosted browser, legacy, capture and fullstack jobs on the PR are the authority.

- **API:**
  - the file endpoint drops `@Public()`; `GuidesService.readFile(actor, id)` applies the list's audience rule (`audienceOf`), CARE Admin reads all, anything else is 404;
  - `?download=1` sends `Content-Disposition: attachment`; `contentDisposition()` builds an RFC 6266 header with ASCII and UTF-8 names;
  - `Cache-Control: private, no-store`;
  - OpenAPI: the `download` query parameter (`scripts/enrich-openapi.ts`), regenerated `openapi.json` and contracts.
- **Reader (`GuideViewerPage.tsx`, helpers in `guide-viewer-utils.ts`):**
  - one sticky head (`.guide-viewer__head`) holds the bar, a toolbar (‹, page box, ›, −, %, +) and the search row;
  - zoom 50–300 % of fit width via `--guide-zoom`; pages re-render through the existing `ResizeObserver`; the reading position and horizontal centre are kept;
  - the strip is a block container with `overflow-x: auto`, so zoomed pages scroll sideways inside it;
  - canvases are capped at 12 MP and released 600 px off-screen;
  - **Unduh PDF** in the bar (and as the older-browser fallback) fetches `?download=1` same-origin and saves it via a `blob:` link; errors show "PDF gagal diunduh".

**Checks (Linux container, Node 22.23.4, local Postgres 16 + pgvector):**

- prettier, eslint, `pnpm typecheck`: pass;
- web-voice Vitest: 163/163;
- `guides.integration.test.ts`: 6/6; `guide-content-disposition.test.ts`: 4/4; API security suite: 15/15;
- `pwa:compat-check`: passes, main 164,774 bytes gzip;
- Playwright `workforce-guide` + `admin-guides`: 14/14; CI inventory 484 → 487;
- in this container Chromium names a `blob:` download with non-ASCII characters "download" because no UTF-8 locale is set; with `LANG=C.UTF-8` the name is kept. The e2e test therefore uses an ASCII name; UTF-8 decoding is unit-tested.

**Next:**

- on a real Android phone and an iPhone Home Screen install: download a guide, zoom to 200 %, use the page box;
- confirm a signed-out request to a guide file returns 401 on staging.

## In-app PDF reader for Panduan — 2 November 2026

**Problem:** opening a guide PDF was slow, because the whole file downloaded first and Android passed it to another app. The installed app also had no way back to CARE. The user wanted to keep real PDFs so the text stays searchable. A "pages as images" approach was previewed and rejected for that reason.

**Change (`feat/guide-viewer`, PR to `staging`):** ADR-0075 amendment "in-app PDF reader".

- **Route `/panduan/:id`** (`GuideViewerPage.tsx`, lazy):
  - a blue sticky bar with **Kembali ke Panduan**, the title, **Cari** and ↗ to open the original PDF;
  - pdf.js renders the pages progressively from range requests, with a text layer;
  - search jumps to the page and centres a yellow highlight, showing "Hal N · i/n" with ▲▼.
- **pdf.js 4.10.38 legacy build:**
  - added as a devDependency of web-voice;
  - the `care-pdfjs-vendor` plugin in `apps/web-voice/vite.config.ts` copies it to `dist/pdfjs/4.10.38/` (outside `assets/`), and the dev server serves the same path;
  - `__PDFJS_BASE__` is declared in `src/pdfjs-env.d.ts`;
  - nginx `deploy/nginx/spa.conf` adds `location ^~ /pdfjs/` with an immutable year-long cache (not on 404).
- **Fallback:** browsers without `structuredClone`, `ReadableStream` or `Array.at` get a **Buka PDF** button.
- **API:** `GET /api/v1/guides/{id}/file` now uses `res.sendFile` (`dotfiles: 'allow'`; a missing file returns 404), which supports `Range`/`206`. `GuidesService.readFile` returns `{ guide, path }`.
- **List and shell:** the list links PDFs to `/panduan/:id`. The shell hides its top bar on the reader (`guide-viewer`), and the sidebar keeps Panduan selected.

**Checks (Windows, Node 22.23.2):**

- prettier, eslint, `pnpm typecheck`: pass;
- web-voice Vitest: 159/159;
- `guides.integration.test.ts`: 6/6 on a throwaway pgvector container (stopped afterwards);
- `pwa:compat-check`: passes, main 164,748 bytes gzip;
- Playwright guide, admin-guides, journeys, a11y, pwa, foundation and legacy: 109/109; CI inventory 482 → 484;
- nginx config: `nginx -t` passes in the production image.
- Previews: `docs/preview-guide/viewer-*.png` in the main checkout, not committed.

**Next:**

- after merge, confirm `/ready` `releaseSha`;
- on a real Android phone and an iPhone, open a guide from the installed app and check that the first page appears quickly, that search works, and that **Kembali** returns to Panduan;
- check that `/pdfjs/4.10.38/pdf.min.js` is served with the immutable cache header.

## Dialog footer hidden on short screens — 2 November 2026

**Problem:** after #119 went live, the CARE Admin could not upload a guide. In **Upload PDF** the chosen file and the **Simpan** button sat below the bottom of the screen on a 1080p laptop with Windows scaling, and the dialog could not scroll. Nothing was wrong with the upload itself.

**Cause:** the shared `.care-dialog` (`packages/ui/src/styles.css`) was a `display: grid` with no row template. Its rows sized to their content, so the body never shrank and `overflow: hidden` clipped the footer whenever a dialog was taller than `100vh - 2rem`. Every dialog in both apps was affected; the Panduan upload dialog was the first one tall enough to hit it.

**Fix (`fix/dialog-footer-visible`, PR to `staging`):**

- `.care-dialog` is now a flex column; header and footer have `flex: 0 0 auto`, and the body has `flex: 1 1 auto; min-height: 0; overflow: auto`.
- `max-height` also uses `100dvh` (falling back to `100vh`), for the centered dialog and for the mobile sheet.
- The footer actions now stay visible and the body scrolls.

**Tests:**

- New e2e `admin-guides.spec.ts` "keeps Simpan reachable on a short laptop screen" (1366×600, real file chooser through the dropzone): it fails on the old CSS and passes now. CI inventory 481 → 482.
- Admin, voice-lifecycle, closure-approval, handover, a11y and legacy specs: 120/120 pass locally.
- Screenshot: `docs/preview-guide/dialog-fixed-1366x600.png` in the main checkout, not committed.

**Next:** after merge, confirm `/ready` `releaseSha`, then upload the guides in CARE Admin → Panduan.

## Persistent sessions, push on at login, logout confirmation — 2 November 2026

**Objective:** users who never logged out kept finding themselves logged out of CARE, which broke their notification flow. Requested rules:

- every account (workforce, CARE Admin, Division Admin) stays signed in until the user logs out;
- each workforce login turns push back on by default;
- every logout asks for confirmation and warns that Voice update notifications may be missed.

ADR-0076 (`docs/adr/0076-persistent-sessions.md`) and PRD §8.5 / §19 hold the rules.

**Root causes of the unwanted sign-outs:**

1. **Session lifetime.** All accounts shared one policy: an 8-hour sliding idle window (`SESSION_IDLE_HOURS=8`) inside a fixed 7-day absolute limit (`SESSION_ABSOLUTE_DAYS=7`), and the cookie `Expires` was set once at login. So users were signed out after 8 hours of not opening CARE, and always 7 days after login.
2. **Network failures treated as logout.** `SessionGate` (`packages/frontend-core/src/auth.tsx`) redirected to `/login` whenever the bootstrap `GET /auth/session` failed for any reason, with `retry: false`. A flaky mobile connection, a cold start before the network was up, or a deploy restart (5xx) showed the login page even though the cookie was still valid.
3. Not a cause: push delivery never checked session validity (the outbox sends to all active subscriptions of the account). Legitimate revocations are unchanged: logout, password reset/change, deactivation, org-import omission, Union slot replacement, Division Admin replacement.

**Behaviour now:**

- **One persistent session policy for all account kinds** (`apps/api/src/auth/session-policy.ts`).
  - Login sets `expiresAt` = `absoluteExpiresAt` = now + `SESSION_INACTIVE_DAYS` (new config, default 90, max 365).
  - `AuthGuard` rolls both forward in whole-day steps and re-issues the cookie when it moves: at most once a day per session, never on `/auth/logout`.
  - A session ends only on logout, a security revocation, or about 90 days with no use.
  - `SESSION_IDLE_HOURS` and `SESSION_ABSOLUTE_DAYS` are removed from the API config, `.env.example` and `setup-local.ts`. Deploy files (`render-runtime-env.sh`, `docker-compose.remote.yml`, `runtime.staging.env.example`, `.env.local.example`) still write or pass them; the API ignores them. They were left alone to keep the deploy pipeline out of this change. `SESSION_INACTIVE_DAYS` is not in the hosted allowlist, so the default of 90 applies on staging.
- **Existing sessions:** no migration. A still-valid session is upgraded to the 90-day window on its next request. Sessions that had already expired under the old rule cannot be revived; those users sign in once more.
- **A failed session check is not a logout.**
  - The session query retries 3 times unless the answer is 401.
  - `useAuth()` exposes `unavailable`, and `SessionGate` has an optional `unavailable` prop.
  - web-voice and web-admin show an `ErrorState`: "CARE belum terhubung" / "CARE Admin belum terhubung", "Periksa koneksi Anda, lalu coba lagi.", with **Coba lagi**.
  - A 401 still goes to login.
- **Push on at every workforce login.** In the login page (`apps/web-voice/src/App.tsx`), a successful password login or default-password first login calls `setPushOptedOut(accountId, false)`. Default-on enrollment (ADR-0073) then runs for the new session: silently if permission is granted, otherwise on the first tap. A switch-off in the push card now lasts only until the next login. The browser-level block, unsupported browsers and iOS outside the Home Screen are still out of the app's control.
- **Logout confirmation.** New `apps/web-voice/src/features/account/LogoutDialog.tsx` is used by all three workforce **Keluar** controls (top bar, desktop sidebar, Akun page).
  - Title: "Yakin keluar dari CARE?"
  - Body: "Notifikasi update Voice tidak akan masuk ke perangkat ini, jadi update bisa terlewat."
  - **Batal** does nothing; **Keluar** (danger) logs out and goes to `/login`.
  - The Akun page's old dialog is replaced. The Admin app has no confirmation (no push there).

**Files changed:**

- API:
  - `apps/api/src/config.ts`: `SESSION_INACTIVE_DAYS` replaces the two retired keys.
  - `apps/api/src/auth/session-policy.ts` (new): `initialSessionExpiry`, `refreshedSessionExpiry`, `setSessionCookie`.
  - `apps/api/src/auth/auth.service.ts`: session creation and the login cookie use the policy.
  - `apps/api/src/auth/auth.guard.ts`: rolling refresh of both expiry columns and cookie renewal.
  - `apps/api/scripts/setup-local.ts`, `.env.example`: retired keys removed.
- Frontend:
  - `packages/frontend-core/src/auth.tsx`: retry rule, `unavailable`, `SessionGate` prop.
  - `apps/web-voice/src/App.tsx`: `SessionUnavailable`, opt-out reset at login, top bar and sidebar Keluar open the dialog. This file also carries uncommitted Time-for-Team and push-default-on edits.
  - `apps/web-voice/src/features/account/LogoutDialog.tsx` (new), `AccountPage.tsx`.
  - `apps/web-voice/src/lib/push.ts`, `features/notifications/use-web-push.ts`: comment updates only.
  - `apps/web-admin/src/App.tsx`: `SessionUnavailable`.
- Tests:
  - `apps/api/test/integration/session-persistence.integration.test.ts` (new, 4 tests: workforce rolling renewal and cookie, old-session upgrade, expiry and logout, Admin persistence).
  - `packages/frontend-core/src/test/auth.test.tsx` (+2 tests: 502 shows unavailable, never login; 401 shows login).
- Docs: `docs/adr/0076-persistent-sessions.md`, `.agent/PRD.md` (§8.5, §19 opt-out rule, acceptance checklist), `docs/backend.md` env table, `.agent/implementationPhases.md`.
- No migration, OpenAPI, contract or service worker change.

**Checks run (Windows, portable Node 22.23.4 / pnpm 11.8.0, throwaway `pgvector/pgvector:pg16` on 54339, stopped afterwards):**

- Integration: `session-persistence`, `login-tracking`, `auth-recovery`, `push-subscription`, `division-admin`: 24/24 pass.
- API unit tests 170/170; frontend-core 16/16; web-voice Vitest 159/159; web-admin Vitest 2/2 (rerun on the branch).
- `pnpm pwa:compat-check` after a production web-voice build: main gzip 164,734 bytes, under the 166,640 budget (staging was 164,507).
- Gitleaks directory scan on the branch worktree: no leaks.
- `tsc --noEmit` for api, frontend-core, web-voice and web-admin: pass. The API needed `prisma generate` first; a stale client had caused unrelated errors. ESLint and Prettier (`--end-of-line auto`) on changed files: pass.
- One-off Playwright check (built web-voice, `mockWorkforceApi`, Chromium, 390 px Akun page and 1280 px sidebar), deleted afterwards: Keluar opens the dialog with the warning; Batal sends no logout; Keluar logs out and lands on `/login`. 2/2 pass.
- Not run: full `verify:local`, the Playwright suites, a real-device check. Hosted CI runs on the PR. There is no permanent browser test yet for the login opt-out reset or the logout dialog.

**Branch:** `fix/persistent-sessions` from `origin/staging` 5760a04, built in a separate worktree (`../CARE-persistent-sessions`). The work was first done in the `feat/time-for-team` working tree, then ported. The akun page, both `App.tsx` files and the `.agent` docs were hand-ported onto staging's versions, which include the Panduan row and `AppBadgeSync`. The checks above were rerun on the branch.

**Next:**

1. Merge the PR to `staging` after CI passes, then confirm `/ready` `releaseSha`.
2. After deploy, on a real phone:
   - sign in, leave CARE unused for more than 8 hours, reopen: it should still be signed in;
   - open it in airplane mode: it should show "CARE belum terhubung", not the login page;
   - switch push off, log out (the confirmation appears), sign in again: push should be on.
3. Users whose session had already expired before the release must sign in once; after that they stay signed in.
4. Follow-ups:
   - remove the retired session keys from the deploy renderer, Compose file and env examples;
   - add Playwright tests for the logout dialog and the opt-out reset, and bump the inventory count in `scripts/validation/validation.test.mjs`.

## Panduan managed in CARE Admin — 29 October 2026

**Objective:** a place inside CARE to read how the app works: a submit-Voice guide for members and responder guides for anyone who handles or approves Voices. The CARE Admin manages the guides in CARE Admin and only uploads PDFs; changes reach every account at once. ADR-0075 and PRD §11.6 / §23.1 hold the rules.

**User decisions (29 Oct 2026):**

- Audience per guide is two checkboxes: **Member** and/or **Responder** (not per capability).
- Any number of guides per audience, ordered by the admin.
- No bundled draft PDFs: the page starts empty and the user will supply the PDFs (to be uploaded through Admin).
- Icon placement as previewed (hero beside the bell, Pengaturan row, desktop sidebar). The first, static-PDF iteration of this branch was replaced before any commit.
- 31 Oct 2026: videos are supported as **links** (YouTube/Drive/SharePoint), not uploads, so the VPS carries no video load. The workforce page uses **variant B**: separate **Dokumen** and **Video** groups.

**Behaviour now:**

- **CARE Admin → Panduan** (`/guides`, sidebar between Admin Divisi and Accounts, `CARE_ADMIN` only):
  - the table shows order arrows, title, a file link with size or "Video · <link>", Member/Responder badges, the last update and uploader, and **Ubah** / **Hapus**;
  - **Upload PDF** opens a dialog with the title, the "Tampil untuk" checkboxes (at least one) and a PDF of at most 20 MB;
  - **Tambah video** opens a dialog with the title, **Link video** (`https://` only) and the same checkboxes;
  - **Ubah** edits the title and audience. For a PDF it can replace the file; for a video it edits the link. The id and position stay the same.
- **Workforce `/panduan`**:
  - `GET /api/v1/guides` returns the guides for the actor, in admin order;
  - the page shows the groups **Dokumen** then **Video**, each in admin order; an empty group is hidden;
  - a PDF row has a blue document icon and "PDF · size", and links to `/api/v1/guides/{id}/file` in a new tab;
  - a video row has a red play icon and "Video · YouTube / Google Drive / SharePoint / host", and opens the link in a new tab;
  - with no guides the page shows the empty state "Belum ada panduan".
  - Who counts as which audience:
    - Member: `MEMBER`.
    - Responder: GL, SH, Manager, Division Leadership, Director, Union Head and Union Officer.
    - The Komite sees responder guides only.
- **Entry points** (unchanged from the preview): the hero book icon left of the bell (member, leadership/union and OpsDashboard heroes), the Pengaturan row **Panduan**, and the desktop sidebar item **Panduan**. The mobile dock is unchanged.
- **API:**
  - enum `GuideKind` (`PDF`/`VIDEO`) and table `Guide` (migration `20261029090000_guides`, check constraint: a PDF has `storageKey`, a video has `videoUrl`); PDF files in `MEDIA_ROOT/guides/` with mode 0600;
  - admin CRUD under `/api/v1/admin/guides` (`POST` multipart, `POST videos` JSON, `PATCH`, `PUT {id}/file`, `PUT order`, `DELETE`); `GUIDE_KIND_MISMATCH` covers file-on-video and link-on-PDF;
  - the PDF must start with `%PDF-`; limit 20 MB; audit events `GUIDE_*`.
- **The file endpoint is public on purpose.** An iOS Home Screen PWA opens PDFs in a viewer without the PWA cookies. Guides must therefore never hold personal data.

**Files changed:**

- New:
  - `apps/api/src/guides/` (`guides.service.ts`, `guides.controller.ts`, `guides.module.ts`);
  - `apps/api/prisma/migrations/20261029090000_guides/`;
  - `apps/api/test/integration/guides.integration.test.ts`;
  - `apps/web-admin/src/features/guides/GuidesPage.tsx`;
  - `apps/web-voice/src/features/guide/` (`GuidePage.tsx`, `GuideButton.tsx`);
  - `e2e/workforce-guide.spec.ts`, `e2e/admin-guides.spec.ts`;
  - `docs/adr/0075-panduan-guides.md`.
- Changed:
  - API: `apps/api/prisma/schema.prisma`, `apps/api/src/app.module.ts`, `apps/api/scripts/enrich-openapi.ts`, `apps/api/openapi.json`, `packages/contracts/src/generated.ts`;
  - CARE Admin: `apps/web-admin/src/App.tsx`, `admin-api.ts`, `styles.css`;
  - workforce: `apps/web-voice/src/App.tsx`, `workforce-api.ts`, `lib/navigation.ts` and its test, `features/home/HomePage.tsx`, `DashboardHome.tsx`, `OpsDashboard.tsx`, `features/account/AccountPage.tsx`, `styles.css`;
  - `scripts/validation/validation.test.mjs` (inventory 473 → 481 (8 new tests));
  - `.agent/PRD.md`, `.agent/implementationPhases.md`.

**Checks run (Windows, portable Node 22.23.2 / pnpm 11.8.0):**

- `tsc --noEmit` for api, web-voice and web-admin: pass. ESLint and Prettier (`--end-of-line auto`) on the changed files: pass.
- `pnpm openapi:generate`: additions only (no removed lines).
- API integration `guides.integration.test.ts`: 6/6 pass, including video links, on a throwaway `pgvector/pgvector:pg16` container (port 58433, migrated with `prisma migrate deploy`, stopped afterwards). `prisma migrate diff` shows no `Guide` drift.
- Vitest `src/lib/navigation.test.ts`: 7/7 pass.
- Playwright `workforce-guide.spec.ts` + `admin-guides.spec.ts` (chromium): 8/8 pass. `admin-journeys.spec.ts` was run alongside: 4 "retryable error" tests failed under parallel load and passed 8/8 when rerun with `--workers=1` (local timing, not this change).
- Previews in `docs/preview-guide/` (main checkout, not committed): the workforce hero, Pengaturan and Panduan pages, the video variants A/B (`video-a-360.png`, `video-b-360.png`), and the Admin list with the upload and video dialogs.
- Not run: full `verify:local` and `verify:ci migrations`, Gitleaks, hosted CI, and real-device PDF opening.

**CI fix after the first push (1 Nov 2026):** PR #119 failed four hosted checks:

- **Application build and contracts**: `pwa:compat-check` failed because the workforce main chunk was 167,382 bytes against a 166,640-byte budget. Staging alone was already at 166,513 (127 bytes of headroom).
  - The fix keeps the budget. `GuidePage` and the public `InstallPage` now load with `React.lazy` in `App.tsx`.
  - The main chunk is now 164,507 bytes, under staging's size, with about 2.1 KB of headroom.
- **CodeQL**: two high alerts flagged `host.endsWith('youtube.com' | 'sharepoint.com')` in `videoSource()`.
  - They are fixed with an exact-or-subdomain `isDomain` check, covered by the new `GuidePage.test.ts`.
  - One medium alert remains: uploaded bytes are written to disk in `guides.service.ts`. This is intended, uses the same pattern as the organization import, and uses a random server-side key. It may need dismissing in GitHub code scanning.
- **Browser reports and capture coverage** and **Release candidate gate** failed only as a consequence of the build failure.
- Local re-checks:
  - `pwa:compat-check` passed;
  - Vitest for guide, navigation and foundation: 22/22 pass;
  - Playwright guide specs plus every spec that opens `/install`: 88/88 pass;
  - pwa, foundation and legacy specs on all projects: 18/18 pass.

**Open questions / caveats:**

- The user will provide the PDFs and video links; until someone adds them in Admin, the Panduan page is empty.
- Video access follows the host's sharing settings (YouTube unlisted, Drive/SharePoint sharing), not the CARE login.
- On 360 px the member hero name truncates one button-width earlier because of the extra icon.
- Android Chrome usually downloads the PDF instead of showing it inline; check on a real phone after deploy.
- Guide files live in the API media volume, so restore them together with the database.

**Branch:** `feat/panduan` (worktree `../CARE-guide`) from `origin/staging` 4e6ff55, rebased onto 769f507 (#117, #118). ADR renumbered to 0075 because #117 took 0074. PR to `staging`.

**Next:**

1. User approves the Admin page; then commit, run Gitleaks, and open a PR to `staging`.
2. After deploy, confirm `/ready` `releaseSha`. Add the user's PDFs and video links in CARE Admin → Panduan, then open them from the installed app on Android and iPhone.

## Smaller Voice photos — 31 October 2026

**Problem:** for the 9,000-employee rollout the VPS has 97 GB disk (79 GB free on 31 Oct 2026). Phone photos (3–5 MB, ~4000 px) were uploaded as-is, and the API re-encoded them to WebP at full resolution, so the disk could fill in months.

**Change (`feat/compress-voice-photos`, PR to `staging`):**

- API `MediaService.process` resizes to at most 1920 px on the longest edge (`MAX_STORED_EDGE`, never enlarges) before the WebP encode, and records the stored width/height.
- web-voice `lib/compress-photo.ts`: files above 500 KB are redrawn at max 1920 px as JPEG q0.82 before upload (draft attachments, chat photos, closure evidence via `workforce-api.ts`). Any failure, no `createImageBitmap`, or a result that is not smaller keeps the original. Results are cached per `File` so a retried send uploads the same bytes (idempotency fingerprint).
- Photos above 10 MB that the API used to reject now pass after shrinking.

**Checks (Windows, portable Node 22.23.4 / pnpm 11.8.0):** web-voice and API `tsc`; ESLint and Prettier on changed files; web-voice Vitest 152/152; API security 15/15 (new resize case). Chromium check of the same steps: 6.8 MB 4000×3000 JPEG → 392 KB 1920×1440 in ~1.4 s. Not run: full `verify:local`, real phone upload.

**Next:** after merge confirm `/ready` `releaseSha`; upload a phone photo on satucare.com and check the attachment is 1920 px.

## Unread badge on the CARE app icon — 30 October 2026

**Objective:** besides the pop-up on the phone, a notification must also show on the CARE icon on the Home Screen. ADR-0074 and PRD §19.4 hold the rules.

**Platform reality:** only the Badging API can mark an installed web app's icon. iOS/iPadOS 16.4+ (CARE added to the Home Screen, notifications allowed) and installed desktop Chrome/Edge show a number. Chrome on Android has no Badging API; Android launchers show their own dot for apps with notifications in the tray (a number only on some launchers, e.g. Samsung with "show count" on).

**Behaviour now:**

- API `NotificationsService.push` adds `badgeCount` (unread notifications of the recipient) to every push payload, also for Private Voices (a number, no content). The count runs only when the recipient has an active device.
- `sw.ts` push handler shows the banner and calls `updateAppBadge(self.navigator, payload.badgeCount)`. Missing/invalid count → dot; 0 → clear.
- `AppBadgeSync` (in `NotificationBell.tsx`, mounted next to `PushAutoEnable` in `WorkforceShell`) mirrors the 5-second unread-count query onto the icon. At 0 it also closes CARE banners still in the tray, which clears the Android dot. Unmount (logout) clears the badge.
- `updateAppBadge` / `badgeCount` parsing live in `apps/web-voice/src/lib/push-payload.ts`.

**Files changed:** `apps/api/src/notifications/notifications.service.ts`, `apps/api/test/unit/notifications-push.test.ts`, `apps/web-voice/src/lib/push-payload.ts` (+ test), `apps/web-voice/src/sw.ts`, `apps/web-voice/src/features/notifications/NotificationBell.tsx`, `apps/web-voice/src/App.tsx`, `apps/web-voice/src/foundation.test.ts` (guard updated to the new handler shape), `e2e/workforce-push.spec.ts` (badge mirror test), `scripts/validation/validation.test.mjs` (inventory 472 → 473), `docs/adr/0074-app-icon-unread-badge.md`, `.agent/PRD.md`, `.agent/implementationPhases.md`.

**Branch:** `feat/app-icon-badge` (worktree `../CARE-badge`) from `origin/staging` 4e6ff55.

**Checks run (Windows, portable Node 22.23.2 / pnpm 11.8.0):** web-voice and API `tsc --noEmit`; ESLint and Prettier on changed files; web-voice Vitest 145/145; API `notifications-push` unit 11/11; Playwright `push` 16/16; Chromium foundation, workforce-journeys, dashboard, workforce-a11y + `pwa` 121/121; CI inventory partition test passes with 473. Not run: full `verify:local`, real-device check.

**Next:**

1. After merge, confirm `satucare.com/ready` `releaseSha`.
2. On an iPhone Home Screen install: receive a push with CARE closed → number on the icon; open CARE and read all → badge gone. On Android: dot while banners are in the tray, gone after reading all in CARE.

## Installed state and home screen step on /install — 29 October 2026

**Problem:** after installing on Android, **Buka CARE** opened CARE in the same Chrome tab, not the installed app, and nothing said CARE was now on the home screen. The iPhone guide stopped at Add to Home Screen.

**Change (`feat/installed-open-app`, PR to `staging`):**

- Installed view: a green check on the icon and "Ikon CARE sudah ada di layar utama HP." / "The CARE icon is now on your home screen."
- Android **Buka CARE** is an `intent://` link with no package and `S.browser_fallback_url` (`installedAppIntentUrl`), so Android can hand it to the WebAPK; without one Chrome stays on the page. Browsers have no API to launch an installed PWA, so this needs a check on a real phone after deploy. Right after install the WebAPK can take a few seconds to finish.
- iPhone guide step 4: "Buka CARE dari layar utama" / "Open CARE from your home screen", with a home screen mock. The page cannot detect Add to Home Screen on iOS, so the step is always shown.

**Checks:** e2e count in `validation.test.mjs` is now 472 (468 plus the four push tests from #115).

## Web Push on by default — 28 October 2026

**Objective:** push notifications were off until a member switched them on in Notifikasi, and many members never did. Make push on by default. ADR-0073 and PRD §19.1/§19.4 hold the rules.

**Why it cannot be literally "on":** browsers only subscribe after the notification permission is granted, and an undecided permission can only be asked inside a user tap. iOS also needs CARE on the Home Screen (16.4+). So "default on" means the app enrolls itself whenever the browser allows it.

**Behaviour now:**

- `PushAutoEnable` is mounted in `WorkforceShell` (`apps/web-voice/src/App.tsx`, both the normal shell and the `submitted` route). It runs `useWebPush({ autoEnable: true })`.
- Enrollment runs only when push is supported, the server has a VAPID key, the status has loaded, this installation is not registered, and the account has not switched push off on this device.
  - Permission **granted** → registers silently on load (also re-enrolls after logout/reset/new login, which revoke the server subscription).
  - Permission **default** → the browser prompt appears on the member's **first tap anywhere** in the app. Taps inside `.push-settings` are ignored so the card's own switch is not doubled.
  - Permission **denied** / unsupported / iOS outside Home Screen → nothing; the card keeps its guidance.
- At most **one automatic attempt per session** (module-level set keyed by session id); a dismissed prompt is not repeated on every tap. Next login or app launch tries again.
- **Opt-out:** switching off in the card writes `localStorage` `care-push-opt-out:<accountId>` = `true`; switching on removes it. Helpers `isPushOptedOut` / `setPushOptedOut` in `apps/web-voice/src/lib/push.ts`; storage errors read as not opted out.
- The rotated-endpoint repair set moved to module scope so the shell and the card do not both re-register the same endpoint.
- No API, schema, OpenAPI or service worker change. No new UI or copy.

**Files changed:**

- `apps/web-voice/src/lib/push.ts` — opt-out helpers.
- `apps/web-voice/src/features/notifications/use-web-push.ts` — `autoEnable` option, default-on effect, opt-out on `setEnabled`, `PushAutoEnable` component, shared repair set.
- `apps/web-voice/src/App.tsx` — mounts `PushAutoEnable`.
- `e2e/workforce-push.spec.ts` — stub options `optedOut` and `grantOnRequest`; manual opt-in, failure and VAPID tests now run opted out; four new tests (silent enroll when granted, prompt on first tap, opted-out device stays off, switch-off stores the flag).
- `docs/adr/0073-web-push-on-by-default.md`, `.agent/PRD.md` (§19.1, §19.4, PWA+Push capability row, acceptance checklist), `.agent/implementationPhases.md`.

**Branch:** `feat/push-default-on` (worktree `../CARE-push`) from `origin/staging` 60a3550. First built in the `feat/time-for-team` working tree and ported here; the copy there is left uncommitted and can be discarded once this merges.

**Checks run (Windows, portable Node 22.23.2 / pnpm 11.8.0):** see the PR; typecheck, ESLint, Prettier, push Vitest suites and the Playwright `push` project were run on this branch. Not run: full `verify:local`, real-device check on Chrome Android and iOS Home Screen.

**Next:**

1. After merge, confirm `satucare.com/ready` `releaseSha`.
2. Check on a real Android Chrome device and an iOS Home Screen install that the first tap prompts and that switching off survives a reload.

## Android install guide on /install — 28 October 2026

**Problem:** on Android, `/install` often showed only two manual steps. Chrome sends `beforeinstallprompt` only after its own engagement checks (a tap and some time on the page), and phone-maker browsers (Mi Browser, HeyTap, Vivo, UC, Firefox) never send it. A page cannot install itself.

**Change (`feat/android-one-tap-install`, PR to `staging`):**

- `install-prompt.ts`: Android browsers that never send the prompt become `android-other` and get **Buka di Chrome** (Chrome intent), like in-app browsers. The in-app list adds Telegram, TikTok, Snapchat and the Google app. `detectInstalledApp()` uses `getInstalledRelatedApps`; the manifest adds `related_applications` (`webapp`).
- `InstallPage.tsx`: in Chrome the **Instal CARE** button and the ⋮ menu steps ("Tap ⋮ di pojok kanan atas atau bawah", "Pilih Instal aplikasi atau Tambahkan ke layar utama") show together. A tap before Chrome is ready highlights the steps. Android title: "Pasang CARE di Android".
- `install-copy.ts`: the guide follows the phone language: Indonesian for `id`/`in`, English for everything else (Android and iPhone, including the Safari mock labels). The Indonesian iPhone mock labels "Tambahkan Penanda" and "Lihat Lainnya" were not checked on a real iPhone.

**Checks:** web-voice build; unit tests `install-prompt`, `install-copy` (9 passed); e2e `install link (/install)` and the `/install` a11y case (8 passed). The user approved the layout from screenshots.

## Caddy go-jose vulnerability blocked the #112 release — 28 October 2026

**Problem:** PR #112 merged at 07:55 UTC (`39c7450`), but its staging run failed `Production containers and routing` at the Caddy image Trivy step, so the release gate failed and satucare.com stayed on `b16ce82`. The PR's own CI had passed shortly before: CVE-2026-116587 (go-jose JWK RSA parsing DoS, High) became visible in between.

**Change (`fix/caddy-go-jose`, ADR-0041 addendum):**

- `deploy/caddy/Dockerfile` also requires `github.com/go-jose/go-jose/v4@v4.1.6` (fixed).
- `go-jose/v3` 3.0.5 has no fix; it enters only via `caddypki` (`smallstep/certificates`, `go.step.sm/crypto/jose`). The deployed Caddyfile has no `acme_server`, `pki` or internal issuer, so it is unreachable. It is the first entry in `.trivyignore` and `.agent/securityExceptions.json` (expires 2026-12-31). `caddypki` stays because local `localhost` certificates need it.
- The Caddy image scan step passes no `trivyignores`; Trivy picks `.trivyignore` up from the workspace root by default. The PR's `Production containers and routing` job confirms this before merge.

**Checks:** local rebuild of `care-caddy` and Trivy 0.70.0 scan with and without the ignore file; `check-security-exceptions.sh` in an Alpine container with bash and jq.

**Next:** merge, then confirm `/ready` reports the new merge commit, which also delivers #112 (migrated dashboard buckets). Revisit the exception before 31 December 2026.

## Migrated Voices in their own dashboard buckets — 28 October 2026

**Objective:** after batch 1 of the legacy migration went live, the responder dashboard showed "Anonim" under Asal pengirim (PADi's shared `PADI-ANONIM` account) and mixed migrated Voices into the real handling sections. Migrated Voices are now kept apart from Voices sent in CARE.

**Branch:** `feat/migrated-dashboard-buckets` (from `origin/staging` `b16ce82`), PR to `staging`.

**Change (ADR-0061 amendment, `apps/api/src/voices/dashboard.ts`, presentation only):**

- Handling/organization chart, General visibility, every level (directorate, division, department, section) and both bases: a migrated Voice is counted under `id: migrated-<legacySource>`, label `Migrasi Voice <legacySource>` (for example `Migrasi Voice PADi`). The grouping set adds `legacySource`; the label marker is `__MIGRATED__`.
- Asal pengirim (`reporterOrigins`, handling basis): a migrated Voice's origin is its platform (`COALESCE(legacySource, reporterDepartmentSnapshot)`); equal labels are summed before the top five.
- Labels use the workbook's Platform Asal text as stored (EPKD, PADi, QC1, SUKI). The stored organization snapshots, PIC, scope and access rules are unchanged, so heads still see the same Voices. The Voice app's organization bars are display-only, so the synthetic buckets need no drill-down handling. Private views (grouped by Union handler) are unchanged.

**Checks:** `legacy-voice-import`, `organization-dashboard`, `dashboard-filter`, `dashboard-people`, `dashboard-stored-timings` integration tests: 51 passed (new assertions for the bucket and the origin). Performance test on the 50k fixture, alternating with staging: p95 1746–1974 ms against 1841–2119 ms. Before/after screenshots of the responder Sebaran card were reviewed and approved.

**Housekeeping in this PR:** the legacy migration entry below now carries the per-platform batch decisions (previously only in the uncommitted handoff on `feat/time-for-team` in the main checkout) and the batch 1 import result.

## Staging deploy SSH incident and rollback to the #105 workflows — 27 to 28 October 2026

**Objective:** restore a known-good staging delivery path after every deploy since #105 failed to reach the VM over SSH, and record the incident (ADR-0072).

**Current phase:** Phase 13 remains the only `in_progress` phase. This work is release operations; no product scope changed.

**State at the time of writing:**

- Live on satucare.com: `d252fc2` (merge of #104). `/ready` reports `database`, `migrations`, `outbox` and `storage` all `ok`.
- Merged to `staging` but not live: #105 (ADR-0071 stored timings, migration `20261027090000_dashboard_stored_timings`) and the interim deploy fixes #106–#109, which this rollback removes.
- Branch `revert/deploy-ssh-changes` (from `origin/staging` `d398f27`) restores `.github/workflows/deploy-reusable.yml` and `.github/workflows/rehearse-staging.yml` byte-for-byte to `da02237`, replaces the #106–#109 handoff entries with this one, and adds ADR-0072. Its PR targets `staging`; merging it triggers a deploy on port 22.

**Timeline (UTC):**

| Candidate        | When                                           | Port | Result                                                   |
| ---------------- | ---------------------------------------------- | ---- | -------------------------------------------------------- |
| `d252fc2` (#104) | 27 Oct                                         | 22   | deployed; CI performance p95 1651 ms                     |
| `da02237` (#105) | 27 Oct ~23:13, 23:22–23:24; 28 Oct 00:57–01:00 | 22   | `Connection timed out` ×3                                |
| `b083d73` (#106) | 28 Oct 01:57–02:00                             | 22   | timed out (repository `VM_SSH_PORT=2222` not applied)    |
| `3a74679` (#107) | 28 Oct 02:23–02:26                             | 22   | timed out (`VM_DEPLOY_SSH_PORT=2222` not applied)        |
| `adc3d76` (#108) | 28 Oct ~03:00                                  | 2222 | upload succeeded; remote step `bash: --: invalid option` |
| `d398f27` (#109) | 28 Oct ~03:35, 03:41–03:43                     | 2222 | timed out ×2                                             |

**Evidence:**

- VM: UFW active, `22/tcp` (and `2222/tcp`) allowed from anywhere; hPanel firewall empty; fail2ban not installed; `sshd` answers from an external Indonesian network with the expected host key; the `sshd` journal for 27 Oct 23:00 – 28 Oct 00:55 shows no runner attempts.
- DNS: `satucare.com`, `admin-pad.satucare.com` and `srv1938802.hstgr.cloud` resolve to `31.97.109.112`; the provider hostname also has an IPv6 record.
- Hostinger's support agent: no firewall group, both ports reachable from its tests, successful key logins from Azure/GitHub addresses on 28 Oct; no provider-side block found. It suggested matching a failing runner's public IP with what reaches the VM.
- Repository variables did not reach the reusable deploy job (cause unknown; the `staging` environment is owner-only, and Candrikadewi is a collaborator without Environments access).

**What the interim fixes did (all reverted):** #106 `HostKeyAlias="$REMOTE_HOST"` on every deploy/rehearsal `ssh`/`scp` (and, by mistake, removed the space in `bash -s -- '<env>'`); #107 read `VM_DEPLOY_SSH_PORT` first; #108 defaulted the port to 2222 and dropped `VM_SSH_PORT`; #109 restored the space. #110 (runner IP + TCP check before upload) was opened and is closed unmerged.

**Rollback checklist:**

- [x] Workflows restored to `da02237` (`git diff da02237 -- .github/workflows` empty).
- [x] Repository variables `VM_SSH_PORT` and `VM_DEPLOY_SSH_PORT` deleted (Settings → Secrets and variables → Actions → Variables); none remain. Deletion had to be done in the user's own Chrome: GitHub answered "You can't perform that action at this time" to the in-app browser. Secrets were never changed.
- [x] #110 closed without merging (its CI had also failed `Workflow, Dockerfile, and deployment scripts`).
- [x] VM rolled back from the Hostinger web console: the extra listener file was `/etc/ssh/sshd_config.d/10-0-extra-port.conf` (not `10-extra-port.conf`); removed, `sshd -t && systemctl restart ssh`, `ufw delete allow 2222/tcp` (v4 and v6). `ss -tlnp` shows `sshd` on `:22` only; externally 22 answers and 2222 does not. The other files in `sshd_config.d` (`50-cloud-init.conf`, `60-cloudimg-settings.conf`) are system defaults and were not touched.
- [ ] Rollback PR #111 merged (CI 21/21 green before the doc update); deploy result and `/ready` checked.

**Next recommended action:** ask the repository owner (khalshaqzzy) to inspect the `staging` environment variables and secrets (`VM_SSH_PORT`, `VM_HOST`) and, ideally, grant Candrikadewi the Admin or Maintain role. If the rollback deploy still times out, capture one failing runner's public IPv4 and timestamp and compare it with a SYN log on the VM before choosing between a provider escalation and a private-network deploy path (Tailscale was discussed, not started).

**Other open items:** the VM still offers SSH password authentication (disable once key-only access is confirmed); the legacy Voice import can run on the VM independently of this deploy (runbook `docs/migration/README.md`); an Admin upload menu for legacy imports was proposed, not approved.

**Lessons for agents:**

- GitHub settings pages and menus shift in the narrow browser pane; widen it, click by element reference, and read a dialog before confirming (an earlier slip deleted one staging run's logs).
- Edits that end at a trailing space in a shell string can drop it; diff workflow changes against the previous release before committing.
- On Windows PowerShell 5.1, `Get-Content`/`Out-String` without an explicit UTF-8 encoding corrupts non-ASCII text; swap files with Node or byte-level copies.
- Unauthenticated GitHub API polling hits the 60-requests-per-hour limit; poll every few minutes or read run pages in the signed-in browser.

**Checks run:** workflow files compared with `da02237` (identical). Hosted Actionlint, ShellCheck and deployment-script tests run on the rollback PR.

## Dashboard timings stored by triggers — 27 October 2026

**Status:** merged as #105 (`da02237`), not yet live: every deploy since has failed to reach the VM (see the incident entry above).

**Branch:** `feat/stored-dashboard-timings`, stacked on `fix/org-dashboard-headroom` (PR #104).

**Change (ADR-0071):** migration `20261027090000_dashboard_stored_timings` adds `VoiceResponseTiming` (first/latest MONITORED/RESPONDED per Voice, cascades with its Voice) and `ClosureCycle.startedAt`, backfills both, and installs the schema's first triggers to keep them exact. `performanceFor` reads them instead of joining events and the previous cycle.

**Numbers (50k fixture):** serial Director 186 ms (staging 228), division leadership 246 ms (285), member unchanged; concurrent CI-style p95 1.5–1.8 s against 2.0–2.05 s.

**Tests:** new `dashboard-stored-timings.integration.test.ts`; full local `test/integration` + `test/security` run: 26 files, 193 tests passed.

**Next:** `dashboard-people.ts` can switch to the stored values too.

## Organization dashboard performance headroom — 27 October 2026

**Status:** merged as #104 and live (`d252fc2`); the staging run passed with CI p95 1651 ms.

**Problem:** after PR #103 merged, the staging run failed `API (performance)` three times (p95 3023/3080/3078 ms against 3000 ms), so satucare.com kept the previous release. Staging before #103 already ran at 2875–2947 ms.

**Findings (50k fixture, interleaved psql timing; single runs are too noisy on Windows Docker):**

- The per-row migrated flag cost the organization-wide query about 9%: any extra column in the materialized `base` slows the joins that rescan it.
- Rewrites that did not help: pre-grouping events, `lag()` or a correlated subselect for the previous cycle, more `work_mem`, a covering index (the warm heap scan is only ~7 ms), grouping wide views from `base`, splitting member scopes, deduplicating scope predicates.
- The response and closure-cycle joins are about two-thirds of the wide summary query; storing those timings is the remaining large lever (follow-up PR).

**Change (`fix/org-dashboard-headroom`):** `performanceFor` excludes migrated Voices by id from a small `migrated` set (read via the `(legacySource, legacyId)` index) and carries only the columns a view reads (`mine`/`theirs` only with a second basis; `status`, `tierDueAt`, `handlingCycleNumber` only for ops/overdue/metrics). Director 217 vs 227–231 ms, division leadership 275 vs 281–284 ms serial; member unchanged.

## Legacy Voice migration from earlier member-voice platforms — 5 to 28 October 2026

**Objective:** Management is replacing the existing member-voice platforms with CARE. Every Voice already sent there must appear in CARE, mainly so the dashboard is complete. The user (CARE side) sends one Excel template to each old platform's PIC, who fills it in. The user then imports it.

**Agreed decisions:**

- **Closed Voices only.** In-progress Voices are finished on the old platform and come over in a later batch once closed. There will be several batches, only during the early period.
- **Old platforms have no chat.** No conversation sheet.
- **Severity is set by the user per Voice,** judged from the Voice text, because the old platforms' priorities cannot be mapped one to one. It is never defaulted.
- **Ratings are optional.** An empty rating stays empty and is excluded from the dashboard average; it is never recorded as 0. The same applies to the first-response date.
- **A developer runs the import as a CLI.** No upload page in Admin.
- **Migrated Voices cannot be rated in CARE,** and the reporter sees no rating card.

**Done (merged in PR #72, live on satucare.com):**

- CLI `apps/api/src/cli/import-legacy-voices.ts` → `dist/cli/import-legacy-voices.js`, with the logic in `apps/api/src/operations/legacy-voice-import.ts`.
  - `--file <xlsx>` runs a dry run and writes `<file>-hasil.csv`. Each row is SIAP, DILEWATI (already in CARE) or ERROR, with the reasons.
  - `--commit` writes every row in one serializable transaction, or none if any row has an error.
- Migration `20261005090000_legacy_voice_import` adds `Voice.legacySource` and `Voice.legacyId`, unique together. A later batch skips Voices that are already in CARE.
- Migrated Voices are created with:
  - a display ID `MIG-<YYYYMM of submit>-<seq>`;
  - status CLOSED, with one accepted closure cycle;
  - SUBMITTED, RESPONDED, CLOSED and RATED events at the historical WIB times;
  - `handlingOrganizationSource = 'LEGACY_IMPORT'`.

  Nothing is notified, classified or escalated. Private Voices get `showReporterIdentity = false`.

- NoRegs missing from CARE become INACTIVE workforce accounts. They get the org-import initial password, so a later HR file activates them.
- Voice search also matches `legacyId` (`voices.service.ts`). `actions.ts` hides RATE for migrated Voices, and `rate()` rejects them.
- Docs:
  - ADR-0061 `docs/adr/0061-legacy-voice-migration.md` (renumbered from 0060 on staging, commit e53f952);
  - runbook `docs/migration/README.md`, with the VPS `docker compose ... run --rm ... migrate` command, `--project-name` from `.runtime.env`, and `chown 65532` on the mount folder;
  - the template `docs/migration/Template_Migrasi_Voice_CARE.xlsx`, generated by `docs/migration/build_template.py`.
- `.gitignore` blocks filled workbooks and report CSVs in `docs/migration/`.
- Test: `apps/api/test/integration/legacy-voice-import.integration.test.ts`.

**Template columns (sheet `Voice`; header `*` = required):**

- Platform Asal*, ID Voice Lama*, Tanggal Submit*, Jenis Voice*
- NoReg/Nama Pelapor*; Directorat, Division*, Department*, Section Pelapor
- Lokasi (platform lama)_, Area CARE, Detail Lokasi_, Judul*, Isi Voice*
- Kategori (platform lama)*, Kategori CARE
- Prioritas (platform lama), Severity (orange: filled by the CARE team)
- Directorat, Division*, Department*, Section Penanganan
- NoReg/Nama PIC Terakhir*
- Tanggal Respon Pertama, Tanggal Ditutup*, Catatan Penyelesaian, Rating (1-5), Feedback, Catatan PIC

Format rules:

- Times are WIB, written `YYYY-MM-DD HH:MM`.
- Column rules are data-validation input messages, never cell comments: ExcelJS cannot load openpyxl comments.

**Handler data (resolved without importer changes):** the old platforms have no "who handled it" data. Instead of deriving it in the importer, the workbooks are filled before import. The handling department and PIC come from the October HR file (`CARE DATA/CARE_ORG DATA_OCT.xlsx`): the Department Head of the handling department, or the division leadership when the department has none.

**Dashboards (PR #103, tuned in #104, live):** migrated Voices count as volume only: totals, status, severity, category, area, organization and trend. They are left out of Tepat Waktu, the response, completion and rating averages, Performa Responder and Kinerja Saya. Cards and detail show a platform tag from `legacySource`. So close dates that equal submit dates do not distort performance. Since `feat/migrated-dashboard-buckets` they also form their own buckets: see the entry above.

**Imported on satucare.com, 28 October 2026 (release `b16ce82`):** all four workbooks were dry-run and committed on the VPS with zero errors: EPKD 444, PADi 267, QC1 36, SUKI 136 (883 Voices). The workbooks and reports were deleted from `/srv/care-migration`. A `pg_dump` to `/root/care-sebelum-migrasi-*.dump` was recommended before the commit. Copying files to the VPS needs the root password: the laptop has no SSH key on the server.

**Prepared batches (28 October 2026):** files sit in `C:/Users/ASUS/Documents/CARE DATA/`, outside the repo, because they hold personal data. Builders, title/severity tables and match data are in `CARE DATA/_skrip_migrasi_padi/`. All four were checked against the real importer: PADi, QC1 and EPKD by a dry run on a throwaway database seeded with the October HR file, SUKI by the required-column check only.

| File                           | Voices | Platform Asal | Handling / PIC                                                                                                                                                                                                |
| ------------------------------ | ------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PADi_Migrasi_Voice_CARE.xlsx` | 267    | PADi          | Category route: Safety, Environment, Fasilitas Umum → Plant GA & SHE Dept (Dedi Slamet Riyadi); Facility Repair → Smart Plant Facility Mfg Dept (Teddy Cahyono); Kesulitan Kerja → reporter's Department Head |
| `QC1_Migrasi_Voice_CARE.xlsx`  | 36     | QC1           | Quality Inspection 1 Dept (Budhy Sugiarto)                                                                                                                                                                    |
| `EPKD_Migrasi_Voice_CARE.xlsx` | 444    | EPKD          | Reporter's Department Head: Production Dept (Mochammad Hari Murtono), TNGA Production Dept (no Department Head in HR → Taryono Purba, division leadership), Engineering Service Dept                          |
| `SUKI_Migrasi_Voice_CARE.xlsx` | 136    | SUKI          | Body Production & Insp P#2 Dept (Moch. Reza Pahlevi); the canteen Voice VO-013 → Plant GA & SHE Dept (Dedi Slamet Riyadi)                                                                                     |

The user's decisions per platform:

- **PADi:**
  - Only Selesai; Ditolak, test rows and complaints about the PADi app itself are skipped.
  - Anonymous and unidentifiable reporters share one inactive `PADI-ANONIM` account (organization "Anonim"), so they show in the handling dashboard but under no reporter unit.
  - No ratings.
  - Kesulitan Kerja goes straight to the Department Head, not up the tier chain.
- **QC1 (source file `VM_APPD Inspection.xlsx`; platform tag, IDs `QC1-01`… and file renamed from APPD before the first import):**
  - Only sheet APPD3 (Final Test White), closed rows. APPD1 (empty Result) and APPD2 (no names or dates) are dropped.
  - All Voices are Kesulitan Kerja.
  - The source has no submit date, so submit = fix date.
  - Short titles are written per Voice.
  - Reporters missing from HR keep their QC1 name on their own inactive `QC1-<NAME>` account.
- **EPKD (Engine Production Karawang 3):**
  - The `PIC` column is the reporter, and each Voice goes to the reporter's own Department Head.
  - Safety rows become Kesulitan Kerja.
  - `Date` = submit. All rows are migrated as closed: the close date is Actual Date, else Plan Date, else C/M Plan Date, else the submit date.
  - Only reporters from the EPKD division: Quality Inspection 1 reporters are dropped, and so is the test row "trial power BI".
  - Unknown NoRegs keep the EPKD name, assumed to be in Production Dept.
- **SUKI (Welding #2):**
  - Shop-level pattern, confirmed by the user: DONE only, Kesulitan Kerja, Department Head, close date = voice date.
  - Canteen Voices are Fasilitas Umum and follow its route; only VO-013 mentions the canteen.
  - Three rows whose NoReg belongs to someone in another department are dropped.
  - Two rows without any reporter use `SUKI-ANONIM`.
- **QD Form:** the export only holds 4 Open Voices (a chart drill-down). It needs a full export before anything can be migrated.
- **Severity everywhere:** judged per Voice with `CARE DATA/CARE_Definisi_Kategori_dan_Severity.pptx`, not with the old platforms' ranks.

**Caveats:**

- **Local dry-run databases:**
  - Port 54329 is taken by the `CARE-proto` Postgres, and 54339 by `care-migperf-pg` from another worktree. 54349 was refused by Windows; 58432 worked.
  - `prisma migrate deploy` creates the database on whatever server answers. Check the port is free before running it; once it created `care_dry` inside `care-migperf-pg` (since dropped).
- **Local test failures:** `admin-safety` (reset replay) and `api.integration` `/ready` fail locally even on clean staging.
- **CI:** `API (performance)` can fail marginally against the 3 s p95 limit; rerun, never change the threshold.
- **Merging:** the user merges PRs themselves.
- **Workbooks open in Excel** cannot be overwritten; ask the user to close them before rebuilding.

**Next:**

1. Done for batch 1 (see above). Spot-check a few Voices per platform by their old ID, then delete the VPS backup dump once satisfied.
2. Later batches, imported the same way (`docs/migration/README.md`):
   - PADi: 17 Diproses, 8 Klarifikasi and 2 Menunggu once closed.
   - QD Form: needs a full export.
   - SUKI: 6 Voices still in progress.

   Rebuild with the scripts in `_skrip_migrasi_padi`; rows already imported are skipped.

## Voice detail shows the current tier holder as PIC — 22 October 2026

**Problem:** until someone pressed Proses, the PIC line on a tiered Voice fell back to the route Manager. A Voice held by a Group Leader or Section Head showed the Manager.

**Change (PR #102, `fix/detail-pic-current-holder`, merged 1ad9d57):**

- `voices.service.ts`: the detail gains `holderNames` for an unprocessed General tiered Voice: the current level's holders (`tierHolderIds`) without the levels it went past (`tierLowerHolderIds`).
- The workforce `VoiceHero` and the Admin `VoiceDetailPage` show them before falling back to the route owner. OpenAPI and contracts were regenerated.

**Tests:** a `holderNames` case in `tiered-routing-foundation.integration.test.ts`.

**Release:** merged on 22 October. `satucare.com/ready` still reported `bc40796` (PR #101) when this entry was written; check `releaseSha` after the deploy finishes.

## Node 22.23.4 security release — 22 October 2026

**Problem:** Node 22.23.2 is affected by the 21 October 2026 security release, including the Brotli decoder out-of-bounds write (CVE-2026-111497). The API reaches that decoder without authentication, because Express 5 body-parser decompresses `Content-Encoding: br` bodies.

**Change (PR #100, `feat/bump-node-22.23.4`):** the three Dockerfiles pin `node:22.23.4-bookworm-slim` by digest; `.node-version`, the root `engines` floor, `.agent/rules.md` and ADR-0003 say 22.23.4.

**Local note:** the scratchpad portable Node used in earlier checks is 22.23.2; use 22.23.4 for new local runs.

## Fasilitas Kerja back to the reporter's department — 22 October 2026

**Objective:** Fasilitas Kerja / Kesulitan Kerja goes up the reporter's own chain, not to the incident shop's Manager. The product owner changed the category route in Admin › Kategori to Related Dept. They asked that every active Voice already sent to a shop move too, including Diproses (ADR-0058 amendment).

**Branch:** `fix/facility-route-reporter-dept` (worktree `../CARE-action`) from `origin/staging` 811c785.

**Changes:**

- `operations/reroute-reporter-department.ts` and CLI `dist/cli/reroute-reporter-department.js` (`--category`, default `WORK_DIFFICULTY`, dry run unless `--commit`).
- It refuses while the category still routes to the shop. Each Voice restarts at the first level of the reporter chain with a new window. Diproses becomes Direspon without the PIC and current target, and a pending closure report is returned. The move adds a timeline event, a chat note and a notification to the new holders.
- Runbook: `docs/migration/reroute-reporter-department.md`.

**Tests:** integration "moves active location-owner Voices back to the reporter department chain" in `tiered-routing-foundation.integration.test.ts`.

**Next:** after the deploy, the product owner runs the dry run and then `--commit` on the VPS (Hostinger web console).

## Admin password reset, responder logins, import completeness, full Voice detail — 22 October 2026

**Objective:** four CARE Admin requests from the product owner. Prototypes were rendered and approved before execution; ADR-0070 holds the rules.

1. Reset password is visible again and shows no temporary password.
2. Accounts summarizes responder logins, following the unit filters.
3. The import blocks incomplete leader rows and lets the admin complete them in place.
4. The Voice Explorer opens a full read-only detail page.

**Branch:** `feat/admin-improvements` (worktree `../CARE-login`) from `origin/staging` 03ceed8. Uncommitted at the time of writing.

**Changes:**

- **API:**
  - `GET /admin/accounts/responder-summary?division&department&section` and the accounts list `responderLevel` filter (`GROUP_LEADER|SECTION_HEAD|MANAGER|DIVISION|ANY`) match the normalized structural position.
  - The import preview stores `summary.abnormalities` for leaders with empty unit columns (Group Leader: Line, Section, Department, Division; Section Head: Section up; Department Head: Department up; Deputy/Division Head: Division). A blank Department counts as missing.
  - `PUT /admin/organization-imports/:id/rows/:noReg` fills missing cells, bumps the preview version and audits `ORGANIZATION_IMPORT_ROW_CORRECTED`. The edits go to `ImportBatch.corrections` (migration `20261022090000_import_row_corrections`), and processing applies them to the stored file's rows.
  - Confirm returns `IMPORT_INCOMPLETE_ORGANIZATION` while any row is incomplete.
  - Voice list items gain `ratingScore`, the detail gains `tierDueAt` for non-reporters, and timeline events gain `actorName` for CARE Admin and Division Admin.
  - OpenAPI and contracts were regenerated.
- **Admin UI:**
  - Accounts: a Reset action per row and a dialog without a temporary password; the read-only label is gone for the CARE Admin.
  - Accounts: a responder login card by level, following Divisi/Departemen/Seksi; a click lists that level's accounts that have not logged in. There is also a Responder filter, and the duplicate Nama column is merged into Username / Nama so actions fit at 1280 px.
  - Imports: a "data belum lengkap" table with inline inputs; Konfirmasi stays disabled until every row is complete.
  - Voice Explorer: the list shows reporter, category, PIC, time left and rating, and the title links to `/voices/:id`. That full page shows progress, severity, category, time left, PIC, detail, handling, tier stages, closure approval, chat, the completion comment with rating, reporter, timeline with actors and handover history. The old drawer is removed. Private Voices are marked on the reporter line.
- **Tests:**
  - `admin-improvements.integration.test.ts`: import abnormalities, edits, confirm block, applied corrections and audit; responder summary and level filter; list rating, detail `tierDueAt`, timeline `actorName`.
  - `e2e/admin-improvements.spec.ts`: reset dialog, responder summary following the Divisi filter, import inline edit, and list to detail.
  - Updated: `admin-explorer`, `admin-a11y` (clamp assertion on the title link) and `admin-fullstack` (reset from the row, reporter card on the detail page).
  - Mock: `responder-summary` and `login-summary` fixtures in `mock-api.ts`.
  - The browser test inventory goes from 460 to 463.
- **Docs:** ADR-0070 and the implementationPhases entry.

**Checks (Windows, portable Node 22.23.2, throwaway `pgvector/pgvector:pg16` on port 54349):**

- Passed:
  - ESLint, typecheck, `openapi:check`.
  - Unit tests: API 169, ui 26, frontend-core 14, web-admin 2, web-voice 137.
  - Admin browser specs (improvements, explorer, journeys, a11y, division, login tracking, pages visual): 71/71 on private ports with a scratch config.
- `verify:ci integration`: 170 integration and 14 security tests passed.
- `verify:ci organization`: 5 tests passed.
- `test:migration:upgrade`: all scripts passed, through the scratchpad `psql` shim.
- `verify:ci performance`: the first run measured an organization dashboard p95 of 3.7 s. It ran straight after the integration job on a busy laptop; this branch changes no dashboard code. Run alone, it passed at 1.5 s.
- Gitleaks `v8.24.3` directory scan, including uncommitted files: no leaks found.
- Windows-only failures, the same on clean staging: `validation.test.mjs` tests 6 and 8.
- **CodeQL on PR #99:** it reported "Remote property injection" (High) because the URL No. Reg became a JSON key in the stored corrections. `correctRow` now refuses `__proto__`, `constructor` and `prototype` and rebuilds the corrections through a Map with `Object.fromEntries`. The integration test covers `__proto__`.
- Not run locally: the fullstack job (`admin-fullstack.spec.ts` was updated for the new reset dialog and detail page), workforce browser, legacy and capture. CI covers them.

## Admin Voice Explorer shows the reporter of General Voices — 21 October 2026

**Problem:** the CARE Admin and Division Admins could not see who sent a General Voice. The API returns the reporter for their `LEADERSHIP_GENERAL_READ_ONLY` audience, but the Voice Explorer drawer only rendered the reporter for `ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY` (Private) and `GENERAL_RESPONDER`.

**Branch:** `fix/admin-voice-reporter` (worktree `../CARE-login`) from `origin/staging` 9a5593d.

**Changes:**

- `VoiceExplorerPage` renders the Reporter row for `LEADERSHIP_GENERAL_READ_ONLY` too.
- The OpenAPI `LeadershipGeneralVoiceDetail.reporter` now declares the fields the API already sends: `noReg`, `name`, `division` and `department` (required), plus nullable `directorate`, `section` and `position`. It used to be an untyped object. Contracts were regenerated.
- `e2e/admin-explorer.spec.ts` gains a General Voice test. The browser test inventory goes from 459 to 460.

**Checks (Windows, portable Node 22.23.2):**

- Typecheck and ESLint on changed files.
- Admin browser specs (journeys, a11y, explorer, division, login tracking): 57/57 on private ports.
- `verify:ci integration`: 167 integration and 14 security tests passed.
- Gitleaks `v8.24.3` directory scan, including uncommitted files: no leaks found.
- Not run locally: workforce browser, legacy, capture and fullstack jobs (CI covers them).

**CI repairs on the same PR (#98), unrelated to the fix:**

- `Dependency security`: `pnpm audit` reported a new high advisory for `vite` 8.2.0–8.2.3 (launch-editor `fs.existsSync()` bypass on Windows). The root `vite` dev dependency goes from 8.2.2 to 8.2.4 (released 6 October). The local `pnpm audit --audit-level high` then reported 10 moderate findings and no high ones.
- `Production containers and routing`: Alpine v3.24 main retired `libexpat=2.8.5-r0`. Both web Dockerfiles pin `2.9.0-r0`. The next run's Trivy scan then found CVE-2026-88806 (High) in `libx11` 1.8.13-r0 of the web-voice image, so both web images also pin `libx11=1.8.14-r0`. The pinned `apk add` succeeds on the pinned nginx base. ADR-0041 has the addendum.
- `Production containers and routing` (third run): Trivy found two High findings in the Caddy binary. They were `klauspost/compress` 1.18.6 (CVE-2026-63209) and Go stdlib 1.26.9 (CVE-2026-111943). `deploy/caddy/Dockerfile` now builds on `golang:1.26.10-alpine` (digest-pinned) and adds `klauspost/compress@v1.18.7`. A local build and a Trivy 0.70.0 scan of the image report 0 High/Critical.

## Tiered closure approval — 17 October 2026

**Objective:** the leaders above the PIC confirm the work before a Voice closes, depending on severity. ADR-0069 and PRD §17.1a hold the rules.

**Product owner decisions:**

- Low: the PIC closes. Medium/High: the Manager closes. Critical: the DDH/DH close. Private: the Komite closes.
- Below that level the PIC presses **Lapor Sudah Selesai**; every level above approves in turn, 2 working days each, a reminder every day.
- A missed window keeps waiting at that level (Terlambat).
- **Kembalikan** returns to the PIC; the next report restarts from the first level.
- The report counts as done for the PIC (Selesai oleh saya, completion time, timeliness). The closure is credited to the PIC.
- The reporter sees "Menunggu persetujuan atasan".
- In-flight Voices follow the new rules at once.
- The **Perlu Disetujui** tile shows only for leaders who can approve (not Group Leaders, not Section Heads without Group Leaders).
- UI chosen from rendered previews (`docs/preview-closure-approval/` in the main checkout, not committed).

**Branch:** `feat/tiered-closure-approval` (worktree `../CARE-action`) from `origin/staging` f2194de.

**Changes:**

- **Data:** migration `20261016120000_closure_approval` adds `ClosureReport`, `ClosureApprovalStep`, `Voice.closureApproverIds`/`closureReportedById`, `ClosureCycle.completedAt`, event types `CLOSURE_REPORTED`/`CLOSURE_APPROVED`/`CLOSURE_RETURNED`, notification types `CLOSURE_APPROVAL`/`CLOSURE_RETURNED`.
- **Rules:** `actions.ts` (`closerLevel`, `needsClosureApproval`, `REPORT_DONE`, `APPROVE_CLOSURE`, `RETURN_CLOSURE`); `closure-approval.ts` (approval steps from the tier chain, 2-working-day due).
- **API:** `POST /voices/{id}/report-done`, `/approve-closure`, `/return-closure`; detail `closureApproval`; dashboard `summary.toApprove` and `summary.approves`; work items `action=approve`.
- **Scopes:** approvers join the work-item scope; Butuh Tindakan Saya drops a reported Voice for the PIC and adds it for the approvers; Selesai oleh saya counts pending reports.
- **Metrics:** completion uses `COALESCE(completedAt, closedAt)` and counts pending reports per person; reported Voices are never overdue; `HandlingTargetService` skips them and sends the approval reminders and late notice.
- **UI:** `ActionPanel` (Lapor Sudah Selesai, Setujui, Kembalikan, Tutup Voice), `ClosureApproval` card, Perlu Disetujui tile and Voice Member filter.

**Tests:** unit (`actions.test.ts`, `policy.test.ts`), integration ("closes Medium and above through each level above the PIC" in `tiered-routing-foundation.integration.test.ts`).

## Division Admin (Admin Divisi) — 16 October 2026

**Objective:** one admin per division (the Manufacturing divisions and the Quality Division) watches that division's Voices in CARE Admin, follows up late or critical ones on the floor, and downloads them. They read like a Division Head but never act. ADR-0068 holds the rules.

**Product owner decisions:**

- Private Voices: counts only.
- General Voices: the admin sees the reporter's identity.
- No follow-up action inside CARE.
- One division per admin.
- The Excel export includes the chat.
- The admin also sees the division's accounts and who has logged in.
- UI: variant B. The admin lands on Voice divisi, which shows status tiles (Terbuka, Direspon, Diproses, Selesai), "terlambat" and "< 24 jam" chips, and a short collapsible summary.

**Branch:** `feat/division-admin` (worktree `../CARE-login`) from `origin/staging` 690728b. Uncommitted at the time of writing.

**Changes:**

- **Data:**
  - `AccountKind.DIVISION_ADMIN` is added in its own migration, `20261016090000_division_admin_kind`.
  - `UserAccount.adminDirectorate`/`adminDivision`, a check constraint and a partial unique index (one active admin per division) are in `20261016090100_division_admin_scope`.
- **Access:**
  - The `DIVISION_ADMIN` capability browses General Voices whose reporter directorate and division match its own.
  - Its read-only audience is `LEADERSHIP_GENERAL_READ_ONLY`.
  - `actions.ts`, `actionVoice` and `lockedActionVoice` refuse it.
  - No. Reg login and self-service reset reject it, and the workforce app does not admit it.
- **API:**
  - `GET /division-admin/overview` returns status counts, overdue and due-soon counts, the active critical count, Private counts, an 8-week trend, severity counts, top handling departments, top reporters and top PICs.
  - `GET /division-admin/export` returns an xlsx with Voice and Chat sheets (at most 5,000 Voices) and is audited as `DIVISION_VOICE_EXPORT`.
  - `GET /division-admin/accounts` and `/accounts/login-summary` return the division's workforce accounts and login counts.
  - `GET/PUT /admin/division-admins` let the CARE Admin list and create or replace a division's admin. The temporary password is the username, and a No. Reg username is refused.
  - Reactivating an old Division Admin while another is active returns `DIVISION_ADMIN_ACTIVE`.
  - OpenAPI and contracts were regenerated.
- **Admin UI:**
  - A Division Admin shell has Voice divisi and Akun divisi only. Every other route redirects to Voice divisi.
  - The Voice Explorer in division mode hides Visibility and handover history. It adds Batas waktu, status tiles with due chips, the collapsible summary and **Unduh Excel**.
  - The Accounts page in division mode shows the division's workforce accounts with login state and has no actions.
  - The CARE Admin gets a new **Admin Divisi** page.
- **Tests:**
  - `division-admin.integration.test.ts` covers provisioning, scope, refused actions, overview, Excel content, audit, division accounts and replacement.
  - `e2e/admin-division.spec.ts` covers the shell, tile filters, export, collapse, division accounts and the CARE Admin create flow.
  - The browser test inventory goes from 452 to 455.
- **Docs:** ADR-0068 and the implementationPhases entry.

**After release:** the CARE Admin creates the division accounts in Admin › Admin Divisi and hands each admin the username. The temporary password equals the username and must be changed at first login.

**Checks (Windows, portable Node 22.23.2, throwaway `pgvector/pgvector:pg16` on port 54349):**

- Passed:
  - Prettier on changed files, ESLint, typecheck, `openapi:check`.
  - Unit tests: API 165, ui 26, frontend-core 14, web-admin 2, web-voice 137.
  - `verify:ci integration`: 166 integration and 14 security tests.
  - `verify:ci performance`: 2 tests.
  - `test:migration:upgrade`: all scripts, through the scratchpad `psql` shim.
  - Admin browser specs (journeys, a11y, explorer, pages visual, login tracking, division): 67/67 on private ports with a scratch config.
- `verify:ci organization` timed out once on the 10,000-account import (145 s, while the machine was busy). A rerun alone passed 5/5.
- Windows-only failures, the same on clean staging: `validation.test.mjs` tests 6 and 8.
- Not run locally: workforce browser, legacy WebKit, capture and fullstack jobs. The workforce app only changed in `admitsAccount`; CI covers them.
- Gitleaks `v8.24.3` directory scan, including uncommitted files: no leaks found.

## iPhone Safari install guide — 16 October 2026

**Problem:** on current Safari for iPhone, Share sits inside the ⋯ menu (bottom right) and Add to Home Screen only appears after View More, so the old two-step text ("Tap Bagikan") did not match what people see. A page cannot open Safari's menu or add itself to the home screen; the Web Share sheet omits that action.

**Change on `feat/ios-install-guide` (from `origin/staging` 4327371):** the product owner picked the illustrated variant from rendered previews and supplied real iPhone screenshots.

- `InstallPage.tsx` `IosSafariGuide`: 3 steps with mini Safari mockups, target ringed in blue:
  - Tap ⋯ di kanan bawah.
  - Tap Bagikan / Share.
  - Pilih Tambahkan ke Layar Utama / Add to Home Screen, with Lihat Lainnya / View More shown in the mockup.
- `SafariArrow`: fixed bottom-right "Tap ⋯" label and a nudging arrow, `aria-hidden`. Static under reduced motion.
- `.install-page--ios`, `.install-shot*`, `.install-mock*`, `.install-arrow*` styles. Header hides the product name on this view.
- ADR-0067 amendment, implementationPhases.

**Tests:** the iPhone Safari journey asserts the three bilingual steps and that the arrow sits at the bottom right. Browser total unchanged (452).

**Checks (Windows, portable Node 22.23.2):** typecheck, ESLint, Prettier, production build, and the 5 install Chromium tests on port 4197 passed. The arrow position against Safari's floating bar on a real iPhone is not verified.

**Next:** PR to `staging`; after deploy, open `satucare.com/install` on an iPhone to confirm the arrow lines up with ⋯.

## Public install link — 16 October 2026

**Goal:** one link (`https://satucare.com/install`) that employees open to put CARE on their phone's home screen. A page cannot install itself, so the link offers the shortest path each browser allows. The product owner picked the centred-icon design (B) from three rendered variants (`docs/preview-install-link/`, untracked).

**Change on `feat/install-link` (from `origin/staging` aa44718):**

- `lib/install-prompt.ts`: captures `beforeinstallprompt` and `appinstalled` (called first in `main.tsx`), `promptInstall`, `detectInstallPlatform`, `chromeIntentUrl`.
- `features/install/InstallPage.tsx`: public `/install` route outside `SessionGate`, with these states:
  - Chromium prompt → **Instal CARE**.
  - iPhone Safari → Bagikan, Tambah ke Layar Utama.
  - Other iOS or in-app browser → **Salin link**.
  - Android in-app browser → **Buka di Chrome** (intent URL).
  - Fallback → menu, Instal aplikasi.
  - After `appinstalled` → **Buka CARE**.
  - Opened from the installed app (standalone) → redirect to `/`.
- `.install-*` styles appended to `apps/web-voice/src/styles.css`. ADR-0067, implementationPhases.

**Tests:** `install-prompt.test.ts` (5 unit tests); 4 journeys in `e2e/workforce-journeys.spec.ts`; `/install` added to the a11y route list. Browser total in `scripts/validation/validation.test.mjs` 447 → 452.

**Checks (Windows, portable Node 22.23.2):** web-voice typecheck, ESLint, Prettier, the new unit tests, the 5 new Chromium tests against this checkout's production build on port 4197, and the CI partition inventory (452) all passed. Not run locally: full `verify:local`, legacy WebKit, fullstack, captures. Real-device install on Android/iPhone not yet tried.

**Next:** PR to `staging`, merge when CI is green, check `/ready`, then try the link on a real Android phone and iPhone.

## Read notifications stay openable — 15 October 2026

**Problem:** on every workforce account a notification could be opened only once. `NotificationsPage` rendered "Buka" only while `readAt` was null, so after the first open the row lost its button and its deep link.

**Change on `fix/reopen-read-notifications` (from `origin/staging` a897c7f):**

- `NotificationsPage.tsx`: "Buka" shows when the row has a deep link or is unread. Clicking it marks read only if the row is unread, then navigates to the deep link. Read rows without a deep link still have no button.
- No API, contract or styling change.
- ADR-0023 amendment; implementationPhases entry.

**Tests:** new mocked journey in `e2e/workforce-journeys.spec.ts` (read row with deep link → Buka → `/voices/voice-1`, no mark-read PATCH). Browser total in `scripts/validation/validation.test.mjs` raised to 447 (446 after PR #92's birth-date test, plus this one); the first PR run failed `quality` on the stale 446 until staging was merged in.

**Checks (Windows, portable Node 22.23.2):**

- Passed: web-voice typecheck, ESLint and Prettier on changed files; the 7 notification-related Chromium tests (journeys, security, a11y) against this checkout's production build on port 4197; the CI partition inventory test (446) with a pnpm shell preload.
- Against the other session's Vite dev server on 4173, 5 existing notification tests failed on Web Push detection; this is a dev-server difference, and they pass on the preview build.
- Not run locally: full `verify:local`, legacy WebKit, fullstack and captures (no visual change for the default fixture). Hosted CI not run yet.

**Next:** commit, push, open a PR to `staging`, then check `/ready` after merge.

## Friendlier auth pages in Poppins — 15 October 2026

**Change (PR #92, `feat/login-poppins-font`):**

- Login, first-login password and Lupa Password pages use self-hosted Poppins (`@fontsource/poppins`) with bolder headings.
- Login card: one heading "Masuk ke akun Anda"; the subtitle, the No. Reg helper and the period after "Selamat datang di CARE" are gone. Visible "login" wording becomes "masuk".
- First-login page asks to "Buat password baru" (no more "password sementara"); the rule is a short field helper. Back to "halaman masuk" is a quiet link.
- **Fix:** on Lupa Password, picking Bulan or Tahun no longer clears Tanggal; the day is cleared only when the new month cannot hold it (`birth-date.ts`).
- ADR-0036 note.

**Tests:** `birth-date.test.ts`, a new birth-date journey in `auth-recovery.spec.ts`, updated auth expectations. Browser inventory +1 (446).

## Mandatory first password change — 15 October 2026

**Problem:** imported workforce accounts start with the No. Reg as password, and login/start opens a restricted session from the No. Reg alone. **Lain kali** then unlocked that session, so anyone who knew an unchanged No. Reg could use CARE as that employee.

**Change on `fix/require-password-change` (worktree `../CARE-pwforce`, from `origin/staging` 5b42f35):** ADR-0066 supersedes ADR-0040.

- **API:**
  - `deferPasswordChange` and `POST /api/v1/auth/defer-password-change` are removed.
  - `AuthGuard` uses `session.passwordRestricted || account.passwordChangeRequired`. Earlier deferred sessions are restricted again on their next request: only session, CSRF, change-password and logout respond, and `GET /auth/session` reports `passwordChangeRequired: true`.
  - `changePassword` lets a `WORKFORCE` account with the flag set and the default hash omit the current password, whatever the session's stored flag.
- **Contracts and client:** OpenAPI and `generated.ts` were regenerated. Defer is removed from the transport and `useAuth`.
- **web-voice:** the Lain kali button, its handler, error copy and `.auth-defer__button` CSS are gone. The screen now has Kembali ke login, the two password fields and Simpan password. web-admin had no defer action.
- **Tests:**
  - API integration covers the 404 endpoint, a DB-unrestricted session staying restricted, change from that session and access afterwards.
  - Mock browser specs cover no Lain kali, protected routes redirecting to `/change-password` and Union needing the current password.
  - Fullstack specs set real passwords: member `care-member-e2e-123`, manager 000003 `care-manager-e2e-123`.
  - The deferral visual scenario was removed. Captures go 184 → 183 and the browser total 447 → 445 (confirmed with `playwright test --list`, FULLSTACK on). The local gallery entry and PNG for `workforce-password-defer-360` were deleted.
  - `workforce-password-change-360.png` (darwin) still shows the old button until the next macOS capture.
- **Docs:** PRD auth rules, ADR-0066, ADR-0040 marked superseded, ADR-0048 status note, implementationPhases.

**Checks (Windows, portable Node 22.23.2, throwaway `pgvector/pgvector:pg16` on 54349):**

- Passed:
  - Prettier on changed files, ESLint and typecheck.
  - Unit tests: API 165, ui 26, frontend-core 14, web-admin 2, web-voice 127.
  - API integration 163/163 (organization-routing excluded, as in CI) and security 14/14.
  - Affected mocked Playwright specs (voice-consent, workforce-a11y, auth-recovery, workforce.visual): 96/96 against this worktree's build on port 4193.
  - Fullstack `a-workforce` 3/3 and `z-auth-recovery` 1/1 against the real API.
- Not run locally: the admin fullstack, legacy and performance jobs, and `test:validation` (cannot spawn pnpm on Windows). Hosted CI not run yet.

**Accepted risk:** the default-credential path still identifies an account by No. Reg alone, so whoever finishes the change-password screen first owns the account. A birth-date step on first login was prototyped. The product owner declined it and keeps No. Reg followed by a new password.

## Closed Voice chat keeps its full message height — 15 October 2026

**Problem:** in a closed (read-only) chat the info banner "Percakapan telah selesai" sat in the fixed area above the log. At 360 × 800 only ~156 px was left for messages, so the chat looked cut off.

**Change on `fix/closed-chat-full-height` (from `origin/staging`):** `ConversationPage` no longer renders the read-only `Alert` in the fixed head. A small `chat-system` note ("Percakapan telah selesai", or "Akses hanya baca" for non-closed read-only access) now ends the message log. The "Hanya baca" pill stays beside the heading. At 360 × 800 the log grows to ~294 px. The product owner picked this variant over whole-page scrolling for read-only rooms. ADR-0019 amendment.

**Tests:** new Playwright test in `e2e/voice-lifecycle.spec.ts`; browser total in `scripts/validation/validation.test.mjs` raised to 447. Local: lifecycle spec passed (two `calendar target` widths flaked under parallel load against the Vite dev server and passed on rerun), plus web-voice typecheck, eslint and Prettier on changed files. The partition count test could not spawn `pnpm` on Windows, so the +1 was confirmed with `playwright test --list` (440 → 441, fullstack excluded). Hosted CI not run yet.

## Missed tier levels keep acting — 15 October 2026

**Product owner decision:** when a tier window passes, the level that missed it stays responsible. It keeps its normal actions at its own level (a Section Head still assigns a Group Leader of its Section), except Naikkan. The miss still counts against it, and Tahap penanganan shows it as **Terlambat**. Whoever raises a Voice by hand still keeps the chat only. ADR-0059 amendment; PRD §43.2.

**Changes on `feat/missed-tier-keeps-actions`:**

- **`TierEscalationService`:** unanswered and handed-up escalations keep the previous holders in `tierHolderIds` and `tierLowerHolderIds`, as the answered case already did.
- **Manual escalate:** moves only the raisers to `tierParticipantIds`.
- **`actions.ts`:**
  - `ownTierLevel` and `actingTierLevel` let a missed holder assign within its own level.
  - Naikkan is refused once a level below has answered.
  - Ingatkan is also offered while the Voice is Terbuka.
- **Assignment:** validation and candidates use the acting level.
- **Tahap penanganan:** a `LATE` stage state.
- **web-voice:**
  - `TierStages` shows Terlambat.
  - `ActionPanel` shows Ingatkan beside Respons while Terbuka.

**Local browser testing:** another session's Vite servers held ports 4173/4174. The Voice-app specs ran against this worktree's build on port 4183 with a temporary uncommitted config.

## Account login tracking — 15 October 2026

**Objective:** let the CARE Admin see, per division (and department/section), which workforce accounts have logged in. Before this, the Audit `USER_LOGIN` filter matched nothing and accounts had no login date. ADR-0065 holds the rules.

**Branch:** `feat/login-tracking` (worktree `../CARE-login`) from `origin/staging` 52a7b6b. Uncommitted at the time of writing.

**Changes:**

- **API:**
  - `AuthService.login` and `startLogin` write `USER_LOGIN` audit events. `SUCCESS` records `{ method, firstLogin }`, the IP hash, user agent and session reference. `FAILED` is written after the rolled-back transaction with `{ method }` and the account id only when the account exists. Identifiers and passwords are never stored.
  - Migration `20261015090000_account_login_tracking` adds `UserAccount.firstLoginAt`/`lastLoginAt` (nullable, existing accounts stay `NULL`). A login sets them with raw SQL, so `version` and `updatedAt` do not change.
  - `GET /admin/accounts` gains `division`, `department`, `section` and `loggedIn=true|false`, and returns the login dates.
  - New `GET /admin/accounts/login-summary?division=&department=` returns total, logged-in and not-logged-in counts of active workforce accounts in the active snapshot, grouped one level down, plus `trackingSince` (the migration's `finished_at`).
  - OpenAPI and contracts were regenerated.
- **Admin › Accounts (variant B of three rendered options):**
  - New "Login terakhir" column ("Belum pernah" when empty).
  - Divisi, Departemen and Seksi filters, plus a Login filter (Sudah/Belum). Choosing a login state also sets Workforce and Aktif, matching the summary counts.
  - With a division chosen, a summary card shows Akun aktif, Sudah login and Belum login tiles (the last two filter the list) and one bar per department or section (a click drills down).
  - "Ekspor belum login" pages through the filtered list and downloads a CSV.
- **Tests:** `login-tracking.integration.test.ts` (audit sanitization, timestamps, filters, summary, non-admin denied) and `e2e/admin-login-tracking.spec.ts` (filters, request parameters, CSV). The browser test inventory in `validation.test.mjs` goes from 445 to 446.
- **Docs:** ADR-0065 and the implementationPhases entry.

**Release note:** counts start at deploy. Everyone shows "Belum pernah" until their first login after the release.

**Checks (Windows, portable Node 22.23.2, throwaway `pgvector/pgvector:pg16` container on port 54349):**

- Passed:
  - Prettier on changed files, ESLint, `git diff --check`, typecheck.
  - `openapi:check`.
  - Unit tests: API 164, ui 26, frontend-core 15, web-admin 2, web-voice 127.
  - `verify:ci integration`: 163 integration and 14 security tests.
  - `verify:ci organization`: 5 tests.
  - `verify:ci performance`: 2 tests on the 50k seed.
  - `test:migration:upgrade`: all seven scripts, run through a scratchpad `psql` shim into the container.
  - Admin browser specs (journeys, a11y, explorer, pages visual, login tracking): 64/64 on private ports 4373/4374 with a scratch config (not committed), because other sessions held 4173/4174.
- Failed locally on clean staging as well (Windows only), not caused by this change:
  - `validation.test.mjs` tests 6 (build seal) and 8 (Compose fixtures).
  - `verify:ci build` stopped at the manifest seal because of Windows path separators. Every build step before the seal passed.
- Not run locally: workforce browser, legacy WebKit, capture and fullstack jobs. The change does not touch web-voice; CI covers them.
- Gitleaks `v8.24.3` directory scan, including uncommitted files: no leaks found.

## Workforce a11y runs axe on the settled page — 15 October 2026

**Problem:** the staging run for PR #86 failed because axe measured the Komite Private inbox mid-fade (the Voice Member list fades in since PR #85) and reported 4.25:1 contrast.

**Change (PR #87, `fix/a11y-settled-animations`):** `e2e/workforce-a11y.spec.ts` waits for finite animations to finish before axe runs; endless spinners are not waited on. Test-only.

## Private Voice → Komite with directorate observers — 14 October 2026

**Product owner decision:** Private Voices are handled by the Komite (the existing Union Head account) alone. The Director and all Deputy/Division Heads of the reporter's directorate read the Voice and its chat. ADR-0064 and PRD §14.1 hold the full rules.

**Changes on `feat/private-komite-routing`** (worktree `../CARE-action` from `origin/staging` 349d775):

- **API:**
  - `PolicyService.privateObserverScope` sets the read scope. Director browse is limited to their own directorate's Private.
  - `private-observers.ts` lists the notification recipients.
  - The submit notice goes to the Komite and the observers.
  - Private gets respond and process windows. A miss calls `missedAtRouteOwner`, which notifies the observers and adds a chat note without escalating. A missed handling target also notifies the observers.
  - The `PRIVATE` category bucket appears in the Deputy/Division Head aggregate.
  - `GET /work-items?visibility=PRIVATE` works for Deputy/Division Heads.
  - No `ASSIGN` for Private. The Komite can `TAKE_OVER` from a deactivated Officer.
  - Deputy/Division Head Private reads are audited.
  - The route label is "Komite".
- **Admin:**
  - Deactivating a Union Officer ends its slot.
  - Imports no longer raise `UNION_OFFICER_MISSING`.
  - Overview counts only the Komite slot.
- **web-voice:**
  - Union labels become Komite.
  - The assignment queue, Penugasan filter, PIC Union filter and pending KPI are removed.
  - The reporter wizard says "Identitas kepada Komite".
  - Deputy/Division Heads get the Jenis filter.
  - The hero hides a role equal to the account name.

**Open after release:** CARE Admin deactivates Union Officer 1 and 2 in Admin › Accounts, and the trial Voices are deleted.

**Merged with PR #85 (Voice Member tabs):** a Deputy/Division Head switching Jenis to Private leaves the tabs. The Private list is read-only and shows no tab bar.

## Voice Member three lists — 14 October 2026

**Objective:** stop Voice Member from mixing two populations in one list. The product owner chose three tabs (**Butuh Tindakan Saya · Voice Untuk Unit · Voice Tim Saya**) in the segmented style (variant A), pressed/toggling summaries with tap feedback, 2×2 phone tiles with 12 px labels, and no marker on team cards.

**Branch:** `feat/voice-member-tabs` from `origin/staging` 349d775 (includes PR #83/#84). Uncommitted at the time of writing.

**Changes:**

- **API:**
  - `GET /work-items?scope=team` uses the reporter-basis dashboard context ∩ `detailScope`, General only.
  - Any other `scope` value returns `SCOPE_FILTER_INVALID`.
  - OpenAPI and contracts were regenerated.
- **web-voice:**
  - `WorkItemsPage`: the tabs (Group Leader gets two), per-tab header copy, totals from the preview (handling and reporter), and filters per tab. Tab switches keep the organization selection. Legacy links resolve through `resolveTab`.
  - `ActionSummaryCard`: an `active` pressed state, the short "< 24 jam" phone label, and one chip row.
  - Home links carry `tab`. **Pantau** now opens `tab=team&due=OVERDUE` (it used to open the handling list).
  - CSS: `.vm-tabs`, the press/hover/pressed motion (off under reduced motion), and the 2×2 phone tiles (also on Home).
- **Docs:** PRD §18.8.6 update of 14 October, ADR-0064, and the implementationPhases entry.

**Checks:**

- Typecheck passed (API, web-voice).
- Unit tests passed: API 160, web-voice 127.
- Integration suites that call `workItems` passed 70/70 (dashboard-people, responder-matrix, tiered-routing-foundation, union-inbox, voice-lifecycle) on a throwaway `pgvector/pgvector:pg16` container on port 54339.
- Browser runs used the Vite dev server with a scratch config (not committed):
  - `dashboard`, `workforce-handover`, `workforce-journeys` and `member-voice`: everything passed except the Web Push notice test. It fails identically on unmodified staging with the dev server.
  - `workforce-a11y`, `workforce-security`, `voice-lifecycle`, `assignment-scroll` and `foundation` passed 66/66.
  - Legacy WebKit passed 6/6.
- Screenshots were reviewed at 360 and 1440 px.

**Not run locally:** visual capture against a verified build, the full integration and performance suites, and full-stack. Hosted CI is authoritative.

**Next:** commit, open the PR to `staging`, and watch CI (performance in particular, since the team list adds a reporter-basis query path).

## Butuh Tindakan Saya and Status Voice layout — 13 October 2026

**Follow-up after PR #83:** a Deputy Division Head saw "4 Voice" with all four tiles at 0. Those tiles (lewat batas, < 24 jam, belum direspons, kritis) overlap and do not split the total. The four Voices were Direspon with more than a day left.

**Product owner decisions:**

- **Butuh Tindakan Saya (personal):**
  - Perlu Direspon / Perlu Diproses / Perlu Diselesaikan add up to the total.
  - A green **Selesai oleh saya** tile beside them.
  - Personal urgency chips only when non-zero.
  - Smaller tile labels, matching Status Voice.
- **Status Voice (unit):** a **Perlu perhatian** row right under the tiles (unit urgency, including Voices still held below). The red/blue/green status bar is removed from this card.

**Changes on `feat/action-card-breakdown`** (worktree `../CARE-action` from `origin/staging` 196353b):

- **API:**
  - `PolicyService.closedByScope`.
  - The preview summary gains `responded`, `inProgress`, `closedByMe` and `attention`.
  - `GET /work-items?action=closed`.
- **web-voice:**
  - `ActionSummaryCard` rewritten, with `AttentionRow` in `StatusCard` (handling view only).
  - The Voice Member **Tindakan** filter gains "Selesai oleh saya".
  - The status bar stays on the Voice Saya history page.

**Validation:** dashboard people, tiered routing and organization dashboard integration 54/55 (the calendar test fails on clean staging with this local DB too), plus the updated dashboard browser tests.

## Butuh Tindakan Saya is the viewer's own — 13 October 2026

**Reported on staging:** a Division Head got the escalation notification and saw Proses / Ingatkan when opening the Voice from it. The same Voice was missing from Butuh Tindakan Saya, and the Voice Member list showed it next to many Voices without actions.

**Cause:** Butuh Tindakan Saya counted every active Voice in the handling unit, not the ones waiting for the viewer. For a Division Head that is the whole division, so the raised Voice rarely won "Paling mendesak" (at the top of the chain its deadline is cleared and sorts last). Section Heads and Group Leaders never saw tiered Voices at all, because the unit scope matches `handlingSectionSnapshot`, which a tiered Voice only gets on assignment.

**Changes on `feat/action-needed-summary`** (worktree `../CARE-action`, from `origin/staging` 4d420bf):

- **`PolicyService.actionNeededScope`** defines "waiting for me" (PRD §18.8.6 update of 13 October; ADR-0060 follow-up).
- **`GET /dashboard/preview`:** the summary counts and the new `actionItems` use that scope for General. `items` (inbox) and `summary.status` keep the unit cohort.
- **`GET /work-items?action=me`:** lists the same Voices; anything other than `me` returns `ACTION_FILTER_INVALID`.
- **web-voice:**
  - The summary card picks "Paling mendesak" from `actionItems`.
  - The tiles and "Lihat selengkapnya" open `/work-items?action=me` without the dashboard filters.
  - Voice Member has the **Tindakan → Tindakan saya** pill (label A, chosen by the product owner).
  - The leadership hero no longer says read-only.

**Validation:** tiered routing integration (new case: Section Head, Manager and Division Head steps and the PIC after Proses), dashboard integration 37/37, the two dashboard browser tests, typecheck and lint. The calendar test in the tiered suite fails locally on clean staging too (reused DB).

## Director dashboard revisions — 13 October 2026

**Change (PR #82, `feat/director-dashboard-revisions`):** ADR-0063 amendment, PRD note.

- The Director's Private tab uses the operations board: Status Voice with trend, Sebaran Private Voice (severity, handling per Union PIC), Kecepatan, and Private terbaru with reporter aliases. Reporter origins stay General-only.
- The Department 14 placeholder is left out of the organization filter unless it is the viewer's own unit.
- An area filter narrows Performa Responder and Partisipasi Anggota to people with that Pers Area and counts only Voices in it.
- Back from the chat returns to the Voice detail, then to the Voice Member list, instead of looping between detail and chat.

**Tests:** `dashboard-people`, `organization-dashboard` and `union-inbox` integration cases; `dashboard.spec.ts` and a back-navigation journey in `workforce-journeys.spec.ts`.

## Director operations dashboard with read-only Private — 13 October 2026

**Decision (ADR-0063, PRD §18.8.7):** the Director uses the operations board without the basis switch, Butuh Tindakan Saya or Diri Saya, and sees Performa Responder, Partisipasi and Aktivitas Anggota across the whole organization. The Director reads every Private Voice read-only.

**Change (PR #81, `feat/director-dashboard`):**

- **Private read:** a General/Private tab on Home, a Jenis filter in Voice Member, consent-based identity like Union, no actions, and every Private read audited like CARE Admin.
- **Performa Responder:** the Director compares Division Heads first (role `DIVISION`, labelled by division); viewers below the Director never see Division Heads as rows. On phones the four role tabs wrap two by two.
- Division Heads respond like Managers, so their Read-only chip is gone.
- **Performance:** the per-person responder measure groups each figure in one pass instead of correlated subqueries per person. On the 50k-Voice profile: Director 116 s → 2.7 s, Division Head 2.5 s → 0.43 s.

**Tests:** `dashboard-people` and `union-inbox` integration, `policy.test.ts`, Director and Division Head tests in `dashboard.spec.ts`, the Director Private list in `workforce-journeys.spec.ts`. Browser inventory 441 → 443.

## Penanganan Khusus CI follow-up — 12 October 2026

The first CI run of the branch failed three jobs, none from the feature logic:

- **Migration guard.** `scripts/check-migrations.mjs` rejected every `DROP`, including the `DROP NOT NULL` the new migration needs. It now accepts `DROP NOT NULL` and still rejects dropping tables, columns, types or data.
- **Trivy.** CVE-2026-4775 (HIGH) in Alpine `tiff` 4.7.1-r0 inside the nginx runtime of both web images; fixed in 4.7.2-r0. Both Dockerfiles now pin `tiff=4.7.2-r0` with the other patched packages, the same approach as the OpenSSL and expat pins.
- **API (performance).** The first run hit `P2028`; the rerun measured a real p95 of 4,882 ms against 2,300 ms on staging. The benchmark's Manager actor takes the operations path, where the new special-handling test ran as a correlated `EXISTS` per Voice. It is now a single materialized `special_targets` lookup matched as a row-value `IN`. Locally on the 50,000-Voice fixture the benchmark measured 1,519–1,674 ms.
- **Trivy, second finding.** With `tiff` fixed, the Caddy image reported four HIGH findings: Go stdlib 1.25.13 and `golang.org/x/net` v0.58.0 (CVE-2026-78667, -78669, -97031). `deploy/caddy/Dockerfile` now builds on `golang:1.26.9-alpine` with `x/net` v0.60.0, which pulls `x/crypto` v0.57.0 and `x/text` v0.42.0. A local build of the image scans clean with Trivy 0.70 (HIGH/CRITICAL, 0 findings; the Go binary and the Debian base).

## Penanganan Khusus — 12 October 2026

**Objective:** let a PIC process a Voice that needs long discussion (for example a budget decision) without inventing a duration. Implemented on `feat/legacy-voice-import`, uncommitted and not released. The product owner chose the two-tab sheet (variant B) and the Simpan label.

**Decisions (PRD §15.5, ADR-0062):**

- **Penanganan Khusus is a target kind, not a fifth status.** The Voice stays Diproses with a small badge. Statuses remain Open, Direspon, Diproses, Selesai.
- Target sheet uses two tabs (variant B, chosen by the product owner): **Target hari** (free number input, always editable; Hari ini/1/3/7/14 only fill it) and **Penanganan Khusus** (reason 1–500 characters, no duration). The special tab button reads **Simpan**, not "Mulai diproses".
- No reminder, overdue notification, Terlambat badge, or remaining-time label. The reporter sees the badge and the reason; the reporter and Department Head are notified.
- **Close is refused** under special handling (`SPECIAL_HANDLING_REQUIRES_TARGET`); Close becomes Tetapkan target. The PIC may convert it to a day target once, one way. Time counts from the conversion.
- Reopen cycles and legacy no-target cycles stay closable as before.
- Dashboard: excluded from on-time and late, shown as a separate "Penanganan Khusus: N".
- No review date for now; it can be added later.

**Files changed:**

- Docs: `.agent/PRD.md` (§15.2, §15.5, §18.8.6, acceptance checklist, locked rules), `docs/adr/0062-special-handling-target.md`, this handoff, `.agent/implementationPhases.md`.
- Schema: `schema.prisma` and migration `20261012090000_special_handling_target` (kind enum, reason columns, nullable days/deadline, shape CHECK).
- API: `voices.service.ts` (schemas, `applyHandlingTarget` create/convert, close guard, list/detail serialization), `actions.ts`, `handling-target.ts`, `handling-target.service.ts` (null-safe worker), `dashboard.ts`, `dashboard-people.ts`, `voice.contracts.ts`; OpenAPI scripts, `openapi.json`, `packages/contracts/src/generated.ts`.
- Workforce UI: `ActionPanel.tsx` (`TargetPicker` tabs shared by the target dialog and the Respons sheet), `HandlingTargetCard.tsx`, new `SpecialHandlingBadge.tsx`, `VoiceHero`, `VoiceCard`, `InboxVoiceCard`, `HistoryVoiceCard`, `OpsDashboard`, `DashboardPeople`, `styles.css`.
- Tests: `actions.test.ts`, `handling-target.test.ts`, integration `voice-lifecycle` and `dashboard-people`, e2e `voice-lifecycle.spec.ts` plus mock API, browser inventory 437 → 438 in `validation.test.mjs`.

**Next recommended action:** review the diff, commit, and let hosted CI run the gates that were not run locally. Open question carried over: a review date for Voices that stay in Penanganan Khusus is deferred (ADR-0062).

**Checks run (Windows, scratchpad Node 22.23.2 / pnpm 11.8.0, throwaway pgvector container on 54339, since removed):**

- API and web-voice typecheck, ESLint on changed files, Prettier on changed files (with `--end-of-line auto`).
- Unit: API 164, web-voice 127, UI 26, frontend-core 15, Admin 2, all passing.
- Integration: `voice-lifecycle` and `dashboard-people` 34/34 against the migrated database, including the new Penanganan Khusus cases (process, close refusal, silent worker, one-time conversion, dashboard exclusion).
- Chromium e2e: `voice-lifecycle` and `dashboard` 43/43, including the new sheet test and axe on the dialog.
- Rendered the sheet and detail at 390 px and checked them against the mock.
- Gitleaks directory scan: no leaks.
- Not run locally: visual captures, legacy WebKit, full-stack, performance gate and the migration upgrade harness are left to hosted CI.

## Fixed-category deadlines — 8 October 2026

- **Product rule:** every General Voice has a deadline.
  - Fixed categories get the per-severity respond window at submit, and the process window once the Manager answers.
  - A miss while the Voice is still with the route owner notifies the Manager ("segera respons/proses") and the handling division's DDH/DH, once per deadline. It does not escalate.
  - A PIC's miss keeps the existing Manager-tier behaviour.
  - Old active Voices are backfilled.
- **Schema:**
  - Migration `20261008090000_fixed_category_deadlines`: `VoiceEventType.DEADLINE_MISSED` and `Voice.tierMissedDueAt`.
  - Notifications reuse `TARGET_OVERDUE`.
- **Worker:** `missedAtRouteOwner`, `backfillFixed`. The due query is now raw SQL so it can compare `tierMissedDueAt` with `tierDueAt`.
- **Timeliness:** `DEADLINE_MISSED` counts as late in `dashboard.ts` flags and the people measure. It is counted in held but not as "Naik otomatis".
- **Cards:** `targetDueAt` on list items; Diproses cards count down to the target.
- **Docs:** PRD §43.8, ADR-0059 follow-up.

## Security gates on 8 October 2026

The PR for the Kecepatan toggle passed every application job but failed three gates. None of them came from that PR.

- **New advisory: `sharp` < 0.35.5.** GHSA-wq5f-xc86-pv6w, a librsvg CVE, rated high. It failed both the Dependency security job and the Trivy filesystem and image scans. Fix: the API now pins `sharp` 0.35.5 directly. The image smoke test works.
- **OpenSSL exception expired (ADR-0057).** It expired on 7 October as designed. Trivy 0.75.0 no longer flags patched Debian 13 OpenSSL, so the policy, the `ignore-policy` setting, the validator branch, and the registry entry were removed. The registry is now `[]`. The patched package overlay stays in place.

## Personal figures on Kecepatan — 7 October 2026

- **Decisions (previewed with screenshots):**
  - Leaders with responders below switch Kecepatan between Department, Section, or Division and **Diri Saya**.
  - On phones the toggle is full width under the title.
  - The smallest responder (a Group Leader, or a Section Head without one) sees only "Kecepatan Respons & Penanganan Saya" with personal figures.
- **API:** `GET /dashboard/me` (DashboardPeople.mine). It shares a per-person `measure()` with `/dashboard/handlers` and adds completion over the person's own closures. Group Leaders may call it; Director and Union may not.
- **Leaf detection:** `peopleInsights` is false (Group Leader), or `/dashboard/handlers` returns no people.
- **Tests:**
  - A new integration test covers GL, Section Head, and denied viewers, and checks the SH figures against the Manager's row.
  - Two e2e tests cover the toggle and the leaf title.
  - Browser inventory is 440.

## Voice Member counts match Home — 6 October 2026

After PR #73 went live (rilis `624a9ce`, deployed via PR #74):

- **Reported bug:** the Voice Member status row differed from Status Voice on Home. Home showed 4/8/4/7; the row showed 10/4/2/4. The row read the legacy aggregate, which has a different scope.
  - Fix: the row now reads `/dashboard/preview` `summary.status`, the same cohort as Home.
- **Product owner chose option A:** for unit heads and leadership, the Voice Member list uses the same cohort (`GET /work-items?scope=unit` plus the organization params carried from Home). Voices held by the Section Heads and Group Leaders below are listed. Union is unchanged.
- **Staging deploy on 6 October:**
  - Blocked first by a flaky fullstack auth-recovery test.
  - A failed-only rerun leaves no `capture-*-<attempt>` artifacts, so the reports job fails; use "Re-run all jobs".
  - Then blocked by new advisories for `proxy-addr` and `source-map-js`, pinned in PR #74.
- **ADR numbering:** the legacy Voice migration ADR moved from 0060 to 0061 (PR #75).

## Butuh Tindakan Saya, Voice Member ordering, and dashboard layout — 6 October 2026

Product owner decisions after PR #71, each previewed with screenshots first:

- **Filter row:** the select pills lost their hidden-label field gap, so every chip sits on one line.
- **Spread cards:** level tabs and "Lihat satu level lebih luas" are removed from both. The organization filter sets scope and level.
- **Butuh Tindakan Saya (version B):** a summary under the profile.
  - Counts come from `/dashboard/preview` `summary`; each count opens Voice Member with a matching filter.
  - New list filter `due=OVERDUE|SOON` shares one predicate (`dueFilter`) with the summary.
- **Trend:** clickable buckets with counts. The peak is picked by default, and on handling the bucket links to Voice Member for that period. The total was removed.
- **Voice Member:**
  - **Header:** title and one line only.
  - **Summaries:** the summary card plus a compact status row.
  - **Filters and ordering:** a Tenggat filter and Urutkan (`sort=action|newest|severity`; default `action` for General responders, `severity` for Union).
  - **Cards:** show Sisa/Terlambat.
- **"Direspons" → "Direspon"** everywhere active (apps, tests, PRD, PRODUCT.md, DESIGN.md). Historical ADRs and handoff entries are unchanged.

**Validation:**

- **API:** typecheck, unit tests 160/160, security 14/14. Integration passes except the known local `admin-safety` timeout. A new test covers the summary, the `due` filters, and the action and newest orders.
- **Browser:** Chromium/PWA/push 239/242.
  - The two failures that remained after reruns (dashboard date filter, auth recovery) pass 6/6 alone; they flake only under parallel local load.
  - The push-support message failure is the known local-build issue.
- **Visual:** 184/184. Browser inventory is 438.

## Operations dashboard refinements — 5 October 2026

After PR #70 reached staging, the product owner confirmed it works and decided:

- **Performa Responder in non-shop departments.** No Group Leaders; Section Heads only. `DashboardPeople.handlers` drops Group Leaders whose organization unit has no active `ShopLocation`. The role tabs come from the data, so the Group Leader tab disappears.
- **Profile card.** Cobalt (`--gradient-brand-hero`) with white text, chosen as version A over a full-bleed band (version B).
- **"Lihat semua" sheet.** One bordered tile per person, matching mockup image 6. The tiles already existed, but the portal sheet lacked the `--ops-*` tokens, so borders and avatars vanished. `.ops-sheet` now defines them. This also fixes the Aktivitas Anggota sheet.

**Validation:**

- API typecheck. Integration `dashboard-people` and `organization-dashboard`: 33/33, including a new non-shop case.
- Chromium e2e: dashboard, a11y, journeys, and member: 98/100.
  - New test: the sheet has bordered rows with token colours.
  - Axe found that the scrolling sheet list was not keyboard-focusable. Fixed with `tabIndex=0` and a label.
  - The remaining failure is the notifications push-support message, which depends on the local build's push key and does not involve this change.
- Visual: dashboard and workforce, 91/91.

## Unit-head operations dashboard and labelled navigation — 4 October 2026

**Objective:** give unit heads an operations dashboard with handling performance and member participation, label the mobile dock, and add a Voice Saya summary. The product owner chose the design through several rendered prototypes: a separate section, sticky toggles, two HTML mockups, Voice Saya B vs C, three font candidates, and four icon sets. PRD §18.8.6, ADR-0060, and the roadmap record the decisions. `apps/web-voice/PRODUCT.md` holds the confirmed product context, including that performance figures may inform evaluation. Phase 13 remains `in_progress`.

**Delivered on `feat/ops-dashboard`:**

- **API:**
  - `DashboardView` gains `statusToday`, `previousPerformance`, `onTime`, `reporterOrigins`, `teamOverdue`, and `otherBasisTotal`.
  - New `GET /dashboard/handlers` and `GET /dashboard/participation` (in `dashboard-people.ts`), for Section Head, Manager, and Division leadership only.
  - The General preview is ordered by `tierDueAt` and adds `tierDueAt`, `reporterName`, and `reporterDepartment`.
  - Automatic escalations record `previousHolders`, mapped to the substitute when the holder is away.
  - OpenAPI and contracts are regenerated.
- **Workforce:**
  - `OpsDashboard` for GL/SH/Manager/Division; Director and Union are unchanged.
  - People cards with role tabs, the Top and Top Contributor labels, and search sheets.
  - Butuh Tindakan tickets with remaining time; the Voice saya line; the Voice Saya summary card.
  - Labelled dock (Home · [Voice Member] · Buat Voice · Voice Saya · Pengaturan). The "Lainnya" sheet and its unread note are removed, and the sidebar "Akun Saya" duplicate is gone.
  - Self-hosted Plus Jakarta Sans.
  - Contrast fixes found by axe.

**Validation (Windows, scratchpad Node 22.23.2 / pnpm 11.8.0, Docker PostgreSQL):**

- Lint passed. Unit tests passed (API 160, web 127, UI 26, frontend-core 15, Admin 2).
- Integration: new `dashboard-people` suite and the extended escalation test pass; full run 142/143. The failure is `admin-safety`, a known local Prisma transaction-start timeout.
- Security 14/14. Browser (chromium/pwa/push) all passing. Visual 184/184; Admin scenarios needed a rerun at lower parallelism. Fullstack 6/6.
- Legacy WebKit 5/6: the forced-password gate test also fails on unmodified `staging` on this machine.
- Inventory 436; the validation partition test passes with the Windows shim. Gitleaks found no leaks.
- Not run locally: organization 10k import profile, performance gate, migration upgrade harness. Hosted CI is authoritative.

**Design review:**

- The Impeccable finish reviewer ran two rounds.
- Applied:
  - wrapping names at 390 px;
  - a fade on the scrollable chip row;
  - no nested card surfaces;
  - per-column stacking on desktop (with an explicit phone order);
  - the empty tickets state inside a card;
  - neutral "+N hari ini" except Selesai;
  - themed focus rings;
  - aligned ticket buttons;
  - removal of the duplicate sidebar Pengaturan.
- Declined with the product owner's wording recorded: Tim Saya categories stay bars.
- `apps/web-voice/DESIGN.md` and `.impeccable/design.json` record the operations world. Review captures stay local (gitignored).

**Environment incident:**

- Cause: removing a junction-linked comparison worktree with `rmdir /s` followed junctions and emptied part of the main checkout's `node_modules/.pnpm`.
- Recovery: no source files were affected (tracked tree clean). The broken folders were moved aside, junctions were removed as links only, and `pnpm install --frozen-lockfile` restored the main checkout.
- Root cause of the earlier pnpm "Worker exited with code 1" crashes: the corepack pnpm 11.8.0 download was missing `dist/worker.js`. Re-downloading fixed installs.
- Rule going forward: never `rmdir /s` a tree containing junctions.

**First hosted run (PR #70):** two checks failed.

- **Typecheck:** a union-typed preview item in `dashboard-people.integration.test.ts`. Fixed.
- **Organization dashboard performance gate:** p95 3.7 s against a 3 s limit. The new figures ran as six extra sequential queries.
- **Second run:** p95 3.46 s; staging's own run measures 2.91 s on the hosted runner. A 10-way concurrent local check had understated the gap. The sequential per-request cost ratio matches the hosted ratio, so measure with that.
- **Final structure** (see ADR-0060 Consequences):
  - One Voice scan carries both bases.
  - Summary, today, timeliness, and grouping sets run over the shared cohort; organization-wide scopes group from Voice.
  - The trend rolls up from days.
  - Custom category names are looked up lazily.
- **Local sequential medians** (gate actor mix, 50k fixture): staging 172–181 ms, this branch 156–161 ms.

**Next action:** confirm the hosted performance gate on the PR.

## Impeccable UI audit fixes — 4 October 2026

**Change (PR #69, `fix/impeccable-audit`):**

- Severity chart bars use a contrast-safe ramp (Sedang was 1.73:1); chart labels wrap between words.
- Admin styles use the shared tokens instead of a parallel hex palette. Admin overview shows Indonesian labels and import status words and drops the active-account segment bar (`AdminSegmentBar` removed).
- The sidebar and progress bar no longer animate layout properties. Reduced motion keeps colour and opacity feedback while movement snaps.

## Several leaders share a tier level — 3 October 2026

After the September organization import on staging, the product owner decided:

- A Section with two Section Heads, or a Line with two Group Leaders: all of them receive the Voice. Whoever presses Proses becomes the PIC, and the Voice counts for them.
- A Line without a Group Leader goes straight to the Section Head (unchanged).

**Changes on `feat/tier-multiple-holders`:**

- **Chain:** `resolveTierChain` puts every active leader of the Line or Section in `tierHolderIds`. Before, a level with more than one leader was skipped. The rest of the flow already handled several holders, as on the division level: Proses sets `currentHandlerId`, only the PIC closes, and the other holders keep the chat.
- **Admin import panel:** the duplicate-leader and missing-Group-Leader warnings are gone; the panel shows only the counts. The API summary still returns those lists.
- **Docs:** PRD §43.2 and ADR-0059 amended.

**Validation:** tiered routing integration 14/14, including a new two-Group-Leader case; API unit 160/160; API and web-admin typecheck pass.

## Monthly organization file format — 3 October 2026

The product owner's monthly HR file is:

- **Sheet:** `CARE_ORG DATA_[Bulan]` (for example `CARE_ORG DATA_SEP`).
- **Columns:** `Noreg, Nama, Posisi (Struktural), Pers Area, Directorat, Division, Department, Section, Line, Tgl Lahir`.
- **Values:** `Pers Area` is Head Office, Karawang 1–3, or Sunter 1–2. `Tgl Lahir` is `dd/mm/yyyy`.

**Changes on `feat/voice-tiered-routing-stage2`, to release with stages 2 and 3:**

- **Import parser:** `ImportsService` resolves columns by name (case and spacing ignored), with aliases `Pers Area`/`Area` and `Tgl Lahir`/`Birth Date`.
  - Unknown or duplicate columns are rejected, the seven core columns are required, and Area and Line must appear together.
  - It accepts the `CARE_ORG DATA_*` sheet or the older `MFG + QD` (exactly one).
  - It parses `dd/mm/yyyy` (`organizationBirthDate`) and Excel date cells in the Tgl Lahir column, wherever it sits.
  - It maps Head Office to no plant area.
  - Older layouts keep working.
- **Admin:** the import card states the new format.
- **PRD:** §9.1 updated.

**Validation:**

- **Unit:** API 160/160, including the monthly CSV, reordered headers, the `CARE_ORG DATA_SEP` XLSX with a date cell, and the sheet-name rejection.
- **Integration:** organization, birth-date, and tiered import suites pass 19/19.
- **Browser:** the Admin specs pass 63/63.

**After the release:** import the September file on staging and review the Area & Line readiness panel before enabling tiered routing for real users.

## Tiered routing stage 3b — Critical notices and fixed-category escalation — 3 October 2026

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released. **Stages 2 and 3 are complete.**

**Delivered:**

- **`CRITICAL_VOICE` notices** (migration `20261003190000_critical_voice_notice`):
  - **Tiered:** the whole chain except the holder, at submit or when raised to Kritis.
  - **Fixed categories:** only the reporter's Department Head, read-only.
- **Missed assignment:** Tugaskan on any General Voice starts a window. A missed classic assignment moves the Voice onto the Manager tier (Manager holds, PIC below with Ingatkan). A further miss brings in DDH/DH.

**Validation:**

- **Unit:** API 158/158.
- **Integration and security:** 154/156; the two failures are the known admin-safety and push-subscription flakes. No schema drift.
- **Browser:** unchanged (no frontend change in stage 3).

**Before release, the product owner should decide:**

1. When to merge to `staging` (stages 2 and 3 together).
2. Whether to enable tiered routing only after a real organization file with Area/Line is imported.
3. Admin deadline values per severity.

**Release notes:** PRD §43.5–§43.6 and ADR-0059 describe all behaviour.

## Tiered routing stage 3a — escalation worker — 3 October 2026

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered:**

- **Windows:** `Voice.tierDueAt`, `tierDueKind` and `tierHolderResponded` (migration `20261003180000_tier_windows`) come from the Admin deadline table and working calendar (`src/escalation/tier-window.ts`). They are set on submit (respond), respond (process), Naikkan, handover and Tugaskan (respond + process), restarted on a severity change, and cleared on Proses.
- **Worker:** `TierEscalationService` runs every 60 s when the outbox is enabled, under the Voice row lock.
  - **Unanswered:** the next level takes over, the Voice stays Terbuka, and the former holders become observers.
  - **Received answered and not processed:** the next level takes over, the Voice stays Direspons with the chat note "Diteruskan ke …", and the former holders stay in the chat.
  - **Answered or assigned but not processed:** the next level joins with Ingatkan (chat note "… bergabung ke percakapan").
  - **Top of the chain:** the clock stops.
  - **Notifications:** the new holders, the former holders and the reporter (generic) are notified.

**Validation:**

- **Unit:** API 158/158.
- **Integration and security:** 151/153; the two failures are the known admin-safety and push-subscription flakes. The tiered suite passes 12/12, including racing workers.
- **Other:** no schema drift.

**Next:** stage 3b (Critical notices; fixed-category missed assignment SH → Manager → DDH/DH).

## Tiered routing stage 2, increment 7 — 3 October 2026

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released. **Stage 2 is complete.**

**Delivered (PRD §43.5, ADR-0059):**

- **Ubah severity:** `POST /voices/:id/severity` (reason required, allowed until Proses, `SEVERITY_CHANGED` event).
- **AI hint:** `AIClassification.privateSuggested` (prompt care-classification-v1.8), with a review-step hint **Keluhan tentang atasan?** → **Ubah ke Private Voice**.
- **Migration:** `20261003170000_severity_change_private_hint`.

**Files:**

- **API:** `src/ai/{prompt,ai.service}.ts`, `src/voices/{actions,voices.service,voices.controller}.ts`, schema and migration, `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `components/ActionPanel.tsx`, `features/create/CreateVoicePage.tsx`, `lib/formatters.ts`, `workforce-api.ts`.
- **Tests:**
  - `test/unit/{actions,domain,integration-contracts}.test.ts`;
  - `test/integration/{voice-lifecycle,tiered-routing-foundation}.integration.test.ts`;
  - `e2e/{voice-lifecycle,workforce-journeys}.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 428 → 430.

**Validation:**

- **Unit:** API 158/158; web-voice 127/127.
- **Integration and security:** 151/152 on a fresh DB; the one failure is the known admin-safety flake. No schema drift.
- **Browser:** a single-worker full mocked run passed 424/424.
- **Visual check:** the severity dialog and the Private hint were inspected at 390 px.

**Prompt note:** the classification prompt version changed. Drafts classified with v1.7 show a stale-AI notice and are re-analysed on the next preview (existing behaviour).

**Next:** stage 3. It covers:

- a working-calendar escalation worker:
  - unanswered Voices go up and stay Terbuka;
  - manually raised or assigned Voices that time out go up and stay Direspons with a chat note;
  - answered-but-unprocessed Voices bring the upper tier in with Ingatkan;
- per-holder windows that restart on handover, assignment, and severity change;
- Critical notifications to all upper levels;
- read-only Critical notices to the reporter's Manager for fixed categories.

## Tiered routing stage 2, increment 6 — 2 October 2026

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered (PRD §43.5, ADR-0059):**

- **Sedang tidak masuk:** `AwayPeriod` (migration `20261003160000_away_periods`), `GET/POST /me/away`, `POST /me/away/end`.
- **Virtual delegation:** through `Principal.actingFor`, the substitute acts for the away leader (actions, work items, close as PIC) and receives their notifications.
- **Routing:** a level is skipped when both the leader and the substitute are away.
- **Web:** Account → `/account/away`.

**Files:**

- **API:** `src/away/{away,away.service,away.controller,away.module}.ts` (new); `src/app.module.ts`; `src/auth/policy.service.ts`; `src/voices/{actions,voices.service,handling-target.service,tier-chain}.ts`; schema and migration; `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `features/account/{AwayPage (new),AccountPage}.tsx`, `App.tsx`, `workforce-api.ts`, `styles.css`.
- **Tests:**
  - `test/unit/actions.test.ts`;
  - `test/integration/tiered-routing-foundation.integration.test.ts`;
  - `e2e/workforce-journeys.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 427 → 428.

**Validation:**

- **Unit:** API 157/157; web-voice 127/127.
- **Integration and security:** 150/151; the one failure is the known admin-safety flake. No schema drift.
- **Browser:** a single-worker full mocked run passed 421/422. The Union Head assignment test hit a 5 s navigation timeout under load and passed alone.
- **Visual check:** the away page form and the active state were inspected at 390 px.
- **Host note:** the Postgres container had stopped after the app restart; start it with `docker compose up -d postgres`.

**Next:** increment 7 (severity change with a mandatory reason until Proses, recomputing the deadline; AI suggests Private Voice for complaints about superiors), then stage 3.

## Manual Naikkan counts as a response — 2 October 2026

**Product-owner decision:** a manual Naikkan is a response, like Handover.

- **Status and chat:** the Voice becomes Direspons and the chat opens with "Diteruskan ke [Level]".
- **New holder:** the upper level holds the Voice, with Naikkan lagi / Tugaskan PIC / Proses sendiri.
- **The one who raised it:** stays in the chat (`tierParticipantIds`, migration `20261003150000_tier_chat_participants`) with messages only.
- **Reporter:** notified with the destination level; the reason stays internal.

**Stage 3 rules recorded in PRD §43.5:**

- **Manual escalation, then a missed deadline:** the Voice goes up again automatically with a chat note and stays Direspons.
- **Automatic escalation of a Voice nobody answered:** it stays Terbuka and the former holder becomes read-only.
- **Answered but unprocessed:** the upper tier joins beside the responder with Ingatkan / Tugaskan / Proses.

**Validation:**

- **Unit:** API 156/156.
- **Integration and security:** 148/150; the two failures are the known admin-safety and push-subscription flakes. The tiered suite passes 10/10.
- **Browser:** the lifecycle and handover specs pass 20/20 (frontend unchanged).
- **Other:** no schema drift; Gitleaks clean.

## Tiered routing stage 2, increment 5c — 2 October 2026

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered (PRD §43.5, ADR-0059):**

- **Team read access:** Section Heads read their Section's General Voices and Group Leaders their Line's (read-only browse). A GL's Tim Saya dashboard is limited to their Line.
- **Stages:** `tierStages` on detail renders as **Tahap penanganan**.
- **Chat:** collapses to five avatars plus "+N" and **Detail** when more than three people take part.

**Files:**

- **API:** `src/auth/policy.service.ts`, `src/voices/{dashboard,voices.service}.ts`, `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `components/TierStages.tsx` (new), `features/voice/{VoiceDetailPage,ConversationPage}.tsx`, `styles.css`.
- **Tests:**
  - `test/unit/policy.test.ts`;
  - `test/integration/tiered-routing-foundation.integration.test.ts`;
  - `e2e/voice-lifecycle.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 426 → 427.

**Validation:**

- **Unit:** API 155/155.
- **Integration and security:** 149/150; the one failure is the known admin-safety flake.
- **Browser:** a single-worker full mocked run (two workers crashed from memory pressure on this host) passed 420/421. Auth recovery at 360 is a known flake and passed alone.
- **Visual check:** stages and the collapsed chat were inspected at 390 px.

**Next:** increment 6 (away delegation "Sedang tidak masuk"), then 7 (severity change with reason, AI Private guidance), then stage 3.

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered (PRD §43.5, ADR-0059):**

- **Naikkan:** `POST /voices/:id/escalate` (reason required).
- **Ingatkan:** `POST /voices/:id/remind` (once per WIB day per target).
- **Tugaskan for tier holders:** via `tierAssignees`.
- **Read access:** observer read-only for former holders.
- **Migration:** `20261003140000_tiered_actions`.
- **Web:** a Naikkan choice in the Respons sheet, and Naikkan/Ingatkan buttons after Direspons.

**Files:**

- **API:** `src/voices/{tier-chain,actions,voices.service,voices.controller}.ts`; `src/auth/policy.service.ts`; schema and migration; `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `components/ActionPanel.tsx`, `lib/formatters.ts`, `workforce-api.ts`.
- **Tests:**
  - `test/unit/{actions,policy}.test.ts`;
  - `test/integration/tiered-routing-foundation.integration.test.ts`;
  - `e2e/voice-lifecycle.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 424 → 426.

**Validation:**

- **Unit:** API 154/154; web-voice 127/127.
- **Integration and security:** 147/149; the two failures are the known admin-safety and push-subscription flakes.
- **Found and fixed during validation:** a CARE Admin detail regression (an OR-wrapped match-all scope).
- **Browser:** the full mocked run passed 420/420.

**Next:** 5c (Tim Saya read-only visibility for upper levels with a GL limited to their Line, stage timeline, chat avatars + Detail).

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered (PRD §43.5, ADR-0059):**

- **Tiered categories:** `GeneralVoiceCategory.tiered` is true for `WORK_DIFFICULTY` and `WELFARE`. These Voices start at the nearest leader above the reporter (`resolveTierChain`).
- **New Voice fields:** `tierLevel`, `tierPath`, `tierHolderIds`, and `outsideReporter` (migration `20261003130000_tiered_routing_core`).
- **Behavior:**
  - Holders act and are notified.
  - The route Manager is read-only and kept out of their work items until they hold the Voice.
  - Handover is allowed only at the Manager tier.
  - Outsider shop Voices start at the shop Manager with the **Pelapor dari luar department** badge.
  - Chat lists holders with their roles.

**Files:**

- **API:** `src/voices/tier-chain.ts` (new); `src/voices/{actions,voices.service}.ts`; `src/auth/policy.service.ts`; schema and migration; `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `components/VoiceHero.tsx`, `features/voice/ConversationPage.tsx`, `styles.css`.
- **Tests:**
  - `test/unit/{actions,policy,tier-chain}.test.ts`;
  - `test/integration/{tiered-routing-foundation,shop-location-routing}.integration.test.ts`;
  - `e2e/voice-lifecycle.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 423 → 424.

**Validation:**

- **Unit:** API 152/152.
- **Integration and security:** 144/146; the two failures are the known admin-safety and push-subscription flakes.
- **Performance:** the organization dashboard p95 was 3.4–3.6 s against the 3 s budget. The previous commit measured 3.42/3.48 s on the same host and database, so this is host load, not a regression. The inbox performance test passes.
- **Browser:** the full mocked run passed 417/418. Auth recovery at 390 is a known load flake and passed alone.

**Next:** 5b (Naikkan ke atasan with a reason, Tugaskan by upper levels including skipped people, Ingatkan once per working day per person).

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered (PRD §43.5, ADR-0059):**

- **Detection:** TM reporters are identified by the noReg prefix `TM`. They see the **Lengkapi posisi kamu** card (variant B) on the create form.
- **Choices:** Section and Line selects list the department's permanent placements, plus "Tidak di Line". They are prefilled from the last Voice.
- **Gating and API:**
  - The position is required for "Simpan & Analisis" and for submit.
  - New endpoint `GET /drafts/position-options`.
  - Drafts gain `positionSection`/`positionLine` (migration `20261003120000_draft_tm_position`).
- **Snapshot:** the Voice stores the chosen Section, Line, and Area in place of the organization file's values.

**Files:**

- **API:** `src/voices/tm-position.ts` (new); `src/voices/{voices.service,voices.controller}.ts`; `prisma/schema.prisma` and the migration; `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `features/create/{TmPositionCard (new),CreateVoicePage,useDraftWizard}.tsx/ts`, `workforce-api.ts`, `styles.css`.
- **Tests:**
  - `test/unit/tm-position.test.ts` (new);
  - `test/integration/tiered-routing-foundation.integration.test.ts`;
  - `e2e/workforce-journeys.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 422 → 423.

**Validation:**

- **Unit:** API 150/150; web-voice 127/127.
- **Integration and security:** 142/144. The failures are the known admin-safety flake and the organization 7,018-row timing budget, which ran while the browser suite loaded the CPU; it passed 5/5 alone.
- **Browser:** the full mocked run passed 416/417. Auth recovery at 768 is a known load flake and passed alone.
- **Visual check:** the TM card was inspected at 360 px.

**Next:** increment 5, the tiered routing core (chain resolution GL → SH → Manager → DDH/DH, outsider badge, multi-participant chat, read-only Tim Saya visibility, tier timeline, Naikkan/Tugaskan/Ingatkan).

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released.

**Delivered (PRD §15.4, §43.5, ADR-0059):**

- **Target-day reminder:** sent at 08:00 WIB to the PIC (`TARGET_REMINDER`, `reminderSentAt`); skipped for "Hari ini".
- **Overdue fan-out:** goes to the PIC, the Manager, and the reporter. Upper GL/SH levels join with chain routing in increment 5 through `HandlingTargetService.levelsAbove`.
- **When the target passes:** a SYSTEM chat note "Target penyelesaian terlewati" and a `TARGET_OVERDUE` timeline event are written.
- **Badge:** `targetOverdue` on list items, and the **Terlambat** badge on the cards and the detail hero.

**Files:**

- **API:** `prisma/schema.prisma` and migration `20261003110000_handling_target_reminder`; `src/voices/{handling-target.service,handling-target,voices.service}.ts`; `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `components/{OverdueBadge (new),InboxVoiceCard,VoiceCard,HistoryVoiceCard,VoiceHero}.tsx` and `styles.css`.
- **Tests:**
  - `test/unit/handling-target.test.ts`;
  - `test/integration/voice-lifecycle.integration.test.ts`;
  - `e2e/voice-lifecycle.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 421 → 422.

**Validation:**

- **Unit:** API 148/148; web-voice 127/127.
- **Integration and security:** all pass except the known admin-safety and push-subscription flakes.
- **Performance:** passed 2/2 after `pnpm seed:performance` (dashboard p95 2840 ms). Seed first, or the suite fails on fixture size.
- **Browser:** the full mocked run passed 416/416. Card and detail badges were inspected at 390 px.

**Next:** increment 4, the TM position card (variant B, Section + Line, prefilled from the last choice).

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Not pushed and not released (stage 2 and 3 ship together after product-owner approval).

**Delivered (PRD §43.5, ADR-0059):**

- **One Respons button** for an open Voice. The sheet offers Balas pesan / Tugaskan PIC / Handover / Proses sendiri.
- **Proses sendiri** is `respond` with `days`, written atomically.
- **Handover as a response:**
  - allowed from Terbuka or Direspons while no PIC is assigned;
  - sets Direspons and posts the SYSTEM chat note "Diteruskan ke [Department]";
  - notifies the reporter;
  - leaves the source Manager with read-only access through `detailScope`.
- **Admin handover** stays Terbuka-only.
- **Schema:** `MessageKind` (migration `20261003100000_system_message_kind`).

**Files:**

- **API:** `prisma/schema.prisma` and the migration; `src/voices/{actions,voices.service}.ts`; `src/auth/policy.service.ts`; `scripts/enrich-openapi.ts` plus regenerated OpenAPI and contracts.
- **Web:** `components/ActionPanel.tsx` (RespondSheet, CandidatePicker, TargetPresets); `features/voice/{ConversationPage,HandoverPage}.tsx`; `workforce-api.ts`; `styles.css`.
- **Tests:**
  - `test/unit/actions.test.ts`;
  - `test/integration/{voice-handover,voice-lifecycle}.integration.test.ts`;
  - `e2e/{voice-lifecycle,assignment-scroll,workforce-handover,workforce-journeys,voice-lifecycle.visual,a-workforce-fullstack}.spec.ts` and `e2e/helpers/mock-api.ts`;
  - inventory 420 → 421.

**Validation:**

- **Unit:** API 147/147 and web-voice 127/127.
- **Integration and security:** 139/141. The two failures are the known admin-safety and push-subscription flakes.
- **Browser:** the full mocked run (Chromium + visual + PWA + push + legacy) passed 415/415. Respons sheet screens and the chat system note were inspected at 390 px.

**Next:** increment 3 (target-day 08:00 reminder, overdue fan-out to PIC, upper levels and reporter, chat system note, overdue badge).

**Branch:** `feat/voice-tiered-routing-stage2`, committed locally. Do not merge or release: the product owner wants stage 2 and 3 released together after further discussion.

**Delivered (PRD §43.5, ADR-0059):**

- **Detail redesign:** Header → Detail Voice card → Percakapan with an unread badge → Penanganan → Timeline.
- **Unread counts:** `ConversationReadState`, `unreadMessages` on detail, and `POST /voices/:id/conversation/read`.
- **PIC-only close:** older Voices that never recorded a PIC stay closable by the route owner.
- **Ambil alih** (`POST /voices/:id/take-over`) when the PIC account is inactive.

**Files:**

- **API:**
  - `prisma/schema.prisma` and migration `20261003090000_conversation_read_state`;
  - `src/voices/{actions,voices.service,voices.controller}.ts`;
  - `scripts/enrich-openapi.ts`, plus regenerated OpenAPI and contracts.
- **Web:** `components/{VoiceHero,ActionPanel}.tsx`, `features/voice/{VoiceDetailPage,ConversationPage}.tsx`, `workforce-api.ts`, `styles.css`.
- **Tests:**
  - `test/unit/actions.test.ts`;
  - `test/integration/{voice-lifecycle,responder-matrix}.integration.test.ts`;
  - `e2e/voice-lifecycle.spec.ts`, `e2e/voice-consent.visual.spec.ts`, `e2e/helpers/mock-api.ts`;
  - inventory 419 → 420.

**Validation (Windows host, Docker PostgreSQL):**

- **Static and unit:** typecheck passed; API unit 146/146; web-voice unit 127/127.
- **Integration and security:** 137/140. The failures:
  - the known `admin-safety` transaction timeout;
  - the `push-subscription` race;
  - `tiered-routing-foundation`, which passes on a fresh DB but not when re-run on the same DB (a stage-1 test that does not reset its settings; CI always uses a fresh DB).
- **Browser:** Chromium + visual + PWA + push + legacy passed 413/414. The single `auth reset-union 360` visual failure passed in isolation.
- **Build caveat:** build `web-voice` without `dbenv.sh` sourced. Its `NODE_ENV` changes the PWA build and breaks the push-notice e2e. Also rebuild before e2e, because `vite preview` serves `dist`.
- **Validation scripts:** the inventory contract passes. Two validation contracts (`real build verification` and `Compose fixtures` / `missing job quality`) fail only on this Windows host because they parse CI/Compose files, which this change does not touch.

**Next:** increment 2, the unified **Respons** sheet (Balas pesan / Tugaskan PIC / Handover / Proses sendiri; handover counts as a response; Proses from Open is an atomic respond and proceed).

Latest staging run `36852300089` at `f3901573` passed all 20 validation jobs,
including container cleanup, security and the release candidate gate, but failed
deployment before building the candidate. `remote-entrypoint.sh` executes from
`incoming`; promotion moves that directory into `releases`, leaving `SCRIPT_DIR`
pointing at a missing `build-cache.sh`. The deployment harness previously executed
from the repository checkout and therefore missed this production path.

Pulled `origin/staging` at `f3901573` and created
`fix/staging-release-helper-path`. Rebind the helper directory to the candidate's
retained release immediately after promotion or same-SHA retry removal. Keep
current-generation helpers for rebuilding older rollback source. The harness now
executes the actual copied incoming script for fresh deploys, repeat deploys and
automatic rollback; it reproduced the missing-helper failure before the repair.
The repaired native and Linux/real-flock harnesses pass, as do Actionlint,
ShellCheck and directory Gitleaks. Full local validation passed static, build,
integration/security, organization, performance (p95 481 ms), migrations,
fullstack (6), Chromium/PWA/push (222) and legacy WebKit (6). Capture passed
180/181; the unchanged shop-not-in-area test twice checked its request array
before the asynchronous mock handler received the request. Make that assertion
poll for the same exact payload without changing application behavior or test
thresholds. Final capture validation passes all 181 scenarios with two workers. Generated
native references were restored because no UI changed. Hosted delivery remains
pending; no VM deployment or Actions rerun was triggered by this inspection.

Read-only VM verification after the failed run confirms all five app services
healthy at `a35ad0c9`. Automatic rollback succeeded and its cleanup reports
7.157 GB dedicated cache plus 63.69 GB attributable legacy cache removed. The
filesystem now reports 19 GB used (19%), 79 GB available; residual default build
cache is approximately 13.5 GB. Persisted media and database were not targeted.
The earlier staging run `36842629034` failed the unchanged dashboard performance
check at 3006 ms against 3000 ms; that check passes in the latest run.

## Per-deploy CARE build-cache cleanup — 1 October 2026

**Objective:** reduce deployment disk growth while preserving other applications
and all persistent data. Pulled `origin/staging` at a35ad0c9 and created
`fix/care-deployment-build-cache-cleanup`. Read-only VM diagnosis found 77.2 GB
BuildKit cache, including 57.7 GB across CARE dependency-install records, versus
approximately 102 MB database, 8.7 MB media and 149 MB logs. The default builder
allows about 72.6 GiB cache; image cleanup alone cannot address this accumulation.

**Implementation:** dedicated digest-pinned docker-container builders per environment,
Compose default-load exports, 5 GB failure-cache GC budget, ownership marker and
fail-closed adoption/driver checks. Successful deploys and successful rollback
clear unused dedicated cache. Legacy default-builder migration selects explicit
CARE package execution records and their descendants, then only private/reclaimable
IDs; unknown ancestors, shared records and active builds remain protected. No
global prune, volume removal, application-source/schema change or VM deployment.
Current-generation rollback uses the same builder even for retained older source.

**Validation:** pinned/frozen install and `verify:local --plan` completed. Full
`verify:local` passed all ten jobs, including performance p95 512 ms, Chromium/PWA/
push 222, legacy 6 and capture 181. Native references were restored because no UI
changed. Statefully mocked tests cover ownership,
environment separation, legacy descendants, foreign/shared/active protection,
repeat preparation and visible cleanup failure after healthy activation. An opt-in
empty-daemon integration harness verifies real Compose image export, cache record
deletion and image/container/media preservation. Hosted container CI exercises the
same builder wrapper and cleanup, followed by service restart/readiness/release/media
checks. The empty Docker 29.4.0 integration run passed with dedicated cache 0 B,
legacy seed/descendant IDs absent, unrelated cache and image/container/media intact,
and a repeat clean pass. Linux deployment harness with real flock passed in a
temporary VM directory; all five VM services stayed healthy and test files were
removed. The VM inventory dry run identifies 375 private CARE records totaling
63.69 GB; no live VM cache prune or rollout occurred. The disposable Docker daemon/cache volumes and local validation processes were removed. Actionlint, ShellCheck,
runtime/Compose validators, exception check, directory Gitleaks and pnpm audit (zero High/Critical, ten Moderate) pass. Trivy filesystem secret/misconfiguration scan passes. Local full Trivy
filesystem scanning could not finish its fresh vulnerability DB download because
of registry throughput; no finding/threshold is ignored, and hosted scanning
remains required. Phase 13 remains the only `in_progress` phase.

## Tiered bottom-up routing, stage 1 — 2 October 2026

**Objective:** route Kesulitan Kerja and Kesejahteraan Voices from the bottom up: Group Leader (line leader) → Section Head → Manager → Deputy/Division Head, with escalation windows per severity. The complete product decisions agreed with the product owner are in PRD §43 and ADR-0059:

- the chain follows the reporter's organization, except Fasilitas Kerja incidents in another department's shop, which go to that shop's Manager with an outside-reporter badge;
- per-severity windows are configurable by Admin, on working days or calendar hours;
- responded-but-unprocessed escalation adds the upper tier to the chat with Remind, Reassign, or Process;
- Group Leaders and Section Heads escalate early instead of handing over; only Managers hand over sideways;
- upper tiers see team Voices read-only under "Voice Tim Saya";
- also covered: away delegation, severity edits until processed, Critical notifications, and AI guidance toward Private Voice.

The UI preview (variant A timeline for read-only detail) was approved and is kept as `proto-tiered-routing.patch` in the session scratchpad for stage 2.

**Stage 1 delivered (this branch `feat/voice-tiered-routing`):**

- **Import:**
  - optional trailing `Area, Line` columns in all formats;
  - `Posisi (struktural)` value `Group Leader`;
  - Area/Line change detection;
  - an advisory `summary.tiers` readiness check (duplicate Section Heads, duplicate or missing Line leaders), shown in the Admin import preview.
- **`GROUP_LEADER` capability:** a Section Head–like dashboard, work-item and overview scopes, Voice Member navigation, and the account label.
- **Voice snapshots:** new General Voices store `reporterLineSnapshot` and `reporterAreaSnapshot`.
- **Admin "Kalender & Eskalasi":**
  - standard Monday–Friday calendar or a custom calendar with holidays and extra working days;
  - per-severity respond/process deadlines, seeded Low 2/3, Medium 1/2, High 1/1 working days and Critical 4/24 calendar hours;
  - optimistic versions and audit events.
- **Working-time library:** `addWorkingTime` in WIB.

Voice routing is unchanged until stage 2.

**Files:**

- **API:**
  - `prisma/schema.prisma` and migration `20261002090000_tiered_routing_foundation`;
  - `src/imports/imports.service.ts`;
  - `src/escalation/*` (new);
  - `src/auth/{capabilities,policy.service,auth.service}.ts`;
  - `src/voices/{dashboard,voices.service,voice.contracts}.ts`;
  - `src/app.module.ts`;
  - `scripts/enrich-openapi.ts`, plus regenerated `openapi.json` and contracts.
- **Web:**
  - `web-admin`: `features/escalation/EscalationSettingsPage.tsx` (new), `features/imports/ImportTierSummary.tsx` (new), `ImportsPage.tsx`, `App.tsx`, `admin-api.ts`, `styles.css`;
  - `web-voice`: `App.tsx`, `lib/navigation(.test).ts`, `features/home/HomePage.tsx`, `features/account/AccountPage.tsx`, `features/work/WorkItemsPage.tsx`.
- **Tests:**
  - `test/unit/working-time.test.ts` (new) and `test/unit/integration-contracts.test.ts`;
  - `test/integration/tiered-routing-foundation.integration.test.ts` (new);
  - `e2e/escalation-settings.visual.spec.ts` (new), `e2e/dashboard.spec.ts`, `e2e/helpers/dashboard-fixture.ts`;
  - validation inventory 415 → 419, captures 181 → 184.
- **Docs:** PRD §9.1, §9.3, and §43 (new); ADR-0059; `implementationPhases.md`.

**Validation (Windows host, Docker Desktop):**

- **Static:** Prisma validate/generate, typecheck, and all unit suites passed (API 143, web-voice 127, UI 26, frontend-core 15, Admin 2).
- **Integration:**
  - The new foundation suite passed 4/4 against Docker PostgreSQL.
  - The full integration run passed 117/119. The two failures are the known `admin-safety` transaction-start timeout and a `push-subscription` concurrency race; the latter fails and passes alternately in isolation. Neither area changed.
  - Security 14/14, organization 5/5, `test:migration:upgrade` all harnesses, and fullstack 6/6.
- **Browser:** the full Chromium + visual + legacy run passed 398/400. The two load-related failures (admin `/accounts` error state, auth recovery at 768) passed serially. The new Admin escalation spec (3) and the Group Leader dashboard test passed, and the Admin page captures were inspected.
- **Cleanup:** the Docker stack was stopped.

**Next action:** commit, Gitleaks, push, and a PR to `staging`. Then import a real organization file with Area and Line on staging and review the readiness summary before starting stage 2.

## Incident shop routing for location-owned categories — 30 September 2026

**Objective:** route Voices by the owner of the incident location instead of the reporter's department where that is the right owner. Before this change, Fasilitas Kerja / Kesulitan Kerja and Kesejahteraan went to the reporter's Department Head, and Safety, Environment, Fasilitas Umum, and Facility Repair went to fixed PIC departments. So an office member reporting a machine problem in a production shop reached their own office Manager. Decisions confirmed with the product owner:

- Option A: only Fasilitas Kerja moves to the new `LOCATION_OWNER_DEPARTMENT` mode. Kesejahteraan stays with the reporter's department, and fixed categories stay fixed even inside a shop.
- The receiver is the single Department Head of the shop department, including multi-area departments.
- No new form fields. The selected Area filters candidate shops, and the shop is inferred from Detail Lokasi.
- When the shop is uncertain, the reporter answers a one-tap card on the review screen (variant A, copy "Pilih Shop agar Voice diterima oleh PIC yang tepat").
- The assignment sheet shows the incident location plus each candidate's Section name ("tingkat 1"). A per-Section area filter waits for an Area column the product owner will add to the organization data.

Phase 13 remains `in_progress`. PRD §12.2/§12.3/§13.1/§13.2/§14.2/§14.5 (new)/§41.2 and ADR-0058 record the design.

**Files changed:**

- API: `apps/api/prisma/schema.prisma` and two migrations (`20260930090000_shop_location_routing`, `20260930090100_work_difficulty_location_owner_route`); `apps/api/src/shops/*` (new: matching, service, Admin controller, module); `voices.service.ts` / `voices.controller.ts` / `voices.module.ts`; `ai/ai.service.ts` and `ai/prompt.ts` (`care-location-v1.3`); `categories.service.ts`; `app.module.ts`; `scripts/enrich-openapi.ts`; regenerated `openapi.json` and `packages/contracts/src/generated.ts`.
- Web: `web-voice` `ShopClarification.tsx` (new), `DraftPreviewPage.tsx`, `ActionPanel.tsx`, `workforce-api.ts`, `styles.css`; `web-admin` `ShopLocationConfiguration.tsx` (new), `RemediationPage.tsx`, `CategoryConfiguration.tsx`, `admin-api.ts`, `styles.css`.
- Tests: `apps/api/test/unit/shop-matching.test.ts` (new), `apps/api/test/unit/integration-contracts.test.ts`, `apps/api/test/integration/shop-location-routing.integration.test.ts` (new), `e2e/shop-routing.visual.spec.ts` (new), `e2e/helpers/mock-api.ts`, and `scripts/validation/*` (browser inventory 407 → 415, capture scenarios 173 → 181), `scripts/test-shop-routing-migration-upgrade.mjs` (new) and `package.json` (`test:migration:upgrade`).
- Docs: `.agent/PRD.md`, `.agent/implementationPhases.md`, `docs/adr/0058-…`.

**Validation (Windows host, scratchpad Node 22.23.2 / pnpm 11.8.0; Docker Desktop enabled midway, see the database jobs below):**

- Passed: Prisma validate/generate, API/workforce/Admin typecheck, `test:unit` (includes new shop-matching and AI location contract tests), ESLint on changed files, Prettier on changed files (`--end-of-line auto`), `git diff --check`, and web-voice/web-admin production builds.
- Browser: the full Chromium + visual suite passed 389/390. The one failure was an unrelated admin error-state journey that passed 16/16 serially. Legacy WebKit passed 5/6; the forced-password test passed serially.
- `shop-routing.visual.spec.ts` passed 8/8. The inventory partition test passes with 415.
- Screenshots were inspected: confirmation card and confirmed row at 360/1440 px, assignment sheet at 360/1440 px, Admin table and drawer.
- Repository-wide `format:check`, full `eslint .` (out of memory from the stray `.claude/worktrees` copy), and `test:validation` sealed-build/CRLF cases fail only for the known Windows environment reasons.
- Database jobs (Docker Desktop with WSL 2 enabled on 1 October 2026; the runner's steps were run manually because `verify:local` stops at the Windows CRLF `format:check` and `db:test:reset` quoting fails in the Windows shell):
  - Fresh `prisma migrate deploy` applied both new migrations.
  - Integration 114/115. `shop-location-routing` passed 8/8. The single failure is `admin-safety` password-reset replay with a Prisma "Unable to start a transaction in the given time"; it reproduced in isolation, and that code is untouched.
  - Security 14/14, organization 5/5, fullstack 6/6.
  - `test:migration:upgrade` passed, including the new `scripts/test-shop-routing-migration-upgrade.mjs`. It covers seeded `WORK_DIFFICULTY` → `LOCATION_OWNER_DEPARTMENT` with a version bump and closed history, Kesejahteraan unchanged, historical Voice untouched, and an Admin-customized route preserved.
  - Performance: organization dashboard p95 3,373 ms against the 3,000 ms hosted threshold on this laptop. Dashboard code is unchanged and the threshold is authoritative only on the hosted runner.
  - The Docker stack was stopped (`db:down`).
- Gitleaks v8.24.3 found no leaks in the directory scan or in the scans of the feature and merge commits. The native capture refresh was not run.

**Correction:** an earlier draft of this entry said the staging VPS was down and "Deploy staging" would fail. That was wrong. The VPS had been renewed on 30 September 2026 (until 2027-09-30) and was healthy. Since PR #60 staging is served at `satucare.com` (workforce) and `admin-pad.satucare.com` (Admin); `care.qd-tmmin.site` no longer answers. Before assuming an outage, check `https://satucare.com/ready`.

**Open items:**

- Admin must enter the shop list and aliases on Remediation & Route → Lokasi shop; none are seeded. Until then, Fasilitas Kerja keeps routing to the reporter's department.
- Once the organization import carries an Area column, rank or label assignment candidates by incident area (ADR-0058 follow-up).

**Delivery (completed):**

- Commit `2d1caa8` on `feat/voice-shop-manager-routing`. PR #62 targeted `staging`; PR #61, opened by mistake against `main`, was closed.
- `staging` had gained PR #60, so PR #62 had conflicts. Commit `5f4f911` merged `origin/staging`, kept both new roadmap/handoff entries, and renumbered this ADR from 0057 to 0058 because ADR-0057 is the OpenSSL runtime record.
- PR #62 was merged into `staging` as `a35ad0c`.
- The PR #62 run (`36824268444`) failed only API (performance), with organization dashboard p95 at 3,009.85 ms against the 3,000 ms threshold, plus the dependent Release candidate gate. Dashboard code is unchanged, and the same code passed performance on the staging push run.
- The staging push run (`36824457091`) passed all 22 jobs, including Release candidate gate and Deploy staging. `https://satucare.com/ready` and `https://admin-pad.satucare.com/release.json` report `releaseSha` `a35ad0c`, with database, migrations, outbox, and storage `ok`, so both shop-routing migrations are applied on staging.

## PR #60 runtime OpenSSL repair — 30 September 2026

**Status:** after b7c64a12, run 36684901612 passed dependency security and every
application/quality/CodeQL job. Production containers passed startup, routing,
persistence and filesystem scan, then failed the API OpenSSL CVE-2026-84782 image
scan; the release gate failed consequently and PR deployment remained skipped.

**Correction:** ADR-0057 moves API to pinned Debian 13 distroless plus actual signed
security packages 3.5.7-1~deb13u3, with honest package metadata. Both web images and
PostgreSQL pin Alpine OpenSSL 3.5.9-r0. Trivy's current feed still reports the fixed
Debian backport, so an API-only package/version-scoped Rego policy expires after
7 October UTC, with a matching validated registry entry. Global CVE ignores,
scan thresholds and application source remain unchanged. A patched runtime probe
passes; an unpatched base still fails with the identical policy. Production Compose
build, Prisma migration/bootstrap, routing/readiness/headers/non-root/database
isolation, persistence across restart and all five runtime image scans pass on ARM64.
The patched Debian package stage also builds on AMD64. Hadolint, Actionlint,
ShellCheck, deployment/runtime validators, deployment harness, exception validation,
missing/extended registry rejection and orchestration 9/9 pass. `verify:local` passes
all application jobs (performance p95 554 ms) but capture's report copy fails after
173 passing scenarios because a concurrently started orchestration test clears the
shared test-results directory. Standalone `verify:ci capture` then passes all 173
and its reporter. Trivy filesystem vulnerability/secret/misconfiguration scan passes. Native references were restored because no UI changed. Runtime
and validation stacks were stopped. Final-SHA hosted acceptance is pending.
Phase 13 remains `in_progress`; no merge/deployment authorization is inferred.

## PR #60 dependency audit repair — 30 September 2026

**Objective/status:** repair failed hosted CI on PR #60 in the existing
`fix/staging-domains-image-cleanup` branch and push the correction. Initial run
36683974942 failed `Dependency security`: repository-wide pnpm audit reported
11 High advisories across fast-uri, undici and brace-expansion. The failure was
reproduced locally; dependency review itself passed on the original deployment diff.

**Second failed job:** `Production containers and routing` failed at the Trivy filesystem
scan on the same fast-uri/brace-expansion advisory families; its build, routing and
persistence steps had passed. The release gate failed as a consequence.

**Correction:** same-major, range-scoped overrides select fast-uri 3.1.7,
undici 8.10.2 and brace-expansion 1.1.20/2.1.6/5.0.11. Updated pnpm lockfile.
No audit suppression, threshold change, application source or schema change.
ADR-0045 records rationale and dependency consumer paths; Phase 13 remains
`in_progress`. Fresh/frozen installs and initial audit pass (zero High/Critical,
ten Moderate). `pnpm verify:local` passed all ten selected jobs in one run: static,
build, integration/security, organization, performance (p95 590 ms), migrations,
fullstack, browser, legacy and capture (173). PWA passed in the full browser run.
Trivy 0.70.0 filesystem vulnerability scan passed with zero High/Critical.
Capture outputs were restored because no UI source changed. The runner removed
its disposable PostgreSQL and preview processes exited. Directory/commit Gitleaks
and final format/diff checks passed. Hosted acceptance for the corrected SHA is
still pending; all other jobs in the original run passed (Deploy staging was
correctly skipped for a PR). Merge/deploy are outside this CI repair.

## Staging domains and unused CARE image cleanup — 30 September 2026

**Objective/status:** implementation complete locally on new branch
`fix/staging-domains-image-cleanup`. Staging workforce moves to `https://satucare.com`
and Admin to `https://admin-pad.satucare.com`. Production remains pending. Phase 13
remains the only `in_progress` phase. Commit/push and a PR to `staging` are authorized;
merge and deployment are outside this delivery. Hosted checks must still be verified.

**Implementation:** CI staging caller/routing assertions, runtime renderer and example env
use the new domains. Compose builds label image ownership. `cleanup-images.sh` inventories
legacy CARE repository IDs before build (including the mutable PostgreSQL tag), retains
that inventory across candidate failures and deletes unused CARE images after successful
smoke/activation, regardless of retained release source. Cleanup removes stopped containers
only in the active environment's Compose project; any image referenced by another container
or carrying a foreign tag is preserved. Labeled dangling images are pruned. No forced image
removal, global image/system/cache/volume prune or business-data deletion is performed.
Cleanup errors fail the command visibly while leaving the healthy release active.

Retained source/runtime environments remain capped at five. Retry now reads the persistent
`previous_release` pointer rather than counting current twice, preserving rollback source
when the same SHA/run is retried. Rollback rebuilds target images before startup. Automatic
recovery invokes the candidate's updated script; manual rollback and rehearsal restoration
use the current-generation script, including when the target predates this policy.

**Files:** deployment cleanup/deploy/rollback/rehearsal scripts; Compose build labels;
staging example env and renderer; CI workflow; deployment harness and new ownership/image
cleanup regression harness; PRD, implementation phases, deployment guide, release checklist
and ADR-0011 amendment. Historical domain references in old handoffs/ADRs are retained as
historical evidence. Application source, schema, migrations and assets are unchanged.

**Validation:** pinned Node 22.23.2/pnpm 11.8.0. `verify:local --plan` conservatively selected
all application jobs. `verify:local` passed static, build, integration, organization,
performance (dashboard p95 441 ms), migrations and fullstack. Browser finished 221 passed
and one offline-PWA failure (loading shell instead of offline heading); both PWA tests
passed in a focused `verify:ci browser e2e/pwa.spec.ts` rerun without code changes. Remaining
`verify:ci legacy` passed 6 and `verify:ci capture` passed 173. The initial aggregate command
therefore exited nonzero; a single uninterrupted all-green run is not claimed. Native
capture generated references were restored because this task makes no UI changes.

Deployment harness passed natively and on Linux, including real flock contention; a separate
isolated Docker 29.4.0 daemon test confirmed legacy and overwritten-tag images are removed,
container-referenced/shared/foreign images are preserved, media/database/Caddy sentinels
remain unchanged and repeat cleanup is safe. The isolated daemon was removed afterward.
Runtime/Compose validators, Actionlint 1.7.7, ShellCheck 0.11.0, validation orchestration 9/9,
format and diff checks passed. Directory Gitleaks 8.24.3 found no leaks. Unchanged production
image rebuild/scans, hosted CI and hosted DNS/TLS/rollback acceptance are not claimed.
The local runner shut down its disposable PostgreSQL; browser preview processes exited.

**DNS verification:** both new domains resolve to the same VM address as both historical
staging domains using system DNS, Cloudflare (1.1.1.1) and Google (8.8.8.8). HTTP reaches
Caddy and redirects to HTTPS; new-domain TLS handshakes still fail before deploying this
configuration. Both old-domain release endpoints return HTTP 200. No DNS records were changed.

**Next deployment prerequisites:** DNS records are ready; verify new-domain TLS after merge/deploy. Existing preflight still requires 5 GiB available before the build; image
cleanup runs after success and cannot rescue a disk already below that threshold. Confirm
HTTPS, both release identities, host isolation, new-origin login/PWA/push and reclaimed disk
usage after deployment. Old DNS should remain available for historical runtime rollback.
Rollback rebuild adds time and registry/package availability requirements. Legacy dangling
images without tag/label/inventory and shared BuildKit cache cannot safely be attributed to
CARE and are intentionally left for operator audit. Foto/attachments in `shared/media`,
Voices in PostgreSQL, Caddy state and current frontend assets are preserved.

## Member home summary, single create entry, unread bell badge — 28 September 2026

**Objective:** align the Member home with the responder dashboard and surface unread notifications. The Member hero now uses the shared **Ringkasan Voice** card (`VoiceSummaryCard`: Total chip + Terbuka/Direspons/Diproses/Selesai), also used by `DashboardHome`. All in-page Buat Voice buttons on the Member home were removed (hero plus orb, "Voice Anda" header button, Aksi cepat tile, empty-state button); creating a Voice is only via the dock **Buat** button / sidebar item. The hero bell on every workforce home shows a red unread-count badge (`GET /notifications/unread-count`, 5 s polling, shared cache key with the notification center, "99+" cap, hidden at zero). After review, badges on the dock/sidebar were rejected; instead the mobile **Lainnya** sheet shows a small "N belum dibaca" note beside **Notifikasi**. No API, schema, permission, or OpenAPI change. PRD §18.1/§18.8.5, ADR-0056, and `implementationPhases.md` record the decision. Phase 13 remains `in_progress`.

**Files changed:** `apps/web-voice/src/components/VoiceSummaryCard.tsx` (new), `apps/web-voice/src/features/notifications/NotificationBell.tsx` (new), `apps/web-voice/src/features/home/HomePage.tsx`, `apps/web-voice/src/features/home/DashboardHome.tsx`, `apps/web-voice/src/App.tsx`, `apps/web-voice/src/styles.css`, `e2e/member-voice.spec.ts`, `e2e/workforce-journeys.spec.ts` (summary/create test, three persona bell tests, zero-unread test; mobile status card test now targets `.dashboard-summary`), `scripts/validation/validation.test.mjs` (browser inventory 402 → 407), `.agent/PRD.md`, `.agent/implementationPhases.md`, `docs/adr/0056-…`.

**Validation (Windows host, scratchpad Node 22.23.2 / pnpm 11.8.0, no Docker):** Prettier (`--end-of-line auto`), ESLint on changed files, workforce typecheck and web-voice build passed. Chromium member/workforce-journeys/dashboard specs 70/70 (one earlier run had 4 transient "element not found" failures under load that did not reproduce in two reruns). Visual workforce + dashboard specs 91/91. Validation orchestration: inventory test passes; tests 6 and 8 fail only for the known CRLF/sealed-build Windows reasons. Screenshots at 360/1440 (Member, Manager, Union Head, Lainnya sheet) were reviewed and approved by the product owner. Not run locally: fullstack, DB jobs, legacy WebKit, native capture refresh, Gitleaks.

**Delivery:** branch `feat/member-home-notification-badge` from `staging`; commit, push, PR targeting `staging`; merge authorized to deploy to staging. Next action: confirm hosted checks and the staging deployment.

## Dashboard basis toggle relabel and placement — 28 September 2026

**Objective:** make the dashboard basis choice easier to understand for unit heads. After comparing three prototypes (a single handling dashboard with a separate reporter section; a sticky toggle at the top or above the mobile dock; a toggle inside the hero), the in-hero toggle was selected. Labels are **Voice Untuk Saya** (`HANDLING`) and **Voice Tim Saya** (`REPORTER`) in a **Basis dashboard** group directly above **Ringkasan Voice**: centered and full hero width on mobile, compact left-aligned pill from 768 px, not sticky. Only accounts without `DIRECTOR`/`UNION_*` capabilities get the toggle; Director and Union have one `HANDLING` dashboard and ignore a `basis` URL parameter. The filter card header shows **Filter dashboard**, and **Reset** became **Refresh** (refetches metadata and the snapshot, keeps filters; disabled offline). Filter clearing remains in the **Filter lainnya** sheet and empty/error states. No API, permission, schema, or OpenAPI change. PRD §18.8.4 (new), §18.8.3 cross-reference, ADR-0055 (new), an ADR-0043 supersession note, and `implementationPhases.md` record the decision. Phase 13 remains `in_progress`.

**Files changed:** `apps/web-voice/src/features/home/DashboardHome.tsx`, `apps/web-voice/src/styles.css`, `e2e/dashboard.spec.ts` (new labels, `clearFilters` helper via the Filter lainnya sheet, Director/Union no-toggle + HANDLING-only request tests, Refresh test counting metadata requests), `e2e/a-workforce-fullstack.spec.ts` (new basis selector), `scripts/validation/validation.test.mjs` (browser inventory 399 → 402), `.agent/PRD.md`, `.agent/implementationPhases.md`, `docs/adr/0055-…`, `docs/adr/0043-…`.

**Validation (Windows host, scratchpad Node 22.23.2 / pnpm 11.8.0, no Docker):** Prettier (changed files, `--end-of-line auto`), ESLint on changed TS files, workforce typecheck, and web-voice/web-admin production builds passed. Browser projects chromium/pwa/push 217/217, legacy WebKit 6/6, visual 173/173. Inspected captures: Department Head Voice Untuk Saya/Voice Tim Saya, Director, Union General at 360/1440. The capture run rewrote `e2e/captures/local/` with `-win32` images and removed `-darwin` references; the folder was restored to the committed references. Not run locally: fullstack, database jobs, and Gitleaks (Docker unavailable); hosted CI is authoritative. Prototype patches for the rejected variants are kept only in the session scratchpad.

**Release note:** production deployment is not configured (`.agent/deploymentGuide.md`: no `main` caller, no production domain; Phase 14 pending). Merging to `staging` deploys to `care.qd-tmmin.site`; merging to `main` only runs CI. `main` was 34 commits behind `staging` at this time.

**Delivery:** branch `feat/dashboard-basis-toggle` from `staging`; commit, push, and PR targeting `staging`. Next action: confirm hosted checks and the staging deployment; decide separately whether to promote `staging` to `main`.

## Ringkasan Voice total chip — 25 September 2026

**Objective:** show the overall Voice count on the responder/leadership/Union dashboard summary without displacing the four status counts. A small **“Total N”** chip now sits beside the **Ringkasan Voice** heading; N is the dashboard aggregate `total` for the current filters and scope (equal to Terbuka + Direspons + Diproses + Selesai). The chip renders only once data has loaded and sits outside the `<h2>`, so the heading's accessible name is unchanged. No API, aggregate, permission, or schema change. PRD §18.8.3, ADR-0043 (summary total amendment), and `implementationPhases.md` record the decision. Phase 13 remains `in_progress`.

**Files changed:** `apps/web-voice/src/features/home/DashboardHome.tsx` (`.dashboard-summary__head` row + `.dashboard-summary__total` chip), `apps/web-voice/src/styles.css`, `e2e/dashboard.spec.ts` (Manager/Director/Union Head test now asserts chip text `Total 14`, vertical alignment with the heading, exact heading name, counts, card height bound, and no 360 px overflow), `.agent/PRD.md`, `.agent/implementationPhases.md`, `docs/adr/0043-…`.

**Validation (Windows host, no Docker):** Node 22.23.2 portable + pnpm 11.8.0 via corepack were installed into the session scratchpad; `pnpm install --frozen-lockfile` succeeded. The shared runner spawns `pnpm` without a shell and fails on Windows (`spawnSync pnpm ENOENT`); it was run through a scratchpad-only preload shim, with no repository change. Static: lint and all unit suites passed (API 111, workforce 126, UI 26, frontend-core 15, Admin 2); the changed files pass Prettier (`--end-of-line auto`) and `git diff --check`. Repository-wide `format:check` (406 files), `openapi:check` drift, and validation tests 6 (needs the sealed build) and 8 (CRLF parsing of workflow YAML) failed only due to `core.autocrlf=true` line endings / environment; the regenerated OpenAPI files differed only in line endings and were restored. Workforce typecheck and web-voice/web-admin production builds passed. Chromium browser: `e2e/dashboard.spec.ts` plus a temporary screenshot spec passed 20/20; the temporary spec was deleted. Screenshots at 360 px and 1440 px (Manager, Union Head Private) were inspected: chip aligned beside the heading, four counts intact, no overflow. Not run locally: fullstack, integration/DB jobs, legacy WebKit, native capture, and directory/commit Gitleaks (Docker unavailable); hosted CI is the first secret scan and full gate for this branch.

**Delivery:** branch `feat/voice-summary-total` from `staging`; commit, push, and PR targeting `staging`. No merge or deployment is claimed. Next action: confirm hosted checks on the PR.

## Create Voice dock and responder status summary — 24 September 2026

**Objective:** keep the highlighted mobile Buat Voice button for every workforce role whose navigation includes Create, and replace the responder/management hero's Total/Aktif/Kritis trio with compact Terbuka/Direspons/Diproses/Selesai counts. The separate status pie chart below the filters is removed. Union's existing navigation has no Create destination under the v1 contract; its dashboard still uses the shared four-status summary. No API, permission, schema, or Member home behavior changed. PRD §18.8.3 and §42, ADR-0043, and ADR-0053 record the presentation decisions.

**Implementation:** the dock highlight follows the `create` navigation item rather than a Member-only capability exclusion. `DashboardHome` reads the four filtered status buckets and renders zero for absent buckets. A compact four-column card uses small status markers; the remaining General chart layout gives the trend full width above severity and category, while Private keeps two charts. Browser coverage includes Manager, Section Head, Division Leadership, and Director create navigation; Manager, Director, and Union Head status counts; full-stack dashboard scope checks; and the browser inventory is now 399.

**Validation:** pinned Node 22.23.2/pnpm 11.8.0. Final static and build jobs passed (format, lint, unit, validation inventory, mock provider, diff, OpenAPI, typecheck, all production builds, PWA). Browser 214/214, legacy WebKit 6/6, and native capture 173/173 passed. The Manager 360 px and department 768 px captures were inspected: four labels and counts fit, the create icon stays prominent, and the duplicate chart is absent. Full-stack 6/6 passed against a disposable database with temporary port-4300 substitutions because another local service occupies port 3000; all four temporary files were restored and the Docker stack was stopped. The first full-stack attempt on port 3000 failed against that unrelated service. The earlier validation attempt also caught and corrected browser inventory/test declaration mistakes before the final pass. Full `verify:local` did not advance to integration, organization, performance, or migration jobs after the port conflict; these jobs do not exercise the frontend presentation change. Hosted checks are intentionally not monitored per user instruction. Generated capture files were restored after visual inspection under the repository's no-screenshot-commit rule. Phase 13 remains `in_progress`.

**Delivery:** branch `fix/highlight-create-voice-all-roles` targets `staging`. Commit/push and PR creation remain to complete this request; no merge or deployment is claimed.

## Personal Voice history scope implementation — 24 September 2026

**Objective:** make responder/management “Voice Saya” list only Voices submitted by the signed-in workforce account. Implemented `GET /voices/mine` with server-owned `reporterId`, shared list filters/pagination, Member capability and workforce-kind checks; `/history` uses the generated typed client and a distinct cache key. Both submit paths invalidate that key. Existing `/voices` browse and `/work-items` scopes remain intact. Added five-role integration coverage and a responder browser regression; updated the browser inventory to 392. ADR-0054 is Accepted. Phase 13 remains `in_progress`; no schema migration or Voice ownership rewrite was needed.

Validation: formatting, lint, unit tests, OpenAPI check, typecheck, API and both web builds, PWA gate, integration 107/107, security 14/14, and focused workforce browser 27/27 with two workers passed. One five-worker browser run had an unrelated pre-session receipt redirect timeout; the complete focused file passed on rerun. The conservative `verify:local` selection stopped at the existing 10,000-account organization-import profile (`PROCESSING` after 240 seconds); a fresh isolated repeat hit its 300-second test timeout. That fixture does not exercise the new list. Performance, migration, full-stack, legacy, and capture jobs after organization were not run; hosted checks are intentionally not monitored per user instruction. Docker test containers and browser preview servers were stopped. Next action: commit/push this branch, then address the separate organization profile timeout before any release acceptance claim.

## Personal Voice history scope analysis — 24 September 2026

**Objective:** explain why responder/management accounts see other reporters' Voices in “Voice Saya” and prepare a complete fix plan. No application code or data was changed. `HistoryPage` calls `GET /voices`; `VoicesService.list` applies `PolicyService.browseScope`, which intentionally includes other General Voices for Manager, division leadership, and Director. A Section Head without another management capability gets own-only browse scope. The Member dashboard instead uses `reporterId = actor.accountId`. PRD §18.8 requires “Voice Saya” to contain only the account's own Voices. Existing Member-only history browser coverage does not detect the elevated-account mismatch. The analysis and proposed implementation/test sequence are in ADR-0054 (Proposed). Phase 13 remains `in_progress`. Checks run: read-only code and documentation inspection, plus `git status`; no runtime, database, or tests were started. Next action: implement and verify ADR-0054, then update its status and record evidence. Open question for any reported anomalies after the scope fix: whether affected records have the expected stored `reporterId`.

## Staging container CI repair — 24 September 2026

**Objective:** restore the failed `Production containers and routing` gate on
the `staging` push of merged PR #53. `gh run view 35934370859 --log-failed`
showed `apk add` could not satisfy the exact `libexpat=2.8.4-r0` pin in the
nginx runtime because the runner's Alpine v3.24 CDN index offered only
`2.8.3-r0`. The release gate failed consequently; all other required jobs
reported success.

Both workforce and Admin nginx Dockerfiles now require the newer stable
`libexpat=2.8.5-r0` and include the signed `dl-4` v3.24 main mirror alongside
the base repository. Exact package pins and the Trivy gate remain intact.
The package command succeeded on the pinned nginx base for `linux/amd64` and
`linux/arm64`; both production web Compose images built successfully. Hadolint
passed both changed Dockerfiles, and runtime environment/Compose validation
passed. Trivy 0.70.0 reported zero High/Critical findings for both built web
images with the committed exception policy. Phase 13 remains
`in_progress`; ADR-0041 contains the rationale and future rollover rule.
Unrelated `.zcodeignore`, PDF, and `output/` files remain untouched.

## Admin mediated handover and scoped chat polish — 23–24 September 2026

**Current objective:** deliver Manager → Admin → department/Manager General Voice routing, numeric No. Reg padding, Member plus emphasis, and a bounded conversation viewport. Product decisions and privacy rules are recorded in PRD §42 and ADR-0053. Phase 13 remains `in_progress`. The completed feature is authorized for commit and push to `feat/tuning-23-sep`; hosted checks are intentionally not monitored at the user's direction.

Implementation includes an additive `AdminHandover` migration, server revalidation and idempotent mutations, Admin queue/decision/history pages, workforce handover choice, generated OpenAPI clients, login normalization, role scoped plus styling, and chat participant/scroll/composer refinements. The original submission category remains immutable. Admin can read all handover reasons; ordinary actors cannot. A custom operational category is a Voice-only label when no active category matches the selected department. The current category is retained when its live route matches.

Two Admin and two conversation design concepts were generated first under ignored `.agent/design-images/admin-handover-chatroom-2026-09-23/`. They are direction references, not runtime assets. Only chat route layout and components were changed.

**Validation complete locally:** OpenAPI regeneration/check, formatting, lint, typecheck, API/workforce/Admin builds and PWA gate passed. The shared local runner passed static, build, integration (106), security (14), organization (5), performance (2), fresh 15-migration chain, and upgrade harnesses. Full-stack passed 6/6 against the disposable database. Its first default-port attempt reached an unrelated process on port 3000; the successful run used temporary port-4300 substitutions in the Playwright/Vite configs and one health test. All four files were restored byte-for-byte, followed by a production build from the original configuration. Browser Chromium/PWA/Push passed 206/206 and legacy WebKit 6/6. Native capture passed 173/173, with two scoped chat recaptures after fixing three-profile overflow. The Admin queue, Admin decision, two-person chat, and three-person chat PNGs were visually inspected.

The final scoped chat CSS adjustment constrains participant text width. A follow-up strengthened the Member-only plus highlight with a restrained halo pulse and reduced-motion static ring. It also removed clipping inherited from the shared dock span rule. Visual inspection then caught a collapsed desktop chat grid row that was absent at mobile widths; a chat-only desktop grid rule and browser geometry assertion now keep the Voice card, log, and composer in view. Static and build jobs passed again, followed by browser 206/206 and legacy WebKit 6/6. Native baselines passed 173/173 after the final correction; the 360 px Member dock and 1440 px three-person chat captures were visually inspected. The test database and agent-started preview/API servers were stopped. No hosted release gate, PR, or deployment is claimed. Unrelated `.zcodeignore`, PDF and `output/` files are preserved.

## Responded conversations and handling targets — 21 September 2026

**Current objective:** implement the approved Direspons/chat/target plan, then
verify through one delegated `gpt-5.6-luna` agent with `high` reasoning.
**Status:** implementation and delegated local verification complete. Prisma generation,
OpenAPI/client generation and formatting preceded verification; no checks were run
until the implementation handoff to Luna high.
Phase 13 remains the single `in_progress` phase. Commit/push on
`feat/response-status` and a PR targeting `staging` are authorized. Merge and
deployment are not part of this delivery.

### Final delegated verification evidence

Luna high completed verification using Node 22.23.2 / pnpm 11.8.0 and the shared
validation jobs. Static passed: formatting/lint, API 111, workforce 126, UI 26,
frontend-core 15, Admin 2 and validation orchestration 9 unit tests, mock provider
smoke and diff checks. Build passed OpenAPI byte stability, typecheck, API/workforce/
Admin production builds and PWA compatibility (main gzip 146,663 bytes).
Integration 105/105, security 14/14, organization 5/5, performance 2/2 (p95 448 ms),
fresh 14-migration chain and all upgrade harnesses passed. Fullstack passed 6/6.
Final browser passed 204/204, legacy WebKit 6/6 and native capture 170/170. Luna
inspected response, response-note, overdue-target and three-party chat PNGs at 360px.
The anonymous Private Union privacy browser test passes after the final correction.

Verification found and corrected unused retired-endpoint arguments, one status-sort
expectation, a nullable current-handler guard and its formatting, a misdirected
obsolete-endpoint test, target Date-versus-ISO replay inconsistency, fullstack target
cleanup, and the Private own-message label bypassing Komite. The final affected
build/browser/legacy/capture rerun passed; unchanged backend jobs were not repeated.
The General chat screenshot correctly displays its General reporter fixture name;
it is not evidence of a Private identity leak.

Docker test containers were stopped by the runner/verifier; final frontend reruns
started no Docker stack and their managed servers exited. No runtime is intentionally
left running. Hosted delivery gates and real-device push acceptance are not claimed.
Delivery preparation: final formatting and diff checks passed; directory Gitleaks
v8.24.3 found no leaks. Existing application verification remains applicable to
unchanged source. The current branch starts at the latest fetched staging HEAD.
Unrelated local PDF/output artifacts are excluded. Next action: inspect hosted PR
checks for the pushed candidate; merge/deployment require separate authorization.

### Implemented behavior

- OPEN → RESPONDED requires a handling note, creates room/first actor message,
  and notifies reporter atomically. Initial assignment collects the note after
  Tugaskan and saves nothing until confirmation. Subsequent assignments retain
  the existing room and optional reason. Only active assigned PIC starts processing;
  without assignment the route owner/Union Head does so.
- RESPONDED/IN_PROGRESS chat is active for reporter, route owner and current
  handler. General names are server-resolved, new messages snapshot names, and
  Private retains anonymous reporter/Komite labels. Compact names cap at twelve
  characters including ellipsis; the participant sheet exposes permitted full names.
  Failed sends retain draft/files and retry keys. New-message scrolling respects
  readers viewing history.
- Processing requests integer 0–365 days, no preselection. Date calculation is
  server-side Jakarta calendar day plus N, ending 23.59.59.999 WIB. Detail shows
  target date/time, overdue/completion state and cycle history. Target is immutable
  per cycle; reopen needs a new target but preserves chat. Old records have no
  fabricated target. Setter and overdue notifications go to reporter/route owner,
  deduplicated even if setter is owner; Private Web Push remains generic.
- The overdue worker follows OUTBOX_ENABLED/30-second cadence, locks Voice like
  close/reopen, checks current cycle, and persists notification marker plus outbox
  atomically. It catches up once and never issues daily reminders.

### Code and contract map

- API: voices service/actions/policies/controller/contracts, new handling-target
  calculation and worker service, dashboard response event aggregation, Admin counts.
- Database: `20260921090000_responded_targets` forward migration renames only status
  MONITORED → RESPONDED, retains historical MONITORED events, creates missing rooms,
  bumps affected versions without rewriting original timestamps, normalizes replay
  status envelopes, adds cycle targets and nullable sender-name snapshots.
- UI: ActionPanel two-step assignment/response and target sheets; HandlingTargetCard;
  ConversationPage participants/composer; status displays, filters, dashboards,
  Admin aggregate key and PWA dashboard cache v3.
- Contract: `/respond` text/version; `/proceed` and `/target` days/version;
  assignment text required for OPEN; `/monitor` retired. Detail adds participants,
  handlingCycleNumber and handlingTargets; message sender adds safe displayName.
  OpenAPI and generated TypeScript are regenerated.
- Tests: updated lifecycle/integration/assignment/fullstack fixtures; new target
  unit and integration scenarios; migration upgrade harness added to root script;
  response/target/chat UI tests and visual states. Capture inventory becomes 170,
  total browser inventory 386 (existing 373 + four functional + nine capture).
- Documentation: PRD §15–16, roadmap, ADR-0052, supersession/amendment in ADR-0044
  and ADR-0031, backend contract notes.

### Verification scope (completed)

Read rules/PRD and ADR-0052, plus ADR-0047 validation policy. Use pinned Node 22.23.2
and pnpm 11.8.0. Inspect `pnpm verify:local --plan`, then execute the shared selected
validation against isolated Docker test DB. New root script changes require the
normal dependency setup rule. Capture only after a current build and inspect relevant
native PNGs. Do not start a hosted delivery or mutate unrelated local artifacts.

Required scenarios: response/assignment required note and atomic rollback, note
cancellation, three-party authorization, sender attribution after assignment,
Private identity and alias protections, version/idempotency/concurrency, old/fresh
migration preservation, 0/365/invalid days, midnight WIB/year/leap transitions,
one target per cycle and reopened cycle with no target, notifier deduplication
across workers and retry, closure/target races, no stale-cycle reminders, clipped
names with full-name accessibility, failed-send retention, responsive/no overflow,
Axe/keyboard, legacy WebKit, fullstack and native capture review. Preserve broad
functional assertions; update obsolete lifecycle expectations instead of skipping.

The completed command outcomes and failure corrections are recorded above. The parent
must not poll progress; inspect findings only when the verifier returns. Stop
agent-started servers/containers per rules. If failures require corrections,
record them and rerun affected checks after the parent fixes the implementation.

### Local files to preserve

Pre-existing untracked `docs/reports/ling3-live-30-voice-evaluation-2026-09-16.pdf`
and `output/` are unrelated and must remain untouched. No development stack was
started during implementation. Generated-contract tooling has exited.

## Classification Definition clarity and severity calibration — 16 September 2026

Branch `feat/classification-definitions-v2` starts from `origin/staging`. The
initial change is restricted to the six built-in category Definition values. Safety/Environment,
Facility/Facility Repair and Work Difficulty/Welfare now state their primary
remediation domains and explicit exclusions; Welfare explicitly covers bullying,
harassment, discrimination and retaliation. Classification version advances to
`care-classification-v1.6` to invalidate v1.5 draft results after the structured
context changes.

A follow-up changes only the code-owned severity rubric and advances the version
to `care-classification-v1.7`. It evaluates concrete impact, urgency, scale,
recurrence and ongoing exposure; distinguishes contained issues, significant
prompt action and active emergencies; preserves credible serious near misses even
without realized injury; and lowers confidence instead of defaulting incomplete
facts to LOW. Category instructions, Definitions/Examples, confidence guidance,
schema, routes, sampling, output cap and provider settings are unchanged by v1.7.

Migration `20260916090000_category_definition_clarity` preserves revision 1 and
creates revision 2 for the six original categories, copying names/Examples and
leaving routes and custom categories untouched. It fails closed when an active
built-in category is not the expected revision 1, preventing silent overwrite of
Admin history. Focused API unit tests pass (106 tests across ten files), formatting,
the destructive-migration check and `git diff --check` pass. After OrbStack was
started, the complete 13-migration chain applied successfully to a fresh disposable
`care_test` database. SQL verification confirmed six revision-2 definitions, one
active revision per built-in category, preserved revision-1 history, byte-equal
names/Examples, category version 2, and six unchanged active routes.

The complete shared validator then passed all ten selected jobs: static, build,
integration (103), security (14), organization routing (5), performance (2;
dashboard p95 444 ms), migrations, fullstack (6), browser/PWA/push (200), legacy
WebKit (6), and native visual capture (161). Its cleanup stopped and removed the
disposable PostgreSQL stack. The Markdown report for the 80 synthetic Indonesian
Voice evaluation is included as supporting evidence; the generated PDF remains a
local untracked artifact and is excluded from the branch.

For the v1.7 severity-only follow-up, the focused API suite and shared static job
passed with API 106, UI 26, frontend-core 15, workforce 124, Admin 2, validation
orchestration 9, formatting/lint, provider smoke and diff checks. The shared build
job passed OpenAPI byte stability, typecheck, production builds and the PWA gate.
Database-backed integration passed 103/103 and security 14/14 against the full
13-migration schema. Organization, performance, migration-upgrade, fullstack,
browser, legacy and capture jobs were not repeated because the prompt-only delta
does not affect them and they passed immediately before this follow-up. The
disposable PostgreSQL stack was removed afterward. Hosted PR checks remain
intentionally unmonitored per user instruction.

## Ling 3.0 Tiny FP8 inference migration — 15 September 2026

Current objective: replace the active local Granite provider with
`inclusionAI/Ling-3.0-tiny-fp8` on `dx-2` and coordinate the matching CARE
provider profile through a feature PR and staging deployment. The inference
stack now builds SGLang 0.5.19 locally from the digest-pinned CUDA 13.0.3 base,
reusing the `dx-2` Docker cache. It runs the native FP8 checkpoint with a
32,768-token context, TP one, explicit `deepseek-r1`/`glm45` parsers and LPM
scheduling. CARE keeps thinking enabled by default, sends the model-recommended
sampling values, caps output at 8,192 tokens and raises the per-attempt timeout
default/ceiling to 90 seconds. DeepSeek and strict fail-closed validation remain.

Deployment completed through PRs #47–#49. Staging SHA `1464cd5b` passed every
hosted gate and deployed successfully; public readiness reports Ling as the
effective model with blank/default reasoning effort. On `dx-2`, the NVIDIA
kernel/userspace mismatch was resolved by rebooting into driver `595.91.07`.
Granite remains stopped and is no longer advertised. The custom image reports
SGLang 0.5.19, detects the checkpoint as FP8 E4M3, loads 7.96 GB of weights, and
keeps the inference and authenticated gateway containers healthy. Public TLS
returns 401 without a Bearer token and `/v1/models` advertises only Ling.

The pre-cutover Trivy scan initially reported 424 High/Critical findings. OS
security upgrades, removal of unused Nsight Compute, and upgrades to Diffusers
0.40.0/Pillow 12.3.0 removed every Python and executable finding. The remaining
171 findings (166 High, five Critical) are all unfixed `linux-libc-dev` header
metadata; none were suppressed or allowlisted. A classification/location smoke
returned separate reasoning and exactly one schema-valid tool call for each. A
20-Voice Indonesian evaluation using the exact app prompt, dynamic category
context, schema, named tool choice, thinking settings, sampling, 8,192-token cap,
90-second timeout and concurrency four produced 20/20 HTTP successes, 20/20
valid tool calls, no free-text output, no incomplete responses and zero
threshold-0.75 fallbacks. Category matched the review labels 18/20 and severity
12/20. Median latency was 7.71 seconds and p95 37.07 seconds; median generated
tokens were 1,189.5 and p95 3,579. Reasoning appeared in all responses and was
often disproportionately long (median 4,810 characters, maximum 14,764), while
confidence stayed 0.85–1.0 even on label disagreements. This removes the prior
format-driven Manual Fallback pattern but exposes overthinking, overconfidence,
and a systematic tendency to understate severity by one level. No database or
public OpenAPI shape changed. The temporary live-evaluation files were removed;
the Ling stack and gateway remain running.

## Classification output simplification — 15 September 2026

The user requested removal of `rationaleCode` from the LLM prompt and schema so
classification does not spend reasoning/output effort on an unused reason label.
The code-owned classification prompt and generated function schema now request
only category, severity and confidence; strict local Zod validation matches that
shape, provider mocks and the independent Granite smoke schema were updated, and
the prompt version advances from `care-classification-v1.4` to
`care-classification-v1.5`. The existing non-null persistence/API field remains for
backward compatibility: new AI snapshots store `NOT_REQUESTED`, manual snapshots
remain `MANUAL`, and historical values are untouched. No database migration,
OpenAPI/client change, routing change, or location-review change is included.

Follow-up: the CARE Granite request cap is reduced from 4,096 to 2,500 generated
tokens in the application-side provider configuration. No file, configuration,
container, or service on `dx-2` was changed or restarted; direct non-CARE clients
of the inference endpoint are not globally capped by this decision.
The cap follow-up passed its focused domain suite (25/25), API typecheck,
formatting, and `git diff --check`; the broader unchanged evidence below remains
applicable.

Changed files: AI prompt/schema/service, Voice snapshot persistence, mocked and
independent Granite smoke schemas, AI contract tests, PRD, roadmap, and ADR-0030.
Validation used Node 22.23.2 and pnpm 11.8.0. Focused AI contracts passed 46/46,
including assertions that the function schema omits `rationaleCode` and strict
validation rejects an obsolete extra field. Mock provider smoke, Python syntax,
formatting, lint, typecheck, OpenAPI byte stability, production builds, PWA gate,
and `git diff --check` passed. Shared static passed with API 100, UI 26,
frontend-core 15, workforce 124, Admin 2, and validation orchestration 9. Shared
integration passed 103/103 and security 14/14; fullstack passed 6/6. The first
broad local run stopped after 102/103 integration tests when the unrelated DOB
import worker remained `QUEUED` for 20 seconds; its isolated rerun passed 1/1,
then the complete integration/security jobs passed. Unaffected organization,
performance, migration-upgrade, browser, legacy, and capture jobs were not rerun
after that unrelated stop. The Docker PostgreSQL stack was stopped at closeout.
Phase 13 remains the only `in_progress` phase; no commit, push, deployment, or
live-provider call was part of the implementation request. The user subsequently
authorized committing and pushing the complete change directly to `staging`;
merge is not applicable and deployment remains controlled by the existing hosted
release workflow.

## Android Web Push enrollment and delivery fix — 14 September 2026

The user reported that Android push notifications still fail and cannot be set up, while iOS Home-Screen push already works. Branch `fix/android-notifs` is based on `staging` at `e0d8b1a5` and has no commits; all work is uncommitted. Reading the enrollment path found four Android-specific defects: (1) `use-web-push.ts` awaited `navigator.serviceWorker.ready` before `Notification.requestPermission()`, which on Chrome/Android runs past the tap's transient user activation, so the prompt is silently suppressed, `requestPermission()` resolves `default`, and the user sees a misleading "Izin notifikasi ditolak"; (2) `subscribe()` never reused `pushManager.getSubscription()`, so a repeat tap or a VAPID rotation rejected with `InvalidStateError`/`AbortError`; (3) `POST /push/subscriptions` could return 500 because `PushSubscription` is unique on `(endpointHash, environment)` while the service upserted only on `(accountId, installationId, environment)` — Android/FCM shares one endpoint per browser profile, unlike iOS; (4) notification taps could not deep-link because the service worker read `payload.url` while the server sends `deepLink`, and the `NOTIFICATION_NAVIGATE` message had no listener in the application.

Enrollment now requests permission first inside the gesture, distinguishes denied from dismissed, reuses or replaces an existing subscription with one `InvalidStateError` retry, and maps failures to platform-aware Indonesian guidance through the new pure `lib/push-errors.ts`. The settings card gained a retryable `permission-blocked` view and a collapsible "Detail teknis" panel (permission, service worker, provider host, installation registration, endpoint hash prefix, last failure) with no sensitive data. The service worker parses `deepLink` with a `url` fallback through the new pure `lib/push-payload.ts`, never throws on malformed payloads, and adds a per-deep-link `tag` with `renotify` so repeated updates collapse; the app shell routes `NOTIFICATION_NAVIGATE` through React Router. The API reconciles endpoint ownership in one transaction with a single P2002 retry, classifies transient failures (no status/429/5xx) separately from non-transient ones, retires a device after ten non-transient failures, isolates delivery per device, and `PUSH_ENDPOINT_HOSTS` now accepts suffix entries (`*.notify.windows.com`) with suffix-confined matching so Edge/Windows endpoints are no longer rejected. A drift-repair effect re-registers a rotated FCM endpoint when the stored hash prefix differs, and push status exposes `endpointHashPrefix`. OpenAPI aligns `installationId` bounds (1–100).

Changed: `apps/web-voice/src/lib/{push,push-errors,push-payload}.ts` and tests, `features/notifications/{use-web-push.ts,PushSettingsCard.tsx,push-settings-state.ts}` and test, `src/sw.ts`, `src/App.tsx`, `src/styles.css`; `apps/api/src/notifications/{notifications.service.ts,push-endpoint.ts}`, `src/config.ts`, `scripts/enrich-openapi.ts`, `scripts/setup-local.ts`, regenerated `openapi.json` and `packages/contracts/src/generated.ts`; env/deploy samples and `deploy/scripts/validate-runtime-env.sh`; `e2e/workforce-push.spec.ts` (11 tests, stub extended for keys, rotation, errors), `e2e/helpers/mock-api.ts`, `scripts/validation/validation.test.mjs` (browser inventory now 373), `scripts/check-pwa-compatibility.mjs`; `docs/adr/0051-web-push-android-enrollment-and-delivery.md`, ADR-0026 amendment, PRD §19.4/§21.2/§23.4/§38, `docs/backend.md`, `.agent/implementationPhases.md`, `.agent/deploymentGuide.md` §12.1.

Validation used the pinned Node 22.23.2 / pnpm 11.8.0. `pnpm verify:local --plan` selected static, build, integration, organization, performance, migrations, fullstack, browser, legacy and capture, and the full invocation passed all ten jobs. Static: format/lint, `git diff --check`, API 99, UI 26, frontend-core 15, web-voice 124 (16 files), Admin 2, nine validation-orchestration tests, provider smoke. Build: OpenAPI byte-stability, typecheck, production builds, PWA compatibility gate passed at main gzip 144,904 bytes. Integration 103/103 over 14 files, including six new push-subscription cases (FCM and WNS enrollment, ownership transfer for a reinstalled installation and for a second account on one browser profile, concurrent duplicate subscribe, look-alike-suffix rejection, environment-scoped unsubscribe); security 14/14; organization routing 5/5; performance 2/2 with organization dashboard p95 684 ms; migration upgrade harnesses passed; fullstack 6/6; browser 200/200 (187 Chromium, 11 push, 2 PWA); legacy WebKit 6/6; native capture 161/161.

The regenerated `workforce-notifications-360-darwin.png` was inspected: the only visual delta is the shortened unsupported-browser guidance, since the title already states the browser is unsupported. Unrelated auth-reset and submit-success captures regenerated by the broad capture run differed only by antialiasing (max channel delta 1–2, under 0.1% of channels on the submit captures) and were restored. ADR-0026 required re-recording the PWA budget because the enrollment code grew the bootstrap chunk past the previous 143,500-byte limit: the baseline is now 144,904 bytes with the budget derived at +15% (166,640 bytes), recorded in ADR-0026's amendment and ADR-0051's consequences.

A physical Android device on staging remains the acceptance step; the card's "Detail teknis" section is the evidence source if enrollment still fails there, and it is what will confirm which of the four causes was the real one on that device. The optional in-app test-notification endpoint was deferred because it would add API surface, and `PUSH_ENDPOINT_NOT_ALLOWED` is documented in `docs/backend.md` rather than OpenAPI. PR #46 passed hosted CI 22/22 (run 34915799121) and was merged into `staging` as `dcf67bf1`; the staging delivery run 34916369141 completed successfully, including `Deploy staging`, so `https://care.qd-tmmin.site` serves this fix. Hosted CI, container and deploy results are the deployed acceptance evidence; physical Android device acceptance remains outstanding. After the run no container was running, `pnpm db:down` left the local stack down, and nothing listens on 3000/4173/4174; stopped `care-ci-*`/`care-qa-*` containers and networks from earlier sessions were left untouched.

## Fresh-database KPI benchmark and aggregation — 14 September 2026

Run 34796799314 still failed performance at 3,996 ms p95 after the first SQL refinement; every other required job passed. The earlier 607 ms native result did not reproduce a newly loaded x64 CI database and was insufficient acceptance evidence.

An isolated Linux x64 reproduction used Node 22.23.2, pnpm 11.8.0 and the exact PostgreSQL 16 image digest from CI, with application and database restricted to the same two CPUs. On a freshly created database, the previously pushed code failed at 3,602 ms p95. EXPLAIN estimated 14 global Voice rows versus 50,000 actual rows, and one scoped row versus 12,500, because bulk seed had not collected statistics. The response plan sorted 37,500 samples and the closure path made 25,000 predecessor and rating probes. Autoanalyze timing differed between runs/tables. Explicit ANALYZE on the same data and code reduced p95 to 2,965 ms. This isolates missing statistics as a remaining cause, not merely hardware speed.

The performance seed now explicitly analyzes Voice, VoiceEvent, ClosureCycle and Rating after bulk insertion, before timing. The benchmark asserts that these tables have statistics and logs estimated row counts, architecture and CPU availability. The 50,000-Voice fixture, 150 requests, 50 concurrency, threshold and all measured requests are unchanged. No dashboard warm-up query, retry, query cache, test skip, production planner setting or pool-size change is introduced. PostgreSQL recommends collecting statistics after bulk load: https://www.postgresql.org/docs/16/populate.html#POPULATE-ANALYZE.

Application queries also do less work: total/date bounds/unresolved count reuse the narrow KPI cohort instead of scanning Voice again; organization dimensions group native columns before serializing bucket labels; duration sums use PostgreSQL intervals with a single seconds conversion and division after aggregation. This preserves sub-microsecond means rather than truncating with AVG(interval). Empty denominators remain null, unrated completions and invalid-history feedback remain independent, and the existing repeatable-read snapshot is retained. A new integration test verifies 1 ms / 3 sample precision and the exact six-field KPI contract.

The final x64 SQL measured 2,464 ms p95 with the default Prisma pool; the original fresh-database failure was 3,602 ms. These are an emulated x64 reproduction, not a claim of hosted parity. An additional five-connection diagnostic was exploratory only and is not used as acceptance evidence or shipped configuration. Final shared static/build checks passed (unit suites, lint/format, orchestration/provider smoke, OpenAPI stability, typecheck and PWA compatibility). Integration passed 97/97, security 14/14, fullstack 6/6, and native performance/reconciliation passed at 446 ms p95. Directory Gitleaks found no leaks. The x64 reproduction containers were removed; Docker/Playwright session runtimes are stopped before delivery. Hosted validation will be checked on the pushed candidate. No UI, API contract, schema migration, authorization, merge or deployment change is included.

## Fix PR #45 hosted dashboard performance — 14 September 2026

The user requested inspection and repair of failing CI, superseding the earlier no-monitor instruction for this repair. Run 34795987639 failed only API performance (4,734 ms p95 > 3,000 ms); Release candidate gate failed as a consequence. Other application/security/container/browser jobs passed.

Root cause: enum-to-text predicates hid planner statistics (global cohort estimated 250 vs actual 50,000), compounded by repeated sample materialization/scans and 25,000 rating index lookups. The fix keeps enum columns typed with parameterized enum values, aggregates response average/count together, and uses existing unique constraints to join exact predecessor cycles and optional ratings without multiplying samples. Completion and feedback use independent aggregate predicates, preserving unrated closures and rated cycles with incomplete timestamps. No API/schema/UI/permission or performance-test threshold changes.

Changed: dashboard SQL, SQL contract tests, organization-dashboard integration regression, ADR-0042, roadmap and this handoff. Local EXPLAIN global KPI: 69.95 → 41.16 ms and 79,187 → 4,472 shared-buffer hits; scoped KPI: 21.18 → 12.54 ms and 90,278 → 3,790 hits. Initial full endpoint performance rerun: 515 ms p95 on the same 50k-Voice / 50-concurrent fixture. Shared final static/build checks passed, including OpenAPI stability, typecheck, unit tests, validation orchestration and PWA compatibility. Integration passed 96/96 plus security 14/14. Shared performance and reconciliation passed with the full fixture. Hosted acceptance will be checked after pushing the fix; no merge/deployment is authorized.

## Dashboard PR delivery — 14 September 2026

Delivery is authorized on `feat/dashboard-improvements`, with a pull request to `staging` and explicitly no hosted CI monitoring. The branch starts at the fetched staging HEAD `d544f6fe`; no unrelated commits are included. Existing task validation evidence below remains applicable; no application changes were made during delivery preparation. Directory Gitleaks v8.24.3 found no leaks. The committed candidate must pass the same image’s last-commit scan before push. Native reviewed references are included under ADR-0047; CI-generated screenshots are not committed. No merge or deployment is authorized or claimed.

## Dashboard performance, organization controls and all-time default — 14 September 2026

Implemented the accepted dashboard changes for General HANDLING/REPORTER and Union Private. Response is submit to first MONITORED event per Voice; completion averages each closed cycle (submit or previous reopen to closed); performance averages all ratings including reopen feedback. All samples follow the selected Voice cohort, current status and submit-date range. Missing/negative durations are excluded, zero remains valid, and no samples produce nullable averages with zero counts. Three compact responsive cards provide independent hours/days toggles, sample counts, proportional stars and keyboard/tap-accessible definitions. Manual unit choices survive filter refreshes.

Organization metadata/view now include server-authored controls and atomic query targets. Fixed ancestors are hidden, Department Head “Semua department” enters PARENT, returning to the department enters OWN, and existing sibling-unit restrictions/exact Default PIC mappings are preserved. Private responses contain no organization control options. One selector renderer serves desktop and mobile, with explicit “Semua” placeholders and descriptor freshness checks. Default/reset range is **Semua waktu**; relative options read **30 hari** and **90 hari**. The all-time visual fixture now correctly has no previous-period comparison.

Changed areas: API dashboard SQL and metadata resolver; OpenAPI/generated contracts; workforce DashboardHome, new DashboardPerformance and scoped CSS; lifecycle performance seed; integration/unit/browser fixtures and tests; native gallery; PRD/roadmap/ADR-0042. No database migration or lifecycle mutation change. No commit, push or deployment performed. Existing release phase remains unchanged.

Validation evidence (Node 22.23.2 / pnpm 11.8.0; disposable Docker PostgreSQL):

- `pnpm verify:local --plan` selected static, build, integration, organization, performance, migrations, fullstack, browser, legacy and capture.
- The broad local invocation passed static/build, 94 integration cases, 14 security cases, five organization-routing cases, performance and every migration-upgrade harness. A new browser test required updating the explicit inventory from 365 to 366. The broad run stopped at fullstack while an intermediate rebuild had removed dist; the rebuild also caught an exactOptionalPropertyTypes prop issue, which was corrected. Subsequent affected shared jobs passed; the broad invocation is not claimed as a single uninterrupted pass.
- Final shared static job passed formatting/lint, unit suites (API 88, UI 26, frontend-core 15, workforce 88, Admin 2), all nine validation-orchestration tests, provider mock smoke and diff checks. Subsequent small changes received scoped checks.
- Shared build jobs passed OpenAPI stability, typecheck, production builds and PWA compatibility after final relevant changes.
- Performance passed p95 **1,036 ms**, 150 requests / 50 concurrent, on at least 50,000 Voices with MONITORED events, repeated closure cycles and ratings. Existing 3,000 ms threshold and transaction settings were retained; reconciliation passed.
- After adding zero/negative/missing-history and Private-cohort coverage, focused organization-dashboard integration passed **25/25**. After excluding all Private control options, focused integration and security **14/14** passed again. Real fullstack passed **6/6** after the final functional changes.
- Shared browser job passed **193/193** (Chromium/PWA/push). Focused dashboard passed **13/13** after refinements, including all-time/reset labels, unit persistence, scope targets, metadata changes, and Axe/overflow at 360/390/768/1440. Legacy WebKit passed **6/6**.
- Native capture passed **161/161**; final affected dashboard/workforce captures were regenerated after presentation refinements. Desktop department, mobile department/Union and tablet empty-state images were inspected. Unrelated auth-reset and submit-success PNG changes from the broad capture were restored. Gallery: `e2e/captures/local/index.html`.

Hosted CI, Linux runner performance and physical-device acceptance were not run or claimed. Docker test stacks were shut down by cleanup traps; Playwright preview/API servers were stopped after each completed invocation. Next action: review the implementation and native gallery; delivery requires separate authorization.

## Workforce create-flow and category presentation — 13 September 2026

Current branch: `feat/ui-revisions`, based on `origin/staging` at `588bac2b`. The six annotated requirements in `/Users/khalfanishaquille/Downloads/CARE Tracking.xlsx` were implemented as workforce frontend presentation changes only. The source workbook was inspected read-only and was not modified.

The create flow now says **Pilih kategori yang tepat untuk suara Anda.**, uses the corrected **dirahasiakan** spelling, and keeps **Mohon tetap di halaman ini** inside the blue AI-processing live region as a responsive contrast callout. Manual Fallback uses the approved Low and High descriptions. A centralized stable-key formatter presents `ENVIRONMENT` as **Lingkungan** and `FACILITY_REPAIR` as **Perbaikan Fasilitas** throughout workforce create, preview, cards/inbox, detail/hero, dashboard/filter/chart, General browse, and handover current/destination/history surfaces. Other standard and custom categories retain their API/catalog names, and handover search accepts the Indonesian alias, original catalog name, or stable key. Ready General draft previews now show **PIC Terkait**; unresolved General routes remain **Akan ditentukan**, and Private routes remain **Komite**.

ADR-0050 and the PRD record the workforce-only alias and generic-preview contract. Category catalog data, Admin presentation, stored historical snapshots, category revisions, routing, route targets, API/OpenAPI, generated client, AI prompt, and severity semantics are unchanged. Phase 13 remains the only `in_progress` phase.

Validation completed locally with the pinned Node 22.23.2 / pnpm 11.8.0:

- `pnpm verify:local --plan` selected static, build, browser, legacy, capture, fullstack, integration, organization, performance, and migrations.
- `pnpm verify:local` passed every selected job: format/lint, all unit suites (API 88, UI 26, frontend-core 15, Admin 2, workforce 87), nine validation-orchestration tests, provider smoke, OpenAPI byte-stability, typecheck, production builds, PWA compatibility (main gzip 141226 bytes), 192 Chromium/PWA/push tests, six legacy WebKit tests, 161 native visual scenarios, six fullstack tests, 92 integration tests, 14 security tests, five organization-routing tests, two performance tests (organization dashboard p95 330 ms), reconciliation, and all migration-upgrade checks.
- Browser inventory was intentionally updated from 362 to 365 for the three added General preview cases. No behavioral assertion or threshold was removed.
- The final native gallery was generated once after the UI stabilized. Create type, processing, Manual Fallback, General review, representative dashboard, and handover images were inspected: approved copy and aliases are readable, the processing callout remains inside the card, and mobile CTA/safe-area layout is intact.

The validation runner stopped and removed its PostgreSQL container/network; no application, preview, database, or test process remains. Commit, push, and a PR to `staging` are explicitly authorized, followed by CI checks at 900-second intervals until all required checks are green. Merge and deployment are not authorized.

## Authentication identifier editing and recovery refinement — 10 September 2026

Current branch: `staging`. Resolved the reported defect where tapping **Ubah No. Reg** on the workforce login (and the recovery page) focused the No. Reg field but the software keyboard never appeared on iOS/Safari. The handler focused the input synchronously while React had not yet committed `readOnly={false}`, so Safari saw a read-only field and suppressed the keyboard and did not re-evaluate after the attribute was removed. Both handlers (`apps/web-voice/src/App.tsx`, `apps/web-voice/src/features/auth/ForgotPasswordPage.tsx`) now import `flushSync` from `react-dom` and commit the stage collapse before focusing, keeping the field's `readOnly` lock otherwise intact. ADR-0049 records the decision.

The same task applied the product-owner presentation decisions:

- Removed the step-heading captions beside **Ubah No. Reg** ("Password akun" on login; "Verifikasi akun" and "Ketersediaan reset" on recovery); the control is now right-aligned.
- Made **Ubah No. Reg** and **Lupa Password?** compact (36 px, smaller type) and tightened the expanded stage's internal and surrounding gaps. This is an explicitly approved lower-than-44 px exception, now recorded in PRD §22.2; §8.1 documents the editable-and-focused identifier behaviour.
- Doubled the shared reveal animation for a smoother feel: height 480 ms, opacity 360 ms, settle 520 ms (`AuthReveal.tsx`); reduced motion stays instant.
- Balanced the birth-date columns so the "Tanggal" label no longer clips and the month control is shorter: equal day/month/year fractions on the 3-column layout and equal day/month on the sub-480 px layout.

Changed files: `apps/web-voice/src/App.tsx`, `apps/web-voice/src/features/auth/ForgotPasswordPage.tsx`, `apps/web-voice/src/features/auth/AuthReveal.tsx`, `apps/web-voice/src/styles.css`, `e2e/auth-recovery.spec.ts`, `scripts/validation/validation.test.mjs` (inventory 361→362), all 33 tracked auth captures plus `e2e/captures/local/index.html` and `manifest.json`, `docs/adr/0049-authentication-identifier-editing-and-recovery-refinement.md`, `.agent/PRD.md`, `.agent/implementationPhases.md`, and this handoff.

Validation completed locally with the pinned Node 22.23.2 / pnpm 11.8.0:

- `pnpm verify:ci build`: OpenAPI check, typecheck, production bundles and the PWA compatibility artifact gate passed (main gzip 142443 bytes).
- Focused `e2e/auth-recovery.spec.ts` (chromium): 12/12, including the new regression that asserts the identifier is editable after both **Ubah No. Reg** controls, that the removed captions are absent, and that the day column is at least as wide as the month column.
- `pnpm verify:ci browser`: 189/189 (Chromium, PWA, push). `pnpm verify:ci legacy`: 6/6 (legacy WebKit, including recovery controls).
- `pnpm verify:ci fullstack`: 6/6 on a fresh Docker `care_test` database, including the real reset → login → password-change journey.
- `pnpm verify:ci static`: format, lint, unit suites, validation orchestration (9 tests, inventory now 362), mocked provider smoke and `git diff --check` passed.
- `pnpm visual:capture e2e/auth-recovery.visual.spec.ts`: 33/33 auth references regenerated (all auth states shifted because the `.auth-form` gap changed). Representative 360/768/1440 login-password, reset-date, and reset-tm images were inspected: no captions, right-aligned control, "Tanggal" no longer clipped, equal date columns.

The Docker test PostgreSQL stack was stopped with `pnpm db:down`; no application server, preview server, or test process remains. No hosted run, deployment, or operational data import was performed. Delivery (commit/push/PR) requires explicit authorization.

## Hosted capture merge correction — 10 September 2026

PR #42 run 34442936372 at 61134fd8 passed all application, API, browser/capture shards, fullstack, migration, production container and security jobs. Browser report merging alone failed because merge-captures.mjs retained the old expected count 128 while 161 scenarios were produced; the release gate correctly rejected that report failure.

The expected count now lives in scripts/validation/capture-contract.mjs and is consumed by the hosted merger, native reporter and actual Playwright inventory test. A new regression invokes the real merge CLI with complete and incomplete synthetic inventories, preserving strict missing/duplicate/stale evidence rejection. Nine validation tests and focused lint/diff checks pass. The two real hosted capture artifacts from run 34442936372 were downloaded and merged successfully with the corrected CLI: 161 scenarios/164 images. No application behavior or images changed, so successful hosted application evidence is retained without an unrelated local rerun.

Commit/push to the existing feature branch and PR are authorized. The replacement hosted run must pass before reporting CI fixed. No application server or database was started for this correction. ADR-0047 records the shared count contract.

## Registration-first authentication and DOB recovery — 10 September 2026

Current branch: `feat/vokasi-and-login-forget`. Implementation includes shared No. Reg-first workforce/Union login, restricted default-workforce entry, optional current password only for verified default sessions, DOB reset, nullable Employee birthDate migration, seven/eight-column imports, Admin preview summaries, OpenAPI/client/auth cache, and new functional/fullstack/native-capture scenarios. ADR-0048 records decisions and accepted identity-verification tradeoffs. Phase 13 remains the only in-progress phase.

The source workbook was parsed read-only with the production parser: 7,418 unique rows, 7,018 birth dates, 400 TM members. Commit, push and a pull request from this feature branch to staging are authorized by the delivery follow-up. Operational import and deployment remain outside this task. Real PII remains outside Git.

Validation completed locally using the pinned Node 22.23.2 and pnpm 11.8.0. `pnpm verify:local --plan` selected static, build, integration, organization, performance, migrations, fullstack, browser, legacy and capture. The broad invocation passed static/build, 90 integration tests, 14 security tests, 5 organization tests, 2 performance tests, migration checks and 6 fullstack tests. Its browser run passed 183 tests but found mobile grid recentering and an Axe check during reveal opacity; both were corrected without weakening assertions. Relevant checks were then rerun through shared jobs rather than repeating unrelated successful database suites.

Final evidence:

- `pnpm verify:ci static`: formatting/lint, unit suites, eight validation-orchestration tests, mocked provider contract and diff check passed. Final CSS/doc-only polish also passed focused formatting/diff checks.
- `pnpm verify:ci build`: current OpenAPI, typecheck, production bundles and legacy PWA artifact gate passed after final UI edits.
- Focused real PostgreSQL auth/import tests: 9/9, including reset racing with login/change, sibling-session revocation, DOB preservation/clearing and default/Union/TM boundaries.
- Fullstack rerun: 6/6, including the new real-API reset → login → password-change journey. Final subsequent CSS-only DOB control sizing was covered by browser/legacy/capture checks.
- Auth browser suite: 11/11 at 360/390/768/1440; Axe, keyboard, reduced motion, stable card position, unavailable/reset-error states, pending and offline handling passed. Other unchanged browser scenarios retain the 183-pass broad-run evidence.
- Legacy WebKit: 6/6 after final CSS, including DOB recovery.
- Native capture: 161/161 scenarios, 164 PNGs in the gallery, including 33 new auth references. Final recovery sizing/back-link polish regenerated the 18 affected recovery scenarios successfully. Representative mobile, tablet and desktop login/reset/default-password images were inspected; mobile date values now display completely.
- Production parser read-only source check: 7,418 rows, all unique, 7,018 dates and 400 TM identifiers. Tests/captures use synthetic data only.

Initial static failures were unused/test helper typing and the outdated browser inventory count; the CI completeness check now expects 361 tests/161 visual scenarios, and the capture reporter recognizes the expanded full set. An old initial-login capture assertion was updated from Masuk to Lanjutkan. No thresholds or behavioral checks were removed. Logs are `/tmp/care-vokasi-validation-3.log` and `/tmp/care-auth-*.log`.

No hosted release gates, deployment or operational data import ran. The additive migration and workbook import still need application in the destination environment through normal deployment and preview/confirm. Agent-started Docker test stacks and browser/API servers were stopped; no process needs to remain running. Delivery follow-up authorizes commit/push and a PR to staging. Directory Gitleaks passed before commit; the commit scan and hosted PR checks follow during delivery.

## CI environment isolation correction — 10 September 2026

Run 34436499848 at 50d4f56c passed every application/API/browser/capture/report,
migration, static and security job that ran. Production containers failed the first
release.json identity assertion: workflow-global RELEASE_SHA=ci overrode the
zero-SHA fixture in the Compose env file. The first jq comparison returned false.
This was environment leakage introduced by the validation split, not an app or
screenshot failure. Later container checks/scans did not run after that failure.

Test environment variables now exist only on quality, build, API matrix, browser
matrix and fullstack jobs. Production containers retain their fixture environment;
other security/deployment jobs no longer inherit test credentials or NODE_ENV.
A regression contract verifies that test variables cannot become workflow-global
or override container fixtures. Compose resolution confirms all three app images
use the expected zero-SHA tag. Eight orchestration tests, lint, formatting,
Actionlint and diff checks pass. Existing hosted application evidence is reused;
no unrelated application or visual suites are repeated locally.

Corrective commit/push follows the existing delivery authorization. Do not monitor
the replacement hosted run after pushing, per the delivery instruction. No runtime
stack was started for this correction; Compose config and ephemeral scanner/linter
containers only. ADR-0047 records the environment-boundary requirement.

## Shared validation and native capture implementation — 10 September 2026

Implemented locally on `staging`, starting at `fb55191c6e3358d2a8fc60c1499069bf1560b8d6`.
Commit and push to `staging` are now explicitly authorized. Hosted runs must not
be monitored for this delivery, per instruction. Earlier hosted run 34323788233 passed
staging delivery; it does not validate this uncommitted workflow refactor. Phase 13
remains the only `in_progress` phase. ADR-0047 is accepted for the scope below.

Implemented:

- Shared `verify:local`, `verify:full`, `verify:ci`, `verify:repro` and `visual:capture`
  commands. Conservative local scope includes working changes and optional
  `--base=<ref>`; task prerequisites are deduplicated within the invocation.
- Full local CI replay before every commit is replaced in rules §4.2 by relevant
  native checks and exact-SHA hosted release authority. No persistent test-result
  cache, Linux container generation or automatic install is hidden in the runner.
- CI separates static quality, contract/typecheck/build, isolated API matrix
  (integration, organization import, performance, migrations), two functional
  browser shards, two capture shards, legacy WebKit and isolated fullstack.
  All results plus merged reports are required by the stable release gate.
- Application build artifact records SHA/source content/output checksums and is
  verified before browser/fullstack use. Frontend typechecking occurs once before
  Vite bundling; API scripts/tests typechecking remains separate from runtime emit.
- OpenAPI drift compares generated bytes with the current checked-in/working inputs,
  so an intentional uncommitted regenerated contract can pass locally while stale
  committed contracts still fail CI. Exact duplicate dependency audit is removed.
- Capture replaces pixel comparison while retaining all original non-pixel
  assertions. Native references ARE tracked in `e2e/captures/local/`, with readable
  scenario/viewport filenames and offline `index.html`. Current macOS capture:
  128 scenarios / 131 PNGs. Partial updates preserve unaffected scenarios.
  Intermediate `visual-output/` is ignored. CI writes only Actions artifacts and
  stores merged HTML/gallery/manifest evidence for 30 days; no screenshot bot commits.
- Old multi-platform baseline directories were removed. Existing PNG renders were
  reused when fixing metadata/names; no redundant rerender was needed.
- Obsolete PR validation is cancellable; staging deployment cannot be auto-cancelled.
  Existing container/Trivy, deployment, migration-release and security obligations
  remain. Cache layers, browser-ready images, scan parallelism and deployment/image
  promotion optimizations are deferred.

Changed files: ci.yml and setup composite action; package scripts; validation
orchestrator/checks/tests; capture helper/reporter and seven visual specs; native
reference gallery; rules, PRD §31.2, release checklist, phases and ADRs.

Validation evidence (logs `/tmp/care-validation-*.log`):

- Frozen installation and repository-pinned Node 22.23.2/pnpm 11.8.0 verified.
- Build/typecheck/OpenAPI/PWA passed; main gzip 140188 bytes. Static unit suites
  passed (212 application unit tests), mocked provider contract passed. Initial
  static invocation correctly failed on one unformatted new script; it was fixed
  and the final shared static job passed.
- Functional shards: 89 + 88 passed; legacy WebKit 5 passed. Capture shards:
  64 + 64 passed; merged 128 scenarios / 131 images, representative assignment
  and process-form PNGs inspected. No pixel baseline checks were run.
- Isolated-suite invocations: ordinary integration 83 + organization import 5;
  security 14; performance 2 (native p95 348 ms at 150 requests/50 concurrent);
  reconciliation all zero. Fresh migrations and all five data-upgrade harnesses
  passed. Fullstack 5 passed using CI reporter mode; blob-to-HTML merge passed.
- Orchestrator contracts cover real browser matrix union/no duplicates, failure and
  skip rejection, missing capture rejection by the real reporter, artifact SHA/output
  tampering, gallery duplicate/stale/path errors, partial native updates and generated
  contract drift (7/7 tooling tests). Actionlint passed for the final job graph.
- Final Gitleaks directory scan passed without scanner exceptions. An initial scan
  mistook API-path/checksum pairs in the ignored build manifest for API keys;
  serializing path and SHA-256 as separate fields resolved the false positives.
  Build manifest seal/verification and tamper tests were rerun successfully.
- Final format/lint/static/build checks and `git diff --check` passed.
- Hosted execution/upload/download and wall-time improvement remain unverified
  until an authorized push. No new production-container build or deployment was
  needed for this scope; their existing CI gates are retained unchanged.

Docker test PostgreSQL was stopped with `pnpm db:down`. No task-started application
server or container remains running; ports 3000, 4173 and 4174 were checked.
Native repository references and the ignored intermediate gallery are retained for
inspection. Delivery: commit/push is authorized after clean directory and commit Gitleaks
scans. Do not monitor hosted runs for this delivery. Hosted timing remains unverified;
do not claim the projected 4–6-minute CI target as a measured result.

## Caddy gRPC Trivy remediation — 9 September 2026

Current branch is `staging` at merge `442e998a`. Hosted run `34322429686`
passed `quality`, migrations, deployment scripts, secrets, dependency review and
CodeQL; only the production-container job failed. Trivy 0.70.0 reported
`CVE-2026-84445` High in the Caddy binary's embedded
`google.golang.org/grpc v1.83.1`, with `v1.83.2` listed as the patched release.
The release gate therefore failed and staging deployment was not started.

`deploy/caddy/Dockerfile` now pins `google.golang.org/grpc v1.83.2` and its
required `golang.org/x/net v0.58.0`. The scanner policy and `.trivyignore` are
unchanged. The production Caddy image rebuilt from pinned bases, the binary
reports Caddy `v2.11.4`, gRPC `v1.83.2`, and x/net `v0.58.0`, and its Caddyfile
validates. Trivy 0.70.0 reports zero High/Critical findings for both the
distroless Debian runtime and embedded Go binary.

Additional affected validation passed: frozen pnpm install, format, lint,
typecheck, runtime/deployment validation, security-exception validation, remote
Compose config, Hadolint, and `git diff --check`. The macOS deployment harness
again reported its documented lack of real `flock`, while all other harness
checks passed; Linux hosted CI remains authoritative for contention. The live
provider smoke used its documented manual fallback. User authorized a direct
commit and push to `staging`; the replacement hosted run must be monitored.

## Organization dashboard CI transaction stabilization — 9 September 2026

Current branch: `fix/dashboard-transaction-acquisition`, created from `staging`
at failed push `95ca2b50`. Run `34315592488` passed migration, deployment,
container/Trivy, secrets, dependency-security and CodeQL jobs; only `quality`
failed at `pnpm test:performance`, and the release gate/deploy consequently did
not run. The failing organization request raised Prisma `P2028` after 2,074 ms:
the default interactive-transaction `maxWait` is 2,000 ms, below the unchanged
3,000 ms p95 budget. Six immediately preceding hosted runs passed at 1,763–2,055
ms p95, so this was an acquisition-boundary failure rather than a SQL or feature
regression.

`OrganizationDashboard.aggregate` now keeps REPEATABLE READ and explicitly sets
`maxWait: 5_000` and `timeout: 5_000`. No retry, query, pool, concurrency,
threshold, schema, or API/OpenAPI behavior changed. The concurrent-insert
snapshot integration test also asserts the exact transaction policy.

Focused validation passed on Docker PostgreSQL: organization integration 22/22;
three local seeded performance runs at 319, 337 and 330 ms p95; and three clean
Linux x64 runs with both Node and PostgreSQL limited to two CPUs at 1,787, 1,814
and 1,841 ms p95. Every performance run completed 150 requests at 50 concurrent
without `P2028`.

Clean parity used Node 22.23.2/pnpm 11.8.0 and fresh generated artifacts. Passed:
frozen install, Prisma generation, audit (four Moderate, zero High/Critical),
format, lint, typecheck, unit (API 83, workforce 86, UI 26, frontend-core 15,
Admin 2), OpenAI mock smoke, current and `origin/staging` destructive migration
checks, all five upgrade harnesses, previous-staging-to-current migration/status,
integration 88/88, security 14/14, performance 2/2 (final p95 2,207 ms), storage
reconciliation, deterministic OpenAPI check, production build, PWA compatibility
(140188-byte main gzip), mocked Playwright 310/310, full-stack 5/5, Compose config,
Actionlint, ShellCheck, Hadolint, inference syntax/topology, bootstrap validation,
deployment validators, Linux real-`flock` deployment harness, Gitleaks 8.24.3,
and `git diff --check`.

The production Compose images built with `--pull`; migrate/bootstrap, readiness,
routing/CSP/auth boundaries, non-root/private-database-port and database/media
persistence checks passed. A local Trivy 0.70.0 scan was stopped at the user's
direction when its vulnerability database download stalled in Docker Desktop;
the unchanged scanner policy remains mandatory in hosted CI. An initial full-stack
run after the focused integration generated enough audit events to push an older
event onto the next unfiltered page; a clean database reset passed 5/5.

Hosted PR run `34320722503` passed the dashboard performance gate at 1,574 ms p95
(150 requests/50 concurrent) without `P2028`, plus every migration, container,
Trivy, secret, dependency, CodeQL and deployment-script gate. `quality` later
failed only because the full-stack Admin journey expected
`VOICE_PRIVATE_DETAIL_READ` on the first unfiltered audit page after earlier
journeys had legitimately generated more than its ten-row page size. The test now
asserts that event through its existing `action` filter, retaining real API/UI
wiring coverage without depending on total audit volume; focused full-stack
validation passes 5/5. A new hosted run is required.

Runtime cleanup completed: both Compose stacks, test servers and temporary Linux,
migration, artifact and production directories were removed or moved to Trash;
no task-started CARE container or listener remained before the focused hosted-fix
validation. PR #41 targets `staging`; hosted checks are being monitored. Merge and
staging deployment are not authorized.

## Previous session reference

## Inbox card PIC alignment and hero audience polish — 9 September 2026

Implemented on `feat/pic-voice-polish` (fresh from `staging` at `f861e0dd`) three
product-owner display corrections with no API/schema change (`openapi:check`
byte-stable); ADR-0046 records the decisions:

1. `InboxVoiceCard`: the PIC/"Belum ditugaskan" chip moved from the footer to
   the severity row, right-aligned with severity on plain cards; Union identity
   cards keep the footer chip. PIC names clip to the first two words plus `…`
   (`shortenPersonName` in `lib/formatters.ts`, CSS `max-width` + ellipsis on
   `.inbox-card__pic-name`; footer `margin-left: auto` scoped to
   `.inbox-card__foot .inbox-card__pic`).
2. `VoiceHero` for `GENERAL_RESPONDER` and `LEADERSHIP_GENERAL_READ_ONLY`:
   full-variant chips gain `Area: <area>` after the category chip and the grid
   becomes `PIC: <pic>` | `Pelapor: <reporter>`. Reporter, compact
   conversation, closed pills, and Union branches are untouched.
   `HandoverPage` inherits the new layout; its visual fixture was updated to
   `audience: 'GENERAL_RESPONDER'` for truthful coverage.
3. `VoiceDetailPage`: the "Klasifikasi" and "Klasifikasi awal" rows are hidden
   for `REPORTER_SELF`; other audiences keep them.

Changed files: workforce `components/InboxVoiceCard.tsx`, `components/VoiceHero.tsx`,
`features/voice/VoiceDetailPage.tsx`, `lib/formatters.ts`,
`lib/formatters.test.ts`, `styles.css`; specs `voice-consent.spec.ts`,
`voice-consent.visual.spec.ts`, `workforce-journeys.spec.ts` (asserts the
clipped `PIC: Union Officer…` chip), `workforce.visual.spec.ts`.

### Local validation commands and results

Node 22.23.2 / pnpm 11.8.0. Docker PostgreSQL `care_test` at 54329 with the
CI-safe environment (NODE_ENV=test, RELEASE_SHA=ci, OUTBOX_ENABLED=false,
CI session/CSRF/throttle secrets, 32-character `d` cursor secret). Passed:
frozen install, `db:generate`, `format:check` (two files needed Prettier), lint
(one `restrict-template-expressions` error in `VoiceHero.tsx` fixed with a
typed reporter-name extraction), typecheck, `test:unit` (API 83, UI 26,
frontend-core 15, Admin 2, workforce 86 — three new `shortenPersonName` cases),
`openapi:check` byte-stable, `NODE_ENV=production pnpm build`,
`pnpm pwa:compat-check` (main gzip 140186 bytes),
`pnpm migrations:destructive-check origin/staging`, integration 88/88, security
14/14, `FULLSTACK_E2E=1` fullstack 4/4, Gitleaks 8.24.3 directory scan (no
leaks), and `git diff --check`.

Visual baselines: affected families only were deleted and regenerated with
`--update-snapshots`, inspected, then verified twice without updates —
dashboard inbox previews (16 scenarios × 360/768/1440),
`detail-identity-{GENERAL-RESPONDER,REPORTER-SELF}-360` (darwin, linux-x64,
linux-arm64 — arm64 via a native ARM64 container after a clean install),
`workforce-voice-member-{1440,360}`, `workforce-manager-home-360`,
`workforce-detail-{active,closed,closed-auto-accepted}-360`, and
`workforce-handover-{360,768,1440}`. Linux x64 regeneration ran in
`care-visual-check:x64` with `--platform linux/amd64` (clean reinstall needed
after the arm64 run swapped native binaries), verified three times without
updates. `workforce-leadership-home-360`, `workforce-union-home-360`, the
lifecycle family, and `dashboard-loading` were verified byte-identical and
left untouched. Caveat: several legacy workforce visual assertions allow
`maxDiffPixelRatio: 0.06`, so the moved chip passed under stale baselines;
those families were regenerated deliberately rather than trusting the
allowance. Docker PostgreSQL was stopped with `pnpm db:down`, the temporary
worktree under `/tmp/care-pic-polish-linux` was removed, and no task-started
servers or containers remain.

Delivery status: local parity complete; no commit, push, or PR has been made —
commit/PR to `staging` requires explicit user authorization. No deploy,
workflow, or Dockerfile input changed, so deployment/container parity was not
triggered.

## Dependency audit correction — 9 September 2026

PR #39 hosted run `34299072437` failed only the `quality` job at
`pnpm security:audit`: five High advisories published 8–9 September 2026 —
`sharp` 0.35.3 (direct, patched 0.35.4), `js-yaml` 4.3.1 via
`eslint>@eslint/eslintrc` (patched 4.3.2), and `multer` 2.2.0 via
`@nestjs/platform-express` exact pin (all three advisories patched in 2.3.0).
Fixed by advancing the API `sharp` pin and adding scoped workspace overrides
`js-yaml@^4.1.0: 4.3.2` and `multer@^2.0.0: 2.3.0` in `pnpm-workspace.yaml`;
no scanner exceptions. ADR-0045 records the decision.

Re-validation on the corrected tree (Node 22.23.2 / pnpm 11.8.0, clean
artifacts, frozen install): Prisma generation, format, lint, typecheck, unit
(API 83 / UI 26 / frontend-core 15 / workforce 83 / Admin 2), destructive
migration check, `openapi:check` byte-stable, production build, PWA
compatibility (main gzip 139998 bytes), Compose config, integration 88/88,
security 14/14, performance 2/2, fullstack 5/5, browser suite 310/310
(including fullstack media paths exercising sharp 0.35.4), Gitleaks directory
scan clean, `git diff --check` clean. `pnpm security:audit` now reports 0 High
(4 moderate remain, below the gate).

Docker PostgreSQL was stopped with `pnpm db:down` after validation; no other
task-started processes remain. No deploy script, workflow, or Dockerfile input
changed, so deployment/container parity was not triggered (PR #38 precedent);
the hosted container job rebuilds with the corrected lockfile.

## Delivery status — 9 September 2026

PR #39 (`feat/new-voice-timeline` → `staging`, commit `5e4c58cc`) was opened at
explicit user authorization, without re-running local checks and without hosted
monitoring. The clean tree matched the validation recorded below; no
`.github/`, `deploy/`, or `inference/` input changed, so deployment/container
parity was not triggered. Hosted CI results are intentionally not monitored.

## Monitored Voice lifecycle — 9 September 2026

Implemented Terbuka → Dimonitor → Diproses → Selesai under ADR-0044. Explicit
monitoring acknowledges the reporter without chat or assignment. Assignment from
Terbuka performs the acknowledgement once; later assignment/reassign remains
Dimonitor. Only the assigned PIC starts processing; unassigned route owner/Union
Head can start with a required opening message and becomes the effective handler.
Reopen returns to Diproses with a separate Dibuka kembali badge and audited active
route-owner fallback. If both handlers are inactive, rating/reopen rolls back.

Changed areas: Prisma enum/forward migration; action/transition policies and locked,
idempotent lifecycle/message operations; controller/OpenAPI/generated client;
workforce progress/action sheet/status cards/dashboard/cache; Admin status contract;
fixtures, migration harness, unit/integration/browser/fullstack/visual tests;
PRD, implementation phases, release checklist and ADR-0044.

Local validation completed (Node 22.23.2 / pnpm 11.8.0):

- Frozen install, Prisma/client generation, typecheck, lint and production build passed.
- Unit suites: API 83, UI 26, frontend-core 15, workforce 83, Admin 2 passed.
- Fresh Docker PostgreSQL migration chain (11 migrations) passed. All upgrade
  harnesses passed, including seven lifecycle cases with preserved messages,
  attachments, events, closure/rating data and timestamps; no fabricated notices.
- Integration: 88/88 passed. Security: 14/14. Performance: 2/2, dashboard p95
  963 ms for 150 requests / 50 concurrent after aligning seeded conversations/handlers; reconciliation dry-run all zero.
- Full browser suite: 310/310 passed (182 functional/PWA/push/legacy WebKit and
  128 visual), including retry with
  identical key and audited reassign endpoint. Fullstack: 5/5 passed, including
  real monitor → opening PIC message → close → reporter reopen.
- PWA compatibility passed (main gzip 139998 bytes). Directory Gitleaks v8.24.3:
  no leaks. Destructive migration check and format check passed.
- Darwin and Linux x64 visual verification: 128/128 each, twice without snapshot
  updates. Canonical Linux baselines copied back and hash-verified. Representative
  mobile progress, reopen and form PNGs inspected; processing footer uses the
  bounded Dialog footer layout.

Docker PostgreSQL has been stopped with `pnpm db:down`. The isolated Linux visual
container exited successfully and its temporary checkout was removed after copying
canonical baselines. No task-started application servers remain.

### Reproducible commands

Local checks used `pnpm install --frozen-lockfile`, `pnpm db:generate`,
`pnpm openapi:generate` (SHA-256 comparison against the intentional working-tree
contracts), `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `NODE_ENV=production
pnpm build`, `pnpm format:check`, `pnpm pwa:compat-check`,
`pnpm migrations:destructive-check`, `pnpm test:migration:upgrade`, and
`node scripts/test-lifecycle-migration-upgrade.mjs`.

Database setup: `pnpm db:up && pnpm db:wait && pnpm db:test:reset && pnpm
db:test:migrate`. Integration/security/performance/reconciliation used
`NODE_ENV=test`, `DATABASE_URL=postgresql://care:care_local@localhost:54329/care_test`,
`RELEASE_SHA=ci`, `OUTBOX_ENABLED=false`, the repository CI session/CSRF/auth-throttle
secrets and a 32-character `d` cursor secret. Commands: `pnpm test:integration`,
`pnpm test:security`, `pnpm seed:performance`, `pnpm test:performance`,
`pnpm maintenance:reconcile`. Fullstack adds `FULLSTACK_E2E=1` and runs
`pnpm exec playwright test --project=fullstack`.

Browser verification: `pnpm exec playwright test --workers=3` and
`pnpm exec playwright test --project=visual --workers=3`. Linux uses the existing
`care-visual-check:x64` image with explicit `--platform linux/amd64`, Node 22.23.2,
pnpm 11.8.0 and Playwright 1.62.1, isolated `/tmp/care-lifecycle-linux`, frozen
install/Prisma/production build, then `pnpm exec playwright test --project=visual
--workers=3 --timeout=60000` twice without updates after baseline generation.
Only affected baseline families were regenerated; no thresholds were loosened.

Directory scanner: `docker run --rm -v "$PWD:/repo" -w /repo
zricethezav/gitleaks:v8.24.3 dir /repo --config=/repo/.gitleaks.toml --redact`.
`pnpm security:audit` failed as documented above; `git diff --check` passed.
Local logs are under `/tmp/care-lifecycle-*.log`. No deployment/container-image
parity or hosted gate is claimed; complete pre-commit parity is still required
before a future authorized commit.

## Previous session reference

| Attribute | Current status                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------- |
| Date      | 8 September 2026                                                                               |
| Objective | Responder dashboard and create-flow UI polish (seven product-owner corrections)                |
| Branch    | `feat/ui-tuning-8-sep` (fresh from `staging`)                                                  |
| Phase     | Phase 13 `in_progress`; hosted acceptance remains open                                         |
| Decision  | ADR-0043; PRD §18.8.3 and §12.1/§12.2/§15.4 amendments                                         |
| Delivery  | Local parity complete; commit/push/PR not yet performed — awaiting explicit user authorization |

## UI polish batch — 8 September 2026

Implemented seven display-layer corrections with no API/schema change (`openapi:check` byte-stable):

1. Photo guidance unified into one `(i)` block below the picker: `JPG, PNG, atau WebP · maksimum 10 MB per file.` above `Foto harap mengikuti aturan ATSG ya teman-teman.`, identical styling (`media-input__guidance`/`media-input__hint`; `media-input__note` and `atsg-photo-guidance` CSS removed, element id preserved for `aria-describedby`).
2. Private "Simpan & Analisis" is disabled until identity choice AND contact consent are set (`privacyComplete` in `CreateVoicePage`), with an `aria-live` hint; `useDraftWizard.saveAndProcess` keeps click-time consent validation.
3. Private destinations render as `Komite` via `PRIVATE_ROUTE_LABEL` (formatters.ts): create route row, preview route row, `VoiceHero` PIC line, and the Union Head work-items description.
4. Forced-password "Kembali ke login" uses bold cobalt `auth-back--login`; ordinary "Kembali" stays ghost.
5. Dashboard basis tab `Pelaporan`; summary heading/name `Ringkasan Voice` for both tabs.
6. Dashboard hero: avatar, Buat Voice orb, `Operasional Responder` badge, and the `dashboard-context` metadata line removed; read-only chip retained; `dashboard-context` CSS removed. Offline staleness remains covered by the body Alert.
7. Scope verification in e2e moved to `.dashboard-org-summary` (same `scopeLabel` source) and basis-tab `aria-pressed`; `MemberHomePage` legacy blocks in `HomePage.tsx` are unreachable and untouched.

Key files: `apps/web-voice/src/features/home/DashboardHome.tsx`, `features/create/CreateVoicePage.tsx`, `features/create/useDraftWizard.ts`, `features/create/DraftPreviewPage.tsx`, `components/VoiceHero.tsx`, `features/work/WorkItemsPage.tsx`, `lib/formatters.ts`, `App.tsx`, `styles.css`; specs `dashboard.spec.ts`, `dashboard.visual.spec.ts`, `voice-consent.spec.ts`, `voice-consent.visual.spec.ts`, `workforce.visual.spec.ts`, `workforce-journeys.spec.ts`, `a-workforce-fullstack.spec.ts`.

### Local validation commands and results

Node 22.23.2 / pnpm 11.8.0; Docker PostgreSQL `care_test` at 54329; CI-safe test env as documented below. Passed: clean-artifact frozen install (six `dist` removed), `db:generate`, `security:audit` (3 moderate, 0 High/Critical), `format:check`, `lint`, `typecheck`, `test:unit` (API 82, frontend-core 15, Admin 2, workforce 83), `migrations:destructive-check origin/staging`, `openapi:check` (byte-stable), `test:integration` (84), `test:security` (14), `seed:performance` + `test:performance` (organization dashboard p95 **317 ms**, 150 requests / 50 concurrent, 50,000 Voices), `maintenance:reconcile` dry-run (all zero), `NODE_ENV=production pnpm build`, `pnpm pwa:compat-check` (main gzip 139392 bytes), mocked Playwright suite **292 passed** (Chromium, PWA, push, legacy iOS; +1 new privacy-gating test), `FULLSTACK_E2E=1 … --project=fullstack` **4 passed**, `docker compose config --quiet`, Gitleaks 8.24.3 directory scan (no leaks), `git diff --check`.

Visual baselines: deleted affected PNGs only, regenerated with `--update-snapshots`, inspected representative images (manager/union home 360, dashboard default-pic 1440, union-head 360, password change 360, private-consent-false 360), then verified twice without updates on **darwin** (116/116) and canonical **Linux x64** (Docker `--platform linux/amd64`, image `care-visual-check:x64`, Node 22.23.2, pnpm 11.8.0, Playwright 1.62.1, one worker, 60-second deadline; 116/116 twice). Regenerated sets: all 17 dashboard scenarios × 3 widths × 2 platforms, `workforce-manager-home-360`, `workforce-leadership-home-360`, `workforce-union-home-360`, `workforce-manager-dashboard-1440`, `workforce-union-private-1440`, `workforce-union-private-inbox-360`, `workforce-password-change-360`, `workforce-password-defer-360`, `workforce-create-private-form-360`, `workforce-create-composer-360`, `workforce-create-general-form-360`, `workforce-create-empty-location-360`, `workforce-create-review-private-360`, `private-consent-{false,true}-360`, `private-legacy-preview-360` (per platform where suffixed). Deployment/container parity was not rerun: no deploy script, workflow, or Dockerfile input changed in this diff.

Runtime cleanup completed: `pnpm db:down` stopped the Docker PostgreSQL stack; the x64 visual container and the temporary repo copy under `/private/var/folders/.../T/opencode/care-visual-x64` were removed; no preview/test servers remain. Commit/push and PR to `staging` require explicit user authorization per the standing delivery process; hosted CI monitoring preference remains no-monitoring unless stated otherwise.

## Previous session reference

## Dashboard scope consistency — current session

Implemented explicit OWN/PARENT/GLOBAL scope resolution, permitted selection options separate from overview buckets, Section Head own/department aggregation, Department Head own/division, Default PIC exact mappings, and Division Head own/global. Switching scope clears organization URL state; non-organization filters remain. API validation rejects peer units and their descendants. Aggregate reads share a REPEATABLE READ transaction. Browser refresh shares Jakarta date bounds for view/preview, advances relative ranges, cancels abandoned requests and separates failures. Stable category ids and deterministic bucket ordering preserve rendering integrity.

Key changes: organization dashboard resolver/controller/OpenAPI/generated client; workforce DashboardHome, date utilities and API abort signals; integration/performance/browser/full-stack fixtures and tests. Source screenshots in untracked `tmp/` are preserved and are not delivery artifacts.

Validation (Node 22.23.2, pnpm 11.8.0; Docker PostgreSQL care_test at port 54329):

- `pnpm db:up`, `pnpm db:wait`, `pnpm db:test:reset`, `pnpm db:test:migrate`: passed, all ten existing migrations; no new migration.
- `pnpm test:unit`: API 82, UI 26, frontend-core 15, Admin 2, workforce 83 passed (208 total).
- `pnpm test:integration`: final rerun 84 passed; focused organization suite 22 passed, including both-basis 12 → 17 → 12, sibling/descendant denial, mapped-PIC ancestor navigation, own/parent/global policies and concurrent insert snapshot consistency.
- `pnpm test:security`: final rerun 14 passed.
- `NODE_ENV=test DATABASE_URL=<Docker care_test> pnpm seed:performance`, `pnpm test:performance`: two passed; mixed Manager/Director/Division Head global workload p95 333 ms, 150 requests / 50 concurrent, 50,000 Voices.
- `pnpm openapi:generate`: passed; SHA-256 before/after a second generation matched for OpenAPI and generated client. `pnpm typecheck`, `pnpm lint`, full build and subsequent affected-app builds passed.
- `pnpm pwa:compat-check`: latest passed (main gzip 139322 bytes). Relative calendar validation also protects the legacy General browse from issuing broad requests for invalid dates.
- `pnpm test:frontend:e2e --workers=2`: 289 passed, including existing Chromium, WebKit legacy, PWA, push and visual suites. After final date guard and fixture adjustments, dashboard browser/visual rerun passed 62 tests; after adding metadata freshness coverage, current focused Chromium dashboard suite passed 12 tests.
- `FULLSTACK_E2E=1 NODE_ENV=test DATABASE_URL=<Docker care_test> RELEASE_SHA=ci SESSION_HASH_SECRET=ci-session-hash-secret-32-characters SESSION_CSRF_SECRET=ci-session-csrf-secret-32-characters AUTH_THROTTLE_SECRET=ci-auth-throttle-secret-32-characters CURSOR_SIGNING_SECRET=dddddddddddddddddddddddddddddddd OUTBOX_ENABLED=false pnpm exec playwright test --project=fullstack`: final rerun 4 passed. The manager journey creates and cleans 16 extra Voices and verifies 12 → 17 → 12 for both bases, reload and history against the actual API/database.
- Darwin dashboard visual baselines regenerated for 17 scenarios at 360/768/1440 and verified without updates. Representative Section Head mobile, Department Head overview desktop and Division Head global tablet images were inspected. Section Head fixture now represents an actual named section rather than an impossible unassigned bucket in OWN scope.
- Linux x64: pinned Node/pnpm and frozen install, Prisma generation and build passed in Ubuntu-based `care-visual-check:x64`. Focused browser suite 11 passed and final Section Head visuals 3 passed without updates. Full canonical visual baselines regenerated 51/51, then verified 51/51 without updates (one worker, 60-second test deadline for x64 emulation).

Initial test corrections: the Section Head assignment-only expectation was updated for the accepted organization cohort; browser comparison now uses innerText consistently. The CommonJS full-stack runner required an absolute package resolver instead of import.meta. Two Linux visual captures timed out while an emulated container was paused for a local dependency-cache snapshot; the canonical rerun uses one worker and a 60-second test deadline, retaining the original 1% pixel tolerance and screenshot assertion timeout. No API permission or performance threshold was relaxed.

The selectors also detect a changed server-selected organization during live polling, refresh metadata, and disable stale choices until the metadata matches. A browser regression simulates a master update while the page remains open.

Current dashboard suite also passed 12/12 on WebKit using a temporary config with the Desktop Safari device and the same test file. Representative final Linux baseline images were inspected. Runtime cleanup completed: `pnpm db:down` stopped the session-started PostgreSQL stack, all task visual containers exited, and the temporary `care-dashboard-visual-runtime:scope-fix` image was removed. No task-started app/test servers remain on ports 3000/4173/4174. Implementation validation was followed by the complete pre-commit parity below. Logs for this session are in `/tmp/care-dashboard-*.log` and are not repository deliverables.

## Delivery validation — 7 September 2026

User authorized commit/push on `fix/pic-dashboard-data` and a PR to `staging`, explicitly without hosted CI monitoring. Inspected all three workflows; rehearsal is manual and reusable deployment is not invoked by this PR. No merge or hosted deployment is authorized or claimed.

Fresh pre-commit parity used Node 22.23.2 / pnpm 11.8.0, removed the six workspace `dist` directories before frozen installation, and used Docker PostgreSQL `care_test` at port 54329. Safe CI environment: `NODE_ENV=test`, `RELEASE_SHA=ci`, `OUTBOX_ENABLED=false`, CI session/CSRF/throttle secrets and the 32-character `d` cursor secret documented above. Candidate tracked changes were staged before `openapi:check`; original untracked `tmp/` screenshots remain excluded.

Passed in workflow order: `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm security:audit` (3 moderate, zero High/Critical), `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test:unit` (208), `pnpm test:openai:smoke`, `pnpm migrations:destructive-check origin/staging`, `pnpm --filter @care/api prisma:migrate:deploy`, `env -u DATABASE_URL pnpm test:migration:upgrade` (four harnesses, Docker psql), `pnpm test:integration` (84), `pnpm test:security` (14), `pnpm seed:performance`, `pnpm test:performance` (2; p95 **324 ms**, 150 requests / 50 concurrent), `pnpm maintenance:reconcile`, `pnpm openapi:check`, `NODE_ENV=production pnpm build`, `pnpm pwa:compat-check` (139322 bytes main gzip), `pnpm exec playwright install --with-deps chromium webkit`, `pnpm exec playwright test --workers=2` (**291 passed**, no snapshot updates), `FULLSTACK_E2E=1 pnpm exec playwright test --project=fullstack` (**4 passed**), `docker compose config --quiet`, and `git diff --check`.

Also passed: previous `origin/staging` Prisma schema deploy followed by candidate deploy/status on separate Docker `care_release_upgrade`; `pnpm deployment:validate`; `pnpm security:exceptions:check`; pinned Actionlint 1.7.7, ShellCheck 0.11.0 and Hadolint 2.14.0 over the exact workflow paths; inference Compose config and Python syntax; Ubuntu bootstrap `--check`; `bash deploy/tests/deployment-scripts.sh` in Linux Docker with real `flock` (including the intentional provider-failure scenario). Production Compose `build --pull`, migrate/bootstrap, startup/readiness, release/routing/CSP/auth boundaries, non-root/private database port and persistence checks passed for all five services. Trivy 0.70.0 filesystem and all five freshly built runtime images passed at HIGH/CRITICAL using the committed exact exception file. Gitleaks 8.24.3 directory scan passed with zero leaks.

Commands and output are preserved locally in `/tmp/care-delivery-{quality,deployment,harness,migration,containers,trivy,gitleaks}.log`; runner scripts are `/tmp/care-ci-{quality,quality-rest,deployment-checks,containers,scans}.sh`. No scanner exceptions or test thresholds were changed. `pnpm db:down` and production Compose shutdown completed; no task containers or listeners on 3000/4173/4174 remain. Hosted CI/CodeQL/dependency-review results are not claimed and will not be monitored per user instruction.

## Previous session reference

## Organization dashboard corrections — 7 September 2026

Product decisions (confirmed with the product owner): organization dashboard aggregates return real numbers with **no small-cohort privacy threshold**, and unassigned/unidentified organization rows render as **one** row per meaning. Implementation:

- `apps/api/src/voices/dashboard.ts`: removed the `inaccessible` detail-scope count, `protectedCohort`, per-dimension `safe()` withholding, `suppressedDimensions`/`suppression` response fields and the `previousOutside` gate; `previousTotal` is computed directly; unknown organization buckets merge by stable ids (`section-unassigned`, `section-unknown`, `organization-unknown`, Private `unassigned`/`previous-union`) with summed values. `OrganizationDashboard` no longer depends on `PolicyService`.
- `apps/api/scripts/dashboard-openapi.ts`: `DashboardView` drops `protected`/`suppressedDimensions`/`suppression`, `total` is a non-nullable integer; generated OpenAPI/client regenerated and byte-stable (deterministic regeneration verified by SHA-256 before/after).
- `apps/web-voice`: `DashboardHome.tsx` removes all protected/suppressed branches and the `Protected` component, filters zero-value severity rows, removes the `dashboard-trend-note` and `dashboard-inbox__note` paragraphs; `TrendCard.tsx` renders no caption for `previousTotal === 0` (the "Belum ada Voice pada periode sebelumnya" text is gone; the "+n% vs periode sebelumnya" badge remains); `styles.css` drops `dashboard-protected`, `dashboard-trend-note`, `dashboard-inbox__note` rules. The legacy monitoring homepage and General browse suppression (separate contracts) are untouched.

The reported "Belum ditugaskan ke section" pile-up was duplicate-labeled per-department unknown buckets colliding as React list keys; the backend merge plus stable ids removes it. Regression coverage: integration tests `returns small cross-detail cohorts as real numbers without suppression` and `merges unknown organization rows into one bucket across departments and switches`; e2e `repeated level switches keep one unassigned row, filter zero severity, and drop helper texts`.

### Local validation commands and results

Pinned Node 22.23.2 / pnpm 11.8.0. CI-equivalent secrets used `ci-*-32-characters` values; Docker test DB `care_test` on port 54329. Passed: frozen install, `db:generate`, `security:audit` (3 moderate, 0 High/Critical), `format:check`, `lint`, `typecheck`, `test:unit` (API 82, workforce 82, Admin 2, UI 26, frontend-core 15), `test:openai:smoke`, `migrations:destructive-check` (current + `origin/staging`), all four migration-upgrade harnesses, `test:integration` 75/75, `test:security` 14/14, `seed:performance`, `test:performance` (organization dashboard p95 **327 ms** / 150 requests / 50 concurrency — improved by removing the detail-scope count), `maintenance:reconcile` dry-run (all zero), deterministic OpenAPI regeneration, `NODE_ENV=production pnpm build`, `pwa:compat-check` (main gzip 138489 bytes), Playwright Chromium/WebKit install.

Playwright: full mocked suite **283 passed** (282 existing + 1 new) with 2 workers; visual baselines regenerated for all 17 dashboard scenarios at 360/768/1440 on **darwin** and canonical **Linux x64** (Docker `--platform linux/amd64`, Ubuntu 22.04.5, Node 22.23.2, Playwright 1.62.1 — installed inside `mcr.microsoft.com/playwright:v1.62.1-jammy`), verified twice without updates; representative PNGs inspected (single unassigned row, no helper texts, severity/category/trend visible). The `protected` scenario and its six PNGs were replaced by `unknown-section`. `FULLSTACK_E2E=1` fullstack 4/4.

Deployment parity: Compose config, Actionlint 1.7.7, ShellCheck 0.11.0 (digest-pinned), Hadolint 2.14.0, inference Compose/Python syntax, Ubuntu bootstrap `--check` contract, `deployment:validate`, `security:exceptions:check`, Gitleaks 8.24.3 directory scan (no leaks), `git diff --check`. Linux x64 deployment harness (Docker ubuntu 22.04 + docker CLI/compose plugin + host socket) passed with real `flock`. x64 production Compose build (`--pull`), migrate/bootstrap, release/routing/CSP/auth-boundary/non-root/private-port/persistence checks passed; Trivy 0.70.0 filesystem (with committed `.trivyignore`) and all five runtime images at HIGH/CRITICAL: zero findings. Production-like stack was shut down with `compose down -v` and `/tmp/care-staging` removed; the development Docker database was stopped with `pnpm db:down`. No application, preview or test servers remain. Hosted checks are not monitored per instruction.

### Previous session reference

## CI performance correction — 7 September 2026

PR #34 run `34071476255` failed only the organization dashboard performance test (4,518 ms p95); migration, container, deployment, secrets, dependency review and CodeQL jobs passed. The failure was reproduced on Linux x64 with application and PostgreSQL each limited to two CPUs (4,464 ms p95).

Replaced full-row materialized CTE / five scans with GROUPING SETS and combined total/date-bounds/unresolved counts. EXPLAIN ANALYZE improved from 84.8 ms with 9,864 temporary reads / 2,466 writes to 27.2 ms with no temporary I/O. Full workload improved to 2,460 ms p95 for 150 requests / 50 concurrency. Threshold remains 3,000 ms; schema, API, permissions and baselines are unchanged. Added real PostgreSQL bucket-consistency regression for nullable category and section.

Correction parity passed: clean-artifact frozen install/Prisma generation/audit/format/lint/typecheck/unit/OpenAI smoke, staging-relative destructive check and four upgrade harnesses; integration 75/75, security 14/14, performance 2/2, reconciliation, generated OpenAPI check, production build/PWA compatibility, browser 282/282 without snapshot updates and full-stack 4/4. The full quality run measured 1,636 ms p95 with PostgreSQL limited to two CPUs; the dedicated two-CPU Linux reproduction remains the comparable 2,460 ms result. Previous-staging-to-current migration/status, deployment validators, Actionlint/ShellCheck/Hadolint, inference syntax, Ubuntu bootstrap, real-flock Linux harness, x64 production Compose build/routing/non-root/persistence, Gitleaks directory scan and Trivy filesystem/all five images passed. No HIGH/CRITICAL findings or scanner exceptions were added. Task-started stacks are shut down before delivery. Original no-monitoring preference remains in force after pushing the correction; this inspection was explicitly requested to diagnose the failed run.

## Organization dashboard — 7 September 2026

Operational dashboards replace the monitoring homepage content while preserving the shell, identity hero and ordinary Member homepage. General defaults to handling organization with a reporter switch; Union has isolated Private/General URL state. KPI, filters, dense time series, privacy states, scoped preview and personal reporting sections use the generated API contract. Mobile filters are three compact rows: basis/reset, an organization summary opening an accessible sheet, and area/period/advanced filters. Desktop retains inline cascading hierarchy.

Key implementation paths: `apps/api/src/voices/dashboard.ts`, `voices.service.ts`, `voices.controller.ts`, `apps/web-voice/src/features/home/DashboardHome.tsx`, `PersonalVoiceSection.tsx`, `apps/api/scripts/dashboard-openapi.ts`, and the new dashboard integration/performance/browser suites. ADR-0042 and PRD §18.8 explain scope, default PIC primary mapping, privacy and lifecycle decisions.

Migration `20260907090000_dashboard_handling_projection` is additive. Deploy it before the application. Backfill uses handover/route evidence and memberships effective at assignment; unresolved historical organization remains explicitly unknown. Master updates do not rewrite Voice history. Backfill is idempotent and reports mapped/unresolved counts. Existing handover/contact migration harnesses now apply only migrations preceding their target, so later migrations cannot run before their dependencies.

Application and container validation are complete locally; commit/PR delivery is authorized. No hosted CodeQL, dependency review, deployment or acceptance result is implied. Follow the user's explicit no-monitoring instruction for this delivery.

### Local validation commands and results

Pinned Node 22.23.2 and pnpm 11.8.0 were used. Ignored application/package `dist` directories were removed before the ordered quality run. Safe CI environment values were used with `NODE_ENV=test`, `RELEASE_SHA=ci`, `OUTBOX_ENABLED=false`, and the Docker-managed `care_test` database; no host PostgreSQL service is required.

- `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm security:audit`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`: passed. Format/lint/typecheck passed again after the compact-filter and test refinements.
- `pnpm test:unit`: API 82, workforce 82, Admin 2, UI 26, frontend-core 15 passed. `pnpm test:openai:smoke` passed with the mock provider.
- `pnpm migrations:destructive-check` and `pnpm migrations:destructive-check origin/staging`: passed. Fresh migrate deploy, previous-staging schema deploy → current deploy → migrate status passed on a separate disposable database.
- `env -u DATABASE_URL pnpm test:migration:upgrade`: all four upgrade harnesses passed using Docker psql. Historical handling section and idempotent backfill assertions passed.
- `pnpm test:integration`: 74/74 passed. An initial 73/74 run exposed the existing import cleanup race: confirmation commits before raw-file deletion; the test now polls the actual eventual deletion instead of assuming synchronous cleanup.
- `pnpm test:security`: 14/14 passed. `pnpm seed:performance` and `pnpm test:performance`: 2/2 passed on 50,000 Voices / 10,000 accounts. Dashboard mixed Manager/global Director and handling/reporter p95 was 1,151 ms over 150 requests at 50 concurrency (target ≤3,000 ms). `pnpm maintenance:reconcile` dry-run passed with no orphan counts.
- `pnpm openapi:check`: generated contract byte-stable against staged generated output. `NODE_ENV=production pnpm build`, `pnpm pwa:compat-check`, and `pnpm exec playwright install --with-deps chromium webkit`: passed.
- `pnpm exec playwright test --workers=2`: 282/282 passed without snapshot updates. `FULLSTACK_E2E=1 pnpm exec playwright test --project=fullstack`: 4/4 passed against the API and Docker database.
- New dashboard PNGs cover 17 scenarios at 360/768/1440 on darwin and canonical Linux x64 (102 new images). Four existing monitoring homepage baselines were updated. Representative mobile/desktop/Union/protected images were inspected, compact mobile filters reviewed, and `pnpm exec playwright test e2e/dashboard.visual.spec.ts e2e/dashboard.spec.ts --workers=2` passed 54/54 on Linux without updates. The compact-sheet Axe test uses reduced motion to avoid testing an intermediate animation opacity.
- `pnpm deployment:validate`, `pnpm security:exceptions:check`, Compose config, Actionlint 1.7.7, ShellCheck 0.11.0, Hadolint 2.14.0, inference Compose/Python syntax and Ubuntu bootstrap contract passed. `pnpm test:deployment` ran inside Linux with real `flock` and passed.
- Gitleaks 8.24.3 directory scan passed with no leaks. Trivy 0.70.0 filesystem/secret/misconfiguration and the five native runtime images passed at HIGH/CRITICAL using the committed exact ignore policy. Canonical Linux x64 production Compose build with `--pull`, migration/bootstrap, release/routing/header/non-root checks and persistent database/media restart checks also passed. All five x64 images returned zero HIGH/CRITICAL findings. An initial npm network failure required a retry; no dependency or scanner policy was relaxed.

Runtime cleanup: production Compose stacks were shut down by their test harness, and `pnpm db:down` stops the task-started development database before delivery. No application/test servers are retained. Hosted checks are intentionally not monitored.

## Previous session reference

## Archived quick resume guide — verified 6 September 2026

Read this guide and the latest Session Outcome first. Earlier work is condensed into the reference index below; consult the linked ADRs and Git history only when needed. The top status table and `.agent/implementationPhases.md` describe current progress; `.agent/rules.md` and `.agent/PRD.md` remain authoritative for process and product behavior.

### Workspace and scope to preserve

- Start with `git status --short` and `git branch --show-current`. The current password-defer/copy/baseline/container changes are on `feat/visual-improvements-1`; the user explicitly authorized commit, push, and a PR to `staging`, but requested that hosted checks not be monitored after the PR is opened. Local validation is not hosted acceptance.
- `.design/dashboard-home-v2/` is preexisting unrelated untracked work. Do not stage, delete, or regenerate it as part of these fixes.
- Union General viewing is deferred. Local seeded-account success did not explain the reported issue. Resume investigation only when requested; first distinguish a failed request from an empty filtered result. `features/general/GeneralBrowsePage.tsx` is the entry point. No fix for that flow is included here.
- Phase 13 hosted acceptance remains open. Local test success is not deployment completion or full pre-commit parity. Consult the actual target-branch workflows and `.agent/rules.md` before committing.

### Code map for the current work

Paths in this table are repository-relative.

| Area                                   | Start here                                                                                                  | Important relationship                                                                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workforce routing/auth gates/password  | `apps/web-voice/src/App.tsx`                                                                                | Auth bootstrap must resolve before redirects; normal password back returns to Account, forced-password back logs out.                                                               |
| Shared auth/transport/cache            | `packages/frontend-core/src/auth.tsx`, `transport.ts`, `cache.ts`                                           | Preserve session-scoped queries, credentials/CSRF, cache clearing and capability gates.                                                                                             |
| Workforce API adapter                  | `apps/web-voice/src/workforce-api.ts`                                                                       | Connects page operations to the generated contract client.                                                                                                                          |
| Create/save/analyze/review             | `apps/web-voice/src/features/create/useDraftWizard.ts`, `CreateVoicePage.tsx`                               | Persist normalized actual form values and expectedVersion; use server-returned draft data/version. First photo upload can create the draft.                                         |
| Shared confirmation and direct preview | `apps/web-voice/src/features/create/ReviewParts.tsx`, `DraftPreviewPage.tsx`                                | Both review entrypoints must retain matching consent checks and compact wrapping. Success receipt is a separate `SubmittedVoicePage.tsx`.                                           |
| Detail identity/conversation           | `apps/web-voice/src/components/VoiceHero.tsx`, `features/voice/VoiceDetailPage.tsx`, `ConversationPage.tsx` | Identity depends on DTO audience, not the logged-in role; check Closed layout as well.                                                                                              |
| Assignment and closure                 | `apps/web-voice/src/components/ActionPanel.tsx`                                                             | Assignment owns its Dialog, fixed footer and scroll body; closure allows zero photos but requires a note.                                                                           |
| Dialog primitives and styling          | `packages/ui/src/overlays.tsx`, `apps/web-voice/src/styles.css`                                             | Assignment uses optional `className` and scoped `.assignment-dialog` CSS; avoid changing every overlay to fix one screen. Check later CSS overrides before editing an earlier rule. |
| Voice API and schemas                  | `apps/api/src/voices/voices.service.ts`, `voice.contracts.ts`                                               | Draft validation, atomic submission, consent snapshots and audience-specific serialization live here.                                                                               |
| Database and generated contracts       | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/scripts/enrich-openapi.ts`        | Change source schemas/enrichment, then generate `apps/api/openapi.json` and `packages/contracts/src/generated.ts`; do not hand-patch generated output.                              |

Private contact consent is separate from identity permission. Drafts may omit consent, but Private submission requires true from the saved draft. Server snapshots are immutable, nullable for historical/General Voices, and restricted to reporter/Admin detail; never add identity hints to anonymous Union responses or consent fields to AI inputs/hashes. See ADR-0038 for the full contract and ADR-0039 for assignment layout decisions.

### Session-scoped workforce password defer and copy polish — 6 September 2026

Added `POST /api/v1/auth/defer-password-change` through controller/service, restricted-session allowlist, OpenAPI enrichment, generated client, shared transport and auth cache. It accepts only an authenticated `WORKFORCE` session with CSRF, updates only that current session from restricted to unrestricted, and emits `PASSWORD_CHANGE_DEFERRED` once on the actual transition. The persistent account flag, sibling sessions, password, and push subscriptions are untouched; therefore logout/new login restores the gate until a real password change. Union and CARE Admin receive default-deny and never see `Lain kali`.

The forced-password screen now has primary `Simpan password` and secondary `Lain kali`; per the final user direction there is no “Permintaan ini akan muncul…” helper. Its policy helper says `Password minimal 6 karakter dan tidak boleh sama dengan username dan password sebelumnya`. Failed edits remain on the page with safe, state-specific alerts for confirmation mismatch, incorrect current password, reuse, rate limiting/offline, and unknown failure; an incorrect current password no longer invalidates the valid login session. Login says `Silahkan login sesuai petunjuk.` Create Voice uses the approved General/Private descriptions, `Isi Voice` as visible and accessible composer label, and `Contoh: Welding 2, Toilet Selatan` as the location placeholder. Existing CARE tokens were retained; long choice text, mobile spacing, touch targets, keyboard/loading/error behavior and no-overflow coverage were refined without changing Voice authorization.

Tests cover pre-defer denial, CSRF, workforce-only access, current/sibling session isolation, persistent account flag, idempotent audit, relogin restriction and permanent password change. Mocked browser coverage includes success/error/cache behavior, Union absence, Axe, focus/touch targets and 360/768/1440 overflow. The real full-stack journey proves defer → dashboard → logout → relogin gate → password change. Affected login/password/type/private-form baselines and new defer/empty-location/composer baselines were regenerated; Linux x64 canonical images used Ubuntu 22.04, Node 22.23.2 and Playwright 1.62.1, then passed without update. Representative PNGs were inspected visually.

Validation completed: OpenAPI generation byte-stable; lint, typecheck, production build, unit suites (API 79, UI 26, frontend-core 15, workforce 81, Admin 2), integration 62, security 14, PWA compatibility, migration upgrade/destructive checks and Compose config passed. Default Playwright produced 223/226 initially: two intentionally stale Private Voice baselines and one service-worker timing flake. Both baselines were delete-first regenerated and the PWA test passed immediately in isolation. After the final password-copy/error additions, a four-worker rerun was interrupted by host resource starvation across unrelated Chromium and WebKit fixtures; every failed file then passed in isolation (63/63 Chromium and 5/5 WebKit), and the stable final complete run passed 228/228 without updates using two workers. Full-stack passed 3/3 on the final rerun; an immediately preceding run had an unrelated Admin import polling timeout while the new workforce journey passed. `pnpm audit --audit-level high` passed with three Moderate and zero High/Critical; Gitleaks 8.24.3 found no leaks. No schema change or migration was required.

PR preparation was explicitly authorized after implementation. Target `origin/staging` remained at `6c1cb51f`. Frozen install, Prisma generation, OpenAI smoke, staging-relative destructive migration check, deployment/runtime validation, security exception validation, Compose config, Actionlint, ShellCheck, Hadolint, inference syntax, Ubuntu bootstrap contract, Linux deployment harness (including real `flock`), performance fixture/test, and reconciliation all passed. The required production Compose build with `--pull` then failed in the unchanged `deploy/postgres/Dockerfile`: Alpine resolution offered `libuuid-2.42.1-r0`, conflicting with the inherited exact `libuuid@care-security=2.42.3-r0` pin. This is the existing Phase 13 container blocker, not a regression from this feature. Because `.agent/rules.md` forbids committing while a mandatory CI-equivalent gate fails, no commit, push, or PR was created; container-pin remediation requires separate scope or an explicit process decision. Trivy image scans could not run because the required images were not produced.

The user subsequently authorized the narrow container remediation. Stable Alpine v3.24 package probes expose patched `libuuid 2.42.3-r1` on both Linux x64 and ARM64. ADR-0041 advances the exact pin in PostgreSQL and both nginx runtimes and removes the temporary tagged edge repository; base-image digests and other patched-library pins remain unchanged. A pulled Linux x64 production Compose build succeeded for all five images. Migration/bootstrap, readiness, release metadata, SPA fallback, auth boundary, manifest/CSP, non-root execution, private PostgreSQL port, and database/media persistence checks passed. Trivy 0.70.0 filesystem/secret/misconfiguration scanning and all five image scans reported zero HIGH/CRITICAL findings; the three Alpine runtime images were directly verified at `libuuid-2.42.3-r1`. Task-started containers and temporary staging/Trivy directories were removed afterward.

### Fast, reliable verification

- Runtime: root `package.json` pins pnpm 11.8.0 and Node `>=22.23.0 <23`; this session used Node 22.23.2. Use root scripts rather than inventing package commands.
- Playwright runs **production preview builds**, not source/dev servers. Run `NODE_ENV=production pnpm build` after application changes before browser checks. Workforce preview is 4173 and Admin is 4174; stale reused preview servers/builds can test old code.
- `pnpm exec playwright test --workers=4` runs the default mocked Chromium, visual, PWA, push and legacy WebKit projects. It does **not** run the real API fullstack project. Latest result: 219 passed; the subsequent visual-only run passed 62 tests.
- Focused entrypoints: `e2e/assignment-scroll.spec.ts`, `e2e/assignment-scroll.visual.spec.ts`, `e2e/voice-consent.spec.ts`, `e2e/voice-consent.visual.spec.ts`, `e2e/workforce-legacy.spec.ts`. Shared fixtures/routes are in `e2e/helpers/mock-api.ts`; preserve stateful draft versions and consent when extending mocks.
- CI visual parity requires **Linux x64**, not native ARM64 Docker on Apple Silicon. Use `docker run --platform linux/amd64 …`, verify `node -p process.arch` prints `x64`, and match Node 22.23.2 / Playwright 1.62.1 / Ubuntu 22.04. The affected specs use `visual-platform.ts` to select `linux-x64`, `linux-arm64`, or `darwin` images.
- Baselines live beside specs in `*-snapshots/` directories. Build first, delete only affected PNGs, generate with `--update-snapshots`, inspect images, then run twice without updating. Do not loosen thresholds. Use reduced motion for deterministic overlay accessibility checks; wait for the intended state rather than measuring an animation frame.
- Candidate queries can reuse cached data. For a fetch-failure test, install the error route before the first fetch or start with a fresh page/session; otherwise cached successful results can hide the failure fixture.
- Real API E2E requires `FULLSTACK_E2E=1`, the CI test environment, a built API, and migrated disposable Docker DB. `playwright.config.ts` forces one fullstack worker; global setup seeds the Admin baseline. Read the workflow for the complete environment rather than reusing stale shell values.
- Port 3000 belonged to an unrelated supplier-henkaten service during this session. Verify port ownership before fullstack runs; never stop an unrelated service. A prior successful temporary port-4300 workaround required consistent API, test and proxy substitutions, all restored afterward; there is no committed alternate-port feature.
- `pnpm db:up`, `db:wait`, `db:verify`, `db:test:reset`, `db:test:migrate` operate the Docker test setup (host port 54329). Reset only the disposable test database. The production-like local stack is a different workflow: `pnpm local:up/status/logs/down`; never source or print its `.env.local` secret store.
- `pnpm openapi:check` regenerates and compares against Git HEAD. Intentional uncommitted generated changes therefore make it fail even if generation is deterministic. Compare before/after hashes to investigate determinism, but still require the ordinary workflow gate before delivery.
- `pnpm pwa:compat-check` inspects built artifacts. Legacy WebKit coverage matters: Chromium success alone has missed layout defects here. Keep API/private data network-only and Admin free of workforce PWA behavior.
- Stop only task-started servers and run `pnpm db:down` after DB verification. At this handoff the CARE database/network, production-like stack, and preview/test processes are stopped. Temporary staging and Trivy directories were removed.

## Session Outcome

### Staging x86-64 package-source correction — 5 September 2026

Run `33960410199` passed quality but could not build the web runtime: stable Alpine v3.24 offers patched libuuid on aarch64 while its x86_64 index still exposes 2.42.1-r0. The prior ARM-only install/scan did not establish CI package availability. The runtime Dockerfiles now add a tagged `@care-security` edge/main source and request exactly `libuuid@care-security=2.42.3-r0`; all other packages retain stable resolution. The x86_64 install probe upgraded only the four explicitly pinned libraries, with no additional dependency upgrades. Validate production package changes with `DOCKER_DEFAULT_PLATFORM=linux/amd64`, not the native Apple Silicon default. Remove the tagged source when the pinned stable base/repository supplies the patched version on both architectures. No scanner exceptions were added. Verification passed: three explicit amd64 image builds and Trivy High/Critical scans (zero findings), production Compose routing/health/non-root/persistence checks, Hadolint, format, Gitleaks and diff checks. Runtime containers were shut down afterward.

### Staging libuuid security correction — 5 September 2026

PR #32 is merged (`a29c3622`). Run `33956898087` passed quality, including visual/fullstack tests; the architecture correction is confirmed in hosted CI. The container job failed on seven newly reported High util-linux advisories in `libuuid 2.42.1-r0` inherited from the pinned Alpine image. Both web runtimes and PostgreSQL contain this package, so their existing explicit APK patch layers now pin `libuuid=2.42.3-r0`. No base digest, application code or scanner exception changes. Verify all affected images because CI stops scanning at the first failed image. Validation passed: all three rebuilt images scan clean at High/Critical with Trivy 0.70.0; production Compose migration/bootstrap, routing/headers, health, non-root users, private DB port and persistent DB/media restart checks; Hadolint, deployment config validation, format, Gitleaks and diff checks. Task-started runtime containers were removed after verification.

### PR #32 Linux architecture correction — 5 September 2026

Run `33955215596` exposed a missing part of visual parity: Docker on Apple Silicon defaults to Linux ARM64, while GitHub Ubuntu uses x64. An explicit `--platform linux/amd64` reproduction with Node 22.23.2 / Playwright 1.62.1 reproduced all thirteen failures, including the exact 1,848-pixel assignment and 24,950-pixel identified-detail differences from CI. The earlier OS-only correction was insufficient.

Affected tests now use `e2e/helpers/visual-platform.ts`: `linux-x64` for CI, `linux-arm64` for native Apple Silicon Docker, and the existing `darwin` snapshots for macOS. Existing PNGs are renamed without modification; sixteen x64 PNGs are generated and visually reviewed. Thresholds and production UI are unchanged. Future Linux baseline generation must explicitly match CPU architecture, not just distribution/browser version. Validation: explicit amd64 full frontend suite 219 passed, followed by 62 visual tests without updates; macOS visual suite 62 passed. Format, lint, typecheck, directory Gitleaks and diff checks passed. No production source changed; all other hosted jobs passed on the preceding commit. Test containers exit automatically (`--rm`).

### PR #32 visual CI correction — 5 September 2026

CI run `33936946016` passed all jobs except quality (13 visual failures) and its dependent release gate. Ubuntu reproduction confirmed the twelve new strict screenshot cases differed in text rasterization from macOS; the identified detail also failed in hosted CI. These snapshots now use explicit `darwin`/`linux` filenames. Existing macOS PNGs are retained except four text-only fixtures refreshed after runtime restoration; Linux PNGs are generated with Ubuntu 22.04 / Node 22.23.2 / Playwright 1.62.1, and thresholds are unchanged. Production application code is untouched. Generate and verify each affected baseline on its corresponding OS; a macOS pass is not Linux visual parity. Union General work remains deferred. Linux full frontend suite passed 219 tests and a second visual run passed 62 without snapshot updates. macOS visual verification passed 62 tests twice after the production rebuild. Format, lint, typecheck, PWA compatibility, directory Gitleaks and diff checks passed. Representative PNGs were inspected. No API/schema/runtime source changed; the prior complete pre-commit and hosted non-visual gates remain applicable to those unchanged files.

### Pre-commit verification and PR delivery — 5 September 2026

The target-branch CI workflow and reusable/manual deployment workflows were inspected. Build directories and TypeScript build caches were moved aside before verification. Changes were staged excluding `.design/dashboard-home-v2/`; OpenAPI generation was checked against the staged candidate. The user authorized commit/push and a PR to `staging`, explicitly without monitoring hosted checks. No merge or hosted deployment is authorized by this delivery.

Passed commands, in CI quality order: `pnpm install --frozen-lockfile`, `db:generate`, `security:audit` (three Moderate, zero High/Critical), `format:check`, `lint`, `typecheck`, `test:unit` (202), `test:openai:smoke`, `migrations:destructive-check`, API `prisma:migrate:deploy`, `test:migration:upgrade`, `test:integration` (59), `test:security` (14), `seed:performance`, `test:performance`, `maintenance:reconcile`, `openapi:check`, production `pnpm build`, `pwa:compat-check`, Playwright Chromium/WebKit install, `pnpm exec playwright test --workers=4` (219), fullstack project (3), Compose config and `git diff --check`. Docker DB used port 54329; migration fixtures used the Docker psql fallback. Fullstack used temporary port-4300 substitutions to avoid an unrelated service; all files were restored.

Additional passes: destructive check against `origin/staging`; previous-SHA Prisma deploy → current deploy/status on a separate disposable database; Actionlint 1.7.7, ShellCheck 0.11.0, Hadolint 2.14.0; inference Compose/Python syntax; `deployment:validate`; deployment harness on Linux (including real flock); `security:exceptions:check`; Ubuntu bootstrap contract. The production Compose workflow was executed through build/start/migrate/bootstrap/routing/headers/non-root/persistence checks. Directory Gitleaks 8.24.3 found no leaks. Trivy 0.70.0 filesystem and API/workforce/Admin/PostgreSQL/Caddy image scans found zero High/Critical using the committed exception policy. Task-started Compose stacks are shut down before delivery. Hosted CodeQL/dependency review and release acceptance are not claimed by these local results.

### Scrollable PIC assignment — 5 September 2026

The assignment sheet now has a bounded flex layout: its candidate list and optional reason scroll inside the body, while the title and action footer remain reachable. Search appears above five candidates, with a result count, selected-name summary, empty-search feedback, and retry on candidate loading failures. Assignment errors are displayed inside the dialog. Candidate queries run only while open; selection/search/reason reset after dismissal. Authorization, expectedVersion and idempotency are unchanged.

Changed files: workforce `ActionPanel.tsx` and scoped CSS; optional `Dialog.className` in shared UI; assignment functional/visual tests; existing assignment journey copy; legacy WebKit regression. Six new assignment PNGs cover list/selected states at 360/768/1440, and the existing assignment-sheet baseline was regenerated after a production build. PNGs were visually inspected. The functional suite also covers 390px, keyboard/focus, Axe, searching, retry and submitting the thirtieth candidate.

Union General investigation is **deferred at user request**. A temporary local real-API probe could open General Voices with all three seeded Union accounts, but this does not establish the cause of the reported environment issue. No Union General browse behavior was changed; the temporary probe is excluded from the repository. Private Union assignment remains covered because it shares the fixed dialog.

Validation: production build, typecheck, lint and unit suites passed. `pnpm exec playwright test --workers=4`: 219 passed. A subsequent `pnpm exec playwright test --project=visual --workers=3`: 62 passed without snapshot updates, following the full-suite visual pass. `pnpm format:check`, `pnpm pwa:compat-check`, and `git diff --check` passed. Directory Gitleaks v8.24.3 reported no leaks. `pnpm db:down` removed the CARE disposable database container/network; no Playwright or preview processes remained. Full clean-artifact/container pre-commit parity remains required before commit; no commit, push or deployment was performed. Phase 13 hosted acceptance remains open.

### Private contact consent and compact Voice confirmation — 5 September 2026

Implemented the audience-aware reporter label on responder detail/conversation and Closed headers; reporter self retains PIC, and Private identity remains consent-safe. The create/edit photo helper uses the exact ATSG wording. Private contact willingness is an initially unchecked, persisted checkbox below identity choices; its copy uses secondary gray and regular weight. Drafts can be saved without it, but both submit entrypoints and the server require consent. Atomic draft version updates prevent concurrent revocation/submission from consuming an outdated consent.

Confirmation cards now use compact 14px values, smaller icon plates and tighter rows with complete text wrapping. The AI/classification-source metadata is removed from both confirmation entrypoints; location completeness stays visible. Category names resolve from the immutable revision. Closure accepts zero to five photos, retaining the required note. Ordinary password changes return to Account; restricted sessions can return to Login through logout. Auth bootstrap now waits for session loading before deciding whether to redirect.

Migration `20260905100000_private_contact_consent` adds nullable columns to Draft/Voice without fabricating historical consent. Voice snapshots record boolean, server timestamp and wording version `v1`; only reporter/Admin detail serializers expose them. Consent does not enter provider inputs or classification/location hashes. The wizard now persists actual edited fields and expectedVersion, hydrates existing attachments, and targets the saved draft ID during the first upload.

Changed areas: API service/contracts/OpenAPI/generated client/Prisma migration; workforce auth, VoiceHero, create/review wizard, CloseDialog, scoped styles; stateful API mocks and regression/visual suites; PRD/roadmap/ADR. Existing untracked `.design/dashboard-home-v2/` was not touched or staged.

Validation performed:

- `pnpm install --frozen-lockfile`; `pnpm db:generate`; production `pnpm build`; format, lint, typecheck: passed, using Node 22.23.2 and pnpm 11.8.0.
- `pnpm test:unit`: API 79, UI 26, frontend-core 14, workforce 81, Admin 2 passed.
- `pnpm db:up`, `db:wait`, `db:verify`, `db:test:reset`, `db:test:migrate`: passed against disposable Docker PostgreSQL; fresh nine-migration chain applied.
- CI-environment `pnpm test:integration`: 59 passed. After adding concurrent consent coverage, the routing suite was rerun: 5 passed. Closure suite rerun: 12 passed, including zero/one/five evidence cases.
- `pnpm test:security`: 14 passed; existing anonymous response identity constraints preserved.
- `pnpm test:migration:upgrade` existing fixtures passed; new `node scripts/test-contact-consent-migration-upgrade.mjs` passed and is included in the root migration-upgrade command. Historical Voice fields/events preserved and all consent snapshot fields remained null.
- `pnpm seed:performance`, `pnpm test:performance`: passed for the repository performance fixture; reconciliation dry-run counters all zero.
- `pnpm exec playwright test --workers=4`: **209 passed**, including new consent, closure, password and Axe/no-overflow scenarios at 360/390/768/1440; PWA, push and legacy WebKit passed.
- Subsequent `pnpm exec playwright test --project=visual --workers=3`: **59 passed** without updating snapshots. Affected baseline PNGs were deleted before generation, inspected visually, and verified by both consecutive final runs. Nine new baseline images cover long review values, consent states, legacy preview, normal password, and responder/self identity; fourteen existing affected baseline PNGs updated.
- `FULLSTACK_E2E=1 ... pnpm exec playwright test --project=fullstack`: **3 passed**. Initial default-port run hit an unrelated supplier-henkaten API already on port 3000. The successful run used port 4300 through temporary test/proxy substitutions; every substituted file was restored byte-for-byte afterward. No runtime config changes are shipped and the unrelated application's containers were left alone.
- OpenAPI/client regeneration SHA-256 comparison: byte-identical to the already generated working-tree files. The ordinary `openapi:check` compares against Git HEAD, so this equivalent deterministic check was used while intentional generated changes remain uncommitted.
- `pnpm pwa:compat-check`: passed, main gzip 133418 bytes.
- `pnpm migrations:destructive-check`, `pnpm deployment:validate`, `docker compose config --quiet`: passed.
- `pnpm security:audit`: passed high-severity threshold; three Moderate advisories remain, zero High/Critical.
- Gitleaks v8.24.3 directory scan: no leaks. `git diff --check`: passed.

No commit, push or deployment was performed. Complete pre-commit container-image/security/deployment workflow parity remains required if preparing a commit; these frontend/API checks are not a claim that the hosted delivery gate is complete. Temporary fullstack proxy changes were restored; Playwright stopped its servers. CARE database shutdown completed after assignment verification, as recorded above.

## Earlier work — reference index

Earlier implementation narratives, superseded next steps and repeated test logs have been condensed. Historical passes do not replace verification of the current change. Architecture details remain in `docs/adr/`; release procedures and current gates remain in `.agent/rules.md`, `.agent/deploymentGuide.md` and `.agent/implementationPhases.md`.

| Topic                      | Essential behavior to preserve                                                                                                                                                                                                                                                                                                    | Reference                                                                                                                                                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Closure review and reopen  | Deadline-effective acceptance is computed on reads before the worker catches up. Timely low-rating reopen submits atomically; late ratings cannot reopen.                                                                                                                                                                         | [ADR-0032](../docs/adr/0032-closure-review-window-auto-acceptance.md)                                                                                                                                                                                |
| Submission success         | `/voices/submitted` is a one-time receipt with consumed navigation state; direct access/refresh returns to history. It has no normal app chrome.                                                                                                                                                                                  | [ADR-0037](../docs/adr/0037-workforce-submit-success-page.md)                                                                                                                                                                                        |
| Login artwork              | Preserve natural image ratio and mobile top alignment; verify WebKit as well as Chromium. Animated password placeholder remains deferred.                                                                                                                                                                                         | [ADR-0036](../docs/adr/0036-workforce-login-hero-artwork.md)                                                                                                                                                                                         |
| Manager handover           | Only the current route-owning Manager can hand over an unassigned `OPEN` General Voice. Operational category may change; original submission classification remains immutable. Notes are visible to the source/destination PIC and CARE Admin under ADR-0053.                                                                     | [ADR-0033](../docs/adr/0033-manager-to-manager-voice-handover.md), [ADR-0053](../docs/adr/0053-admin-mediated-handover-and-chat-viewport.md)                                                                                                         |
| Detail/chat                | Detail and dedicated conversation share audience-aware identity and lifecycle behavior; read-only and Closed surfaces must remain consistent.                                                                                                                                                                                     | [ADR-0031](../docs/adr/0031-voice-detail-chat-redesign.md)                                                                                                                                                                                           |
| Dynamic General categories | Use category keys and revision snapshots rather than hard-coded enum labels; preserve historical classification when configuration changes.                                                                                                                                                                                       | [ADR-0029](../docs/adr/0029-dynamic-general-voice-category-catalog.md), [ADR-0030](../docs/adr/0030-classification-prompt-v14-enrichment.md)                                                                                                         |
| AI provider/runtime        | OpenAI-compatible Chat Completions/function calling and Admin runtime configuration supersede earlier Responses-only assumptions. Automated smoke uses a local mock, not live credentials. Read current configuration before diagnosing a provider; historical provider/model/timeout values are not current deployment evidence. | [ADR-0017](../docs/adr/0017-deepseek-chat-completions-function-calling.md), [ADR-0028](../docs/adr/0028-local-granite-inference-and-admin-runtime-configuration.md)                                                                                  |
| Media and legacy iOS       | Preserve authorized in-page attachment viewing and capability-tier fallbacks; finalized media remains authorization-controlled. Legacy WebKit emulation is a regression aid, not proof of every physical-device behavior.                                                                                                         | [ADR-0026](../docs/adr/0026-ios-legacy-pwa-capability-tiers.md), [ADR-0027](../docs/adr/0027-in-page-attachment-viewer.md)                                                                                                                           |
| Workforce visual system    | CARE uses Inter, cobalt/cyan, white surfaces and responsive layouts. Redesign references do not override domain/privacy contracts.                                                                                                                                                                                                | [ADR-0022](../docs/adr/0022-workforce-auth-home-create-redesign.md), [ADR-0023](../docs/adr/0023-workforce-history-detail-notifications-account-redesign.md), [ADR-0024](../docs/adr/0024-workforce-manager-leadership-union-redesign.md)            |
| Admin UI                   | Separate desktop-only Admin surface; the 1280px admission gate precedes protected fetching. Private access is audited; no workforce PWA behavior.                                                                                                                                                                                 | [ADR-0034](../docs/adr/0034-admin-web-premium-redesign.md), [ADR-0035](../docs/adr/0035-admin-web-premium-polish.md)                                                                                                                                 |
| Foundation/lifecycle       | Capability/object policy, immutable snapshots, optimistic concurrency, idempotent mutations, and server-enforced privacy are shared constraints across the two apps.                                                                                                                                                              | [ADR-0004](../docs/adr/0004-care-v1-1-organization-routing-ai-and-frontend.md), [ADR-0008](../docs/adr/0008-voice-lifecycle-idempotency-evidence-and-assignment-contract.md), [ADR-0010](../docs/adr/0010-frontend-complete-gate-and-two-app-e2e.md) |
| Deployment                 | Docker-managed PostgreSQL, immutable releases and separate hosted acceptance remain required. Security scan results and exceptions must be checked against current workflows, not copied from old handoffs.                                                                                                                       | [ADR-0011](../docs/adr/0011-single-vm-container-runtime-and-immutable-releases.md), `.agent/deploymentGuide.md`                                                                                                                                      |

Other focused decisions are indexed by filename in `docs/adr/` (Admin operations, monitoring, route remediation, processing animation and design exploration). Preserve design assets in their existing locations; do not regenerate them merely to reconstruct historical context.

## Maintaining this handoff

Keep the current objective, open/deferred work, practical code map and latest validation evidence near the top. When work is superseded, retain only its lasting constraints and an ADR reference; remove obsolete phase instructions and duplicate command logs. Record actual validation scope and remaining release checks without treating old passes as new evidence. Documentation-only compression does not change implementation or validation status.
