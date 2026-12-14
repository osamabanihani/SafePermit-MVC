# SafePermit academic version: delivery package (2026-12-02)

Source: local commit `89f8f02a290b9b04d16aee7264e415879164d901` (branch main, local only, not pushed, not deployed). Product code is that of `4ebde2c`; `6d649cf` and `89f8f02` only changed test scripts and documents.

## Acceptance result
`acceptance-05` (`docs/qa/lotov/acceptance-05/results.json`, `docs/qa/lotov/runner-05.meta`): two complete rounds, 14 of 14 groups, all exit 0, no failure, cancellation, skip or retry; build_exit=0, runner_exit=0; 21:07 to 23:54. Per round: frontend 570/570, server-browser 318/318, backend 777/777, recovery, e2e-tasks, e2e-permits, e2e-server-mode exit 0. Source unchanged during the run. Earlier runs (01 to 04) did not complete two rounds and are kept as evidence, never combined.

Exact counts, both rounds identical (from the group logs, exit 0, no signal): frontend 570/570; server-browser 318/318; backend 777/777; recovery 126/126; e2e-tasks 13/13 checks; e2e-permits 40/40 checks; e2e-server-mode 42/42 checks. Source frozen: HEAD `89f8f02`, no difference under `src`, `tests` or `tools` since that commit.

## Scope of this handover
This is an academic hand-over of the current local build. It is **not** the completion of Plan 62, **not** HSE approval, and it **does not claim that durable M2 is installed or operating anywhere**. It makes no production, certification or DBA claim. See "Durable M2: what is and is not established" below.

## Durable M2: what is and is not established
* **Included in the accepted source:** the durable M2 code (entities, configuration, migration `AddSimopsAdvisoryNotices`, `SimopsAdvisoryWorker` registered as a hosted service) is part of `89f8f02`, introduced by `c4681c8` and `99ddb8f`, so `acceptance-05` ran with it.
* **Tests:** they ran on disposable databases (`SafePermit_Test_*`) only.
* **Not verified:** whether the migration is installed on `SafePermit_Dev` or any other non-disposable database. No database was inspected for this hand-over, so nothing here states that such a database is unmigrated or inactive.
* **Default setting:** `SimopsAdvisory:Durable:Enabled` defaults to **true** (interval 15 s). Once the durable tables exist, the first application start can begin processing (first activation, baseline, stored notices) unless the setting is explicitly turned off first. Without the tables the page reports the capability as not installed.
* **Deployment instruction (explicit):** (1) set `SimopsAdvisory:Durable:Enabled` to `false` **before** any installation; (2) install only under its own approval, following docs 68 and 69; (3) verify the infrastructure; (4) activate only under separate written authorization. This hand-over does not authorize any of these steps.

## Run it
Prerequisites: Windows, .NET 10 SDK, Node.js 22+, a local SQL Server instance, Windows PowerShell 5.1.
```powershell
dotnet build SafePermit.slnx -c Release
node tools/test-acceptance.cjs --out docs/qa/lotov/acceptance-NN --concurrency 1,1
```
The acceptance runner uses only guarded disposable databases. Keep the machine awake: it takes about 2.7 hours; a sleep or reboot interrupts it (this happened in runs 03 and 04).
For a presenter demo use `docs/deployment/DEMO-SETUP.md` (a new `SafePermit_Demo_*` database, synthetic data; never `SafePermit_Dev`) and `docs/deployment/COMMITTEE-GUIDE.ar.md`. Deployment and production steps: `DEPLOYMENT-GUIDE.md`, `PRODUCTION-CHECKLIST.md` (not performed).

## Known limitations
* Operational AI is disabled; no live Stripe, Zoom or email calls were made.
* Ambiguous commit: a 409 on isolation verify/release after a lost commit acknowledgement does not prove the original operation failed; the user must inspect the authoritative state before acting; not mitigated.
* Omitted `expectedVersion` on isolation verify/release is now a 400 (contract change; no external caller found in the repository).
* Gate verification uses a similar read-then-update pattern; whether it has the same defect is unconfirmed (separate candidate).
* One version-raise backend test writes directly to a disposable database.
* Page-loader slow login load (6.4 s once, run 02): cause unknown; not reproduced in `acceptance-05`.
* No real-device or screen-reader evidence. Arabic wording is not independently reviewed. No industrial certification, DBA or HSE approval is claimed.
* M3-b1 (structured LOTO) is only a proposal; no visibility decision is approved.
* Nothing in this package is committed yet beyond `89f8f02`; the documentation updates of this step are uncommitted working-tree changes.
