# CARE v1.1 Implementation Phases

## Container gate: libxslt and krb5-libs pins — 12 November 2026

Phase 13 remains the only `in_progress` phase. The pull-request run for PR #135 (Time for Team) failed "Production containers and routing" on new `libxslt` advisories in the frozen Alpine bases; `staging` itself had passed on 10 November. `fix/pin-libxslt-1.1.43` (from `origin/staging` 63cfece) pins `libxslt=1.1.43-r4` in both web images and in the Postgres runtime, which also needs `krb5-libs=1.22.3-r0` (ADR-0041 section "12 November 2026"). PR #135 waits on this fix.

## Time for Team entryway prototype and access — 11 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/time-for-team`, a worktree at `../CARE-tft` cut from `origin/staging` 63cfece; commits `5fb0f17` and `8cf0427`, updated with `staging` 1ef8b0d, in PR #135 to `staging`; not released. The approved **Time for Team** card now sits under the blue hero on every workforce Home: Member, the operations dashboard including Director, and Komite/Union. Until TFT is released it follows the final Coming Soon mockup: a **Coming Soon** badge beside the title, the description "Aktivitas kebersamaan untuk memperkuat tim.", and a dismissible Coming Soon dialog (calendar-and-hourglass illustration) instead of the page. The `/time-for-team` route is removed while Coming Soon, so a typed URL falls through to Home. The UI prototype (static sample data, no backend) stays in the code, unreachable. Confirmed: every signed-in CARE user can see TFT; it reuses CARE login, identity and organization data; record-level permissions will follow role and organizational scope. Mbak Caca approved the entryway and pushing it to GitHub. See PRD §49. An ADR is pending approval; checks are in sessionHandoff.md.

## Penanganan Khusus chip, closures credited to the PIC, Migrasi switch — 10 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/special-handling-and-migrated-toggle` (from `origin/staging` 42473c8, not released): the Status Voice card shows an **N Penanganan Khusus** chip that opens Voice Member with `due=SPECIAL`; a General closure or report done is credited to the PIC (`currentHandlerId`) even when a substitute pressed the button, with a data migration for existing credits, so **Selesai oleh saya** means "handled by me as PIC and finished"; and the dashboard counts CARE Voices only unless the new **Migrasi** switch (`migrated=true`) is on, with Voice Member following the same choice (`origin=CARE`). See ADR-0084 and PRD §48; checks are in sessionHandoff.md.

## Reporter profile and location-first Voice detail header — 9 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/responder-reporter-profile` (from `origin/staging` 75ca3df, not released): General responders and leaders open **Profil pelapor** from the reporter name (No. Reg, Divisi, Departemen, Section, Line from the submit snapshot; `reporter.line` added to the General and Admin private detail contract), the open-Voice hero leads with a highlighted Lokasi block and a Severity | Kategori / PIC | Pelapor grid, and the Detail Voice card gets a tinted header, brand outline and glow. See ADR-0083 and PRD §47; checks are in sessionHandoff.md.

## Private Voice also on low confidence — 5 November 2026

Phase 13 remains the only `in_progress` phase. On `fix/private-low-confidence` (from `origin/staging` 7221db7, not released): a Private verdict below the confidence threshold now locks General too, the prompt names mocking and insults as bullying (`care-classification-v1.10`), and the draft preview page has the same lock. The same branch also offers General Voice (never forced) for Private Voices about clearly general issues. See the ADR-0078 amendments; checks are in sessionHandoff.md.

## CARE Admin menu sections and report dashboards — 8 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/admin-dashboards` (from `origin/staging` 5061bd2, not released): the Admin menu is grouped into five sections (Handover Admin and Koreksi Kategori are tabs of Voice Explorer; Kalender & Eskalasi, Jawaban Cepat and Panduan are tabs of a new Pengaturan Sistem page), Voice Explorer and Akun gain collapsible summaries that follow their filters, migrated Voices move to Voice Migrasi, Admin can export filtered Voices to Excel, the Overview becomes a reporting home, and multi-job configuration pages use tabs. See ADR-0082 and PRD §46; checks are in sessionHandoff.md.

## Location-based categories and mandatory Private Voice — 5 November 2026

Same branch, same PR: CARE Admin reviews handed-over Voices on **Koreksi Kategori** and turns them into category Examples (ADR-0080).

Phase 13 remains the only `in_progress` phase. On `feat/voice-category-boundaries` (from `origin/staging` 50598bc, not released): category Definitions now separate shared areas and offices (Safety, Fasilitas Umum → PGA-SHE) from shops (Kesulitan Kerja), Facility Repair owns building and electrical-installation repairs, Environment is archived, the classifier reads the location detail, and harassment-type General drafts must be sent as Private Voice (`care-classification-v1.9`). See ADR-0078; checks are in sessionHandoff.md.

## Panduan colours on Safari: pdf.js 6 — 4 November 2026

Phase 13 remains the only `in_progress` phase. On `fix/guide-reader-pdfjs6` (from `origin/staging` 7cd0b6c, not released): the Panduan reader moves to pdf.js 6.4.299 because pdf.js 4.10 ignored luminosity soft masks in WebKit and showed guide backgrounds pink on iPhone. A WebKit e2e spec now covers the reader. See the ADR-0075 amendment; checks are in sessionHandoff.md.

## Camera or gallery for photo attachments — 3 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/android-camera-capture` (from `origin/staging` ec44ef7, not released): on touch devices every photo button (Create/Edit Voice, chat, closure evidence) opens a **Tambah foto** sheet with **Ambil foto** (a `capture="environment"` input that opens the rear camera) and **Pilih dari galeri** (the existing multi-file input). This restores direct camera capture on Android 14+, where Chrome's photo picker has no camera entry. Mouse devices keep the direct file dialog. File types, limits, compression and server validation are unchanged. See ADR-0077 and PRD §12; checks are in sessionHandoff.md.

## Staging container gate: libexpat 2.10.0 rollover — 3 November 2026

Phase 13 remains the only `in_progress` phase. The staging delivery of PR #123 was blocked by a retired Alpine package revision (`libexpat=2.9.0-r0`); `fix/pin-libexpat-2.10` bumps both web images to `2.10.0-r0` (ADR-0041). Release of the Panduan reader controls waits on this fix.

## Panduan reader: zoom, pages, download and access control — 2 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/guide-viewer-controls` (from `origin/staging` 81c4410; delivered to `staging` through PR #123, 3 November 2026): the reader gains page navigation, zoom that re-renders pages, and **Unduh PDF** for the original file; the guide file endpoint now needs a session and the guide's audience (CARE Admin reads all). PDFs stay PDFs; image conversion stays rejected. See the ADR-0075 amendment; checks are in sessionHandoff.md.

## In-app PDF reader for Panduan — 2 November 2026

Phase 13 remains the only `in_progress` phase. On `feat/guide-viewer` (from `origin/staging` 83525d1, not released): PDF guides open in an in-app pdf.js reader at `/panduan/:id` with Kembali, text search and range-request loading. The reader files are served from `/pdfjs/<version>/` outside the legacy bundle and cached immutably by nginx; older browsers get a Buka PDF button. See the ADR-0075 amendment; checks are in sessionHandoff.md.

## Persistent sessions, push on at login, logout confirmation — 2 November 2026

Phase 13 remains the only `in_progress` phase. On `fix/persistent-sessions` (from `origin/staging` 5760a04, not released):

- every account kind (workforce, CARE Admin, Division Admin) stays signed in until logout (rolling 90-day inactivity limit, cookie renewed daily on use);
- a failed session check (network/5xx) shows a retry state instead of the login page;
- each workforce login clears the device push opt-out, so push is on again after every login;
- every workforce **Keluar** asks for confirmation and warns that Voice update notifications will stop on that device.

See ADR-0076 and PRD §8.5 / §19; checks are in sessionHandoff.md.

## Panduan managed in CARE Admin — 29 October 2026

Phase 13 remains the only `in_progress` phase. On `feat/panduan` (from `origin/staging` 769f507, not released): CARE Admin gains a Panduan page to upload PDF guides and add video links (YouTube/Drive/SharePoint), edit, reorder and delete them, each marked for Member and/or Responder. The workforce `/panduan` page lists the guides for the account's role from `GET /api/v1/guides`, grouped as Dokumen and Video. Entry points: a book icon beside the Home hero bell, a Pengaturan row and a desktop sidebar item. New `Guide` table with `GuideKind` PDF/VIDEO (migration `20261029090000_guides`); PDF files under `MEDIA_ROOT/guides`, videos stay on their host. See ADR-0075; checks are in sessionHandoff.md.

## Migrated Voices in their own dashboard buckets — 28 October 2026

Phase 13 remains the only `in_progress` phase. Legacy migration batch 1 (883 Voices: EPKD, PADi, QC1, SUKI) is imported on satucare.com. On `feat/migrated-dashboard-buckets`: dashboards group migrated Voices as `Migrasi Voice <platform>` in the organization breakdown and by platform in Asal pengirim (ADR-0061 amendment). Delivery is unblocked again since the #111 rollback deploy (ADR-0072).

## Staging deploy SSH incident — 27 to 28 October 2026

Phase 13 remains the only `in_progress` phase. Staging deploys after `d252fc2` (#104) timed out connecting to the VM over SSH; the interim workflow changes (#106–#109) are rolled back to the #105 state on `revert/deploy-ssh-changes`. #104 (dashboard query headroom) is live; #105 (stored dashboard timings, ADR-0071) is merged but blocked on delivery. Release delivery is blocked until the runner-to-VM SSH path is understood. See ADR-0072.

## iPhone Safari install guide — 16 October 2026

Phase 13 remains the only `in_progress` phase. On `feat/ios-install-guide` (from `origin/staging`, not released): `/install` on iPhone Safari shows three illustrated, bilingual steps (⋯ → Bagikan/Share → View More → Add to Home Screen) and an arrow toward Safari's ⋯ button. See the ADR-0067 amendment.

## Public install link — 16 October 2026

Phase 13 remains the only `in_progress` phase. On `feat/install-link` (from `origin/staging`, not released): a public `/install` page gives one shareable link to put CARE on the home screen (native prompt on Chromium, guided steps on iPhone Safari, reopen-in-Safari/Chrome for other and in-app browsers). See ADR-0067.

## Read notifications stay openable — 15 October 2026

Phase 13 remains the only `in_progress` phase. Fix on `fix/reopen-read-notifications` (from `origin/staging`, not released): the Notification Center keeps "Buka" on read rows that have a deep link, so a notification can be opened any number of times. See ADR-0023 amendment.

## Penanganan Khusus target kind — 12 October 2026

Phase 13 remains the only `in_progress` phase. Implemented locally on `feat/legacy-voice-import` (uncommitted, not released). Long-running Voices:

- Penanganan Khusus is a target kind with a reason, not a fifth status; the Voice stays Diproses with a badge.
- Close is refused until a day target is set; conversion to days is one time and one way.
- It is excluded from on-time and late figures and counted separately on the dashboard.
- The target sheet uses two tabs, Target hari and Penanganan Khusus (button Simpan).
- Hosted CI remains the authority for the gates not run locally (see the handoff).

See PRD §15.5 and ADR-0062.

## Unit-head operations dashboard — 4 October 2026

Phase 13 remains the only `in_progress` phase. On `feat/ops-dashboard`, not yet released:

- Group Leader, Section Head, Manager, and Division leadership get the operations dashboard (status with today counts and trend, speed with previous-period comparison and timeliness, spread, Butuh Tindakan Saya).
- Section Head and above also get people insights: Performa Responder, Partisipasi and Aktivitas Anggota.
- New API: `GET /dashboard/handlers` and `GET /dashboard/participation`, plus new `DashboardView` fields, preview deadline ordering, and `previousHolders` on automatic escalations.
- Voice Saya gets a summary card. The dock is labelled for every role, with Pengaturan replacing Akun and the "Lainnya" sheet removed.
- Director and Union keep the hero dashboard.

See PRD §18.8.6 and ADR-0060.

## Staging deployment helper path repair — 1 October 2026

Phase 13 remains `in_progress`. Latest staging validation and release gate passed,
but rollout failed because the build helper path still referenced moved incoming
source. Rebind helpers after promotion and exercise the incoming execution path
in the deployment harness, including retries and rollback. Automatic recovery
kept `a35ad0c9` healthy and reduced VM disk use to 19%; candidate deployment
acceptance remains pending. See sessionHandoff and ADR-0011.

## Per-deploy CARE build-cache cleanup — 1 October 2026

Phase 13 remains the only `in_progress` phase. ADR-0011 extends success cleanup
to isolated per-environment CARE builders and attributable private legacy cache
records. Source retention, image ownership and persistent data protection remain.
Validation and first-deployment reclaimed-disk evidence are recorded separately;
no hosted deployment or phase completion is inferred.

## Tiered bottom-up routing, stage 3 — 3 October 2026

Phase 13 remains the only `in_progress` phase. Stages 2 and 3 are complete on `feat/voice-tiered-routing-stage2` and not released; the product owner decides the release.

Stage 3 adds:

- per-holder windows from the Admin deadline table and working calendar;
- an automatic escalation worker covering unanswered, handed-up, and answered-but-unprocessed Voices;
- missed-assignment escalation for fixed categories (SH → Manager → DDH/DH);
- Critical notices.

See PRD §43.6 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 7 — 3 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch:

- severity change with a mandatory reason until the Voice is processed;
- an AI classification flag (prompt v1.8) suggesting Private Voice for complaints about the reporter's superior, offered on the review step.

Stage 2 is complete; stage 3 (automatic escalation worker and Critical notifications) is next. Nothing is released until the product owner approves. See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 6 — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch: "Sedang tidak masuk".

- A leader names a substitute (same level or one up) for a WIB-day period.
- The substitute acts for them, including Selesaikan as PIC, and receives their notices until the period ends or "Aktif kembali".
- A level whose leader and substitute are both away is skipped.

Stage 2 remaining: increment 7 (severity change with reason, AI Private guidance). See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 5c — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch:

- Voice Tim Saya read access for Section Heads (their Section) and Group Leaders (their Line);
- the Tahap penanganan timeline on tiered Voices;
- collapsed chat avatars with a Detail button.

Stage 2 remaining: away delegation, severity edits with AI Private guidance. See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 5b — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch:

- Naikkan ke atasan with a reason (full move when unanswered, the upper tier joins the chat when answered);
- Tugaskan by tier holders, including skipped levels;
- Ingatkan (notify-only, once per day per person).

Next: 5c (Tim Saya read-only visibility, stage timeline, chat avatars). See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 5a — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch: tiered categories now start at the nearest leader above the reporter (GL → SH → Manager → DDH/DH).

- Only the holder acts.
- The Manager reads the Voice but cannot act until it reaches them.
- Outsider shop reports go straight to the shop Manager with a badge.

Next: 5b (Naikkan, Tugaskan, Ingatkan) and 5c (Tim Saya visibility, stage timeline, chat avatars). See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 4 — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch: TM (vocational) reporters fill in **Lengkapi posisi kamu** on every Voice.

- They choose a Section and a Line from their department, or "Tidak di Line".
- The choice is prefilled from their last Voice.
- It is required to analyse and submit.
- It is stored as the Voice's reporter Section, Line, and Area snapshot.

See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 3 — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch:

- an 08:00 WIB target-day reminder to the PIC (not for same-day targets);
- a one-time overdue notice to the PIC, the Manager, and the reporter;
- a system chat note and timeline event when the target passes;
- the **Terlambat** badge on cards and detail.

See PRD §15.4, §43.5, and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 2 — 2 October 2026

Phase 13 remains the only `in_progress` phase. This increment is on the same unreleased branch:

- the unified **Respons** sheet (Balas pesan / Tugaskan PIC / Handover / Proses sendiri);
- an atomic respond-and-process step;
- handover counted as a response, with a chat system message, a reporter notification, and read-only access for the source Manager;
- the `USER`/`SYSTEM` message kind.

See PRD §43.5 and ADR-0059.

## Tiered bottom-up routing, stage 2 increment 1 — 2 October 2026

Phase 13 remains the only `in_progress` phase. On branch `feat/voice-tiered-routing-stage2` (not released; stage 2 and 3 ship together after product-owner approval):

- the Voice detail redesign;
- an unread-message badge on the conversation card;
- PIC-only close (older Voices without a PIC stay closable by the route owner);
- **Ambil alih** when the PIC account is inactive.

See PRD §43.5 and ADR-0059. The remaining stage 2 increments are the unified Respons sheet, target reminders and overdue fan-out, the TM position card, chain routing and visibility, away delegation, and severity edits with AI Private guidance.

## Tiered bottom-up routing, stage 1 — 2 October 2026

Phase 13 remains the only `in_progress` phase.

ADR-0059 records bottom-up routing for Kesulitan Kerja and Kesejahteraan: Group Leader → Section Head → Manager → Deputy/Division Head, with per-severity windows on a working calendar. It is delivered in three stages.

Stage 1 is implemented:

- Area and Line import columns, with an advisory leader-readiness preview;
- the `GROUP_LEADER` capability with the Section Head dashboard;
- reporter Line/Area snapshots on new Voices;
- the Admin **Kalender & Eskalasi** page (working calendar and deadlines);
- the working-time library.

Voice routing is unchanged in this stage.

Stage 2 (chain routing, chat actions, delegation) and stage 3 (escalation worker) are pending. Stage 2 should start after a real organization file with Area and Line has been imported and its readiness summary reviewed.

## Incident shop routing for location-owned categories — 30 September 2026

Phase 13 remains the only `in_progress` phase. ADR-0058 adds the `LOCATION_OWNER_DEPARTMENT` route mode (now used by Fasilitas Kerja / Kesulitan Kerja), Admin-managed **Lokasi shop** (department × areas × aliases), incident-shop inference from the selected Area and Detail Lokasi (alias match, reporter tie-break, AI suggestion in the existing location review), a one-tap reporter confirmation only when uncertain, shop snapshots on Voice, location-owner handover targets, and a location/section-aware assignment sheet. Schema, API, OpenAPI/contracts, Admin and workforce UI changed; two migrations are additive. Local static checks, unit tests, typecheck, builds, the full Chromium/visual browser suite, and legacy WebKit passed (timing flakes under parallel load passed serially). Database integration, migrations, full-stack, and Gitleaks rely on hosted CI because Docker is unavailable on the development host. Follow-up: an Area column per employee/Section in the organization import to rank assignment candidates.

## PR #60 runtime OpenSSL repair — 30 September 2026

Phase 13 remains the only `in_progress` phase. ADR-0057 requires actual patched
OpenSSL in all affected runtimes and a temporary API-only package/version-scoped
policy for the stale Debian vendor feed, expiring after 7 October 2026 UTC.
All application jobs passed run 36684901612; production-image and final release
acceptance remain pending. No gate threshold or deployment scope changes.

## PR #60 dependency audit repair — 30 September 2026

Phase 13 remains the only `in_progress` phase. ADR-0045 extends range-scoped
patched dependency resolution for fast-uri, undici and three brace-expansion
major lines after the repository-wide CI audit failed. Application contracts,
deployment scope and audit thresholds are unchanged. Fresh/frozen installs and
initial audit pass; final local/hosted validation is recorded in sessionHandoff.md.

## Staging domains and unused CARE image cleanup — 30 September 2026

Phase 13 remains the only `in_progress` phase. Staging targets `satucare.com` and
`admin-pad.satucare.com`; production placeholders stay pending. ADR-0011 separates
retained source/runtime environments from unused image retention: success cleanup
covers legacy CARE repositories immediately and labeled dangling images going forward,
protects active/shared/foreign images and persistent state, and rebuilds retained rollback
targets with the current script. DNS/TLS, origin-bound login/PWA/push, reclaimed disk and
hosted rollback remain acceptance work. No phase completion or deployment is claimed.

## Member home summary and unread notification indicator — 28 September 2026

Phase 13 remains the only `in_progress` phase. ADR-0056 aligns the Member home summary with the responder **Ringkasan Voice** card, keeps Buat Voice only in the navigation dock/sidebar, and shows the unread notification count on the hero bell for every workforce role plus a "N belum dibaca" note in the mobile **Lainnya** sheet. Frontend-only; no API, schema, or permission change. Static/build checks and focused Chromium/visual browser runs passed locally; Docker-backed jobs rely on hosted CI. No acceptance gate or phase status changes.

## Personal Voice history scope plan — 24 September 2026

Phase 13 remains the only `in_progress` phase. ADR-0054 implements a dedicated `GET /voices/mine` for `/history`, preserving the existing General browse and work-item scopes. API integration/security, static/build, and focused browser verification passed. The selected local runner stopped at the unrelated 10,000-account organization-import timeout, repeated once in isolation; later jobs were not run. No acceptance gate or deployment status changes.

## Staging container CI repair — 24 September 2026

Phase 13 remains the only `in_progress` phase. PR #53 merged into `staging`,
but its push gate stopped in production container builds when the stable Alpine
repository replaced the exact nginx `libexpat` revision. Both web Dockerfiles
now pin the newer stable revision and use a second signed stable main mirror to
handle CDN index lag. No product workflow, migration, or acceptance threshold
changes. ADR-0041 records the package provenance and fail-closed tradeoff.

## Admin mediated handover and scoped chat polish — 23 September 2026

Phase 13 remains `in_progress`; no separate phase or hosted acceptance claim is created. PRD §42 and ADR-0053 add the Manager → Admin queue → active department route (or reasoned return to Manager). Admin may read all handover reasons; category labels may be Voice-only if the destination has no matching active category. The additive migration, API/contracts, Admin/Workforce flows, numeric No. Reg padding, Member plus emphasis, and chat route viewport polish are implemented locally. Static/build, integration, organization, performance, migrations, full-stack 6, browser 206, legacy 6, and native capture 173 passed; exact evidence and the port-4300 validation setup are recorded in `sessionHandoff.md`. No commit, push, PR, or deployment is included.

## Responded conversations and handling targets — 21 September 2026

Phase 13 remains `in_progress`. Implementation now replaces MONITORED status with
RESPONDED, moves the opening note/chat transaction to response or initial assignment,
and adds immutable calendar-day handling targets per cycle (0–365 days, end of day
WIB), one-time overdue notifications, three-party General conversations and
privacy-safe sender identity. Workforce, Admin, API/OpenAPI/generated clients,
migration and regression scenarios have been updated. ADR-0052 supersedes the
relevant lifecycle behavior in ADR-0044/0031. Implementation is complete locally;
delegated Luna high verification passed static/build, integration 105, security 14,
organization 5, performance 2, migrations, fullstack 6, browser 204, legacy 6 and
native capture 170. Checks began only after implementation; Prisma/OpenAPI generation
and formatting were authoring steps. No commit, push or deployment is included.

## Classification Definition clarity and severity calibration — 16 September 2026

Phase 13 remains `in_progress`; no second phase is opened. The six built-in
General Voice category Definition values are clarified around the primary
remediation domain and explicit exclusions for Safety/Environment,
Facility/Facility Repair, and Work Difficulty/Welfare. A revision-preserving migration creates
revision 2 for the six original categories, retains revision 1 history and
copies names/Examples unchanged; custom categories and routes are untouched.
Classification version first advances to `care-classification-v1.6` for the
Definition change, then to `care-classification-v1.7` for a severity-only prompt
follow-up based on the 80-Voice evaluation. The expanded rubric distinguishes
minor/contained/significant/emergency impact, preserves serious near misses even
without realized injury, and lowers confidence rather than defaulting missing
facts to LOW. Category instructions, Examples, confidence behavior, function
schema, routing, and provider configuration remain unchanged in v1.7. See
ADR-0030.

## Ling 3.0 Tiny FP8 inference migration — 15 September 2026

Phase 13 remains `in_progress`; no second phase is opened. The independent GPU
stack and CARE provider profile migrate from Granite 4.2 3B to
`inclusionAI/Ling-3.0-tiny-fp8`. The locally built SGLang 0.5.19 runtime reuses
the digest-pinned CUDA 13.0.3 base/cache and runs the checkpoint's native FP8
format with a 32,768-token context, TP one, explicit reasoning/tool parsers and
provider-default thinking. CARE sends the recommended sampling fields, caps
generated output at 8,192 tokens, and allows 90,000 ms per attempt. DeepSeek
compatibility, strict function validation, Manual Fallback, database/API shape,
category routing and prompt versions remain unchanged. See ADR-0028.

## Classification output simplification — 15 September 2026

Phase 13 remains `in_progress`; no second phase is opened. The classification
prompt and function schema now request only category, severity and confidence.
`rationaleCode` is removed from LLM instructions and local result validation, and
the prompt version advances to `care-classification-v1.5`. Existing database/API
shape is retained for compatibility; new AI snapshots use the internal
`NOT_REQUESTED` marker. The superseded Granite cap was 2,500 generated tokens;
the current Ling provider profile is described above. Local validation evidence
is recorded in the current session handoff and ADR-0030 amendment.

## Web Push Android enrollment and delivery hardening — 14 September 2026

Phase 13 remains `in_progress`; no second phase is opened. ADR-0051 records the
workforce PWA Web Push changes: notification permission is requested inside the
explicit gesture and before any awaited operation so Chrome (including Chrome for
Android) still holds transient user activation when the prompt is shown; a
suppressed or dismissed prompt (`default`) is reported separately from a blocked
permission (`denied`) with platform-specific guidance; an existing browser
subscription is reused or deliberately replaced when it is bound to a rotated
VAPID key, with one `InvalidStateError` race reconciliation; the service worker
reads the server's `deepLink` (accepting the legacy `url` alias), never throws on
malformed payload bytes, and collapses repeats of one Voice through a per-deep-link
notification tag; the application routes `NOTIFICATION_NAVIGATE` messages from the
service worker; the push settings card exposes non-sensitive technical detail for
per-device diagnosis; the subscription API transfers an endpoint to the enrolling
account/installation instead of failing the `endpointHash + environment`
uniqueness constraint, retries one concurrent-insert race, reports an
`endpointHashPrefix` for rotation detection, and scopes unsubscription to the
server environment; delivery isolates failures per device, retires a registration
on 404/410 or at a bounded failure count, and only schedules an outbox retry for
transient provider failures; and `PUSH_ENDPOINT_HOSTS` accepts `*.suffix` patterns
with `*.notify.windows.com` included by default so Edge on Android and desktop can
enroll. The push status contract and the `installationId` request bounds changed;
no database migration, authorization, lifecycle, or AI change is included.

Local acceptance: static (unit API 99 / workforce 124 / UI 26 / frontend-core 15 /
Admin 2, validation orchestration 9, provider smoke), build (OpenAPI stability,
typecheck, production bundles, PWA compatibility gate at main gzip 144,904 bytes
with the baseline re-recorded under ADR-0026's +15% budget rule), PostgreSQL
integration 103, security 14, browser 200/200 (187 Chromium, 11 push, 2 PWA),
legacy WebKit 6, and native capture 161/161. Hosted acceptance remains part of
Phase 13.

## Fresh-database dashboard performance correction — 14 September 2026

The first correction still failed hosted performance at 3,996 ms. Fresh x64 PostgreSQL reproduced 3,602 ms with missing bulk-load statistics; ANALYZE alone reduced the same dataset/code to 2,965 ms. Seed now explicitly analyzes the four KPI relations, and the benchmark validates/logs statistics outside timing. Application SQL also reuses the KPI cohort for summary, groups scalar organization keys before JSON serialization, and converts summed intervals once while preserving fractional means. Final two-CPU x64 reproduction passed at 2,464 ms p95. No fixture/threshold/concurrency/pool/isolation change; the release phase is unchanged. See ADR-0042 and sessionHandoff.md for final shared and hosted evidence.

## Dashboard KPI hosted-performance correction — 14 September 2026

PR #45's hosted performance gate measured 4,734 ms p95 against the unchanged 3,000 ms target. Scalar enum predicates now preserve PostgreSQL statistics; response average/count share one aggregate, and exact predecessor/optional rating joins remove repeated closure scans and window sorting. Sample semantics, authorization, fixture size, concurrency and transaction settings remain unchanged. Local EXPLAIN global KPI time improved from 69.95 to 41.16 ms; the initial endpoint benchmark passed at 515 ms p95. Focused regression coverage and shared integration/static/build/performance validation accompany this fix. Current release phase remains unchanged; exact delivery and hosted evidence are maintained in sessionHandoff.md and ADR-0042.

## Dashboard performance and actionable organization filters — 14 September 2026

Implemented dashboard response time (first MONITORED event per Voice), completion time (each completed closure cycle, starting at submit or the previous cycle’s reopen), and performance (all ratings, including reopen feedback). All samples follow the selected Voice cohort and its submit-date range, current status, organization basis and Private handler scope. Missing/negative durations are excluded; zero is valid. Empty averages are null with zero sample counts. Aggregate SQL keeps response, completion and rating samples independent within the existing REPEATABLE READ transaction; no schema migration or history backfill is required.

Server-provided organizationControls describe visible selectors and atomic query targets. Department Head “Semua department” selects PARENT rather than being silently reset to OWN. Fixed ancestors are hidden, exact Default PIC mappings and existing peer-unit restrictions remain enforced. The same renderer serves desktop and mobile. KPI cards use independent hours/days toggles, proportional stars, sample counts and accessible definition dialogs. Default range and reset now use Semua waktu; relative options read 30 hari and 90 hari.

Validation completed through shared local jobs and affected reruns: unit/static/build, 94 integration cases plus final focused dashboard 25/25, security 14/14, organization routing 5/5, performance p95 1,036 ms, migrations, browser 193/193 with focused dashboard 13/13, legacy 6/6, fullstack 6/6 and native capture 161/161. Final commands, results and limitations are recorded in sessionHandoff.md. Commit/push on `feat/dashboard-improvements` and a PR to `staging` are now authorized without hosted CI monitoring. No merge or deployment is included. Existing release-phase status is unchanged.

| Atribut                | Nilai                                                                                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status roadmap         | Phase 0–12.5 done; Admin web premium redesign implemented locally (ADR-0034); Phase 13 staging delivery and hosted acceptance in progress; Phase 14 pending                                              |
| Last updated           | 13 September 2026 (workforce create-flow copy and category presentation)                                                                                                                                 |
| Product contract       | `.agent/PRD.md` v1.1                                                                                                                                                                                     |
| Current implementation | Shared local/CI validation and parallel application jobs implemented locally; native capture references tracked, CI galleries stored as artifacts. Hosted verification of this refactor remains pending. |
| Current phase          | Phase 13 `in_progress`: local ADR-0029 parity is complete; hosted PR checks, exact-SHA acceptance, and rollback rehearsal remain                                                                         |
| Delivery strategy      | Backend remediation/re-freeze → two-app frontend → production containerization and deployment                                                                                                            |

Dokumen ini mengatur urutan implementasi CARE v1.1. Hanya satu phase/subphase boleh berstatus `in_progress`. Sebuah phase tidak boleh dimulai sebelum dependency dan acceptance check phase sebelumnya selesai.

Status yang digunakan: `pending`, `in_progress`, `blocked`, `deferred`, `done`.

## Workforce create-flow copy and category presentation — 13 September 2026

Phase 13 remains `in_progress`; no second phase is opened. ADR-0050 records the
workforce-only presentation changes: corrected create-flow copy, an in-card AI
processing stay-on-page callout, revised Manual Fallback Low/High descriptions,
stable-key display aliases `Lingkungan` and `Perbaikan Fasilitas` across workforce
surfaces, and generic ready-route preview label `PIC Terkait`. Category catalog,
Admin names, historical persistence, routing, API/OpenAPI and AI prompt semantics
remain unchanged.

Local acceptance is complete: the shared runner passed static, build, 365 browser
inventory cases (192 Chromium/PWA/push in this selected partition), six legacy
WebKit cases, 161 native capture scenarios, six fullstack cases, 92 integration
cases, 14 security cases, five organization-routing cases, performance, and all
migration checks. Hosted PR acceptance remains part of Phase 13.

## Authentication identifier editing and recovery refinement — 10 September 2026

Phase 13 remains `in_progress`; no second phase is opened. ADR-0049 resolves the Safari/iOS defect where **Ubah No. Reg** focused the identifier while it was still read-only and therefore did not raise the keyboard. Both the login and recovery handlers now commit their state through `flushSync` before focusing, so the field is editable inside the same user gesture.

The same change records the product-owner presentation decisions: the "Password akun", "Verifikasi akun", and "Ketersediaan reset" captions are removed and **Ubah No. Reg** is right-aligned; **Ubah No. Reg** and **Lupa Password?** render compactly at 36 px, an explicitly approved lower-than-44 px exception now documented in PRD §22.2; the shared reveal animation doubles to 480 ms height / 360 ms opacity with a 520 ms settle; and the birth-date day/month/year columns share equal fractions (including the sub-480 px layout) so the "Tanggal" label no longer clips. Display-layer plus interaction-ordering only; no schema, serializer, or OpenAPI change (`openapi:check` byte-stable).

The CI browser inventory now expects 362 tests.

## Hosted capture inventory correction — 10 September 2026

Phase 13 remains `in_progress`. PR #42 hosted application/security/container checks passed, but the report merger expected the retired 128-scenario inventory instead of 161. The merger, reporter and inventory regression now share one count definition; a real CLI regression rejects incomplete evidence. Local tooling validation passed; replacement hosted acceptance is pending.

## Registration-first authentication and DOB import — 10 September 2026

Implementation work under the existing Phase 13 `in_progress` boundary; no second phase is opened. ADR-0048 defines one workforce/Union login page, default-workforce entry and session-scoped defer, DOB recovery excluding TM/Union, and compatible seven/eight-column authoritative imports. Code, synthetic coverage, local validation and native capture review are complete. The gallery contains 161 scenarios/164 PNGs, including 33 new auth references; final scoped browser, legacy and recovery captures passed. Operational workbook import, deployment and hosted acceptance remain separate.

Acceptance includes calendar-only migration/import preservation, credential concurrency and revocation, shared Union password entry, responsive/reduced-motion/legacy accessibility, real-API recovery and native auth captures. The source workbook was parsed read-only: 7,418 unique rows, 7,018 DOB values and 400 TM members. No source PII was committed.

## Organization dashboard transaction acquisition stabilization — 9 September 2026

The `staging` push at `95ca2b50` failed only the organization-dashboard performance test when Prisma's default 2-second interactive-transaction acquisition limit expired under the intended 50-concurrent workload. The preceding six hosted runs measured 1,763–2,055 ms p95, confirming that the framework's acquisition cutoff overlapped the unchanged 3,000 ms product performance budget. The dashboard transaction now explicitly uses 5,000 ms `maxWait` and 5,000 ms `timeout` with the existing REPEATABLE READ isolation. SQL, connection-pool sizing, concurrency, API/schema output, retries, and the p95 threshold are unchanged.

Focused snapshot integration passed 22/22. Three ordinary local performance runs passed at 319–337 ms p95, and three isolated Linux x64 runs with both Node and PostgreSQL limited to two CPUs passed at 1,787–1,841 ms p95 over 150 requests/50 concurrent without `P2028`. Clean quality parity passed with integration 88/88, security 14/14, final performance p95 2,207 ms, browser 310/310 and full-stack 5/5; migration, deployment, production Compose, routing/non-root/persistence, Gitleaks and workflow/Dockerfile lint gates also passed. At user direction, a stalled Docker Desktop Trivy database download was deferred to the mandatory hosted scanner job. Hosted run `34320722503` then passed performance at 1,574 ms p95 and every independent gate, but exposed a full-stack audit test's dependence on the first unfiltered ten-row page. The test now uses its existing action filter and passes 5/5 locally; a replacement hosted run remains required. Phase 13 remains the only `in_progress` phase.

## Inbox card PIC alignment and hero audience polish — 9 September 2026

Implemented on `feat/pic-voice-polish` per product-owner direction (ADR-0046): the shared inbox voice card aligns the PIC/"Belum ditugaskan" chip with the severity label on the top row (footer chip retained only for Union identity cards), person names clip to the first two words plus an ellipsis via a unit-tested `shortenPersonName` helper and CSS ellipsis; the responder and leadership detail hero gains an `Area:` chip beside the category chip and a `PIC: … | Pelapor: …` grid (reporter, compact conversation, closed, and Union surfaces unchanged); and the reporter's own detail no longer shows the "Klasifikasi" and "Klasifikasi awal" rows while responder/leadership audiences keep them. Display-layer only: no schema, serializer, or OpenAPI change (`openapi:check` byte-stable).

Local parity passed: frozen install, format, lint, typecheck, unit (API 83, UI 26, frontend-core 15, Admin 2, workforce 86), `openapi:check`, destructive migration check against `origin/staging`, production build, PWA compatibility (main gzip 140186 bytes), integration 88/88 and security 14/14 on Docker PostgreSQL, mocked browser suite 310/310 twice (Chromium, visual, PWA, push, legacy WebKit), fullstack 4/4, Gitleaks directory scan (no leaks), and `git diff --check`. Affected visual baselines were regenerated and verified twice without updates on darwin and canonical Linux x64 (Docker `--platform linux/amd64`, Node 22.23.2, pnpm 11.8.0, Playwright 1.62.1), with Linux arm64 maintained for the detail identity family; the handover visual fixture now represents the `GENERAL_RESPONDER` audience. Deployment/container checks were not rerun because no deploy, workflow, or Dockerfile input changed. Phase 13 remains the only `in_progress` phase; hosted acceptance is unchanged.

## Responder dashboard and create-flow UI polish — 8 September 2026

Implemented on `feat/ui-tuning-8-sep` per product-owner direction (ADR-0043, PRD §18.8.3 and §12.1/§12.2/§15.4 amendments): Private Voice destinations always render as "Komite" via a shared `PRIVATE_ROUTE_LABEL` (create/preview route rows, detail hero PIC, Union work-items copy); Private analysis is gated on the full privacy checklist with a disabled "Simpan & Analisis" and `aria-live` helper; the photo guidance renders as one identically-styled `(i)` block below the picker (format row above the ATSG row); "Kembali ke login" is bold cobalt on the forced-password screen; the dashboard basis tab reads "Pelaporan", the summary reads "Ringkasan Voice", and the hero drops the avatar, Buat Voice orb, "Operasional Responder" badge, and metadata context line while keeping the read-only chip. Display-layer only: no schema, serializer, or OpenAPI change (`openapi:check` byte-stable). Amended 24 September 2026: the summary shows Terbuka/Direspons/Diproses/Selesai counts with a small "Total N" chip beside the "Ringkasan Voice" heading (ADR-0043 amendments). Amended 28 September 2026 (ADR-0055, PRD §18.8.4): the basis toggle reads "Voice Untuk Saya"/"Voice Tim Saya", sits in the hero above the summary for Section/Department/Division Heads only, Director and Union have one handling dashboard, and the filter header action is Refresh.

Local parity passed: frozen install from clean artifacts, audit (3 moderate, 0 High/Critical), format, lint, typecheck, unit (API 82, frontend-core 15, Admin 2, workforce 83), destructive migration check against `origin/staging`, integration 84, security 14, performance p95 317 ms at 50k Voices, reconciliation dry-run, production build, PWA compatibility (main gzip 139392 bytes), mocked browser suite 292/292 (Chromium, PWA, push, legacy iOS), fullstack 4/4 on Docker PostgreSQL, Compose config, Gitleaks directory scan (no leaks), and `git diff --check`. Visual baselines regenerated for all 17 dashboard scenarios and the affected create/consent/password/union/home surfaces at 360/768/1440 on darwin and canonical Linux x64 (Docker `--platform linux/amd64`, Node 22.23.2, pnpm 11.8.0, Playwright 1.62.1), verified twice without updates on both platforms. Deployment/container checks were not rerun because no deploy, workflow, or Dockerfile input changed. Phase 13 remains the only `in_progress` phase; hosted acceptance is unchanged.

## Dashboard scope consistency — 7 September 2026

Implemented on `fix/pic-dashboard-data`: explicit OWN/PARENT/GLOBAL scope modes; atomic URL reset on scope changes; own-unit defaults; selectable-unit restrictions distinct from overview buckets; Section Head organization totals; global Division Head aggregates retained; exact additional Default PIC mappings; repeatable-read aggregate snapshots; Jakarta date bounds and coordinated polling. No schema migration. PRD §18.8.2 and ADR-0042 supersede older selection and Section Head aggregate rules.

PostgreSQL integration (84 tests), security (14), unit suites, typecheck/lint/build, browser roundtrips and performance have passed locally. Fresh pre-commit parity passed with full-stack (4 tests), browser (291 tests), production containers and security scans; dashboard performance p95 was 324 ms. Delivery is authorized to `staging` without hosted CI monitoring; canonical visual verification passed on darwin and Linux x64; current exact evidence is maintained in sessionHandoff.md. Phase 13 remains the only `in_progress` phase and hosted acceptance is unchanged.

## Organization dashboard visibility corrections — 7 September 2026

Implemented locally on `feat/pic-dashboard-improvements-oc` per product-owner decision: the organization dashboard aggregate no longer withholds dimensions for cross-detail cohorts below five; `protected`/`suppressedDimensions`/`suppression` were removed from the `DashboardView` contract and `total` is always numeric. Unknown organization buckets merge into one stable row per meaning, fixing duplicated "Belum ditugaskan ke section" rows that accumulated across level switches via duplicate React keys. Zero-count severity rows are hidden and three helper captions were removed. ADR-0042 records the amendment and PRD §18.8.1 captures the product decision. Phase 13 remains `in_progress`; no hosted delivery is claimed.

## Workforce password deferral and Voice copy polish — 6 September 2026

Implemented locally on `feat/visual-improvements-1`: authenticated and CSRF-protected `POST /api/v1/auth/defer-password-change` unlocks only the current restricted `WORKFORCE` session, records one transition audit, and leaves the account flag plus other sessions unchanged. Union and CARE Admin remain mandatory/default-deny. The workforce password gate offers `Lain kali` without explanatory helper copy; its policy helper and state-specific safe failure alerts use the approved copy. Login and Create Voice use the approved Indonesian copy, accessible `Isi Voice` label, location placeholder, and responsive wrapping/touch-target polish. ADR-0040 records the security and UX decision. Generated OpenAPI/client outputs, integration/full-stack coverage, and affected Linux x64/macOS visual baselines were refreshed. Phase 13 remains `in_progress`; no hosted delivery is claimed.

## Voice consent and confirmation refinement — 5 September 2026

Implemented locally on `feat/voice-consent-ui-polish`: audience-aware reporter labels, Private contact consent with additive immutable snapshots and atomic draft updates/submission, ATSG form helper, password back navigation, compact confirmation without classification-source metadata, and optional closure photos. ADR-0038 records the contract and migration. Phase 13 remains `in_progress`; hosted delivery is not claimed by this local refinement. Validation evidence is recorded in the latest session handoff.

## Assignment scrolling refinement — 5 September 2026

Implemented locally: a bounded assignment body with persistent actions, candidate search, selection summary, and loading/error recovery (ADR-0039). Responsive, keyboard, Axe and legacy WebKit regressions plus new visual baselines cover long candidate lists. Union General viewing investigation is explicitly deferred at user request; no browse changes were made. Phase 13 remains `in_progress` with hosted acceptance unchanged.

PR #32 visual CI remediation: platform/architecture-specific Darwin/Linux ARM64/Linux x64 baselines replace cross-OS comparison for the new consent/assignment tests and identified detail. Thresholds and application behavior are unchanged; Phase 13 hosted acceptance remains open.

Staging follow-up (5 September): PR #32 merged and hosted quality passed; container gate requires patched libuuid 2.42.3-r0 from a narrowly tagged source until the stable x86_64 package index catches up in both web runtimes and PostgreSQL. Phase 13 remains in progress until staging delivery succeeds.

Container follow-up (6 September): stable Alpine v3.24 now supplies patched `libuuid 2.42.3-r1` for Linux x64 and ARM64. ADR-0041 removes the temporary edge repository and advances the exact pin in PostgreSQL and both nginx runtimes. Pulled Linux x64 production Compose build/runtime/persistence parity and Trivy 0.70.0 filesystem plus five-image HIGH/CRITICAL scans passed; task-started containers were removed. Hosted Phase 13 acceptance remains open until the authorized PR runs in CI.

## Sequencing Gates

Tiga gate berikut bersifat wajib:

1. **Backend Complete Gate** — seluruh remediation schema, organization master, routing, authorization, Union, AI classification/location review, dashboard, migration, OpenAPI, dan backend regression selesai sebelum frontend dimulai.
2. **Frontend Complete Gate** — workforce PWA dan Admin app, generated-client integration, accessibility, responsive behavior, dan two-origin Playwright journeys selesai sebelum production containerization/deployment dimulai.
3. **Delivery Complete Gate** — production Dockerfiles, Caddy/Compose, CI/CD release automation, staging rehearsal pada dua domain, dan production readiness selesai terakhir.

Pengecualian selama pekerjaan backend hanya untuk Docker-managed PostgreSQL/pgvector, disposable test database, dan CI service container. Production Dockerfiles, Caddy/remote Compose, release-by-SHA, serta deployment automation tetap ditunda sampai Frontend Complete Gate.

## Historical Baseline and Supersession Rule

Phase 0–5 tetap `done` sebagai catatan implementasi historis dan scope-nya tidak ditulis ulang seolah-olah telah memenuhi PRD v1.1. Implementasi tersebut masih mengandung asumsi v1.0 yang kini **superseded**: exclusive single-role accounts, Employee/Manager CSV dan Union JSON, Manager per area/category, shared Union account, Manager-managed Section Heads, Vertex/Gemini, Admin-anonymous Private, baseline 2.000 account, serta satu frontend.

Phase 6 wajib memperbaiki dan memigrasikan implementasi tersebut. Status `done` pada Phase 0–5 tidak berarti kontrak lama tetap berlaku dan tidak boleh dipakai untuk melewati acceptance Phase 6.

---

## Phase 0 — Product and Architecture Baseline

Status: `done` — historical v1.0 baseline; superseded where Phase 6/PRD v1.1 differs.

Deliverables historis:

- PRD CARE v1.0, initial architecture/sequencing ADRs, roadmap, dan session handoff;
- keputusan awal role, privacy, AI, lifecycle, storage, deployment, testing, dan accepted risk;
- urutan backend → frontend → containerization/deployment.

Acceptance historis:

- requirement dan edge case v1.0 tercatat;
- external dependency dan launch blocker terlihat;
- application implementation belum dimulai pada akhir phase ini.

---

# Backend Track

Frontend implementation dilarang dimulai sampai seluruh Phase 6.1–6.6 lulus dan Backend Complete Gate tercatat `passed` pada handoff.

## Phase 1 — Backend Repository and Toolchain Foundation

Status: `done` — historical delivered baseline.

Dependencies: Phase 0.

Scope historis:

- pnpm monorepo, API/shared contracts/backend tests, Node/pnpm pinning, TypeScript, lint/format, Vitest, Prisma, OpenAPI generation, dan root backend scripts;
- Docker PostgreSQL/pgvector untuk development/integration test dan baseline GitHub Actions;
- release identity, `/health`, dan initial `/ready` endpoints.

Acceptance historis:

- install, format, lint, typecheck, unit smoke, API build, OpenAPI generation, Compose validation, fresh migration, dan integration smoke lulus;
- tidak ada frontend workflow atau production application containerization.

---

## Phase 2 — Backend Identity, Sessions, Provisioning, and Authorization

Status: `done` — historical v1.0 implementation; identity/import/role/route assumptions superseded by Phase 6.

Dependencies: Phase 1.

Scope historis:

- Employee/UserAccount/ManagerProfile/SectionHeadRelation/session/import/audit schema;
- CARE Admin bootstrap, authentication, reset/deactivation, CSRF, throttling;
- Employee/Manager/Union import, manager route uniqueness, Section Head mutation, role/object policies, dan Private serializers.

Acceptance historis:

- first-login/reset/session, import atomicity, old route uniqueness, old Private serialization, authorization, dan OpenAPI contract lulus terhadap v1.0.

---

## Phase 3 — Backend Voice Draft, Media, AI, and Submission

Status: `done` — historical v1.0 implementation; AI/routing/privacy assumptions superseded by Phase 6.

Dependencies: Phase 2.

Scope historis:

- VoiceDraft/Voice/Attachment/AIClassification, media pipeline, preview/draft/submit;
- Vertex adapter, old fixed category priority, confidence fallback, dan old Private/General routing;
- atomic submit, route validation, event/notification intent, fixtures, dan prompt/model versioning.

Acceptance historis:

- draft/media/submit/routing/AI/logging tests lulus terhadap v1.0 contract.

---

## Phase 4 — Backend Lifecycle, Assignment, Timeline, and Conversation

Status: `done` — historical v1.0 implementation; Union/assignment/privacy assumptions superseded by Phase 6.

Dependencies: Phase 3.

Scope historis:

- VoiceAssignment/Event/Conversation/Message/outbox/notification persistence;
- lifecycle transition, ask/proceed/assign/reassign/close, immutable chat, timeline/pagination;
- old Manager/Section Head/shared-Union ownership dan Private serialization.

Acceptance historis:

- transition/concurrency/object authorization/append-only/idempotency/OpenAPI checks lulus terhadap v1.0.

---

## Phase 5 — Backend Closure, Rating, Reopen, Dashboard, and Push

Status: `done` — historical v1.0 implementation; dashboard/access-scope assumptions superseded by Phase 6.

Dependencies: Phase 4.

Scope historis:

- ClosureCycle/evidence/Rating/reopen history;
- role-scoped dashboard, history/filter/search/pagination;
- Notification Center/Web Push, structured logging, metrics, outbox/storage/readiness diagnostics.

Acceptance historis:

- closure/rating/reopen history, old dashboard scopes, notification/push privacy, dan 50.000-Voice query profile lulus terhadap v1.0.

---

## Phase 6 — Backend Contract Remediation and Re-freeze

Aggregate state: `done`; seluruh subphase 6.1–6.6 selesai dan API v1.1 telah dire-freeze.

Dependencies: historical Phase 1–5 implementation and PRD v1.1.

Tujuan: memigrasikan implementasi v1.0 ke kontrak v1.1 tanpa menghapus ID, event, closure, rating, notification, route owner, assignment, actor, atau PIC historis. Gunakan expand/contract migration; perubahan source code dimulai pada subphase implementasi ini, bukan pada sesi revisi dokumentasi.

### Phase 6.1 — Schema, Capability, Effective Master, and Historical Backfill

Status: `done`

Scope:

- desain expand/contract dari current schema untuk account kind, structural position mentah, capability, overview/detail/action scope, dan effective-dated organization snapshot;
- composite organization unit `Directorat + Division + Department`;
- effective route/default PIC/global PIC, Union level, Private identity-consent snapshot, location-review snapshot, dan legacy-handler access;
- backfill Voice, assignment, event, closure, rating, notification, reporter organization, route owner, handler, dan actor snapshots tanpa mengganti ID/historis;
- compatibility window untuk old columns/API selama backfill dan contract cutover;
- current-schema upgrade fixture dan rollback-by-compatible-code analysis.

Acceptance:

- fresh migration dan upgrade dari migration baseline saat ini lulus pada PostgreSQL nyata;
- backfill deterministik, rerunnable/idempotent, dan mempunyai reconciliation counts;
- satu account dapat tetap Member sekaligus structural reader/default/global route PIC;
- perubahan organization/position tidak mengubah historical ownership/actor/PIC;
- legacy active handler hanya mempertahankan akses Voice lama sampai selesai dan tidak eligible untuk route baru;
- tidak ada destructive drop sebelum seluruh reader/writer memakai schema baru dan verification query green.

### Phase 6.2 — Authoritative XLSX/CSV Import and Administration

Status: `done`

Dependencies: Phase 6.1.

Scope:

- ganti import terpisah Employee/Manager/Union dengan satu file `.xlsx` atau UTF-8 `.csv`; XLSX memakai sheet `MFG + QD`, dan kedua format memakai tujuh header persis;
- preserve leading-zero no.reg, raw structural position, composite unit, preview/confirm/history, dan 10.000-account baseline;
- monthly full snapshot: create/update/deactivate, session revocation, effective history, mapping invalidation, dan legacy handler preservation;
- preview diff untuk posisi/unit/route gap/global PIC invalid/Union gap;
- atomic confirm dan remediation queue dengan locked actions: default PIC, PIC global, dan tiga akun Union;
- Department Head aktif otomatis menjadi Manager; Admin dapat memilih active employee sebagai default PIC untuk named department tanpa Head;
- satu global PIC dipilih dari active Department Head;
- tepat satu Union Head dan dua Union Officer dikelola terpisah dari workbook;
- read-only Section Head candidates dari active snapshot; hapus promote/transfer/remove APIs.

Acceptance:

- fixture XLSX/CSV menguji exact sheet/header/column count, quoting/BOM CSV, 7.018 rows, leading-zero no.reg, duplicate validation, duplicate department names lintas divisi, 12 named departments tanpa Head, dan 188 rows `Department=14`;
- preview/confirm atomik, field-addressable, audited, dan tidak partial write;
- 10.000-account import memenuhi target performa;
- deactivated account tidak dapat login/bertindak, sementara legacy handler dapat menyelesaikan Voice lama dalam scope terbatas;
- invalidated default/global mapping menghasilkan remediation issue dan tidak menerima Voice baru;
- API import lama dan Section Head mutation tidak lagi tersedia setelah contract cutover.

### Phase 6.3 — General/Private Routing, Union, and Identity Consent

Status: `done`

Dependencies: Phase 6.2.

Scope:

- tambah `ENVIRONMENT`/Lingkungan;
- Safety, Environment, dan Facility seluruh area menuju satu global PIC; delegasi hanya ke Section Head dari department asal PIC;
- Work Difficulty menuju Department Head/default PIC pada composite unit reporter;
- `Department=14` tidak mempunyai General route, tetapi tetap boleh membuat Private;
- form/draft contract memulai pilihan Private/General dan mewajibkan `showReporterIdentity` hanya untuk Private;
- Private langsung menuju Union Head tanpa category routing; Head dapat assign/reassign Union 1/2 sebelum `IN_PROGRESS`;
- Union Officer hanya membaca/menangani assigned Private;
- Union `HIDE` serializer tanpa identity field, Union `SHOW` dengan nama/no.reg/division/department, dan Admin full-identity read-only serializer;
- immutable consent/profile/route/handler snapshots dan notification/audit redaction.

Acceptance:

- routing tests membuktikan tiga special categories menuju satu global PIC lintas area dan Work Difficulty memakai composite unit/default PIC;
- missing route dan `Department=14` menolak General submit dengan remediation serta mempertahankan draft;
- exactly-three Union setup, Head-first route, Officer assignment/reassignment boundary, dan operator attribution lulus;
- anonymous Union DTO tidak memiliki identity field; `SHOW` dan Admin DTO hanya memuat contract yang diizinkan;
- monthly master update tidak mengubah historical PIC/assignment/consent.

### Phase 6.4 — DeepSeek Chat Completions, Classification, and Location Review

Status: `done`

Dependencies: Phase 6.3.

Scope:

- hapus Gemini/Vertex, `@google/genai`, location provider, dan seluruh `VERTEX_*` runtime contract;
- official JavaScript SDK, `chat.completions.create`, `/chat/completions`, forced named function calls, dan local Zod validation;
- config `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_API_KEY`, `OPENAI_REASONING_EFFORT`, `OPENAI_TIMEOUT_MS`, `OPENAI_CONFIDENCE_THRESHOLD`, tanpa production default untuk base URL/model/key dan dengan reasoning effort kosong default `none`;
- minimized payload, bounded timeout/retry, schema validation, sanitized errors, versioned prompts/contracts;
- classification: nullable category untuk Private, severity, dan confidence; tidak ada fixed category priority;
- location review: `COMPLETE | INCOMPLETE | UNKNOWN`, warning, maksimal tiga suggestion questions;
- debounce/on-blur review, content-hash cache, invalidation, snapshot-bound acknowledgment, advisory warning, dan non-blocking provider failure;
- Manual Fallback: General memilih category+severity, Private memilih severity saja.

Acceptance:

- tests mencakup valid schema, refusal/incomplete, invalid schema, timeout, bounded retry, low confidence, missing config, Private severity-only, dan sanitized logs;
- location cache hit/invalidation, stale acknowledgment rejection, `INCOMPLETE` confirmation, dan provider failure path lulus;
- deterministic local mock `/chat/completions` smoke lulus untuk classification dan location function schemas tanpa external API key; live provider validation dipindahkan ke staging rehearsal setelah config tersedia;
- tidak ada Gemini/Vertex dependency, env, metadata, atau normative contract tersisa.

### Phase 6.5 — Dashboard, Detail/Action Authorization, and Cross-Cutting Services

Status: `done`

Dependencies: Phase 6.4.

Scope:

- pisahkan aggregate overview authorization dari scoped Voice list/detail/action;
- Manager: aggregate satu divisi, browse detail department sendiri, plus operational inbox untuk explicit global/default route;
- Division Head/Deputy/Pjt.: aggregate seluruh General, detail divisi sendiri, read-only;
- Director: aggregate/detail seluruh General, read-only;
- Union: aggregate/detail seluruh General read-only; Private Head semua, Officer assigned only;
- CARE Admin: operational overview dan read-only detail seluruh General/Private dengan full Private identity;
- Section Head hanya assigned Voice/action aktif; Member hanya Voice sendiri;
- grafik status, severity, category termasuk Environment, trend, division/department breakdown sesuai scope;
- consent/route-aware notifications, Web Push, media, timeline, audit, and closure/reopen regression.

Acceptance:

- authorization matrix seluruh account/capability/scope lulus pada aggregate, list, detail, media, timeline, dan mutation;
- aggregate-only response tidak membocorkan title, reporter, Voice ID, atau detail;
- Manager browse vs operational inbox boundaries terbukti;
- leadership/Director/Union General action ditolak walaupun detail dapat dibaca;
- Union Officer unassigned Private dan all non-Union leadership Private access ditolak;
- notification/media/privacy/lifecycle regressions green.

### Phase 6.6 — Contract Regeneration and Backend Complete Gate

Status: `done`

Dependencies: Phase 6.1–6.5.

Scope:

- regenerate/version OpenAPI dan shared TypeScript client untuk workforce/Admin apps;
- remove superseded endpoints/fields after compatibility checks;
- run unit, real-PostgreSQL integration, migration upgrade, security, AI, media, notification, concurrency, idempotency, audit, dan performance suites;
- seed 10.000 accounts/50.000 Voice, 50 concurrent users, organization edge cases, and privacy fixtures;
- document backend run commands, env contract, error catalog, migration/backfill procedure, dan two-app integration guide.

Backend Complete Gate acceptance:

- seluruh Phase 6 acceptance green dan tidak ada placeholder/mock business behavior;
- fresh migration serta current-schema upgrade/backfill green dengan historical reconciliation;
- workbook-shape/monthly-update/remediation/routing/Union/privacy/dashboard tests green;
- 10.000-account/50.000-Voice/50-concurrent profile memenuhi PRD target;
- no unresolved Critical/High backend security finding;
- OpenAPI drift check dan generated client green;
- mock DeepSeek `/chat/completions` classification/location smoke green tanpa external API key, sesuai keputusan pengujian; live provider smoke menjadi staging validation dan bukan Phase 6 test dependency;
- handoff mencatat **Backend Complete Gate: passed** sebelum Phase 7 dimulai.

Gate saat ini: **passed** pada 26 Agustus 2026. Phase 7 boleh dimulai. Base URL/model/API key riil tetap external dependency untuk staging dan production, bukan dependency unit/integration/smoke test.

---

# Frontend Track

Phase 7–11 hanya boleh dimulai setelah Backend Complete Gate. Backend contract change setelah freeze memerlukan compatibility review, client regeneration, dan rerun affected tests.

## Phase 7 — Shared Frontend Foundations for Workforce and Admin

Status: `done` — completed 26 Agustus 2026; visual contract refined against the mobile dashboard reference on the same date.

Dependencies: Phase 6 Backend Complete Gate.

Scope:

- React/Vite foundations untuk workforce PWA dan separate Admin React app;
- shared design tokens/components/generated OpenAPI client/error/session/CSRF utilities;
- host-scoped authentication, forced-password-change, capability-aware router, loading/error/permission/conflict states;
- same-origin `/api/v1` proxy contract pada kedua origin dan strict cache/credential isolation;
- workforce manifest/service-worker/offline shell foundation; Admin app selalu network-only dan bukan PWA.
- `apps/web-voice` dan `apps/web-admin` menggantikan placeholder frontend lama; shared boundaries berada di `packages/ui` dan `packages/frontend-core`;
- `/design` tetap public, unlisted, `noindex`, lazy-loaded, mock-only, dan tidak melakukan session/API bootstrap;
- Admin memakai hard desktop gate ≥1280 px; di bawah gate protected tree tidak di-mount dan tidak melakukan fetch;
- CARE light design system memakai token contract, Inter Variable, cobalt/cyan palette, Radix semantics, dan motion patterns yang diadaptasi secara selektif dari BeUI dengan attribution MIT.

Acceptance:

- kedua app build tanpa handwritten duplicate API wire types;
- origin/cookie/CSRF/cache isolation tests lulus;
- shared UI accessible/responsive dan account switch membersihkan scoped cache;
- seluruh mutation network-only.
- unit/component tests, token-contract scan, Axe, keyboard/focus, reduced-motion, 360/768/1440 visual regression, PWA offline fallback, production artifact split, dan two-host storage isolation lulus;
- workforce production build menghasilkan manifest/custom service worker dan mengecualikan `/design` chunk dari precache; Admin build tidak menghasilkan manifest/service worker.

## Phase 8 — Admin Application and Organization Operations

Status: `done` — subphases 8.0–8.5 complete; Phase 8.5 accessibility/security/performance/full-stack acceptance passed.

Dependencies: Phase 7.

Scope summary:

- menutup gap backend/OpenAPI terlebih dahulu, lalu membangun seluruh journey Admin di shell desktop Phase 7 memakai CARE light design system tanpa identitas visual baru;
- single CARE Admin credential v1 yang CLI-managed; UI tidak membuat/reset/menonaktifkan akun Admin; Accounts hanya mengelola workforce dan Union;
- cursor pagination, signed opaque cursor, Idempotency-Key, optimistic expectation, CSRF, audit reason, dan typed health/ready/release.

### Phase 8.0 — Contract and Backend Completion

Status: `done` — implemented 27 Agustus 2026

Scope:

- regenerasi OpenAPI dan `@care/contracts`; semua response eksplisit tanpa `additionalProperties` untuk data yang di-render UI;
- semua list besar memakai signed opaque cursor, `limit`, filter, dan stable sort server-side;
- mutation sensitif memakai `Idempotency-Key`, optimistic expectation, CSRF, audit reason, dan response versi terbaru;
- indeks PostgreSQL untuk account, organization unit, import history/change, Voice Explorer, dan audit cursor queries;
- perluas import preview response (checksum, version, expiry, typed summary, blocking errors, route gaps, Department=14 count, invalid global PIC, Union gaps); `GET .../{id}/changes` cursor-paginated dengan filter `CREATE | UPDATE | DEACTIVATE | UNCHANGED`;
- confirm `{ checksum, expectedVersion }` plus `Idempotency-Key`; stale preview, checksum mismatch, duplicate payload beda, dan expired batch menghasilkan conflict stabil;
- current effective snapshot dan organization-unit list/detail (composite unit, member/head counts, route health, source snapshot);
- import list/history cursor-paginated dengan status `PREVIEWED → QUEUED → PROCESSING → CONFIRMED | FAILED | EXPIRED`;
- remediation list/history typed, paginated, filter status/type/unit/batch; default PIC mutation dengan `expectedCurrentRouteId` dan reason; Global PIC hanya active Department Head dengan `expectedCurrentRouteId`;
- account search dengan eligibility filter; Union slot mutation dengan username/displayName/expected term/reason dan legacy preservation;
- account list/detail paginated dengan search/filter kind/status/unit/position; reset-password workforce/Union dengan session/push revocation dan `passwordChangeRequired`; activation/deactivation dengan reason/version dan constraint legacy ownership;
- audit list/detail Admin-only dengan cursor, date range, action/result/actor/resource/correlation; Voice list dengan cursor/search/status/visibility/severity/area/category/handler/date dan stable sort;
- detail DTO sesuai runtime (route owner, current handler, attachment metadata, classification, location review, version, reporter snapshot); `AdminPrivateVoiceDetail.reporter` exact 7 fields;
- semua Admin read terhadap Private (list/detail/timeline/message/media) mencatat audit event teredaksi; mutation Voice oleh Admin ditolak;
- system status memakai typed `/health`, `/ready`, `/release.json` dengan diagnostic tereduksi.
- PR review hardening: account/read attachment storage redaction, transactional idempotency replay tanpa plaintext temporary password, account `version` CAS, resource advisory locks plus partial unique active-route/Union indexes, database-backed `ImportChange`, terminal raw-import deletion, dan actual XLSX inflate limits;
- post-review concurrency hardening: expiry raw-file deletion memakai locked state reread + `PREVIEWED→EXPIRED` CAS; route assignment, status deactivation, Union replacement, dan monthly-import deactivation memakai deterministic account row locks; migration menghapus legacy reset/Union replay records yang berpotensi berisi plaintext;
- shared Admin API boundary mengambil request/query/response type langsung dari generated operations; test filenames dan suite names phase-neutral agar reusable lintas roadmap.

Acceptance:

- OpenAPI generation deterministic dan drift check hijau;
- cursor pagination, idempotency conflict, stale version, dan type-exact Private DTO lulus;
- PostgreSQL integration untuk XLSX/CSV valid/invalid, leading-zero, 10k preview, atomic confirm, polling state, deactivation, route invalidation, PIC remediation, Union replacement, reset/session revocation, audit persistence hijau;
- concurrency duplicate confirm, simultaneous route/Union replacement, stale version, idempotency mismatch hijau;
- security CARE_ADMIN-only, CSRF, IDOR, forbidden Admin Voice mutation, audited Private access, sanitized audit hijau;
- performance 10k accounts/50k Voices untuk account search, import changes, Voice Explorer, audit hijau;
- fresh/upgrade migration, lint/typecheck, unit/integration/security/performance/build, Gitleaks hijau.
- remediation evidence: API unit `25`, integration `13`, security `5`, seeded performance `10k/50k/50`, deterministic OpenAPI hashes, build, dan Playwright functional/visual/PWA hijau; PWA CI dijalankan lima kali (`10/10`) tanpa flaky; satu Moderate dependency advisory tetap tercatat, tanpa High/Critical.

### Phase 8.1 — Admin Data Layer and Routing

Status: `done` — implemented 27 Agustus 2026

Scope:

- pecah shell monolitik menjadi feature routes: Overview, Imports/Master Data, Remediation/Routes, Union Accounts, Accounts, Voice Explorer, Audit, System Status, Account;
- generated client via Phase 7 transport, session-scoped React Query keys, targeted invalidation, typed error mapping, network-only mutation;
- filter/list state di URL search params; hard gate 1280 px tetap sebelum Query/Auth/Router; tidak ada CacheStorage/IndexedDB/service worker.

Acceptance:

- routing, query-key isolation, URL filter persistence, gate non-fetch, dan typed error mapping lulus.

### Phase 8.2 — Import/Master/Remediation/Union

Status: `done` — implemented 27 Agustus 2026

Scope:

- upload `.xlsx`/`.csv` 10 MB, preview summary, error sheet/row/field, paginated change table, typed confirmation dialog, polling queued/processing, terminal state, history, current effective snapshot;
- remediation queue per issue type/unit, drawer pilih PIC dan reason, current mapping, resolution history, Section Head candidates read-only;
- Union tiga fixed slot cards dengan provision/replace dialog, forced-password notice, consequence, audit link.

Acceptance:

- import preview/history, remediation, dan Union journeys mocked-contract lulus; Section Head tetap read-only.

### Phase 8.3 — Accounts and Audit

Status: `done` — implemented 27 Agustus 2026

Scope:

- server-side search/filter accounts; detail drawer organization/capability/status; reset/activate/deactivate dengan confirm dan reason; CARE Admin read-only;
- Voice Explorer paginated filter table tidak; Accounts/Audit focus.
- audit sanitized event table dan drawer dengan actor snapshot, action/result, resource, timestamp, correlation, release SHA, reason, safe summary.

Acceptance:

- component tests untuk account constraints, audit filtering, dan read-only boundaries lulus.

### Phase 8.4 — Voice Explorer and System Status

Status: `done` — implemented 27 Agustus 2026

Scope:

- Voice Explorer paginated filter table, detail drawer read-only dengan “akses Private diaudit” notice, full immutable reporter identity untuk Private, attachment/classification/location/conversation/timeline tanpa action;
- System Status API/database/migration/storage/outbox, OpenAI/push config state, release SHA, last-refreshed, manual refresh, polling 30s hanya saat visible.

Acceptance:

- Voice read-only dan system status degradation paths lulus; Private access audited.

### Phase 8.5 — Accessibility, Security, Performance, and Full-Stack Acceptance

Status: `done`

Scope:

- Axe, keyboard/focus-return, reduced-motion, loading/empty/error/permission/conflict, long-content, 1280/1440 no-overflow;
- Playwright mocked-contract setiap halaman dan error state;
- full-stack Playwright terhadap disposable PostgreSQL/API/Admin proxy: bootstrap → login → forced password; invalid→valid import → confirm → remediation; default/global PIC dan Union setup; deactivation/invalidation; reset/session revocation; Private full-identity read-only dengan audit; audit filtering dan system-status;
- Admin build assertion tanpa manifest/sw/offline cache/fetch di bawah gate.

Acceptance:

- seluruh Phase 8.0–8.5 acceptance hijau; tidak ada Admin provisioning/reset/deactivation UI untuk CARE Admin; tidak ada Section Head mutation/raw download/export/bulk/offline;
- ADR Phase 8, session handoff, dan implementationPhases diperbarui; PRD mengunci single CLI-managed Admin;
- production containerization tetap out of scope.

Completed evidence:

- `e2e/admin-a11y.spec.ts` — Axe WCAG 2.1 AA + no document overflow for all nine Admin pages at 1280/1440, long-content clamp, focus trap/return, reduced-motion; the shared `Dialog`/`Drawer` focus-return defect (focus fell to `<body>` for controlled dialogs) was fixed in `packages/ui/src/overlays.tsx`;
- `e2e/admin-journeys.spec.ts` — mocked-contract happy/error/empty state per Admin page; error states never leak stack frames or machine codes (`OverviewPage` gained a retryable error `Alert`);
- `e2e/admin-fullstack.spec.ts` — real API/Admin proxy/PostgreSQL wiring: bootstrap → login → forced password → Overview → Imports (invalid rejected) → Remediation → Union → Accounts reset → Private full-identity read-only → Audit filter → System Status → valid-import preview/confirm to `CONFIRMED` (gated `FULLSTACK_E2E=1`, serial);
- `apps/api/scripts/seed-admin-e2e.ts` + `e2e/global-setup.ts` — deterministic test-only seed invoked by the Playwright globalSetup only when `FULLSTACK_E2E=1`;
- `e2e/foundation.spec.ts` — Admin origin stays network-only at runtime (no service worker / CacheStorage / IndexedDB), no protected fetch below the 1280 px gate, and the Admin build carries no manifest/sw.

## Phase 9 — Member Voice Journey

Status: `done` — Member journey implemented, wired to the real backend, and acceptance-covered.

Dependencies: Phase 8 (sequencing exception granted; Phase 9–10 may receive scoped acceptance without opening the Frontend Complete Gate).

Scope (implemented — Member journey in `apps/web-voice`):

- architecture: typed `workforce-api` derived from generated operations, session-scoped `careQueryKey`, shared formatters, capability-aware `AppShell`/`BottomNav`/`Sidebar` and feature routes (`/`, `/voices/new`, `/drafts/:id/edit`, `/drafts/:id/preview`, `/history`, `/work-items`, `/general`, `/voices/:id`, `/notifications`, `/account`);
- Member Home with cobalt hero, greeting/profile, notification entry, `StatusSummary` status cards, recent Voice cards, resume-draft card, and Buat Voice CTA;
- Create Voice wizard: Private/General choice → details (area, location, title, detail, Private identity consent, photos) → save draft + AI classification + location review → manual fallback → review (route readiness, severity/category, attachments, location warning, consent) → idempotent submit; dirty-form guard, char counters, media preview/remove, upload progress, focus-to-error;
- preview page and closed-chat read-only rules; History with search/filter/cursor; Voice detail with metadata, PIC privacy label, media, classification source, location review, timeline, conversation, closure cycles/evidence/rating/reopen; Notifications center with unread count/pagination/mark-read/deep-link; Account session/capability/profile;
- timeline/messages cursor pagination (`useCursorFeed`) with an optional `order=desc` for the live chat; dashboard aggregate filters + suppression metadata (`GeneralBrowsePage`).
- capability-derived mobile/desktop navigation labels `/history` as Voice Saya for
  every workforce account; mobile Lainnya sheet contains Notifikasi and Akun;
  account/push/detail/create/history surfaces use the reference-led workforce
  presentation without changing Admin product styling.

Acceptance status: Member journey implemented on the real backend and verified via integration (31), security (5), unit, build, and Playwright (chromium/visual/pwa 20 passed). Full Phase 9/10 acceptance and the complete Phase 10 responder/leadership matrix now covered by `responder-matrix.integration.test.ts`.

## Phase 10 — Responder and Leadership Journeys

Status: `done` — responder/leadership matrix implemented and acceptance-covered.

Dependencies: Phase 9 (batch sequencing exception applies as above).

Scope (implemented):

- capability-aware responder Home split (division aggregate vs operational inbox);
- `WorkItems` severity-first operational inbox with search/filter/cursor pagination and typed `nextCursor`;
- `General` read-only browse aggregate/detail for Union and Leadership;
- server-computed `availableActions` plus `ActionPanel` (ask/proceed/close) wired to lifecycle mutation endpoints;
- backend `work-items` aligned to `/voices` cursor/filter/search contract;
- assign/reassign `expectedVersion` CAS; `GET /voices/:id/assignment-candidates` (section heads for General, union officers for Private); `ActionPanel` Assign/Alihkan dialogs listing eligible candidates; assign only allowed for a route-owning Manager (General) or Union Head (Private);
- close links staged closure evidence (1–5 cap, `EVIDENCE_LIMIT`) to the closure cycle; reopen falls back to the route owner when the last PIC is deactivated; close dialog stages and requires evidence (close-evidence UI);
- ask/proceed/close/rate/addMessage honor `Idempotency-Key` (atomic replay record + conflict handling) and the frontend reuses a stable key per logical mutation;
- Section Head aggregate overview scoped to `currentHandlerId`; `detailScope`/`workItemScope` empty sentinel fixed; Admin Voice Explorer consumes paginated timeline/messages.
- Manager and leadership Home use a comprehensive 30-day-default aggregate
  dashboard with URL presets/custom range, KPI, accessible status/severity/
  category/trend/organization charts, suppression explanation, and explicit
  loading/offline/error states.
- `/work-items` is the unified role-aware Voice Member workspace for workforce
  monitoring roles; it uses active/closed/all views, scoped handler options,
  search/filter/date state in the URL, severity-first cursor pagination, and
  server-authoritative action availability. Leadership remains read-only and
  Private Voice is excluded.
- Voice detail consumes `conversationState`: chat is absent for Open/direct
  Proceed without a room, active from In Verification and continuing In
  Progress when created, and read-only after Closed. Ask/Assign focuses an
  active/empty room and backend message endpoints enforce the same state.

Acceptance status: the dashboard/detail/action matrix, aggregate/design leakage checks, conditional Private identity/Officer assignment isolation, timeline/messages cursor pagination, dashboard filter/suppression metadata, and responder/leadership mocked Playwright journeys are now covered by `responder-matrix.integration.test.ts` and the `member-voice`/`admin-explorer` e2e specs. Phase 8.5 remains `in_progress`; Frontend Complete Gate stays blocked until Phase 8.5 and Phase 11 pass.

## Phase 11 — Frontend Completion, Workforce PWA, Accessibility, and Two-App E2E Gate

Status: `done` — Frontend Complete Gate passed on 27 Agustus 2026.

Dependencies: Phase 7–10.

Scope (implemented):

- workforce capability resolver menetapkan `unsupported | core-online | pwa |
push`: iOS 11.3 adalah minimum Core Online, Web Push iOS membutuhkan 16.4+
  dan Home Screen, sedangkan Android/non-iOS tetap capability-driven tanpa
  standalone requirement khusus iOS;
- app dan custom service worker diturunkan ke target `safari11.3`; external ES5
  bootstrap/polyfill mempertahankan static loading shell dan mengubahnya menjadi
  retry/compatibility guidance ketika module gagal mount, tanpa inline script
  atau legacy-plugin CSP exception;
- Service Worker/Workbox diload secara lazy setelah probe PWA lulus. Failure
  turun non-blocking ke Core Online dan legacy tier melakukan best-effort cleanup
  registration/cache CARE lama; shared Select memakai native control ketika
  PointerEvent/ResizeObserver tidak tersedia;
- compatibility unit/artifact gate dan current-WebKit iOS 11.3 capability
  emulation mencakup workforce online journeys. Real-device iOS 11.3 bukan
  acceptance requirement dan limitation tersebut dicatat eksplisit;
- workforce Web Push opt-in: `useWebPush` + `PushSettingsCard` (subscribe/
  unsubscribe/status, unconfigured/unsupported/denied/iOS-install degraded
  states, explicit gesture, session-keyed invalidation) wired to the existing
  backend push contract and service-worker push/notificationclick handlers;
- PWA install/update/offline/stale behavior verified; cache exclusions preserved;
  service worker registers a privacy-stripped offline summary cache for
  `/dashboard/member` only (no Private titles/draft content cached); offline
  stale banner + recent/draft suppression on the member home;
- Admin network-only validation re-verified (no service worker/manifest/offline
  cache, no protected fetch below the 1280 px gate);
- responsive polish, WCAG 2.1 AA, keyboard/focus/reduced-motion, no-overflow,
  44 px mobile bottom-nav touch target; mobile auth-brand contrast fix;
- create-wizard step advance fix (visibility → detail);
- two-origin full Playwright: expanded options-based `mockWorkforceApi`,
  `workforce-a11y/journeys/push/security` specs, two new visual baselines, and a
  gated workforce full-stack smoke that reuses the seeded member and runs serially
  before the Admin full-stack journey; UI security probes (conditional Private
  identity hiding, aggregate non-leakage, CSRF on mutations, capability-gated
  actions, authorized media) pass;
- performance/bundle/build validation: workforce PWA precache 12 entries, Admin
  bundle sized, no regression.

Frontend Complete Gate acceptance:

- seluruh PRD UI journey tersedia tanpa placeholder;
- workforce PWA and Admin responsive supported-browser matrix green (Axe WCAG
  2.1 AA on all workforce routes, no-overflow at 360/768/1440, keyboard/focus/
  reduced-motion, 44 px mobile touch);
- Playwright pada kedua origin, Axe, no-overflow, production builds, dan privacy
  probes green (95 passed: chromium + visual + pwa);
- no unresolved Critical/High frontend finding;
- handoff mencatat **Frontend Complete Gate: passed** sebelum Phase 12.

Validation evidence: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
`pnpm build` green; `pnpm test:unit` green (API 34, ui 8, frontend-core 9,
web-voice 19, web-admin 2); Playwright `test:frontend:e2e` 95 passed.
See ADR-0010. Real Web Push delivery + VAPID credentials remain a staging
rehearsal concern (Phase 13), not this gate.

---

# Containerization and Deployment Track

## Phase 12 — Production Containerization for API, Workforce, Admin, and Caddy

Status: `done`

Dependencies: Phase 11 Frontend Complete Gate.

Scope:

- multi-stage production Dockerfiles untuk API, workforce web, dan Admin web;
- non-root/minimal runtime, PostgreSQL, Caddy dual-host config dengan same-origin `/api/v1` proxy;
- remote Compose, health checks, persistent database/media/Caddy/deployment volumes;
- migrate/bootstrap operational profiles, env validator, Hadolint/Trivy/non-root/secret assertions.

Acceptance:

- seluruh image build clean dan run non-root where applicable;
- dependency order, persistence, health/readiness/release identity, dual SPA/API routing, dan security headers lulus;
- tidak ada secret baked into image/repository.

Evidence 28 Agustus 2026:

- clean production-like build/start passed for PostgreSQL 16 + pgvector 0.8.6,
  API, workforce, Admin, and Caddy;
- every long-running container ran non-root; only Caddy published ports and the
  PostgreSQL/API data network remained internal;
- fresh migration/bootstrap, exact SHA on API and both frontends, dual-host SPA
  deep links/API proxy, Admin no-PWA contract, security headers, and cache policy
  passed;
- PostgreSQL system identity and a media sentinel survived restart;
- Trivy filesystem and all five runtime images reported zero High/Critical
  findings. See ADR-0011.
- a production-like local overlay and `pnpm local:up|down|status|logs` now run
  the full PostgreSQL/migration/bootstrap/API/workforce/Admin/Caddy graph on
  `care.localhost:8080` and `admin.care.localhost:8080` without requiring
  OpenAI or Web Push; exact-SHA smoke and PostgreSQL down/up persistence passed;
- PostgreSQL Alpine's runtime UID/GID was verified as `70:70`; production VM
  ownership checks, CI bind setup, and local volume initialization use that
  image-defined identity.

## Phase 12.5 — Dynamic General Voice Category Catalog

Status: `done` — implementation and local static/database/full-stack parity complete; hosted delivery continues in Phase 13.

Dependencies: Phase 12 baseline and ADR-0029.

Scope:

- migrate four static category assumptions to a revisioned database catalog with six Indonesian defaults, stable keys, archive/reactivate, immutable historical snapshots, and category reconciliation issues;
- route each category to an exact fixed department or reporter department, derive PIC from active Department Head/default route, and retire global-special routing for new Voice;
- expose authenticated workforce catalog and CSRF/idempotent/versioned Admin CRUD/history/status APIs plus server-side organization search and exact division filters;
- inject only active Definition/Examples as structured AI context while retaining code-owned instruction/tool wrapper and Private `category=null`;
- make Admin remediation and workforce fallback/dashboard/detail/filter surfaces consume the dynamic catalog;
- update OpenAPI/contracts, fixtures, seeds, PRD, ADR, and handoff.

Acceptance:

- unit, lint, typecheck, OpenAPI, build, destructive-migration, and diff checks pass;
- fresh and previous-schema migrations preserve Voice/classification/assignment/timeline/owner history and map legacy `FACILITY` to Fasilitas Umum;
- database integration proves six default routes, related reporter department, effective-time PIC changes, archive semantics, and deterministic reconciliation;
- Playwright proves Admin category lifecycle/search/filter/reorder/conflict/accessibility and workforce dynamic fallback/historical display;
- mandatory security, deployment, performance, and full-stack parity passes before this phase becomes `done` and Phase 13 resumes.

---

## Phase 13 — Staging Deployment and Rehearsal

Status: `in_progress` — resumed after Phase 12.5 local parity completed.

Dependencies: Phase 12.

Scope:

- release-by-SHA, checksum/safe path/deploy lock/high-water run, preflight/deploy/rollback/smoke;
- staging CI/CD with security/migration/container gates and stale-candidate rejection;
- deploy workforce ke `satucare.com` dan Admin ke `admin-pad.satucare.com`;
- live DeepSeek Chat Completions, auth, import/remediation, routing/Union/privacy, push/media, host isolation, migration, dan rollback rehearsal.

Acceptance:

- exact staging SHA tersedia pada kedua origin setelah green CI;
- Linux deployment lock, fresh/current-schema upgrade, persistent volumes, compatible code rollback, and release evidence lulus;
- end-to-end bootstrap/import/remediation serta critical workforce/Admin journeys green.

Implementation state 28 Agustus 2026:

- 15 September 2026 Ling migration raises the env-only `OPENAI_TIMEOUT_MS`
  default and ceiling from 60,000 to 90,000 ms per provider attempt. The
  historical 2 September alignment raised it from 30,000 to 60,000 ms. API
  validation, local setup, deployment rendering, Compose, and committed
  environment examples share the new value. The existing single transient retry
  is retained, so two failed attempts can consume approximately 180 seconds. PRD
  §13.5 and ADR-0028 now record the same boundary; Phase 13 status is unchanged;
- 1 September 2026 classification prompt enrichment is locally complete: the
  code-owned classification system prompt advances to `care-classification-v1.4`
  with expanded injection defense, dominant-primary category selection with
  boundary guidance, the full PRD severity rubric with per-level examples,
  rationale-code definitions, fallback-threshold-aware confidence calibration,
  and the smoke-test `DEFAULT_CATEGORY_CONTEXT` synchronized with the seeded
  catalog definitions and ordered examples. Location prompt remains
  `care-location-v1.2`. See ADR-0030;
- 15 September 2026 classification output is simplified in
  `care-classification-v1.5`: rationale-code instructions and the function-schema
  field are removed; historical persistence remains backward compatible through
  the internal `NOT_REQUESTED` marker. See ADR-0030;
- 1 September 2026 local-provider extension is complete without changing this
  phase status: independent `/inference` Compose originally ran Granite 4.2 3B through
  SGLang on `dx-2`; the existing Cloudflare tunnel publishes
  `inference.qd-tmmin.site`; CARE supports encrypted, hot-reloaded Admin AI
  configuration with environment fallback; and live Granite plus DeepSeek
  `none`/`high` classification/location scenarios passed. Context is 32,768
  tokens and generated output is capped at 4,096. See ADR-0028. Hosted CARE
  exact-SHA acceptance and rollback evidence below remain outstanding;

- route remediation follow-up is locally complete: affected departments are
  visible in a comprehensive KPI/filter/impact/hierarchy/timestamp workspace and
  its scope-aware drawer; default/global PIC resolution accepts only No. Reg,
  the backend resolves and validates the workforce account, and OpenAPI/client
  drift is regenerated. Union Home no longer calls the Member-only dashboard or
  exposes reporter actions. The blue hero and inner white status card are
  centered and constrained at 360 px. Targeted browser, Admin accessibility/
  no-overflow, and real-PostgreSQL regressions pass;
  hosted staging retest remains part of the open acceptance work. See ADR-0016;
- QA Report 1 remediation is complete locally before hosted acceptance resumes:
  the authoritative 7.018-row import is `CONFIRMED` with set-oriented unit,
  route, issue, omission, legacy-access, and session-revocation writes; Admin
  and desktop Workforce use `Sidebar.onNavigate`; auth invalidation is immediate
  for logout/401/cross-tab races; terminal import polling refreshes history and
  confirmed-dependent caches. QA-005 (`exceljs -> uuid`) remains `deferred`
  without an override and must be reviewed before Phase 14/upstream release;
  QA-006 is resolved by relocating ignored secrets outside the workspace without
  a Gitleaks exception. See ADR-0013 and `docs/reports/qa-report-2.md`;
- release-by-full-SHA, checksum-before-extraction, archive member validation,
  atomic activation, retention, high-water run/SHA binding, Linux `flock`,
  explicit current/previous pointers, forward-only migration, automatic code
  rollback, and a guarded rehearsal using the same GitHub concurrency group and
  VM lock are implemented and locally tested;
- staging workflow gates quality, PostgreSQL integration/security/performance,
  fresh and previous-SHA migrations, mocked/serial full-stack browser journeys,
  workflow/shell/container acceptance, Gitleaks, dependency audit/review,
  CodeQL, and Trivy before calling the reusable deployment workflow;
- automatic staging deploy includes live configured-provider Chat Completions
  classification/location validation and two-origin smoke. Web Push canary is implemented as a manually
  invoked operational profile and is deliberately outside automated tests,
  deployment smoke, and the automatic deploy gate;
- the PR #21 Caddy container gate remediation upgrades the embedded Go crypto,
  network, and text modules to their fixed compatible set and moves the local
  inference gateway runtime to pinned distroless; local Trivy 0.70.0 reports
  zero High/Critical findings without an exception;
- hosted GitHub run, exact-SHA origin verification, acceptance-data journeys,
  overlapping-candidate evidence, and forced-failure rollback rehearsal remain
  required. Authenticated Safari operator retest also remains required because
  the persistent local Admin credential was previously rotated and is not
  available in the retained bootstrap secret; no credential reset was performed
  during remediation. The GitHub `staging` environment was absent at the final
  pre-push check, so environment/secrets provisioning is an external blocker to
  hosted deploy. Therefore this phase is not yet `done`.

## Phase 14 — Production Readiness and Launch

Status: `pending`

Dependencies: Phase 13 and all external blockers.

Scope:

- production workforce/admin domains, VM/DNS/GitHub environments/runtime secrets/OpenAI/VAPID/Caddy/deploy credentials;
- production preflight/rehearsal, authoritative master UAT, written risk approvals, operational ownership;
- exact-main-SHA deployment and critical smoke.

Delivery Complete Gate acceptance:

- seluruh PRD Section 39 readiness item complete;
- placeholder domain/secret ditolak;
- kedua production origin, health/readiness/release identity, host isolation, import/routing/privacy, dan critical smoke green;
- no unresolved Critical/High security finding;
- accepted risks approved in writing dan tidak ada backup/DR/HA claim;
- implementation/release handoff current.

---

## Next Recommended Action

Phase 13 adalah satu-satunya phase `in_progress`. Langkah berikutnya:

1. pantau seluruh required GitHub job dan reusable deploy untuk candidate di
   `staging`, lalu cocokkan `/ready` dan kedua `/release.json` dengan exact branch
   HEAD;
2. jalankan hosted acceptance-data journeys dan staging rehearsal guarded setelah
   dua release tersedia; rekam bukti pada `.agent/releaseExecutionChecklist.md`;
3. enroll dan jalankan Web Push canary secara manual bila operator membutuhkan
   bukti provider delivery. Canary bukan automated test atau deployment gate;
4. hanya setelah seluruh hosted evidence hijau, ubah Phase 13 menjadi `done`.
   Phase 14 dan seluruh production activation tetap `pending`.

## Visual Exploration Track — Mobile Member Voice (done, 30 Agustus 2026)

Status: `done` (non-code design artifact; tidak mengubah current Phase 13 status).

- 25 current mobile states captured untuk Member, Manager/Section Head, Leadership, Union Head, dan Union Officer;
- 25 standalone selected concepts tersusun per page/flow di `.design/member-voice-redesign/`;
- Member Home core dipertahankan; Create Voice dan Voice detail mendapat focused visual redesign;
- permission/read-only behavior dan anonymous/identified Private invariants tercatat dalam manifest dan prompt set;
- implementation aplikasi sengaja deferred sampai ada approval terpisah atas visual direction.

Acceptance evidence: `.design/member-voice-redesign/manifest.md` dan ADR-0021.

## Voice Detail & Dedicated Chat Page Redesign (done, 1 September 2026)

Status: `done` pada branch `feat/voice-detail-chat-redesign` (implementasi UI
scoped; tidak mengubah API, schema, kontrak, atau Phase 13 status). Mengikuti
ADR-0031 dan keputusan product owner: chatroom jadi halaman terpisah, hero biru
menggantikan topbar hanya pada dua halaman ini, bintang rating biru kumulatif
kiri→kanan, seluruh audiens distyle dengan elemen consent Union dipertahankan
verbatim, dan bottom dock tidak diubah.

- `packages/ui`: `RatingInput` mengisi bintang kumulatif (brand blue) untuk nilai
  terpilih plus preview hover/keyboard; radio semantics dan label aksesibel
  tetap; Admin tetap byte-identical.
- `apps/web-voice`: komponen baru `VoiceHero` (varian full/compact/union/closed),
  `LinkCard`, hook bersama `useConversation`; `ConversationPage` pada route baru
  `/voices/:id/chat` menggantikan `ConversationPanel` inline (UNAVAILABLE →
  redirect ke detail, READ_ONLY → log tanpa composer); `VoiceDetailPage`
  direstrukturisasi (action row, seksi "Detail Voice" dengan meta rows berikon,
  link cards Percakapan/Timeline, rating/closure/union cards restyle);
  `WorkforceShell` menyembunyikan topbar hanya untuk dua route ini.
- e2e: mock API mendapat `POST /voices/{id}/messages` stateful +
  `categoryNameSnapshot`; specs journeys/member/legacy/a11y/security/visual
  diperbarui; baseline visual detail/chat/lightbox/close-sheet/assign-sheet/
  union-identified diregenerasi delete-first dan diverifikasi dua run
  berturut-turut; axe/no-overflow chat page pada 360/768/1440.
- Validasi lokal hijau: format, lint, typecheck, unit (UI 26, workforce 68,
  Admin 2, frontend-core 14, API 70), build production, pwa compat, openapi
  tanpa drift, destructive-migration check, compose config, audit (1 moderate,
  di bawah ambang high), seluruh proyek Playwright non-fullstack 156 passed,
  Gitleaks, `git diff --check`. Suite berbasis database dilewati sesuai
  preseden change set frontend-only. Review visual: dua putaran judge terhadap
  kedua mockup referensi (truncation ID hero, clearance composer, avatar plate,
  focus ring, chip separators diperbaiki; putaran kedua pass semua).

## Closure Review Window & Auto-Acceptance (done, 2 September 2026)

Status: `done` pada branch `feat/close-voice-2-days` (skema + API + kontrak +
workforce UI; Phase 13 staging acceptance tidak berubah). Mengikuti ADR-0032
dan keputusan product owner terkunci: empat status Voice tetap; hasil review
penutupan adalah state `ClosureReviewState` (PENDING/ACCEPTED/REJECTED) pada
`ClosureCycle`; lewat 2 hari tanpa rating → auto-accept oleh worker dengan
notifikasi reporter + PIC penutup; rating terlambat setelah auto-accept masih
bisa (sekali, tanpa reopen); rating ≤2 tanpa reopen final; reopen hanya atomik
dengan rating dalam jendela.

- `apps/api`: enum `ClosureReviewState`, `VoiceEventType.AUTO_ACCEPTED`,
  `NotificationType.CLOSURE_AUTO_ACCEPTED`; `ClosureCycle` +
  `reviewState/reviewDeadline/reviewResolvedAt` + index; migrasi aditif dengan
  backfill deterministik (REJECTED untuk cycle reopen, ACCEPTED untuk cycle
  ber-rating/expired, sisanya PENDING); env `CLOSURE_REVIEW_DAYS` (default 2);
  `close()` membuka jendela + body notifikasi menyebut jendela 2 hari;
  `rate()` menegakkan satu-rating-per-cycle, eligibilitas reopen dari deadline
  (kebal lag worker), rating terlambat tanpa mengubah `reviewResolvedAt`;
  worker `ClosureReviewService` (interval 30 detik, `OUTBOX_ENABLED`, state-
  guarded & idempoten) flip expired → ACCEPTED + event `AUTO_ACCEPTED`
  system-generated (actor snapshot PIC penutup, `payload.system: true`) + 2
  notifikasi via outbox; serializer cycle/list/dashboard
  (`closedPendingReview`); OpenAPI + generated client diregenerasi.
- `apps/web-voice`: `voiceStatusDisplay` + `formatRemaining` +
  `statusFlagTone` review-aware; hero pill/dot, VoiceCard/HistoryVoiceCard/
  InboxVoiceCard memakai label turunan ("Menunggu Penilaian"/"Diterima"/
  "Dibuka Kembali"); RatingCard dua varian (notice countdown untuk PENDING,
  notice auto-accept untuk ACCEPTED tanpa rating; toggle reopen hilang pada
  varian auto-accepted); ClosureSection badge review; HomePage attention card
  "Menunggu penilaian Anda" dari `closedPendingReview`.
- e2e: mock API stateful `POST /voices/{id}/rate` (menulis rating + review
  state + flip status pada reopen) dan dashboard `closedPendingReview`; empat
  journey baru (reopen, accept, auto-accept + rating terlambat, attention
  card home); axe/no-overflow detail closed 360px; baseline
  `workforce-detail-closed-360.png` diregenerasi delete-first + baseline baru
  `workforce-detail-closed-auto-accepted-360.png`, dua run berturut-turut
  hijau, judge visual pass.
- Unit: `actions.test.ts` (RATE hanya cycle tanpa rating, REOPEN tak pernah
  standalone), `domain.test.ts` (ratingError reopenAllowed), `config.test.ts`
  (env baru), `formatters.test.ts` (label turunan + countdown). Integration:
  suite baru `closure-review.integration.test.ts` (6 kasus: window, accept,
  reject+reopen, window-closed, worker auto-accept + idempoten + rating
  terlambat, re-close cycle baru) dan seluruh suite lain tetap hijau.
- Koreksi 4 September 2026: cycle `PENDING` yang deadline-nya sudah lewat kini
  diproyeksikan langsung sebagai `ACCEPTED` pada detail/list dan dikeluarkan
  dari `closedPendingReview`, tanpa menunggu tick worker. Worker hanya memilih
  cycle unrated/unreopened pada Voice `CLOSED`. RatingCard juga menutup dan
  menyembunyikan reopen saat deadline lewat. Toggle ambigu diganti dua aksi
  submit eksplisit: `Buka kembali` langsung mengirim rating+reopen atomik dan
  `Kirim tanpa buka kembali` menerima closure dengan rating rendah.
  Regression mencakup PostgreSQL read-model sebelum tick serta journey browser
  expired-pending dan kedua keputusan rating rendah; timely reopen tetap hijau.

## Manager-to-Manager Voice Handover (implementation complete, 2 September 2026)

Status: `done` untuk implementation scope lokal pada branch
`feat/manager-handoff`; **Phase 13 tetap `in_progress`** dan existing staging
status tidak berubah. Mengikuti ADR-0033 dan PRD §41.

- Additive operational-category fields dan append-only `VoiceHandover` ledger;
  immutable submission classification dipertahankan. Migration backfill
  menginisialisasi operational category tanpa mengubah owner/status/event/ID.
- Manager current route owner dapat handover hanya pada unassigned General
  Voice `OPEN`; status tetap `OPEN`, destination category/route/PIC di-resolve
  ulang, version naik, event/audit sanitasi dibuat, dan hanya PIC baru menerima
  notification. Row lock + version recheck juga diterapkan pada Ask/Proceed/
  Assign untuk one-winner concurrency.
- Note 1–4.000 karakter diotorisasi per transfer pair. Former PIC mendapat
  restricted history dan `Handover Saya` tanpa Voice content; CARE Admin,
  reporter, leadership, timeline, notification/outbox, dan work-item DTO tidak
  menerima note.
- Workforce menambah decision-row Handover, route `/voices/:id/handover` dengan
  exact shared `VoiceHero`, current route, searchable category cards,
  Department Reporter badge, disabled route gaps, required private note,
  confirmation, sticky responsive footer, stale recovery, dan restricted
  history. Design showcase mengunci seluruh component state.
- Acceptance lokal mencakup generated schema/OpenAPI, action/search unit tests,
  PostgreSQL A→B→C/idempotency/privacy tests, serta Playwright journey,
  conflict retention, keyboard selection, axe, dan restricted history.
  Final parity results dicatat di `sessionHandoff.md`; hosted deployment tetap
  pekerjaan Phase 13 terpisah.

## Workforce login hero artwork and copy refresh (implementation complete, 3 September 2026)

Status: `done` untuk implementation scope lokal pada branch
`feat/auth-submit-page-polish`; **Phase 13 tetap `in_progress`** dan staging
status tidak berubah. Mengikuti ADR-0036.

- Login page (hanya login; ChangePasswordPage tidak berubah) memakai hero
  varian media: lockup, headline "Selamat datang di CARE." dengan aksen,
  dan artwork member-voice full-bleed (`src/assets/auth-hero-asset.png`,
  1152×768 PNG dengan alpha terverifikasi) yang tepinya menyentuh tepi
  background biru dan wave-nya menjadi tepi bawah hero.
- Copy login diperbarui: subtitle "Login untuk melanjutkan ke CARE",
  placeholder username "Contoh: 00111111", helper "Gunakan 8 digit NoReg
  Anda.". Password placeholder tetap "Password".
- Animated drifting password placeholder ditunda secara eksplisit
  (follow-up ADR-0036); tidak ada kode overlay/animasi yang di-commit.
- Acceptance lokal: format/lint/typecheck/unit (API 79, UI 26,
  frontend-core 14, Admin 2, workforce 81), production build, PWA budget,
  mocked e2e 177/177 termasuk baseline login 360 regen delete-first dua
  run deterministik, Gitleaks, dan `git diff --check`. Suite berbasis
  database tidak dijalankan ulang (change set frontend-only).

## Workforce submit success receipt (implementation complete, 4 September 2026)

Status: `done` untuk implementation scope lokal pada branch
`feat/submit-voice-asset`; **Phase 13 tetap `in_progress`** dan staging status
tidak berubah. Mengikuti ADR-0037.

- Submit General/Private sukses menuju receipt sementara `/voices/submitted`;
  receipt dikonsumsi satu kali, refresh/direct access kembali ke `/history`,
  dan preview diganti dalam history agar draft yang sudah terkirim tidak dibuka
  kembali.
- Receipt melewati Workforce shell sepenuhnya dan menyediakan aksi ke Voice
  Saya serta dashboard capability-aware tanpa fetch atau Voice identifier.
- Supplied transparent character asset dipertahankan; blueprint grid, success
  mark, dan layered SVG waves direkonstruksi code-native. White crest terakhir
  membentuk batas bawah bergelombang tanpa seam lurus.
- PNG fingerprinted masuk PWA precache; tidak ada perubahan backend, database,
  OpenAPI, shared UI, atau authorization contract.
- Acceptance lokal: format/lint/typecheck/unit/build/PWA compatibility hijau;
  mocked functional/Axe/keyboard/no-overflow/PWA coverage ditambah; tiga
  baseline 360/768/1440 diregenerasi delete-first dan stabil; full Playwright
  suite 185/185 hijau. Suite database tidak dijalankan ulang karena perubahan
  frontend-only.

## PIC, Management and Union organization dashboards — 7 September 2026

Implementation complete locally on `feat/pic-dashboard`; local parity is complete and PR delivery is authorized under the existing Phase 13. Phase 13 remains the only current `in_progress` phase; hosted acceptance is unchanged.

- ADR-0042 and PRD §18.8 define handling/reporter aggregation, primary PIC mapping, section projection, Union isolation and privacy threshold five.
- Additive migration/backfill, lifecycle projection, strict scoped metadata/aggregate/preview endpoints and regenerated OpenAPI/client are implemented.
- Dashboard body includes KPI, URL filters, SVG charts, authorized inbox and personal reporting below. Mobile filters use a compact organization sheet; Member/Admin shell behavior is preserved.
- New platform baselines cover 360/768/1440, persona/level/basis and empty/loading/error/protected states. Functional, accessibility, lifecycle, migration, performance and full-stack coverage is included.
- Commit/push and a PR to `staging` are authorized. Hosted checks must not be monitored for this delivery. Actual local parity results and remaining limitations are maintained in the session handoff.

### Dashboard CI performance correction — 7 September 2026

The initial hosted quality job failed at dashboard p95 4,518 ms. SQL aggregation now avoids full-row temporary materialization and combines summary queries. The same constrained Linux workload improved from 4,464 to 2,460 ms without changing the 3,000 ms target. Bucket consistency is covered by an additional PostgreSQL integration test. Local parity is complete (integration 75, security 14, browser 282, full-stack 4, constrained Linux performance and production container/security gates passed). Corrective delivery remains within Phase 13; hosted acceptance is not inferred.

## Monitored Voice lifecycle — 9 September 2026

Implementation and local acceptance verification complete within current Phase 13;
no new competing current phase is created. ADR-0044 replaces verification-first
handling with Terbuka → Dimonitor → Diproses → Selesai. Monitor acknowledgement,
assignment-before-processing, mandatory PIC opening message, direct processing
reopen, legacy migration and responsive detail progress are implemented.
Fresh/upgrade PostgreSQL, concurrency/privacy tests, generated contracts, fullstack
and repeated Darwin/Linux x64 visual checks passed. The unchanged dependency
lockfile has five High audit findings, so the complete release gate is not green.
Actual checks are recorded in sessionHandoff.md. Hosted acceptance remains open.

## Shared validation and native capture — 10 September 2026

Implemented locally under accepted ADR-0047: scoped native validation with shared
CI task definitions; isolated CI application jobs and browser/capture shards;
verified build artifacts; merged report/gallery artifacts; fail-closed release gate.
Native capture references remain tracked with readable filenames in
`e2e/captures/local/`; CI Linux images remain Actions artifacts. Pixel comparison
and repeated Darwin/Linux baseline validation are retired; all existing non-pixel
assertions are retained. Rules §4.2 and PRD §31.2 now use this contract.

Phase 13 remains `in_progress`; no commit/push or new hosted delivery is claimed.
Native application suites and orchestration contracts pass; exact results and
remaining hosted verification are in sessionHandoff.md. Further cache/container,
browser-image and deployment optimizations remain deferred.

### CI environment boundary correction — 10 September 2026

The first split-workflow run passed application, API, browser/capture and report
jobs. Container release validation failed because global test RELEASE_SHA overrode
the Compose fixture. Test environment is now limited to application jobs, with a
regression contract and verified fixture image tags. Phase 13 remains in progress;
replacement hosted verification is not inferred and monitoring is excluded for
this corrective delivery.

## Voice Member three lists — 14 October 2026

Implemented locally on `feat/voice-member-tabs` (from `origin/staging` 349d775):
Voice Member for responders is split into **Butuh Tindakan Saya**, **Voice Untuk
Unit** and **Voice Tim Saya** (Group Leaders: the first and last), backed by the new
`GET /work-items?scope=team`. Summary counts show their pressed filter and toggle
off on a second tap; phone action tiles are 2×2 with 12 px labels. Home links,
including **Pantau** on the team-overdue strip, open the matching tab. ADR-0064 and
PRD §18.8.6 (update of 14 October) record the decision. Phase 13 remains the only
`in_progress` phase; no hosted delivery is claimed. Checks are in sessionHandoff.md.

## Account login tracking — 15 October 2026

Implemented locally on `feat/login-tracking` (from `origin/staging` 52a7b6b): logins
now write a sanitized `USER_LOGIN` audit event (success and failure) and set
`UserAccount.firstLoginAt`/`lastLoginAt`. Admin › Accounts filters by Divisi,
Departemen, Seksi and Sudah/Belum login, shows "Login terakhir", summarizes the
chosen division per department, and exports the "belum login" list as CSV. Counts
start at deploy; earlier logins were never recorded. ADR-0065 records the decision.
Phase 13 remains the only `in_progress` phase; no hosted delivery is claimed. Checks
are in sessionHandoff.md.

## Mandatory first password change — 15 October 2026

Implemented locally on `fix/require-password-change` (from `origin/staging` 5b42f35).
The workforce **Lain kali** deferral and `POST /auth/defer-password-change` are
removed. The API guard treats every session of an account with
`passwordChangeRequired` as restricted, including sessions deferred earlier, so no
app page or API data is reachable before a new password is saved. ADR-0066
supersedes ADR-0040. Phase 13 remains the only `in_progress` phase; no hosted
delivery is claimed. Checks are in sessionHandoff.md.

## Division Admin — 16 October 2026

Implemented locally on `feat/division-admin` (from `origin/staging` 690728b): a new
`DIVISION_ADMIN` account kind signs in to CARE Admin and reads one division's
General Voices with chat, never acting on them. It sees Private Voices only as
counts, downloads the division's Voices as Excel (Voice and Chat sheets), and sees
the division's accounts and login state. The CARE Admin creates one per division
in Admin › Admin Divisi. ADR-0068 records the decision. Phase 13 remains the only
`in_progress` phase; no hosted delivery is claimed. Checks are in sessionHandoff.md.

## Admin reset, responder logins, import completeness, Voice detail — 22 October 2026

Implemented locally on `feat/admin-improvements` (from `origin/staging` 03ceed8).
CARE Admin resets a password from the account row without showing a temporary
one. Accounts summarizes responder logins by level within the unit filters. The
organization import lists leaders with empty unit columns, blocks confirmation
until the admin completes them in place, and applies those edits when processing.
The Voice Explorer opens a full read-only Voice page with stages, time left, the
completion comment and the reporter's rating. ADR-0070 records the decisions.
Phase 13 remains the only `in_progress` phase; no hosted delivery is claimed.
Checks are in sessionHandoff.md.

## Web Push on by default — 28 October 2026

Implemented on `feat/push-default-on` (from `origin/staging` 60a3550): the workforce
shell now enrolls Web Push by default. A device with granted permission registers
silently after login; an undecided device shows the browser prompt on the member's
first tap; denied/unsupported devices are left alone. Only an explicit switch-off is
remembered, per account per device (`care-push-opt-out:<accountId>`). No API or
schema change. ADR-0073 records the decision and PRD §19.1/§19.4 are updated.
Phase 13 remains the only `in_progress` phase; no hosted delivery is claimed. Checks
are in sessionHandoff.md.

## Unread badge on the app icon — 30 October 2026

Implemented on `feat/app-icon-badge` (from `origin/staging` 4e6ff55): each Web Push
payload carries `badgeCount` (unread total), the service worker sets the Home Screen
icon badge with the Badging API, and the open app mirrors the unread count onto the
icon and closes stale tray banners once everything is read. iOS 16.4+ Home Screen and
installed desktop apps show a number; Android launchers show their own dot. ADR-0074
records the decision; PRD §19.4 is updated. Phase 13 remains the only `in_progress`
phase; no hosted delivery is claimed. Checks are in sessionHandoff.md.

## Admin moves a General Voice to another PIC — 5 November 2026

Implemented on `feat/admin-pic-handover` (from `origin/staging` 50598bc). CARE Admin
can move an active General Voice from the Admin Voice detail page to any active
responder found by name or No. Reg, with an optional reason. The new PIC becomes the
route owner (and the handler for Section Heads and Group Leaders), the tier chain is
cleared and Diproses restarts as Direspon. New table `AdminPicHandover`, endpoints
`GET /admin/voices/:id/pic-candidates` and `POST /admin/voices/:id/pic-handover`.
ADR-0079 records the decision and PRD §44 is added. Phase 13 remains the only
`in_progress` phase; no hosted delivery is claimed. Checks are in sessionHandoff.md.

## Voice read state, chat read receipts and Jawaban Cepat — 7 November 2026

Implemented on `feat/voice-read-quick-answers` (from `origin/staging` 7221db7).
Opening a Voice's detail or chat from any page reads its notifications
(`POST /voices/:id/seen`); chat notifications are read only when the chat is opened
(`conversation/read`). Own chat messages show WhatsApp-style ticks with an "Info pesan"
sheet listing who read them and when (new table `MessageRead`, `receipt` on
`GET /voices/:id/messages`). CARE Admin manages Jawaban Cepat per place on a new Admin
page (table `QuickReply`, `/quick-replies` and `/admin/quick-replies` endpoints); the
Respons sheet, Naikkan dialog, Handover page and Lapor Sudah Selesai / Tutup Voice
dialogs show them as chips. Handover routes are now lazy-loaded to stay inside the
workforce bundle budget. ADR-0081 records the decision; PRD §16, §19.1, §11.5 and the
new §45 are updated. Phase 13 remains the only `in_progress` phase; no hosted delivery
is claimed. Checks are in sessionHandoff.md.

## CARE Admin menu sections and report dashboards — 8 November 2026

Implemented on `feat/admin-dashboards` (from `origin/staging` 5061bd2). The Admin menu
is grouped into Ringkasan, Voice, Akun & Akses, Konfigurasi and Sistem (shared
`Sidebar` gains `group`/`badge`), Union is shown as Komite, and pages holding separate
jobs use URL tabs (Route & Kategori, Kalender & Eskalasi, Data Organisasi, Status
Sistem). Voice Explorer gains a collapsible Ringkasan Voice that follows its filters
(`GET /admin/voices/summary`, dashboard-equivalent response/completion averages), an
Excel export (`GET /admin/voices/export`, Private reporters redacted, audited) and real
category and date-range filters; migrated Voices move to a new Voice Migrasi page
(`origin=CARE|MIGRATED` on `GET /voices`). Akun gains a collapsible Ringkasan Akun
(`GET /admin/accounts/summary`: status, kind, role and logins). The Overview becomes a
reporting home. ADR-0082 records the decision; PRD §11.5 and the new §46 are updated.
Phase 13 remains the only `in_progress` phase; no hosted delivery is claimed. Checks are
in sessionHandoff.md.

## Private repository hosted checks — 3 December 2026

Implemented on `ci/private-repository-checks` (from `origin/staging` 93c41df). The
repository is moving to private visibility on GitHub Pro. CodeQL and PR dependency
review need GitHub Advanced Security there and were removed from `ci.yml`, together
with the `codeql` release-gate dependency and `security-events: write`. Gitleaks,
`pnpm audit`, Trivy and all other gates stay required; the `staging` Environment keeps
the deployment secrets. ADR-0087 records the decision; ADR-0047, rules.md, PRD §26.7
and the release checklist are reconciled. No phase status changes. Checks are in
sessionHandoff.md.
