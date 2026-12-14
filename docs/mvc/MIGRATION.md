# Independent Razor MVC conversion

Source: `C:/Users/user/Desktop/SafePermit-Backend-Ready`, commit `f80be38faae44a16802efff3e76e732f9bc803d4`.
Destination: `C:/Users/user/Desktop/SafePermit-MVC`.

The user selected retaining the backend and converting the frontend directly to MVC. This is an independent source export, without Git metadata, local secrets, database files, build caches or generated QA. SHA-256 verification confirmed all 1,323 original tracked files are unchanged after the conversion. See `source-manifest.json` and `source-verification.json`. The backend folder and GitHub were not edited or pushed during this task.

## Architecture

- 74 full documents became compiled `.cshtml` views under `src/SafePermit.Web/Views`, grouped by Public, Auth, Worker, Supervisor, Safety, Admin and PlatformOwner.
- Seven page controllers under `Controllers/Pages` return typed `PageViewModel` instances. `PageCatalog` is an explicit allowlist; request input never supplies a Razor filename.
- `_Layout.cshtml` owns the document shell, metadata attributes and the Head/Script sections. Attribute values are encoded. Null optional attributes are omitted. Razor's body-tag-helper opt-out keeps the existing body attributes intact.
- Navbar, footer and public footer are partial views served at the existing `/shared/components/*.html` URLs. Existing frontend initialization and event binding remain unchanged.
- URLs, explicit `index.html` aliases, relative asset locations and query strings remain compatible. A known directory URL without its slash redirects before rendering, so relative assets keep resolving correctly. Unknown paths do not select arbitrary views.
- `wwwroot` contains assets only. There are no `.html` application documents in the published asset root.
- All existing API controllers, business entities, database migrations, security policies and workspace guards remain unchanged. Business data still flows through the existing authenticated APIs and JavaScript repositories; the migration does not replace them with server-bound forms or new CRUD contracts.
- The approved demonstration notice is rendered by the shared Razor layout when server configuration enables it. Startup still validates that configuration. No static-file middleware bypass is used to serve protected pages.
- A separate UserSecretsId and `127.0.0.1:5285` / `127.0.0.1:7285` development URLs prevent automatic use of the source project's secrets and its usual localhost browser storage. No operating database was copied, created or migrated. Configure a separate database connection before using the full application interactively.

The baseline HTML copies are retained in `tests/fixtures/legacy-pages`. They are test inputs and are not published. `pages.json` records each page's old route and new view.

## Verification scope and results

Selected level: **I, integration checkpoint** under the inherited risk-based testing policy. The changed boundary is page rendering, route dispatch and the shared document shell. Domain state transitions, identity policies and database schemas were not changed. Rendering and actual role access require integration coverage; this is not a release-freeze claim.

| Check | Result |
| --- | --- |
| Release solution build | Passed, 0 errors |
| MVC rendering, auth, workspace-page, asset, feature-surface, hardening and disclosure groups | 92 passed, 0 failed, 0 skipped |
| Focused legacy frontend validation, save-state and backend documentation regressions | 27 passed, 0 failed, 0 skipped |
| Original source SHA-256 checks | 1,323 files unchanged; original Git worktree clean |
| Browser | Real Kestrel + isolated Chrome/Edge, EN/AR, 1440px/390px, navbar partial rendering and login controls; 0 script errors |

The MVC tests render all 74 pages and their aliases and compare head/body markup and exact script order/content against the original. They resolve local script/stylesheet URLs, exercise private-route redirects, reject unknown view paths, verify the disclosure and check the rendered inline scripts against the unchanged CSP. Static C# feature and asset tests now inspect the new catalog/views rather than accidentally passing over an empty HTML directory.

Existing auth/workspace tests use the project's guarded disposable `SafePermit_Test_*` harness. The dedicated rendering/browser fixture uses an invalid database hostname and removes application background jobs; it does not connect to SQL. Browser profiles and cookies are isolated test data.

Evidence:

- `../qa/mvc-verified/mvc-integration.trx` and `verified-tests.log`.
- `../qa/mvc-browser/observations.json` and the four screenshots.
- `legacy-focused.log`.
- `build.log`.

Earlier failures are retained: a duplicated doctype in an existing page needed a tolerant one-time source parser; optional layout attributes required opting out of the framework body tag helper; a partial comparison needed CRLF/LF normalization; the real-browser fixture needed Kestrel's bound address rather than the client's default base address. The final checks above passed after these corrections, without changing the baseline script hashes, auth rules or domain behavior.

An initial legacy harness discovery command used a pattern that unexpectedly ran the broad suite. It was stopped, and its partial log is preserved as `legacy-harness-discovery.log`; it is **not** counted as acceptance. The wrapper now supports explicit `--files` selection, used for the 27 completed focused regressions. A cleanup of that stopped run's temporary folder was rejected by automatic approval review as blocked by policy; the folder was left intact.

## Practical limits

- The new copy needs its own external connection configuration for interactive business-data use. No credentials were copied or printed.
- The build reports inherited NuGet advisories for the baseline Identity 10.0.14 packages, plus pre-existing test/analyzer warnings. Dependencies were not silently upgraded as part of this conversion.
- The complete seven-group acceptance and release-freeze rounds were not run. The historical acceptance runner assumes Git and a static HTML frontend; adapt that orchestration before using it for a final MVC release. Backend/API test projects remain available, and `tools/test-legacy-frontend.cjs` supplies the old static harness in a disposable compatibility tree.
- No production deployment, live external-provider call or operational/HSE acceptance was performed.

Open [../../START-HERE.ar.md](../../START-HERE.ar.md) for startup and test commands.
