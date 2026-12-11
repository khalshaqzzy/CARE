# ADR-0088: First login needs the birth date on file

- Status: Accepted (implemented on `feat/first-login-birthdate`, not released)
- Date: 7 December 2026
- Related: ADR-0076 (persistent sessions), password recovery by birth date

## Context

A Workforce account that had never signed in still had its default password (the No. Reg) and `passwordChangeRequired`. `POST /auth/login/start` with only the No. Reg answered `CHANGE_PASSWORD` and opened a session, and `POST /auth/login` with the No. Reg as password did the same. Anyone who knew or guessed a colleague's No. Reg could activate that account first and read whatever the account can read.

## Decision

1. While a Workforce account is still on its default password, `login/start` needs the birth date from `Employee.birthDate`:
   - no `birthDate` sent → `{ next: 'BIRTH_DATE_REQUIRED' }`;
   - no birth date on file → `{ next: 'ADMIN_REQUIRED' }` (the employee asks Admin);
   - wrong date → 400 `FIRST_LOGIN_VERIFICATION_FAILED`;
   - right date → `CHANGE_PASSWORD` with a session, as before.
2. `POST /auth/login` with the default password no longer opens a session for that account; it answers 400 `FIRST_LOGIN_REQUIRED`, and the PWA moves to the birth-date step.
3. Birth-date guesses are limited to 5 per account per 15 minutes (`first-login-account`), on top of the existing IP and account login limits.
4. An Admin password reset of a Workforce account sets `UserAccount.firstLoginWindowUntil` to 30 minutes ahead. Inside that window the No. Reg alone is enough once; the window is cleared on use without changing the account version. Union accounts are unchanged.
5. The login audit summary records `verification: 'BIRTH_DATE' | 'ADMIN_WINDOW'`.
6. Accounts that already set their own password are unchanged: No. Reg, then password.

## Consequences

- Employees without a birth date in the organization data must ask Admin for a reset before their first login.
- The birth date is a weak second fact; it blocks casual takeover but not someone who knows the colleague well. Email OTP on first login is the planned follow-up.
- Migration `20261205090000_first_login_birth_date` adds one nullable column; no data change.
