# ADR-0087: Time for Team runs on the CARE API, data model and CARE Admin

- Status: Proposed (built in the isolated `feat/tft-home-v2` worktree; not committed, not reviewed by the Main Developer, not released)
- Date: 4 December 2026
- Related: `TFT_BUSINESS_RULES_MASTER.md` V1.0, `.agent/tftIntegrationPlan.md` §8 (INT register), PRD §49.13, ADR-0086 number is taken by Close on behalf

## Context

The Time for Team (TFT) screens in web-voice ran on an in-memory preview service. To go live they need CARE accounts, the organization snapshot, persistence, photos, notifications and an Admin surface, without changing how existing CARE features behave.

## Decision

1. **Launch controls (INT-04), no deploy flag.** One database row `TftLaunchSetting` holds two settings that only CARE Admin changes, in CARE Admin > Time for Team > Peluncuran: employee access (Open/Closed, default Closed) and the effective start date (a Monday in WIB, unset by default). Access cannot open without a start date. Once access is open and the start date has arrived, changing the date needs a reason (at least 10 characters) and the typed phrase `UBAH TANGGAL MULAI`, because it recalculates past completion. Every change is confirmed in a dialog, checked against the row's version and audited (`TFT_ACCESS_OPENED`, `TFT_ACCESS_CLOSED`, `TFT_START_DATE_CHANGED`, resource `TFT_LAUNCH`); the panel lists the history. While closed, every `/api/v1/tft/*` route answers 404 except `GET /tft/access`; `/api/v1/admin/tft/*` answers 404 for Division Admin but stays available to CARE Admin, so it can prepare the launch and review records; reminders are not sent. Closing keeps all data. web-voice asks `GET /tft/access` at runtime: the Home card opens TFT while open and shows Coming Soon while closed, and `/time-for-team` shows that TFT is not available. Production builds always use the API; sample data stays in development (`VITE_TFT_DATA` unset).
2. **Data.** One additive migration `20261204090000_time_for_team`: TFT tables, enums, `Attachment.tftDraftId` / `tftRecordId`, purpose `TFT_PHOTO`, notification types `TFT_REMINDER` / `TFT_REVIEW`. No existing column changes.
3. **Organization and authorization (INT-01/02/09).** `TftOrgService` builds units from the active organization snapshot (departments, sections by normalized name per department, divisions) plus `DEPARTMENT_HEAD` / `DEFAULT_DEPARTMENT` routes. Scope is checked on every write. Unit existence on a date follows the snapshot effective then.
4. **Rules on the server.** The approved preview rules are copied into `apps/api/src/tft/rules/` and enforced by the API: Monday weeks in WIB, the start date from decision 1 (obligations, completion, leaderboard and reminders count from it; reports and explanations dated before it are refused), 24-hour owner window, one explanation per obligation, BL-02 (moving an explanation voids its assessment), soft delete with audit.
5. **Admin (INT-05).** Assessment, correction and deletion live in CARE Admin (`/tft`), `CARE_ADMIN` only. Division Admin can view its own division, read-only. Admin accounts cannot use web-voice, so web-voice no longer offers TFT administration in live mode.
6. **Notifications (INT-06).** Reminders (H-1, H, H+1 at 07:00 WIB) and review results are `Notification` + `OutboxEvent` rows with dedupe key `tft:{event}:{recipient}`, delivered by the existing Web Push path. TFT types are excluded from the CARE notification list and counts and shown in the Time for Team tab.
7. **Photos (INT-10).** `MediaService` with `TFT_PHOTO`, re-encoded to WebP; served through `/api/v1/tft/photos/:id` (record readers) and `/api/v1/admin/tft/photos/:id`.
8. **Audit.** `TFT_REPORT_*`, `TFT_EXPLANATION_*`, `TFT_RECORD_DELETED` audit events.
9. **Server drafts (BL-13 / INT-08).** `TftDraft` per account and form (`new:{activity}`, `exception:{activity}`, `edit:{recordId}`), 16 KB payload, 30-day expiry, hourly purge. Draft photos are `TFT_PHOTO` attachments linked by `tftDraftId`; a submit sends their ids (`draftPhotos`) and moves them to the record; discarding marks them orphaned.
10. **Shift suggestion (INT-11).** Siang 06:30–18:29, Malam 18:30–06:29; from 00:00 to 06:29 the suggested date is the previous day. Both stay editable.
11. **Idempotency and shared results.** A TFT `Idempotency-Key` is claimed before the work runs, so a retry sent while the first request is still running waits for and returns the same record. Monitoring, trend and leaderboard are the same for every viewer, so one computation per query is shared and reused until a record in the period changes (fingerprint `count(*)` + `sum(version)`), the organization model is rebuilt or the date changes.

## Consequences

- Shared CARE files change in small, additive ways: `config.ts` (`TFT_PAD_DIVISION` only), `app.module.ts`, `media.service.ts` (`readStored`, TFT parents), `notifications.service.ts` (TFT types filtered out), web-admin `App.tsx` (menu and routes), web-voice `App.tsx`. These need the Main Developer's review.
- TFT can be merged and deployed closed; an authorized CARE Admin launches it without a code change or redeploy. Other API instances see a change within 5 seconds (cached read).
- The Web Push badge count still counts TFT notifications with CARE ones.
- Verified locally on the real organization file (`CARE_ORG DATA_OCT.xlsx`, imported only into a local database through CARE's own import). See `.agent/tftIntegrationPlan.md` §8b for results and open items.
