# ADR-0089: Account activation and recovery hardening

- Status: Accepted (not implemented)
- Date: 10 December 2026
- Related: ADR-0048 (birth-date recovery), ADR-0066 (mandatory first password change), ADR-0076 (persistent sessions), ADR-0088 (first login needs the birth date)
- Source: VAPT report for CARE-staging (9–10 December 2026), findings F2, F3, F6, N1, N2, N3; "Risk-Based Authentication & Security Monitoring Enhancement" brief

## Context

The VAPT retest rates one finding High and three related findings Medium:

- **F2 (High):** `POST /auth/password-reset` accepts the No. Reg and birth date, resets the password to the No. Reg and revokes the victim's sessions. The new owner then signs in through `login/start`. The account owner is not notified.
- **N1:** `startLogin` (`first-login-account`) and `resetPassword` (`password-reset-account`) use separate throttle buckets. Together they allow about 960 birth-date guesses per account per day. A colleague's age narrows the space to about 1,460 dates.
- **N2:** an Admin reset opens a 30-minute window in which the No. Reg alone opens a session.
- **N3 / F3 / F6:** pre-authentication responses differ by account state (`PASSWORD_REQUIRED`, `BIRTH_DATE_REQUIRED`, `ADMIN_REQUIRED`, `FIRST_LOGIN_VERIFICATION_FAILED`, `LOGIN_IDENTIFIER_INVALID`). `login()` skips argon2 for unknown accounts, which gives a timing oracle. Account buckets are consumed before verification, so anyone can lock another employee out.

The organization data holds the No. Reg and birth date only; there is no NIK or other private fact. Paid channels (WhatsApp Business API, SMS) are out of scope. Email OTP was considered on 17 November 2026 and is dropped in favour of passkeys.

## Decision

### 1. One flow for every workforce account

Members and management (Department Head and up) follow the same activation, login and recovery flow. There is no Admin-only activation and no mandatory MFA for management.

### 2. First login

1. The employee enters the No. Reg and birth date.
2. The API issues or reads a first-party **Browser ID**: a random 256-bit value in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie that survives logout. It is a risk signal only, never a credential. It involves no fingerprinting and no hardware identifiers.
3. Throttle:
   - One shared `birth-date-account` bucket for every path that checks a birth date: 5 attempts per 15 minutes and 10 attempts per 24 hours.
   - Only failed attempts count.
   - Per-IP limits stay in place.
4. The server classifies the attempt:
   - **NORMAL**: the employee creates a password and gets a session, then is offered a passkey. The account is _active_ but its identity is _unverified_.
   - **NORMAL WITH ALERT** (initial rule: the Browser ID is already linked to one other account): the activation goes ahead as NORMAL. CARE Admin gets a security alert naming both accounts, so a colleague who activates someone else's account on their own phone leaves a trail. An employee who is only helping a colleague is not blocked.
   - **SUSPICIOUS** (initial rule: one Browser ID used by 3 or more accounts in 24 hours): no session. The employee sees "Verifikasi Tambahan" with a WhatsApp link to the CARE Admin helpdesk and a code field, and the CARE Admin path applies (section 4). A security alert is raised.
   - **HIGH RISK** (many failures, many different No. Reg values from one browser or network, rapid multi-account activation): temporary restriction plus a security alert.
5. Every failure answers with one generic message: "Data tidak sesuai. Butuh bantuan? Hubungi Admin". This covers a wrong No. Reg, a wrong date, an inactive employee and a missing birth date. `login()` runs argon2 against a dummy hash when the account does not exist.
6. An already activated account is never activated again. Existing passwords are never overwritten.

Thresholds are server configuration with safe minimum and maximum bounds. The new flow ships behind a feature flag.

### 3. Forgotten password

The public birth-date reset (`POST /auth/password-reset`, `/password-reset/eligibility`) is **removed**. Recovery order:

1. **Passkey** (WebAuthn, fingerprint or face). A passkey synced through the user's Google or iCloud account survives a phone change.
2. **Approval from an active session.** The requesting browser shows a number. A push and an in-app modal on the active session ask the owner to pick the matching number.
   - "Bukan saya" locks recovery for that account for 24 hours and alerts CARE Admin.
   - The response does not reveal whether an active session exists.
   - Requests are limited to 3 per account per day and are bound to the requesting browser by a one-time token.
3. **CARE Admin** (section 4).

After recovery the employee sets a new password or registers a new passkey, and all other sessions are revoked.

### 4. CARE Admin path

Only `CARE_ADMIN` accounts run identity verification and issue codes. `DIVISION_ADMIN` accounts do not.

1. The employee opens WhatsApp from CARE with a prefilled message. The message carries only a request reference: no birth date, password or Voice content.
2. CARE Admin verifies a selfie of the employee holding the ID card together with a random code that Admin sends. Admin records "identity verified" in CARE Admin and deletes the photos from the chat. CARE stores no photos.
3. CARE Admin generates an activation code:
   - 8 random characters, single use, valid for 15 minutes (configurable);
   - stored as a keyed hash and shown once;
   - bound to the account and the request; issuing a new code voids the previous one;
   - checked and consumed atomically, with a strict attempt limit;
   - never written to logs.
4. The employee signs in with the No. Reg and the code, then creates a password. Existing sessions and passkeys are revoked, and the account becomes identity-verified.

This code replaces the ADR-0088 No. Reg-only window (`firstLoginWindowUntil`). The same path handles disputes ("someone else activated my account"), with an Admin action that revokes all sessions and passkeys.

### 5. Identity assurance

Account activation and identity verification are separate states. Existing accounts are not marked verified automatically and keep working as today. An unverified account cannot open **historical Voices recorded before its activation** (for example migrated legacy Voices). Everything created after activation stays available.

### 6. Passkeys

- Passkeys use the existing domain as the relying party ID (`satucare.com`) and are bound to the CARE account.
- Only the public key is stored; no biometric data reaches CARE.
- A new passkey can be registered only from a session verified in the last 15 minutes.
- The owner is notified on other sessions and can list and remove passkeys on the Akun page.

### 7. Password policy

New passwords (first login, change password, recovery) must:

- be 8 to 128 characters long, with no composition rules (no forced digits or symbols);
- contain no spaces or other whitespace, so an accidental tap on the space bar cannot become part of the password. The form says so: "Password tidak boleh mengandung spasi". Existing passwords that contain spaces still sign in;
- not appear in a bundled list of common passwords (global and Indonesian), including their digit, symbol and leetspeak variants, checked offline on the server;
- not contain the account's No. Reg, the birth date in any common format, or the employee's name;
- not be a repeated or trivial pattern (`aaaaaaaa`, `12121212`).

Admin app accounts (CARE Admin and Division Admin) need at least 12 characters. The PWA shows a strength bar (Lemah, Cukup, Kuat) and a checklist of the three rules while the employee types. These are hints only; the API decides.

Existing passwords are never reset. When an employee signs in with a password that fails this policy, the API sets a weak-password flag. After that sign-in the PWA shows a dismissable popup asking the employee to update the password; "Nanti saja" hides it for 7 days. The plaintext is checked only in memory during sign-in and is never stored or logged. Employees who sign in with a passkey are not prompted.

## Consequences

- F2 is closed: no path returns a password to the No. Reg, and no public reset relies on the birth date alone.
- N1 drops from about 960 to 10 guesses per account per day. N2 and N3 are closed.
- F5 is reduced for new passwords. Weak existing passwords remain until their owners respond to the popup.
- Employees without a passkey or an active session must contact CARE Admin. CARE Admin carries all verification work, so the volume needs monitoring after release.
- New tables (Browser ID, activation requests, codes, login approvals, passkeys, security events) come with additive, reversible migrations. No employee data is changed and no password is reset in bulk.
- There is no activation deadline: never-activated accounts stay open to the residual risk below until their owners activate them.

## Accepted residual risk

1. **Birth-date-only activation.** Someone who already knows a colleague's birth date can activate that colleague's never-activated account from a fresh browser or private window. This is NORMAL activation, and Browser ID does not catch it. From the attacker's own phone it is NORMAL WITH ALERT: the activation still succeeds, but CARE Admin is alerted. Limits: 10 guesses per day, historical Voices stay locked, the dispute path restores the account, and audit records the browser and IP hash.
2. **Management without extra controls.** Risk 1 also applies to never-activated management accounts, which can read General Voices for their department or division. This departs from the brief, section 9 (mandatory MFA for privileged roles). As a mitigation, CARE Admin follows up management accounts with no `firstLoginAt`.

The product owner accepted both risks on 10 December 2026.

## Rejected alternatives

- **Email OTP or WhatsApp OTP:** WhatsApp has a cost per message, and few employees use email. Replaced by passkeys.
- **Supervisor approval and printed activation codes:** operationally too heavy.
- **Known-device recovery (Browser ID plus birth date):** the brief forbids using the Browser ID as a credential.
- **Security questions and delayed birth-date reset:** as weak as the birth date, and nobody objects on accounts without sessions.
- **Activation deadline:** rejected by the product owner.

## Implementation order

1. Throttle hardening: shared birth-date bucket and daily cap, failures-only counting per (account, IP), dummy argon2 for unknown accounts, generic errors, the password policy, and the weak-password popup.
2. Browser ID and first-login risk scoring, behind a feature flag.
3. CARE Admin activation codes and verification records, then removal of the birth-date reset and of `firstLoginWindowUntil`.
4. Passkeys and active-session approval.
5. The full Security Center (browser management, dynamic configuration, 90-day retention) follows once production data from steps 2–4 exists.
