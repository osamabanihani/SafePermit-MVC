# D3-P1 S2 recovery and verification

Reviewed on 2026-11-08 in `SafePermit-Backend-Ready`.

## Recovered state

- The requested handoff base `b7b2717` is the parent of `ed9626f` (`D3-P1 S2: one guarded path for every permit status write`). S2 had already been committed, including the runtime lifecycle guard, routing Submit and Decide through it, structural tests and a roadmap update.
- The only uncommitted file on arrival was `tests/SafePermit.Web.Tests/PermitsTests.Transitions.cs`. Its five acceptance tests covered wrong-state API calls, forged input fields, concurrent transitions, activation versus cancellation, and rollback. Those tests have been retained and extended. Its original bytes were copied outside the repository to the local temporary folder `SafePermit-S2-Claude-20261108` before editing.
- The focused recovery baseline passed 64 tests, including that untracked file. The existing server targets .NET 10, EF Core and SQL Server. No proposed staged lifecycle or issuer permissions were operational.

## Gaps found and completed

1. Activation, closure, cancellation and expiry updated status before saving their audit/outbox rows, without a surrounding transaction. A later failure could leave the status committed alone. Each operation now uses the same transaction boundary as its audit and queued mail. Expiry uses one transaction per permit so an earlier successful expiry is retained if a later permit fails.
2. The central writer checked the version but not the persisted source status. It now matches the permit ID, source status and expected version in the same UPDATE. An incorrect in-memory source state cannot move a row that still has a different state, even if the version matches.
3. The central writer accepted calls outside a transaction. It now rejects those calls before issuing an UPDATE. Its internal callers retain their existing permission, tenant, site, assignment and safety checks. The HTTP API accepts actions rather than a caller-selected destination status.
4. Retrying an explicit transaction with the same EF context could retain values and tracking states from a rolled-back attempt. `PermitTransactions` captures the initial tracked scalar values, original values and modification flags. On rollback or exception it removes tracking for newly introduced records and restores the original entities before the execution strategy retries. This is shared by permit writes, stop/resume transactions and expiry.

## Files

| File | Change |
|---|---|
| `src/SafePermit.Web/Permits/PermitService.cs` | transaction requirement, source-status comparison, atomic expiry |
| `src/SafePermit.Web/Permits/PermitTransactions.cs` | shared transaction and EF tracking restoration on rollback/retry |
| `src/SafePermit.Web/Permits/PermitsController.cs` | atomic activate/close/cancel; existing transaction helper delegates to the shared implementation |
| `src/SafePermit.Web/Permits/SafetyController.cs` | stop/resume transactions use the same retry handling |
| `tests/SafePermit.Web.Tests/PermitsTests.Lifecycle.cs` | existing valid direct-service test supplies the required transaction |
| `tests/SafePermit.Web.Tests/PermitsTests.Transitions.cs` | recovered tests plus transaction, source-state, persistence-failure and retry coverage |
| `docs/ptw-audit/C-lifecycle-state-machine.md` | current transition boundary clarified |
| `docs/ptw-audit/d3/00-consolidated-architecture-and-roadmap.md` | S2 recovery and current implementation recorded |

## Verification

The focused suite initially passed 70 tests after transaction enforcement. Fault injection then verified all eight transition paths with a temporary SQL Server failure after SaveChanges and before commit. Each retry leaves one version increase and one matching audit entry. Tests also check submission cycle/approval uniqueness and reopened Safety/Admin approvals after controlled resume. Separate permanent failures verify unchanged permit fields, version, audit and outbox for activation, closure, cancellation and expiry.

Final verification on the completed source passed as follows.

| Check | Result |
|---|---|
| Full xUnit suite, Release | 631 passed, 0 failed, 0 skipped |
| Server-mode browser suite | 104 passed, 0 failed, 0 skipped |
| Task browser journey (`tools/e2e-tasks.cjs`) | 13/13 checks |
| Permit browser journey (`tools/e2e-permits.cjs`) | 40/40 checks |
| Accounts and server-mode browser journey (`tools/e2e-server-mode.cjs`) | 42/42 checks |
| Recovered acceptance tests | all five original methods retained |
| Whitespace and scope review | passed |

Reproduction commands, run from the repository root with the existing local SQL Server test setup and installed browser, are:

```powershell
dotnet test tests/SafePermit.Web.Tests -c Release
$env:Configuration = 'Release'
$env:SAFEPERMIT_TEST_SERVER = 'localhost'
node --test --test-concurrency=2 tests/server/*.test.cjs
node tools/e2e-tasks.cjs
node tools/e2e-permits.cjs
node tools/e2e-server-mode.cjs
```

Detailed execution logs and TRX results from this review are outside the repository under the local temporary directory with prefix `SafePermit-S2-20261108-`. The compiler reported existing nullable/analyser warnings in unrelated tests; the browser harness reported its existing Node `DEP0190` warning. These did not fail verification.

The tests use synthetic users, fake external providers and newly created local throwaway SQL Server databases. The application's configured company database is outside their scope. Existing Debug output was locked by an already running application, so verification uses Release output.

## Delivery boundaries

The legacy transition table, API routes, permissions, safety predicates and operational state names are preserved. This step introduces no migration, policy approval, staged states, issuer appointment or frontend redesign. Unknown or out-of-order actions continue to fail closed. The next roadmap task remains S3, client status tolerance.

The tracked-file guard remains a structural regression check, alongside real API, concurrency and fault-injection tests. It is not a database permission mechanism. Authorisation is exercised through the existing server controllers and their tests.

Changes are left in the working tree for review. A later commit must include the new transaction helper, this report and the recovered/extended acceptance-test file as well as the tracked modifications.
