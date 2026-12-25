# Independent MVC demo database — 2026-12-13

The owner explicitly approved `localhost`, new database `SafePermit_Demo_MVC20261213`, and the six LEGACY migrations through `AddEmailOutbox`. Setup used only the existing guarded `tools/demo-setup.cjs`; it refused existing databases and verified the SQL instance is local before creating anything.

Command executed successfully:

```powershell
node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_MVC20261213 --confirm-create SafePermit_Demo_MVC20261213 --release-reference MVC-20261213
```

The tool created reference data, six standard permit types, six synthetic accounts, one site, twelve areas, ten tasks, eight permits and one Stop-Work case. The history is exactly the approved six migrations. No optional S4/S5, durable SIMOPS, isolation-plan or session-activity migration was applied.

The original source folder was not changed (1,323 source SHA-256 hashes rechecked). No setup, seed, backup, restore, migration, query or cleanup was performed against the original database. All database operations explicitly targeted this new database, apart from the tool's read-only local-instance/existence checks in SQL master.

## Run and log in

On the owner's machine, where this database exists, start the application from the repository folder:

```powershell
dotnet run --project src/SafePermit.Web -c Release --launch-profile "MVC Demo"
```

Open `http://safepermit.localhost:5285`. The host listens on `127.0.0.1:5285` only; every `*.localhost` name is this computer, and browsers refuse fingerprint and face sign-in on a numeric address. The profile turns that sign-in on (`Auth:Passkeys:Enabled`, see [AUTH-API.md](../AUTH-API.md)); it needs no migration. The profile uses the machine's installed .NET 10 SDK, and needs neither the private runtime nor the publication described below. Stop it with Ctrl+C before you build or test in Release: a running site locks those files. On any other machine this database does not exist: create a new one with the steps in [START-HERE.ar.md](../../START-HERE.ar.md) or [DEMO-SETUP.md](../deployment/DEMO-SETUP.md).

### With password recovery: the site and a local mailbox

```powershell
node tools/start-demo.cjs
```

The profile above keeps outgoing mail off, so the sign-in pages hide "Forgot password?" and the recovery page says it is not set up. The owner approved this second command on 2026-12-25. It builds the site, starts it with the same profile and database, and starts a local mailbox beside it: open `http://127.0.0.1:5287` to read the reset link. Ctrl+C stops both.

- The six demo addresses end in `.test` and cannot receive real mail; the mailbox takes every message the demo sends, including task and permit notices. Nothing is passed on, no mail account is used, and messages are kept in memory until it stops.
- Both mailbox ports (5286 for mail, 5287 for the page) listen on `127.0.0.1` only, and the page refuses any other host name. Do not publish port 5287 through a tunnel: a reset link opens an account.
- A reset changes that demo account's password, so the one in `LOGIN-ACCOUNTS.txt` stops working for it. It also removes the account's fingerprint and face devices.

### Optional: the launcher with a private runtime

`tools/start-mvc-demo.cjs` works only when both the private runtime folder and the `.mvc-run/current` publication exist; otherwise it stops with a message. Neither is part of the repository. On 2026-12-25 the runtime folder was not found on the owner's machine, so use the command above there.

After the 2026-12-14 security fixes, this MVC copy uses its own .NET SDK 10.0.405 / ASP.NET Core 10.0.16 under `%LOCALAPPDATA%\SafePermit\mvc-runtime-10.0.16`. It does not replace any machine-wide runtime used by the original application. Build a separate live publication before starting it (no migrations):

```powershell
$mvcDotnet = "$env:LOCALAPPDATA\SafePermit\mvc-runtime-10.0.16\dotnet.exe"
& $mvcDotnet publish src/SafePermit.Web -c MvcLive -p:Optimize=true -o .mvc-run/current
```

The dedicated `MvcLive` build keeps the interactive app separate from Release test output. The launcher runs this publication directly with the private patched runtime. Test/build commands use the same private SDK by temporarily prepending its directory to PATH and setting DOTNET_ROOT in that shell only. No permanent system PATH change is required.

```powershell
node tools/start-mvc-demo.cjs
```

The launcher uses the existing demo tool's state/target validation and sanitized environment. It asserts the connection matches this exact database, keeps external providers off, and binds to `127.0.0.1:5285`, opened as `http://safepermit.localhost:5285`. This host is separate from the original copy's localhost browser origin. It does not use `--preview`.

### Sign in

Regular sign-in: `/auth/login/`. Platform Owner sign-in: `/platform-owner/login/`.

Account emails: `admin@demo.safepermit.test`, `supervisor@demo.safepermit.test`, `safety@demo.safepermit.test`, `worker@demo.safepermit.test`, `worker2@demo.safepermit.test`, `owner@demo.safepermit.test`.

The setup tool stored the passwords and QR key outside the repository, in `%LOCALAPPDATA%/SafePermit/demo/SafePermit_Demo_MVC20261213/credentials.json`. A separate `LOGIN-ACCOUNTS.txt` in that folder contains only the sign-in URLs and account credentials for the owner. No passwords or keys were printed in tool output or added to repository files.

## Verification

- Demo setup guard tests: 19 passed, 0 failures/skips.
- Tool setup verification: passed, including six sign-ins, configuration checks and signed QR lookup of the Active scenario.
- Running MVC host: `/healthz/db` returned `ok`; all six accounts signed in and their own Razor dashboards returned HTTP 200 with matching account identity. Each verification session was signed out afterward.
- Evidence: `../qa/mvc-database-login-verification.json`; the setup tool's non-secret `report.json` is next to its credentials outside the repository.

The seeded permit windows end twenty hours after setup; expiry is normal. Do not reset, drop, re-seed or apply additional migrations as maintenance without a new request. This database is retained for interactive testing.

## 2026-12-22 — migration history extended (owner decision)

The owner asked to try PayPal in sandbox and approved applying `AddPayPalPayments` to this database. EF Core applies the whole pending chain up to the target, so that run also applied six earlier migrations that were not named in the approval: `AddInertPtwPolicies`, `AddPtwReadinessFoundation`, `AddSimopsAdvisoryNotices`, `AddIsolationPlanRevisions`, `AddIsolationPlanRetentionGuard` and `AddSessionLastActivity`. The history is now 13 migrations (the six, then these seven in chain order). The owner was told and chose to keep them. They add tables and one column and change no existing row; the features behind them stay off unless their own switches are on.

`tools/demo-lib/target.cjs` records this as `OWNER_APPROVED_EXTENSIONS` for this one database only; `verify` and `start` accept the six or the six plus exactly these seven, in order. A new setup still ends at exactly six. Rolling back is a destructive operation and needs a new, explicit request. PayPal stays off unless `Payments:PayPal:Enabled` is set, and the live environment stays closed (`Payments:AllowLiveKeys` off).
