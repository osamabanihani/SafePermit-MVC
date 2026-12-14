# SafePermit — Release A demo setup (ticket A4)

`tools/demo-setup.cjs` builds a reproducible **synthetic** demo database on a **local** SQL Server for a presenter-run demonstration. It reuses the application's installer commands and its own HTTP API; it writes no SQL. It is not a deployment tool, not a backup or restore tool, and not a way to prepare real work. Nothing it creates authorizes real work.

## What it will and will not do

| It does | It never does |
|---|---|
| Create **one new database** whose name is `SafePermit_Demo_` plus 1–24 letters or digits, on a **local** instance you name explicitly | Touch `SafePermit_Dev`, any other existing database, or a remote server |
| Apply the six LEGACY migrations with the explicit target `AddEmailOutbox` | Apply S4/S5 (`AddInertPtwPolicies`, `AddPtwReadinessFoundation`) |
| Run `--seed-reference-data`, `--seed-standard-permit-types`, `--create-first-admin`, `--create-platform-owner` | Drop, truncate, delete, reset or overwrite anything, or run `dotnet ef database update 0` or `database drop` |
| Create the company, accounts and scenario records through the application API | Write rows by SQL, create real accounts, or use real data |
| Switch the bilingual demonstration disclosure on and keep AI, Stripe, Zoom and email off | Contact any live provider, or store a secret in the repository |

A reset is a **separate operation that needs its own explicit approval each time**; see "Starting over" below.

## Prerequisites

- Windows, .NET 10 SDK, Node.js 22+, Windows PowerShell 5.1 (`powershell.exe`, used for a read-only SQL probe).
- A **local** SQL Server instance (default instance `localhost`, a named instance such as `localhost\SQLEXPRESS`, or LocalDB `(localdb)\MSSQLLocalDB`) that your Windows account may create databases on.
- The repository built once: `dotnet build SafePermit.slnx -c Release` (the tool also builds Release and runs `dotnet tool restore`).

## Procedure

1. **Plan.** Shows exactly what would happen and connects to nothing:

   ```powershell
   node tools/demo-setup.cjs plan --server localhost --database SafePermit_Demo_ReleaseA
   ```

   Review the instance, the new database name and the migration target, and get the operation approved by whoever owns the demo. Choose a name that has never been used.

2. **Setup.** Add `--confirm-create` with the exact database name; without it the tool stops after printing the plan and connects to nothing:

   ```powershell
   node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_ReleaseA --confirm-create SafePermit_Demo_ReleaseA
   ```

   Before it writes anything it checks, read-only, that the instance reports this computer's name and that the database does not exist. It takes a few minutes. Steps, in order: `migrate`, `reference-data`, `permit-types`, `first-admin`, `platform-owner`, `seed`, `verify`.

3. **Read the report.** A successful run prints the instance, the migration history, the record counts, the permits by status, the demo configuration and the accounts (no passwords), and writes `report.json` next to the secrets.

4. **Start the demo** on `http://localhost:5203` (change with `--port`); Ctrl+C stops it:

   ```powershell
   node tools/demo-setup.cjs start --server localhost --database SafePermit_Demo_ReleaseA
   ```

5. **Accounts.** `node tools/demo-setup.cjs accounts --database SafePermit_Demo_ReleaseA` lists the accounts; add `--reveal-passwords` to print the passwords.

Passwords and the QR signing key are generated per database, saved in `%LOCALAPPDATA%\SafePermit\demo\<database>\credentials.json` (outside the repository, which the tool enforces) and never printed unless asked. Set `SAFEPERMIT_DEMO_HOME` to use another folder outside the repository.

## What it creates

One company (`Demo Plant`, site `DEMO`, 12 work areas), the six standard permit types, and six accounts on the reserved `.test` domain:

| Account | Role | Used for |
|---|---|---|
| `admin@demo.safepermit.test` | Company Admin (installer-created `SYSTEM_ADMIN`) | Final approval, activation, closure, reports, settings |
| `owner@demo.safepermit.test` | Platform Owner (installer-created) | Commercial workspace; no access to company permits |
| `supervisor@demo.safepermit.test` | Supervisor | Tasks, assignment, review |
| `safety@demo.safepermit.test` | Safety Officer | Task hazards, safety review, Stop-Work, controlled resume |
| `worker@demo.safepermit.test` | Worker | The permit wizard; the permits of the scenarios belong to this account |
| `worker2@demo.safepermit.test` | Worker (second account) | Shows that another worker sees none of these permits |

Every account is active and has already chosen its password, so no first-login change is pending. Ten scenarios, each in its own work area, give the A5 walkthroughs something to act on:

| Scenario | State left behind | Walkthrough |
|---|---|---|
| S01 | Released task, no permit | Worker creates a permit through the four-step wizard; draft recovery, refresh, Back |
| S02 | Task awaiting the Safety recommendation | Safety Officer recommends or returns the hazards |
| S03 | Pending Supervisor review | Supervisor decides |
| S04 | Pending Safety review | Safety Officer reviews with the evidence panel |
| S05 | Pending Admin approval | Admin gives final approval (approval is not activation) |
| S06 | Approved | Admin activates, with the activation re-checks |
| S07 | Active | Signed QR, public QR verification, final report and closure |
| S08 | Active | A live Stop-Work |
| S09 | Stopped (one open stop case) | Controlled resume (returns to Pending Safety review) |
| S10 | Returned for correction | Worker corrects and resubmits |

A complete setup holds 6 users, 1 site, 12 areas, 6 permit types, 10 tasks and 8 permits (2 Active, 1 each Approved, Pending Admin approval, Pending Safety review, Pending Supervisor review, Returned for correction and Stopped) and one stop-work case. The Platform Owner workspace starts empty; so does notification content.

**Timing.** Task windows start one hour before setup and end 20 hours after it. The server expires Approved, Active and Stopped permits at their scheduled end, so **run setup the day of the demonstration**. `verify` reports expired scenario permits as a failure. Volume data (hundreds of permits for the performance checks) is not seeded.

## Verifying a run

`setup` ends with its own verification. To repeat it later (it starts a temporary local host, signs in, and writes no business records; sign-ins are audited like any sign-in):

```powershell
node tools/demo-setup.cjs verify --server localhost --database SafePermit_Demo_ReleaseA
```

It checks that: the database exists; the migration history is **exactly** the six Release A migrations; the record counts and permits by status match the scenarios; `--check-config` passes with the demo environment and reports email, Stripe and Zoom as not configured and the QR key as set; the public home page carries the demonstration disclosure; AI reports disabled; all six accounts sign in; and the signed QR of the Active scenario permit verifies as authorized through the public endpoint. Exit code 0 is a pass.

## If setup stops partway

The tool records its progress after every step and, inside the seed step, after every write. A stop prints the step, the reason, and the exact command to continue. The database is left exactly as it was; nothing is removed.

| Message or situation | What to do |
|---|---|
| `Setup STOPPED at step "…"` | Fix the cause (the message names the step and the reason; the host's own console output is not kept), then repeat the **same** command with `--resume`. Finished steps are skipped and the same credentials are reused. |
| `Refused (PARTIAL_RUN_EXISTS)` | You repeated the command without `--resume`. Add it, or choose a new database name. |
| `Refused (DATABASE_EXISTS)` | The database already exists and this tool did not create it (or its state folder is gone). It is never modified. Choose a new, unused name. |
| `Refused (STALE_STATE)` | A state folder exists for a database that no longer exists. Move that folder aside, or choose a new name. |
| `Refused (ALREADY_COMPLETE)` | Setup finished earlier. Use `verify`, or a new name for another demonstration. |
| `Refused (SERVER_NOT_LOCAL)` | The instance does not report this computer. Remote servers are never used. |
| `Refused (NOT_CONFIRMED)`, `(DATABASE_NAME_INVALID)`, `(DATABASE_IS_DEV)`, `(SERVER_…)` | Correct the arguments; nothing was connected to. |
| Interrupted inside the seed step (a crash between two writes) | `--resume` continues without repeating finished writes. In the rare case the crash fell between a write and its record, the next run reports a conflict from the API; start over with a new name. |

### Starting over

The tool has **no reset**. To discard a demo database (a partly built one, or one that has expired), someone must drop it deliberately as a **separate operation with its own explicit approval**, naming the instance and the database. Then use a new database name; reusing a name after a drop is allowed because it is a new database, and the old state folder under `%LOCALAPPDATA%\SafePermit\demo\<database>` must first be moved aside.

## What was tested

**Without any database** (`tests/demo-setup.test.cjs`, 19 tests): accepted and rejected targets (`SafePermit_Dev` in every case, other databases, non-demo names, remote hosts, ports, protocol prefixes, injection attempts, missing values); the migration target against the repository's migration files; the environment given to the demo host with hostile ambient settings (live-looking Stripe, AI, SMTP and Zoom values, a connection string naming `SafePermit_Dev`); the confirmation gate; refusal of an existing database, a stale state folder, a non-local instance and a state folder inside the repository; a complete run with the exact commands recorded (explicit `AddEmailOutbox` target, no destructive command, no S4/S5, no secret in the output); failure at a chosen step, refusal without `--resume`, and resume that skips finished steps; a wrong migration history; failed verification; and a static scan that the tool code contains no destructive operation and the SQL probe contains only `SELECT`.

**Against the real application on a throwaway test database** (`tests/server/demo-seed.test.cjs`, existing harness): the full company, accounts and ten scenarios; an interruption halfway followed by a second run that completes without duplicates; running the seed again changes no record; every account signs in; role boundaries; the Active scenario's signed QR verifies and the Approved one does not; and the read-only SQL probe against the real schema.

**Against two new disposable databases** (`SafePermit_Demo_A4Run1`, `SafePermit_Demo_A4Run2`, created on `localhost` after separate approval): two complete setups followed by `verify` on each. Both showed the same migration history (the six Release A migrations, `InitialCreate` through `AddEmailOutbox`), the same counts (6 users, 1 site, 12 areas, 6 permit types, 10 tasks, 8 permits, 1 stop-work case) and the same permits by status. A third `setup` of a finished database, and of an existing database whose state folder was moved aside, were both refused and changed nothing. Both databases were left in place.

## Still pending

- **A5** (the walkthroughs) was executed against `SafePermit_Demo_A4Run1` on 2026-11-20 ([report 35](../ptw-audit/d3/35-release-a-a5-browser-walkthrough-verification.md)); that database is no longer the seeded starting state. **A6** (demo-owner sign-off) is not started. This setup supplies the data, it does not perform the walkthroughs.
- A partial failure was exercised with fakes and against a throwaway database for the seed step; no real demo database was deliberately broken.
- Password recovery email needs a sink; email is off, so a forgotten password cannot be reset by email in the demo (the Admin can reset it).
- Platform Owner commercial data, notification content and volume data are not seeded.
- Only a local, Windows-authenticated SQL Server is supported; hosted demos remain a no-go (readiness audit, section 8).
- No cleanup of the two verification databases was performed or requested.
