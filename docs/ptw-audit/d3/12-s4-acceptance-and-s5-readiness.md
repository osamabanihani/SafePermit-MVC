# S4 acceptance and D3-P1 S5 — read-only PTW readiness

2026-11-08. Repository `C:/Users/user/Desktop/SafePermit-Backend-Ready`; baseline S4 commit `63aeb4c`. This is an engineering foundation, not professional HSE acceptance or an operational staged rollout.

## 1. S4 acceptance before S5

The actual S4 controller, signature verifier, entity mappings, migration/SQL and `11-s4-foundation-verification.md` were inspected. The initial 17 S4 policy/migration tests passed on disposable SQL databases. Confirmed protections:

- Immutable version content/provenance: SQL triggers reject rewrites/deletes; new content is a new version.
- Two independent authenticated signer identities and distinct deployment-pinned P-256 keys; the creator cannot review/approve. Typed names and hashes alone do not approve.
- Fresh signatures bind company/site, content/version, actor, action, revision and appointment/competence evidence references. Invalid proofs, stale revisions, replay, absent trust and expired appointment configuration fail closed.
- Current company/site role scope and account state are checked; foreign-company records and Platform Owner are denied.
- All policy records remain non-operational. Technical approval is separate from professional HSE validity, and no permit authorization code consumes these records.
- No existing LEGACY transition or safety predicate was changed.

Two missing safeguards were reported before implementing S5 and closed in this delivery:

| Finding | Evidence / fix |
|---|---|
| S4 actions queried absent policy tables without an availability guard | Source review plus an isolated pre-S4 database reproduction. An authorization-ordered action filter now returns stable 503 `POLICY_INFRASTRUCTURE_UNAVAILABLE` if the S4 migration, required tables/columns/keys/FKs/unique indexes/checks or enabled history triggers are missing. No synthetic records or raw SQL errors are returned. |
| Approval projection could advance after the previous reviewer's trust expired | A new regression was red before the fix. Current prior-review trust/scope is now rechecked for both signing-payload preparation and approval submission; invalid prior trust returns 409 `POLICY_PRIOR_TRUST_INVALID` and leaves REVIEWED evidence unchanged. Previously the response already marked technical approval invalid and could not affect PTW, but recording APPROVED was misleading. |

Read-only check of **localhost / SafePermit_Dev** before changes: S4 migration history rows **0**, S4 tables **0**, latest migration `20261106203634_AddEmailOutbox`. No migration/seed/configuration change was executed against this database. A final read-only recheck is recorded below.

## 2. Scope and design choice

S5 adds only four ungranted permission references, locked LEGACY metadata and a read-only Admin readiness view. It does not implement issuer appointments, competence verification, professional HSE sign-off, shadow evaluation or operational D3 transitions.

The roadmap's logical company lifecycle setting is stored in **`organization_lifecycle_settings`**, a one-to-one child of organizations, rather than adding a mapped column to the frequently queried `organization_settings` entity. An extra mapped column would break existing settings reads/writes on the explicitly unmigrated development database. This isolated relation preserves those old queries and keeps existing setting reset behavior intact. It is company settings metadata, not a second organization/tenant database.

The current one-company-per-installation `OrganizationProvider` remains authoritative. A request cannot select another company with a query/body parameter. The new page and API require a current company-wide Admin/SYSTEM_ADMIN, `settings.manage`, and a matching installation-company grant. Foreign company-wide memberships, site-only Admin grants and mixed Platform Owner/company accounts are refused. No existing authorization rule is relaxed.

## 3. Reference permissions and grants

| Key | Origin | Default role/user grant |
|---|---|---|
| `permit.issue` | D3 `00` / `01` / `04` | None |
| `permit.authorize.start` | D3 `00` / `01` / `04` | None |
| `prestart.verify` | D3 `02` / `04` | None |
| `issuer.appoint` | D3 `00` section 4.2 | None |

The additive migration inserts only missing permission rows; existing IDs/descriptions/links are preserved. The idempotent reference seeder also registers these keys outside every role's permission array. No role/user is added, and no existing role-permission link is inserted or rewritten for these keys. No operational route consumes them. The readiness response counts actual registration and role grants, and reports unexpected grants instead of assuming zero. It never revokes existing manually created links as a side effect of reading or seeding.

## 4. Lifecycle configuration and migration

Migration: `20261108192251_AddPtwReadinessFoundation`. Review SQL: [s5-readiness-foundation.sql](s5-readiness-foundation.sql). SQL SHA256: `6B47711046CDEC27BBA0D55CE1D1F6378D55BE929678F48BE21502C1D27099E0`.

| Column | Mapping / constraint |
|---|---|
| `organization_id` | char(36), required PK and restrictive FK to organizations.id; at most one row per company |
| `lifecycle_model` | nvarchar(20), NOT NULL, default LEGACY; binary-collated CHECK plus exact byte length accepts only LEGACY (not STAGED, unknown values, lowercase or padded variants) |
| `created_at` | datetime2(3), required UTC timestamp |

Up creates only this new table and the four missing references, then initializes existing organizations to LEGACY in new rows. It does not rewrite old tables, roles, accounts, permits or audit history. New companies without a saved row use a clearly identified LEGACY default; a readiness GET never creates the row/company. The entity setter is private and there is no mode-writing HTTP endpoint.

Operational mode remains LEGACY regardless of untrusted request/JSON/configuration data. Existing Settings PUT explicitly rejects lifecycleModel/lifecycle_model aliases with 409 `LIFECYCLE_MODE_LOCKED`, instead of silently pretending the mode was saved. Normal editable settings still work. No per-permit model column, STAGED enrollment or state-machine selection was added. A later lifecycle expansion requires separately approved engineering, qualified HSE decisions and a reviewed migration; there is no unlock switch here.

Default rollback: revert the application and retain inert metadata/reference IDs. Down refuses SQL 51021 when lifecycle rows exist. Empty disposable Down/Up is tested; reserved permission IDs remain intentionally, without grants. Never drop populated rows to force a rollback, and do not use this migration as permission to change SafePermit_Dev.

## 5. Actual readiness response

`GET /api/ptw-readiness` (read-only, no-store):

- `checkedAt`: actual server timestamp; current/effective mode, stored value or null, default/storage source, validity or null, and immutable false modeChangeAllowed/stagedActivationAvailable.
- `infrastructure`: compiled-versus-applied migration difference plus actual SQL metadata for the required schema objects and enabled/trusted protections. Missing schema is distinct from an unreachable database. This is a bounded structural probe, not a security certification against a SQL administrator.
- Company-scoped policy document/version counts only when readable; **null** when unavailable, not fabricated zero. A count never claims HSE validity.
- Each reserved permission's actual registration and role-grant count.
- Professional HSE verification and issuer appointment/competence verification are explicitly **not implemented/verified by this release**. Verified appointment count is **null**, not a guessed zero. These capability blockers come from the actual release and unresolved roadmap register, not a fabricated successful database approval.
- Human decision IDs D3-0 through D3-11 with clear EN/AR explanations; all remain unapproved by this engineering delivery.

Absent S4/S5 produces HTTP 200 diagnostic data with pending migrations, unavailable infrastructure, null inventory/configuration and effective LEGACY; old settings and permit endpoints remain usable. Unreachable/incompatible database reads return generic 503 `READINESS_UNAVAILABLE`. The client hides stale results, retains an actionable refresh, and does not convert errors or unsupported future DTOs into readiness. No SQL exception/credential is exposed.

The Admin page is `/admin/ptw-readiness/`, under the existing **System** sidebar group. It reuses the original shell, fonts, navy/orange tokens, themes and mobile drawer. It is a report with native details/tables and a refresh button, not an editor. English LTR and Arabic RTL update in place. Keyboard focus survives refresh; aria-disabled blocks duplicate requests without removing focus. No localStorage/dummy readiness fallback, activation control or new frontend dependency exists.

## 6. Validation and evidence

| Verification | Result |
|---|---|
| Release backend suite | **667 passed, 0 failed, 0 skipped** (including 30 targeted S4/S5 checks) |
| Historical frontend suite | **513 passed, 0 failed, 25 pre-existing skips**; 538 total |
| Task / permit / server E2E | **95 passed**: 13 + 40 + 42 |
| New S5 real-server browser checks | **5 passed**, including actual pre-S4/S5 schema compatibility |
| S3 status/report/signed-QR targeted recheck | **8 passed**, after asynchronous-render/locale test isolation fixes |
| Final complete server/browser suite | **122 passed, 0 failed, 0 skipped**, including every-role navigation, S3 reports/signed QR and the new S5 checks |
| EF pending-model check / review SQL | No pending model changes; offline regenerated SQL matches the checked-in artifact |

The first complete server/browser run reported 119 passed and 3 failures (122 total): the S3 report subtest read a filter before its asynchronous render completed; its failure left Arabic selected and caused the subsequent English QR assertion to time out; the parent test was also counted as failed. The test now waits for the real report rows after reload, and the QR subtest explicitly selects its expected locale. Assertions and operational reporting/QR code are unchanged. The targeted recheck passed all eight checks; the final full-suite result is recorded separately above.

Final read-only SQL recheck of **localhost / SafePermit_Dev**: S4 tables **0**, S5 tables **0**, combined S4/S5 migration history rows **0**, latest migration still `20261106203634_AddEmailOutbox`. Neither migration was applied to Dev. The generated migration and SQL were exercised only in disposable test databases.

Reproduction commands from the repository root (test harnesses create/drop only their own disposable local databases; no Dev migration command is included):

```powershell
dotnet test tests/SafePermit.Web.Tests -c Release --no-build --no-restore
$env:Configuration = 'Release'
$env:SAFEPERMIT_TEST_SERVER = 'localhost'
$env:SP_SERVER_TEST_SLOTS = '3'
$env:Ai__Enabled = 'false'
$env:Email__DispatchIntervalSeconds = '0'
$env:Payments__ReconcileIntervalSeconds = '0'
node --test --test-concurrency=3 tests/server/*.test.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node tools/e2e-tasks.cjs
node tools/e2e-permits.cjs
node tools/e2e-server-mode.cjs
```

No real provider credentials were supplied. E2E logs, TRX and browser logs are retained as local temporary verification artifacts; screenshots are linked below. Existing compiler/analyzer and Node child-process deprecation warnings remain; they did not fail validation and were not suppressed by changing unrelated code.

The test suites use explicitly named disposable local SQL databases; the missing-S4 browser case downgrades only its own guarded `SafePermit_T_<hex>` database, then creates a real LEGACY permit through existing APIs. It does not mutate SafePermit_Dev. Backend fixtures replace Stripe, Zoom and SMTP gateways with fakes; browser integration tests use loopback mocks. Provider-specific user-secret key presence was checked without printing any values (none configured); full-suite process flags keep AI operationally off and background provider dispatch off except explicitly configured local mocks.

New coverage includes default/no-write readiness, zero grants and preserved reference IDs, company-wide foreign membership denial, site-only/mixed-owner/account-role denial, strict SQL mode constraints and HTTP tamper rejection, metadata protection failure, pre-S4 settings and permits, revocation during an approval request, SQL artifact execution, and populated rollback refusal.

Browser QA caught and fixed the new page's mobile drawer wiring and refresh-focus loss. Initial test attempts also corrected the CDP Enter key metadata and the API status expectation to the authoritative uppercase code; no product assertion was weakened. The completed source was visually reviewed in a single desktop/mobile/missing-schema batch. A repeated table caption was removed while keeping its accessible name through aria-labelledby. The final full browser run refreshes the screenshots below.

Design detector: its sole finding was inherited page-loader dots. A narrow `pulsing-dot=*` exception is scoped only to the new HTML file in `.impeccable/config.json`: the user-requested loader indicates actual pending page assets and dismisses on readiness, not decorative operational liveness. No project-wide rule/file ignore was added.

Screenshots (synthetic disposable-test data, no customer data):

- [English/light desktop](../../qa/s5-ptw-readiness/readiness-en-light-desktop.png)
- [Arabic/dark phone](../../qa/s5-ptw-readiness/readiness-ar-dark-phone.png)
- [Actual pre-S4/S5 schema](../../qa/s5-ptw-readiness/readiness-missing-s4-en-desktop.png)

They are generated under the existing ignored QA artifact directory and can be recreated by `tests/server/ptw-readiness.test.cjs`.

## 7. Feature preservation and remaining decisions

No PermitLifecycle/PermitService, risk limit, approval chain, activation gate, QR authorization, AI policy, meeting provider, LOTO/SIMOPS/Stop Work rule, inspection, assignment, notification/email, commercial/payment/subscription or reporting implementation is removed or replaced. Changes outside the new page are limited to reserved reference seeding, schema registration, new-route security, the specific Settings mode guard, the two S4 safeguards and one Admin sidebar link. Actual regressions and test limits are recorded above, not inferred from source counts.

Qualified HSE and the designated company authority must still resolve jurisdiction/references, issuer identity and appointment/competence authority, separation of duties, validity windows, approval tiers, stop/resume procedure, named-worker authority, per-type pre-start controls, cutover, evidence retention, worker briefing/acknowledgments and future QR wording. Technical policy signatures alone resolve none of these. Production key ownership/rotation, independent backups and actual professional evidence verification remain external responsibilities. Screen readers, physical touch devices and formal site acceptance are not established by automated browser checks.

**Stop after S5.** The next roadmap entry is S6 shadow evaluation, dependent on an appointment register that is not implemented or professionally approved. No S6 work or operational D3/D2 implementation starts automatically from this delivery. No push, deployment, live provider call, operational AI activation or Dev migration is authorized/performed.

## File manifest

- `.impeccable/config.json`
- `docs/ptw-audit/d3/00-consolidated-architecture-and-roadmap.md`
- `docs/ptw-audit/d3/12-s4-acceptance-and-s5-readiness.md`
- `docs/ptw-audit/d3/s5-readiness-foundation.sql`
- `src/SafePermit.Data/Configurations/OrganizationLifecycleSettingConfiguration.cs`
- `src/SafePermit.Data/Entities/OrganizationLifecycleSetting.cs`
- `src/SafePermit.Data/Migrations/20261108192251_AddPtwReadinessFoundation.Designer.cs`
- `src/SafePermit.Data/Migrations/20261108192251_AddPtwReadinessFoundation.cs`
- `src/SafePermit.Data/Migrations/SafePermitDbContextModelSnapshot.cs`
- `src/SafePermit.Data/ReferenceData/ReferenceDataSeeder.cs`
- `src/SafePermit.Data/SafePermitDbContext.cs`
- `src/SafePermit.Web/Controllers/SettingsController.cs`
- `src/SafePermit.Web/Policies/PtwCompanyAccess.cs`
- `src/SafePermit.Web/Policies/PtwInfrastructure.cs`
- `src/SafePermit.Web/Policies/PtwPoliciesController.cs`
- `src/SafePermit.Web/Policies/PtwReadinessController.cs`
- `src/SafePermit.Web/Security/AuthSetup.cs`
- `src/SafePermit.Web/Security/WorkspacePages.cs`
- `src/SafePermit.Web/wwwroot/admin/ptw-readiness/index.html`
- `src/SafePermit.Web/wwwroot/admin/ptw-readiness/readiness.css`
- `src/SafePermit.Web/wwwroot/admin/ptw-readiness/readiness.js`
- `src/SafePermit.Web/wwwroot/shared/js/nav-config.js`
- `tests/SafePermit.Web.Tests/PtwPolicyMigrationTests.cs`
- `tests/SafePermit.Web.Tests/PtwPolicyTests.cs`
- `tests/SafePermit.Web.Tests/PtwReadinessMigrationTests.cs`
- `tests/SafePermit.Web.Tests/PtwReadinessTests.cs`
- `tests/server/ptw-readiness.test.cjs`
- `tests/server/status-compatibility.test.cjs` (wait for actual asynchronous report rendering; isolate QR locale)
