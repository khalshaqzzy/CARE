# ADR-0087: Hosted checks for a private repository

- Status: Accepted (implemented on `ci/private-repository-checks`, not released)
- Date: 3 December 2026
- Related: ADR-0047 (validation execution and hosted release gate), ADR-0045 (patched npm dependency resolution)

## Context

The CARE repository is moving from public to private visibility on a personal GitHub Pro account. Two hosted checks in `.github/workflows/ci.yml` rely on GitHub Advanced Security (GitHub Code Security), which GitHub provides free only to public repositories:

- the `codeql` job (`github/codeql-action/init` and `analyze`), which uploads SARIF results to code scanning and needs the workflow-level `security-events: write` permission;
- the `actions/dependency-review-action` step in `Dependency security`, which ran on pull requests and needs the dependency graph with Advanced Security on private repositories.

Once the repository is private, both fail with "not enabled for this repository" errors. Because the `Release candidate gate` requires every listed job to succeed, a failing `codeql` job would also block every staging deployment.

The other hosted checks were reviewed and keep working on a private repository:

- `gitleaks/gitleaks-action` needs a license only for organization accounts. The repository belongs to a personal account.
- Trivy, `pnpm audit`, Actionlint, ShellCheck, Hadolint, the application, browser and migration jobs, and production container validation run entirely on the runner.
- The deployment and rollback-rehearsal workflows read their secrets and `VM_SSH_PORT` from the `staging` GitHub Environment. GitHub Pro supports environments, environment secrets and deployment branches on private repositories, so neither workflow changes.

## Decision

1. The `codeql` job is removed from `ci.yml`, together with its entry in the `release-gate` `needs` list and the workflow-level `security-events: write` permission. The workflow now requests `contents: read` only.
2. The `actions/dependency-review-action` step is removed from `Dependency security`. The job keeps `pnpm security:audit` (`pnpm audit --audit-level high`) on every push and pull request.
3. No replacement static-analysis service is added. Secret scanning (Gitleaks), dependency audit, Trivy filesystem and runtime-image scans, ESLint and the existing security negative tests remain the security coverage.
4. A validation regression test (`scripts/validation/validation.test.mjs`) fails if any hosted workflow references `github/codeql-action`, `upload-sarif`, `dependency-review-action` or a `security-events` permission, and checks that the release gate still requires `secrets`, `dependency-security`, `containers` and `deployment-quality`.
5. All other hosted obligations from ADR-0047 are unchanged: full coverage on every trigger, no path-based skips, no threshold changes, and the stable `Release candidate gate` check.

## Rationale

- Keeping checks that cannot run on a private repository would make the release gate fail permanently and stop staging delivery.
- Paying for GitHub Code Security per committer was not justified for this repository at this stage.
- `pnpm audit --audit-level high` already fails the gate on any High or Critical advisory across the whole lockfile on every run. Dependency review added only a pull-request diff view on top of it.

## Alternatives considered

| Alternative                                                                                    | Outcome                                                                                            |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Buy GitHub Code Security and keep CodeQL and dependency review                                 | Rejected because of the recurring per-committer cost.                                              |
| Replace CodeQL with a self-contained SAST tool (for example Semgrep OSS in a pinned container) | Deferred. It is possible later without any GitHub dependency, but it adds runtime and rule tuning. |
| Keep CodeQL with `continue-on-error` or drop it from the gate only                             | Rejected because it is a permanently red job that gives no signal.                                 |
| Replace `gitleaks-action` with the pinned Gitleaks container                                   | Not needed: the action does not need a license on a personal account.                              |
| Move deployment secrets from the `staging` Environment to repository secrets                   | Not needed on GitHub Pro. It would be required if the account moves to GitHub Free.                |

## Consequences

- JavaScript/TypeScript code-scanning alerts are no longer produced. Taint-style issues of the kind CodeQL previously found (for example the incomplete host checks fixed in ADR-0075) now depend on review, ESLint and tests.
- Pull requests no longer show a dependency-review summary. New High or Critical advisories still fail `Dependency security` through `pnpm audit`.
- Each CI run uses about two runner minutes less.
- Private repositories consume the account's included GitHub Actions minutes (3,000 per month on GitHub Pro). A full CI run takes roughly 45 runner minutes and a staging deployment about 22, so usage close to the November 2026 level (about 52 workflow runs) can approach or exceed the quota. Billing and spending limits are managed in GitHub settings. CI scope is intentionally not reduced.
- If the account ever moves to GitHub Free, environments become unavailable on the private repository. The 22 deployment secrets and `VM_SSH_PORT` would then have to move to repository-level secrets and variables, and `environment:` would have to be removed from `deploy-reusable.yml` and `rehearse-staging.yml`.

## Validation

- Actionlint 1.7.7 (pinned image) passes on all workflows.
- `pnpm test:validation` passes 10 of 10, including the new private-repository regression test.
- The first hosted run of the branch confirms that `Release candidate gate` succeeds without the `codeql` job.

## Risks and follow-up

- Visibility is changed manually in repository settings after this change reaches `staging` and `main`. Until then, removing the checks only reduces coverage on the still-public repository.
- After the switch, the first staging push should be watched to confirm that the deploy job still reads the `staging` environment secrets.
- Adding a self-contained SAST job can be reconsidered if code-level security coverage becomes a requirement.
