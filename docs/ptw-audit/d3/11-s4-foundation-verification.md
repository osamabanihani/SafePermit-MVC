# Post-S3 remediation and D3-P1 S4 verification

2026-11-08. Repository: `C:/Users/user/Desktop/SafePermit-Backend-Ready`.
Baseline: S2 `3a57bf1`, S3 `ae534db`. Remediation commit: `2aafaf3`.
This report belongs to the separate S4 commit; obtain its exact hash with `git log -1 --format=%H -- docs/ptw-audit/d3/11-s4-foundation-verification.md`.

## Acceptance defects

All five findings are resolved in [09](09-post-s3-remediation.md), with the original [08 acceptance report](08-post-s3-acceptance-and-next-safe-phase.md) preserved. Four completion-report textareas have accessible labels; nested Stop Work text uses the surface text token; QR error views redraw on language changes; dashboard chart/table filter scope is explicit in both languages; migration guidance acknowledges the existing permit status CHECK and retains populated evidence on rollback. No unrelated redesign or operational safety rule was changed.

## S4 implementation and boundary

Architecture, fields, constraints, trust configuration, exact API contract and rollback are documented in [10](10-s4-policy-record-architecture.md). The additive migration and [review SQL](s4-policy-foundation.sql) create only four `ptw_policy_*` tables. There are no new grants, permission seeds, permit statuses, lifecycle switches or executable policy consumers.

Approval uses two distinct authenticated company users and distinct deployment-pinned P-256 public keys, independent of the author. The signed payload binds content, scope, version, actor, action, revision, evidence references and expiry. SHA256 alone is never treated as approval. Private reviewer keys are never stored or shipped; synthetic tests generate disposable keys in memory. Missing or invalid trust fails closed. Historical signatures remain while removed trust, inactive accounts and inactive site-scoped grants invalidate current technical approval.

Every record remains `operational:false`, `eligibleForOperationalUse:false`, `professionalHseValidityVerified:false` and `lifecycleModel:LEGACY`, including technically approved records. Professional HSE competence and the adequacy of referenced evidence are not certified by this code. No policy changes existing work authorization.

## Validation results

| Check | Final result |
|---|---|
| Full backend suite on final migration/API/test code | 654 passed, 0 failed, 0 skipped |
| Authenticated server/browser regression suite | 117 passed, 0 failed, 0 skipped |
| Task, permit and server-mode E2E | 13/13 + 40/40 + 42/42 = 95/95 checks |
| Targeted policy/SQL/migration suite | 17 passed, 0 failed; checked-in SQL executed on a disposable database |
| Historical frontend suite | 513 passed, 0 failed, 25 pre-existing skips (538 total) |
| Offline model diff | No changes since the last migration |
| Offline SQL comparison / source checks | Passed; see hash and command notes below |

Commands run from the repository (all SQL integration hosts use explicitly disposable databases):

```powershell
dotnet test tests/SafePermit.Web.Tests -c Release --no-restore --filter FullyQualifiedName~PtwPolicy -v quiet
dotnet test tests/SafePermit.Web.Tests -c Release --no-build --no-restore -v quiet
$env:Configuration='Release'; $env:SAFEPERMIT_TEST_SERVER='localhost'; $env:SP_SERVER_TEST_SLOTS='3'
node --test --test-concurrency=3 tests/server/*.test.cjs
node --test --test-concurrency=3 tests/*.test.cjs
node tools/e2e-tasks.cjs
node tools/e2e-permits.cjs
node tools/e2e-server-mode.cjs
dotnet tool run dotnet-ef migrations has-pending-model-changes --project src/SafePermit.Data --configuration Release --no-build
```

The checked-in SQL was regenerated offline and compared with current migration output after normalizing the generated trailing blank line. SHA256: `E8C710BF51DECB5190F179DEB04B6EC987C212CB6092D772BA6A06D2951123ED`.
Changed files passed JavaScript syntax, whitespace, private-key/token-pattern and configuration-file checks. These are bounded source checks, not a claim of an external security audit.

Test infrastructure finding: the first parallel browser run had 112 passing tests and one setup failure. Existing S3 status tests and AI-off tests both listened on port 5331, so one hit the other's test database and received SITE_CODE_IN_USE. The S3 test now uses unused port 5333; no product behavior was changed to conceal that failure. The full parallel suite was repeated after that fix. An initial unbounded historical frontend-suite invocation was interrupted because it started too many simultaneous browser workers; its partial results are not counted. The historical suite was first run at concurrency one, then repeated at concurrency three after the stale fixtures below were corrected.

The historical account-ownership browser fixture also predated S3: it queried every summary card but expected only five counts, excluding the new Other-status card. The test and operational source were unchanged relative to `ae534db`; the fixture now retains each original expected count and additionally asserts Other=0 in all eight snapshots. Its entire ownership/draft/review/submission journey passes after that correction; no product behavior or safety assertion was relaxed.

The Supervisor assignment counter fixture likewise now asserts Other=0. Two historical VM tests now provide actual browser globals (window/URLSearchParams) and load the real S3 status catalog, matching runtime script dependencies instead of silently bypassing them. The original cancellation, close, stop, ownership and terminal-state assertions remain intact. The four affected fixture journeys pass in targeted reruns.

Reviewing the offline SQL also caught CREATE TRIGGER batch requirements: its migration commands now use EXEC-wrapped declarations, so the generated script can be consumed in a combined batch. The disposable migration test executes the checked-in SQL itself between the empty Down and the populated rollback-refusal check, in addition to AppFixture applying EF Up.

A repeated scoped-site regression exposed an unordered test site helper selecting the foreign organization created by the isolation test. Policy tests now create their synthetic site under the installation-resolved company; the application correctly refused the former foreign site. No application scope validation was weakened.

The new optional-reason regression also exposed ASP.NET implicit required binding for an explicitly null optional reason. The request contract now accepts null as an omitted reason; revocation still requires a meaningful signed reason. The regression verifies this and that disabling a scoped reviewer's site invalidates current approval without altering history.

The final historical rerun completed at bounded concurrency three with **513 passed / 0 failed / 25 pre-existing skipped**. The preceding serial run had 509 passed, four stale-fixture failures and the same 25 skips; all four fixtures were corrected as described above without relaxing safety assertions. The skips are existing Phase 6 cases tied to removed sample sites/supervisors/rows, not newly disabled tests. They remain unexecuted in that historical harness and are not counted as passes. Current server/browser and backend suites ran without skips.

## Policy and migration evidence

- Invalid/duplicate JSON keys, unknown body fields and forged status/identity are refused.
- No configured trust, anonymous users, ordinary untrusted workers and Platform Owner cannot approve/access protected records.
- Two independent signatures produce a technical approval, never operational permission; role grant counts and LEGACY status vocabulary remain unchanged.
- Wrong keys/users/reasons/documents, expired signatures, stale revisions and replay fail closed.
- Shared public keys, author self-review, removed trust, inactive users and inactive scoped sites cannot count as current valid approval.
- Concurrent version allocation/signing has exactly one winner; rejected writes preserve consistency.
- Supersession and signed revocation preserve prior versions and evidence.
- SQL triggers refuse content rewrites and UPDATE/DELETE of evidence/events.
- An injected disposable-test event failure rolls back state, attestation and event together.
- Cross-company IDs/sites and out-of-scope membership are refused server-side.
- Empty migration Down/Up roundtrip succeeds on a disposable database and preserves existing reference roles.
- Populated Down throws SQL 51020 and retains policy rows and the applied migration history. Production rollback is application rollback retaining inert tables, backed by separately reviewed export/backup/restore procedures.

## Feature preservation

| Area | Evidence and scope |
|---|---|
| Worker, Supervisor, Safety Officer, SYSTEM_ADMIN, Platform Owner | Existing backend authorization/feature-surface tests; browser role navigation and workspace suites; E2E task/permit/account flows |
| Signed QR and unknown statuses | S3 compatibility tests and remediation 404/503 EN/AR redraw tests; no permissive fallback |
| AI assistance and activation gates | Existing AI readiness/gate tests and browser disabled/mock-provider tests; operational AI remains disabled; no production provider contacted |
| LOTO, SIMOPS, Stop Work, risk assessment and inspections | Existing backend feature/lifecycle tests and permit E2E; only Stop Work contrast changed in remediation |
| Zoom, Stripe, subscriptions and billing | Existing backend/browser integration tests with local mocks; no live meeting/payment/subscription calls |
| Assignments, notifications, email, reports, audit | Existing browser/API/E2E suites; previous Work Assignments error/unknown-status regressions retained |
| Arabic RTL / English LTR, light/dark, mobile | Remediation and role-browser layout coverage; S4 API exercised in the authenticated admin browser in both languages; existing Worker tasks remain usable |

No existing operational endpoint/service/source was replaced by S4. Its DbContext mapping is additive. No dependency or application configuration file changed. No credentials, production personal data or private signing keys are added.

## Files in the S4 commit

- `src/SafePermit.Data/Entities/PtwPolicy.cs`
- `src/SafePermit.Data/Configurations/PtwPolicyConfiguration.cs`
- `src/SafePermit.Data/SafePermitDbContext.cs`
- `src/SafePermit.Data/Migrations/20261108181636_AddInertPtwPolicies.cs`
- `src/SafePermit.Data/Migrations/20261108181636_AddInertPtwPolicies.Designer.cs`
- `src/SafePermit.Data/Migrations/SafePermitDbContextModelSnapshot.cs`
- `src/SafePermit.Web/Policies/PtwPolicyIntegrity.cs`
- `src/SafePermit.Web/Policies/PtwPoliciesController.cs`
- `tests/SafePermit.Web.Tests/PtwPolicyTests.cs`
- `tests/SafePermit.Web.Tests/PtwPolicyMigrationTests.cs`
- `tests/server/ptw-policy-foundation.test.cjs`
- `tests/server/status-compatibility.test.cjs` (test port isolation only)
- `tests/account-permits-browser.test.cjs` (retain five original counters and explicitly assert S3 Other-status count is zero)
- `tests/supervisor-assignments-list-browser.test.cjs` (explicit Other=0 counter)
- `tests/v13-architecture.test.cjs` (load actual S3 status catalog in the VM)
- `tests/workflow-dead-end-fixes.test.cjs` (supply browser globals and actual catalog)
- `docs/ptw-audit/d3/00-consolidated-architecture-and-roadmap.md`
- `docs/ptw-audit/d3/10-s4-policy-record-architecture.md`
- `docs/ptw-audit/d3/11-s4-foundation-verification.md`
- `docs/ptw-audit/d3/s4-policy-foundation.sql`

## Limits, deployment and exact next step

No migration/seed/reset was run against `SafePermit_Dev`; tests explicitly create disposable local SQL databases. No push, deployment, production payment/provider call or AI activation was performed. The installed development database therefore has not gained S4 tables: these APIs require a separately reviewed migration before local installation use. Approval provisioning requires the company's verified authority to configure reviewer public keys, appointments and competence evidence outside this repository. The present one-company-per-installation OrganizationProvider is preserved, not replaced with a new SaaS tenant resolver.

Existing compiler/analyzer warnings and Node DEP0190 shell-spawn warnings predate this work. Browser automation does not establish real screen-reader or physical touchscreen acceptance. No qualified HSE approval, jurisdiction-specific policy pack, inspection evidence validation, retention/legal decision or production key-management review has been obtained. A SQL/deployment administrator can bypass application triggers/configuration; backups and least privilege remain necessary.

**Stop after S4. Next roadmap step is D3-P1 S5 only after S4 review:** inert reference permission keys granted to nobody, a LEGACY-default lifecycle-model setting, and read-only admin readiness display. S5 was not started. No staged lifecycle or D2 safety controls are enabled; thresholds, issuer competence/independence, issuance/pre-start checks, worker acknowledgment, extensions, handovers, revalidation and cutover need the separately documented technical and qualified HSE decisions.
