# 68 — Plan 62 / M2: advisory re-evaluation and in-application notices

Status (2026-12-01): **the on-demand part is committed (`07aed0e`); the durable part is code-complete and tested on disposable databases, and is NOT installed on any existing database.** The migration is authored and reviewed but not applied anywhere except throwaway test databases; deployment needs separate approval ([69](69-simops-durable-m2-deployment-review.md)). No full two-round acceptance was run on this code; the acceptance evidence on `edcc8aa` predates R1, M1 and M2. New Arabic wording is **unreviewed**. Everything here is advisory: no operational record, permit state, gate, isolation, approval, conflict or stop-work/resume is created or changed, and no result is ever described as safe.

## 1. Verified starting state
- HEAD `07aed0e` (on-demand M2) on top of M1 `610d0b2`. M1/M2 on-demand endpoints are unchanged: `GET api/safety/simops/advisory` and `GET api/safety/simops/advisory/freshness` (read-only, Admin/System Admin and Safety Officer).
- **Correction to the earlier text of this document:** the application has four hosted background services, not one: `PermitExpiryService`, `EmailDispatchService`, `PaymentReconciliationService` and (new) `SimopsAdvisoryWorker`. There is no event bus or job queue.
- `EmailNotifier` is email-only (EmailQueue/EmailOutbox, an external channel; not used). The `notifications` table / `Notification` entity (Id, OrganizationId, RecipientId, PermitId, Type, Title, Message, CreatedAt, ReadAt, plus incident and corrective-action links) has no reader or writer anywhere in the code.
- Release A uses the first six migrations; S4/S5 are optional. The application already tolerates missing optional schema (`PtwInfrastructure` probe) — the same pattern is reused.

## 2. Persistence design (decision)
**Why not the existing `notifications` table.** It has no pair identity, rule version, de-duplication key, supersede marker or lease/progress state; one `PermitId` cannot name a pair; and a unique index per recipient and pair would need new columns on a shared table that other message types are meant to use. Putting the pair key into `Type`/`Message` would reuse unrelated fields to avoid modeling, and a column change would also make any future reader of that table fail on databases without the migration. So the notices get their own additive tables, and nothing existing is altered.

| Table | Purpose | Key columns |
|---|---|---|
| `simops_advisory_notices` | One notice per recipient per pair identity; read state per recipient on the server | `recipient_id`, `pair_key`, `pair_fingerprint`, `rule_version`, `permit_a_id`, `permit_b_id`, `site_id`, `overlap_start/end`, `origin` (`NEW`/`BASELINE`), `created_at`, `read_at`, `superseded_at`, `superseded_reason` (`CHANGED`/`ENDED`); **unique `(recipient_id, pair_fingerprint)`** |
| `simops_advisory_scope_state` | What the worker last reconciled, its lease and health (one row per organization) | `last_fingerprint`, `recipients_digest`, `evaluated_at`, `checked_at`, `activated_at`, `lease_owner/until`, `version` (concurrency token), `consecutive_failures`, `last_failure_at`, `last_error` (category only), `limited` |

Migration `20261201113604_AddSimopsAdvisoryNotices` is additive only (two tables, two foreign keys each to `organizations`/`users`, two check constraints, three indexes). No seed, no permission, no role link, no existing table touched. Reviewed SQL and rollback SQL: `68-simops-advisory-m2-durable.sql`, `68-simops-advisory-m2-durable-rollback.sql`. Rollback drops the two tables (derived data).

## 3. Processing design
There is no event stream, so "a relevant committed change" is detected from **committed rows**: a pass computes the company-wide fingerprint of the live permits and existing conflict records (the same digest the on-demand freshness check uses) and compares it with `last_fingerprint`. Rolled-back transactions are never visible, so they never trigger anything. A pass:
1. Probes the schema (`SCHEMA_MISSING` if absent), reads the organization, creates the state row on first activation (the moment of first activation is `activated_at`).
2. Skips if the fingerprint, the recipients digest and the rule version are unchanged (`UNCHANGED`) — a cheap read. A `checked_at` heartbeat is written at most once a minute so the page can tell a stopped worker from a quiet system.
3. After a failure, waits a back-off (15 s doubling up to 5 min) (`BACKING_OFF`).
4. Claims a short lease with one atomic `UPDATE … WHERE lease expired` (`CONTENDED` if another worker holds it).
5. Evaluates with the **same rules** as the on-demand advisory (shared `SafetyService.OverlappingPairs`; bounded to 1000 live permits and 200 pairs; the whole company, never a UI page).
6. In **one transaction**: re-checks that it still owns the lease, reconciles notices, writes one system audit entry if something changed, and advances the state with an optimistic-concurrency check on `version` (`LOST_RACE` if a newer pass already committed; nothing from the stale pass is kept).

Reconciliation, per recipient (active accounts holding the Safety Officer role, company-wide or site-scoped): visible pairs get one notice each; an identity that already has a row is not created again (also guaranteed by the unique index); a pair whose either permit changed gets a new identity, so the old notice is marked superseded `CHANGED` and a new one is announced; a pair no longer listed is superseded `ENDED`; rows are never deleted. If coverage is limited, absence from the partial list does not end a notice. Accounts that stopped being recipients keep no active notices.

**First activation:** pairs that already exist are stored as read `BASELINE` notices, so no historical flood; only later pairs are `NEW`. **Burst coalescing:** a pass stores the fingerprint of what it actually evaluated, so changes made while it ran (or between passes) differ and are processed next, and many changes before a pass collapse into the newest identity. **Failure:** a pass that fails stores nothing, releases its lease, records a category (never exception text) and retries after the back-off. **Observability:** structured log lines (reconciled counts, outcome codes), the `scope_state` row (`evaluated_at`, `checked_at`, failures, `last_error`), and the status the API returns.

Settings (server configuration only): `SimopsAdvisory:Durable:Enabled` (default on), `IntervalSeconds` (default 15, 0 = worker off), `LeaseSeconds` (60), `StallSeconds` (180), `MaxRecipients` (500), `MaxPairs` (1000).

## 4. API (additive; Safety Officer only)
- `GET api/safety/simops/notices[?history=true]` → `{ ruleVersion, status, unread, notices[], history[], notice }`. `status.code`: `CURRENT`, `PENDING` (data changed, not yet processed), `FAILING`, `UNAVAILABLE` (changed and the worker's heartbeat is older than `StallSeconds`), `NOT_ACTIVATED`, `SCHEMA_MISSING`, `DISABLED`; `durable` is false for the last two (empty list, no claim of durable operation). A notice carries the pair, current permit facts, overlap, `readAt`/`unread`, and when superseded, the reason. Site scope is checked again when reading. `Cache-Control: no-store`; GET writes nothing.
- `POST api/safety/simops/notices/{id}/read` and `POST api/safety/simops/notices/read-all` change only the caller's own read marker (404 for someone else's id; idempotent). 503 `SIMOPS_NOTICES_DISABLED` / `SIMOPS_NOTICES_UNAVAILABLE` when switched off / not installed.
- Admin, System Admin, Platform Owner, supervisors, workers and anonymous callers get 401/403 and are never recipients.

## 5. Recipient policy (decision)
Safety Officers only, because the advisory destination (`/safety/risk-command-center/`) exists only in the Safety workspace and the workspace guard does not let Admin open it. Admin keeps the on-demand API (M1) but has no notice page and receives no stored notices; making Admin a recipient needs a separate Admin-workspace destination and is not done. Platform Owner receives no operational data. This is enforced by the API policy and by the recipient selection and covered by tests.

## 6. Frontend
The Safety notifications page section (`#simops-notices`) now shows the server's stored notices with New / Read / "Existing when notices were activated" badges, **Mark as read** and **Mark all as read** (server state; nothing in `localStorage`, and existing browser marks are neither read nor migrated), a status line for each state above, an "Earlier notices" history with neutral wording ("No longer listed as overlapping. This does not mean the work is safe."), refresh every 30 s while visible (no flicker when nothing changed), retry on errors and a hidden section for a refused role. When stored notices are not installed or switched off the page says so and shows a **live check labelled "not saved"** without read marks. Arabic RTL, dark theme, phone layout, 44 px controls and visible focus are kept. The Risk Command Center panel (on-demand part) is unchanged.

## 7. Missing schema and switched-off behavior
`SimopsAdvisoryInfrastructure` is a read-only catalog probe (tables, columns, the unique index, the migration row); it never migrates or queries a missing table. Without it: the worker idles and logs a warning every 10 minutes; `GET notices` answers 200 with `SCHEMA_MISSING`; the POSTs answer 503; the on-demand advisory, the LEGACY permit workflow, signed QR and LOTO are unaffected (covered on a disposable database migrated back to `AddEmailOutbox`). `Durable:Enabled=false` behaves the same with `DISABLED`.

## 8. Tests
Backend (`PermitsTests.SimopsAdvisoryDurable.cs` and `SimopsDurableInstallationTests.cs`, driving the processor directly; the timer is off in the fixture): baseline and no flood; system audit entry with no actor; operational records untouched; no browser open; dedupe and duplicate delivery; changed on either side; ended pair; unique index at the database; rolled-back change ignored; failure, back-off and recovery; crashed worker and lease expiry; two competing workers; stale worker refused (out of order); burst coalescing and a change during a pass; role, site and organization isolation; per-recipient read state across sessions; GET writes nothing; switched off; limited coverage with a small pair limit (ended pairs end, unchanged pairs that merely fell out of the list stay); missing schema and installation on a disposable database. Real browser (`ui-simops-advisory-durable.test.cjs`, real host with the real worker at a 1 s interval): a notice stored while another page is open; explained, advisory, linked; read state stored on the server and surviving cleared storage and a second session; failed mark-as-read; ended pair in history; every status rendered including the not-saved live check; errors and retry; Arabic/dark/phone; keyboard; other roles refused; a second host with the capability switched off. The M2 on-demand test file keeps the panel tests.

## 9. Results
One sequential chain on this working tree (2026-12-01, `Configuration=Release`, concurrency 1, logs in the git-ignored `docs/qa/simops-m2-durable/`; the earlier on-demand chain is in `docs/qa/simops-m2/`):
- Build: 0 errors.
- Backend `dotnet test`: **758 passed, 0 failed, 0 skipped** (748 earlier + 10 durable tests).
- Frontend `tests/*.test.cjs`: **570 passed, 0 failed**.
- Server UI `tests/server/*.test.cjs`: **310 tests, 303 passed, 6 failed in that run**, both causes understood and rechecked in isolation:
  - `csp.test.cjs` (1 test + 4 subtests): timed out at 600 s because **the computer slept for about 111 minutes during the run** (Windows power log: sleep 12:54Z, wake 14:45Z; the test reported 6,679 s). Rerun alone: **5/5 passed**. The failed run's log is kept in `docs/qa/simops-m2-durable/failed-evidence/`.
  - `ptw-readiness.test.cjs` (1 subtest + parent): expected exactly 2 missing migrations on a database downgraded to the six LEGACY ones; the new migration makes it 3 (S4, S5, durable SIMOPS). The expectation was updated (same for the backend `PtwReadinessCompatibilityTests` and the `S5` migration test, which assumed S5 was the last migration). Rerun alone: **5/5 passed**.
  - The new durable browser file (12/12 inside the chain) and the on-demand M2 file passed in the chain.
  - The server suite was **not** re-run in one piece after the two expectation edits; those two files were rerun alone.
- `tools/e2e-permits.cjs`: **40/40 checks passed**.
- Two earlier red runs were fixed, not retried: (1) a real bug found by the browser test (read-all returned 200 while stored notices were switched off; now 503), (2) a real design gap found by the full backend run (with limited coverage an ended pair stayed active; now the pair is checked directly, covered by a new test with a deliberately small pair limit). A time-out of `CREATE DATABASE` when several disposable-database tests ran at once was addressed by serializing those classes in one xUnit collection (`disposable-database`), not by raising any timeout.
- This is a regression run on the working tree, **not** a two-round acceptance run; the last full acceptance still predates R1, M1 and M2.

## 10. Limits (stated plainly)
- **Code-complete is not operational:** nothing is installed on `SafePermit_Dev`, any demo database or any production database; the migration needs the approval described in [69](69-simops-durable-m2-deployment-review.md).
- Detection is by polling committed data (15 s default) because there is no event stream; a change can wait up to one interval plus the pass time. The page refreshes every 30 s while visible.
- Admin is not a recipient (section 5). Notices outside the Safety workspace (email, SMS, push) do not exist; no external provider is used.
- Coverage limits: 1000 live permits and, for the durable pass, 1000 pairs (`Durable:MaxPairs`; the on-demand view keeps 200). When limited, the page says so and an absent pair is checked directly before it is called ended; pairs beyond the limit get no notice until they enter the list.
- Multi-instance behavior is proven with competing workers on one disposable database in one process, not on several hosts.
- No screen-reader or physical-device testing. Arabic is unreviewed. No full acceptance run on this code.
