# ADR-0057: Patched OpenSSL Runtime and Scanner Feed Lag

- Status: Accepted
- Date: 30 September 2026

## Context

PR #60's dependency audit and filesystem scan were repaired by ADR-0045's
same-major dependency overrides. The next production container gate exposed
CVE-2026-84782 in the frozen API Debian 12 OpenSSL runtime. All application jobs
passed, but the release gate correctly rejected the container finding.

The [Debian security tracker](https://security-tracker.debian.org/tracker/CVE-2026-84782)
marks Bookworm's available security package as vulnerable and Trixie's
`3.5.7-1~deb13u3` as fixed by DSA-6531-1. The [OpenSSL advisory](https://openssl-library.org/news/secadv/20260929.txt)
fixes the upstream 3.5 line in 3.5.9. Stable Alpine v3.24 supplies `3.5.9-r0`.
Trivy's 30 September database still flags the fixed Debian backport without a
fixed version, so updating the binaries alone cannot pass that stale finding.

## Decision and implementation

The API runtime moves to digest-pinned Debian 13 distroless cc nonroot. A separate
digest-pinned Debian Trixie build stage downloads exactly `libssl3t64` and
`openssl-provider-legacy` at `3.5.7-1~deb13u3` through signed apt repositories.
Actual package files and their original control/md5sums metadata overlay the
runtime. No package manager, shell, signing bypass or invented package version
is introduced into the shipped image. Node 22.23.2 and the existing Debian
OpenSSL 3 Prisma engine continue to be built in the pinned Bookworm stage.

Both nginx runtimes and PostgreSQL pin `libcrypto3` and `libssl3` at the patched
stable Alpine `3.5.9-r0`. Caddy has no affected OpenSSL package.

Only the API scan receives `deploy/security/trivy-patched-openssl.rego`. This
policy matches exactly CVE-2026-84782, either of the two Debian package names,
and exactly the officially fixed installed version. Both the policy and the
registered exception expire after 7 October 2026 UTC. The exception validator
requires the matching registry entry and deadline. No CVE is added to the global
`.trivyignore`; unpatched versions, other package names, other findings and all
other image scans remain enforced. High/Critical thresholds and unfixed checks
remain unchanged.

## Rationale and alternatives

A real signed vendor patch is preferable to shipping the vulnerable Debian 12
library with a blanket CVE exception. Waiting for Debian 12 packages would leave
the release blocked indefinitely. Compiling OpenSSL independently would create
an unnecessary custom package supply chain. Moving to a full Node runtime would
abandon the existing shell-free runtime architecture. Debian 13 retains that
architecture and provides the official patch now.

The narrow expiring policy addresses a vendor-feed false positive, not acceptance
of an unpatched vulnerability. Exact version matching also prevents an old
runtime or a future unreviewed package from inheriting the exception.

## Consequences and risks

The newer runtime glibc and OpenSSL 3.5 require production-stack compatibility
checks for Node, Prisma migration, bootstrap and readiness. Security package
pins fail closed when repositories retire exact revisions. Rollbacks rebuild
retained source, so historical source may still have its original package pins;
that existing rollback tradeoff is recorded in ADR-0011. The policy expiry will
block validation unless the feed catches up and the policy/registry entry is
removed, or a new explicit review changes the deadline consistently.

## Validation and follow-up

The patched distroless probe passes Trivy with the scoped policy. The original
unpatched Debian 13 base fails for the same CVE with that same policy, verifying
that vulnerable binaries are not hidden. ARM64 production Compose build, migration,
bootstrap, routing/readiness/headers/non-root/isolation and persistence pass, as do
all five runtime image scans under the stated policy. The exact Debian package
stage also builds on AMD64. Hadolint, Actionlint, ShellCheck, deployment validators
and harness, registry/mismatched-expiry rejection, and application checks pass.
Capture reporting passes in an isolated rerun after a local shared-output race.
Hosted final-SHA acceptance remains required. Continued validation includes Hadolint,
Actionlint, ShellCheck, deployment harnesses and exception checks, production
Compose build/migration/bootstrap/routing/persistence, all five image scans and
all hosted jobs for the final candidate SHA. Remove the temporary policy and
registry entry once Trivy recognizes DSA-6531-1, no later than 7 October 2026.

## Follow-up — 8 October 2026

The policy and registry entry reached their 7 October deadline, and `security:exceptions:check` failed as designed.

- **Feed check:** Trivy 0.75.0 with the 8 October database scans `debian:trixie-slim`, which ships `libssl3t64` and `openssl-provider-legacy` `3.5.7-1~deb13u3`, with no CVE-2026-84782 finding. The feed now recognizes the official patch.
- **Removed:** following the decision above, the scoped `deploy/security/trivy-patched-openssl.rego`, its `ignore-policy` on the API image scan, the validator's policy branch, and the registry entry. The registry is now empty.
- **Kept:** the exact patched package overlay. The API image still ships the officially fixed OpenSSL, and the scan enforces it with no exception.

## Addendum — 7 November 2026: unfixed zlib in the Debian 13 runtime

The pull-request run for `94b473e` (PR #129) failed "Production containers and routing": Trivy 0.70.0 reported two High findings in `zlib1g` `1:1.3.dfsg+really1.3.1-1+b1`, which the frozen `gcr.io/distroless/cc-debian13` runtime ships. Staging had passed the same scan on 5 November; both records were added to the feed afterwards. Debian marks the package `affected` with no fixed version, so the overlay approach above (installing an official fixed package) is not available.

- **CVE-2026-85091** (heap overflow in `gz_vacate()`): the flaw is in zlib's gzFile write API. The API's `node` binary does not load the system zlib at all (`ldd` shows no `libz.so`; Node bundles zlib 1.3.1). The system `libz.so.1` is loaded only by `libcrypto.so.3`, which uses `compress`/`uncompress` and never the gzFile API. The vulnerable path is therefore not reachable.
- **CVE-2026-76844**: the record is filed against `zlib1g`, but its title describes a path traversal in `webpack-dev-middleware`, a development-server package that is not part of any runtime image. It is treated as a feed mis-attribution.

Both IDs are registered as exact entries in `.trivyignore` with their rationale in `.agent/securityExceptions.json`, expiring on **30 November 2026**. Before then, each entry is removed as soon as Debian publishes a fixed `zlib1g` (and the patch overlay pins it, as was done for OpenSSL) or the record is corrected; otherwise it is re-justified. No other scanner policy or threshold changes.

## 27 November 2026: OpenSSL 3.5.9, zstd and zlib overlay

Debian 13 now ships `libssl3t64`/`openssl-provider-legacy` 3.5.9-1~deb13u1,
`libzstd1` 1.5.7+dfsg-1+deb13u1 (CVE-2026-124851, High) and `zlib1g`
1:1.3.dfsg+really1.3.1-1+deb13u1 (CVE-2026-85091). The API patch stage overlays
all four packages the same way as before. With the patched zlib, Trivy no longer
reports CVE-2026-85091 or CVE-2026-76844, so both entries leave `.trivyignore`
and the exception registry three days before they expired. The Alpine runtimes
pin `zlib=1.4-r0` for the same CVE (ADR-0041).

Trivy still reports CVE-2026-107494 and CVE-2026-124709 (High, QUIC denial of
service) against Debian's OpenSSL 3.5.9 with status affected and no fixed
package. Node.js uses its bundled OpenSSL. The system `libssl` is loaded only by
the Prisma query engine for its TCP connection to PostgreSQL, which never uses
QUIC, and the API serves no QUIC listener. Both IDs are registered as exact
exceptions until 31 December 2026.

Checks: the full API image builds, Prisma queries PostgreSQL 16.15 through the
patched runtime, and Trivy 0.70.0 reports 0 High/Critical with the repository
`.trivyignore`.

## 9 December 2026: glibc overlay

Trivy reported CVE-2026-136270 (High, `OUTPUT_CHARSET` not sanitized) in
`libc6` 2.41-12+deb13u4, which the frozen distroless runtime ships. Debian
security publishes the fix in `libc6` 2.41-12+deb13u6. The API patch stage now
overlays that package the same way as OpenSSL, zstd and zlib, so every open pull
request stops failing "Production containers and routing" on it. No exception
is added.

Checks: the API image builds, its dpkg status lists `libc6` 2.41-12+deb13u6,
Prisma queries PostgreSQL 16.15 through the patched runtime, and Trivy 0.70.0
reports 0 High/Critical with the repository `.trivyignore`.

## 9 December 2026: OpenSSL 3.5.10

Debian security now ships `libssl3t64` and `openssl-provider-legacy`
3.5.10-1~deb13u1, which fix the OpenSSL QUIC denial of service flaws
CVE-2026-107494 and CVE-2026-124709. The API patch stage overlays 3.5.10
instead of 3.5.9. Both IDs leave `.trivyignore` and the exception registry
before their 31 December 2026 expiry.

The go-jose v3 exception for Caddy (CVE-2026-116587, ADR-0041) stays: Trivy
still reports no fixed version.

Checks: the API image builds, its dpkg status lists OpenSSL 3.5.10-1~deb13u1,
Prisma queries PostgreSQL 16.15 through the patched runtime, and Trivy 0.70.0
reports 0 High/Critical on the API image with the repository `.trivyignore`.
The web, Caddy and PostgreSQL Dockerfiles are unchanged; busybox 1.37.0-r32
(CVE-2026-140044) is already pinned there.
