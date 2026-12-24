# Server data APIs (phase 4): status and roadmap

The browser-local prototype keeps every record in `localStorage`. Phase 4 replaces it with server APIs one slice at a time. A slice is done only when: the API enforces the rules, an integration test covers it, the page works against it in `Auth:Mode=server`, and a real-browser check passes. Until all slices are done the default stays `Auth:Mode=local`.

## Done

### Slice 4a: Sites and areas (2026-11-06)

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/sites?includeInactive=` | any account with a product role | Sites with their areas. Only ACTIVE ones, unless the caller is an Admin with `site.manage` and asks for `includeInactive=true`. |
| `POST /api/sites` | Admin + `site.manage` | `{ name (2-160), code (1-30), status?, description? }`. Code is stored upper-case; unique per company (`409 SITE_CODE_IN_USE`). |
| `PUT /api/sites/{id}`, `PUT /api/sites/{id}/status` | same | Edit; `ACTIVE` or `INACTIVE`. |
| `POST /api/sites/{siteId}/areas`, `PUT /api/areas/{id}`, `PUT /api/areas/{id}/status` | same | Area code is unique across the whole company (`409 AREA_CODE_IN_USE`, the rule the page always had; the database alone only enforces uniqueness per site). An area can be moved to another site. |

Page: `admin/sites-areas/` in server mode lists, adds, edits, moves and (de)activates through the API, starts empty (no sample sites), shows server errors in the form, keeps no browser copy. Verified by `SitesApiTests` and `OrganizationCreationTests` (integration) and by `tools/e2e-server-mode.cjs` (real browser, 23 checks).

Notes: the schema needs an `organizations` row; the first site creates one named "Company" (neutral, not an invented customer). Deactivating a site does not change its areas (as before). Changes are audited (`SITE_*`, `AREA_*`). Concurrent edits are detected through the row version (`409 CONCURRENT_UPDATE`).

### Slice 4b: Users page (2026-11-06)

Employee API (`/api/admin/users`, company Admin with `user.manage`):

| Method and path | Purpose |
|---|---|
| `GET ?q=&role=&status=&page=&pageSize=` | Directory (pageSize up to 500). Search covers name, email and employee ID. Each item: id, fullName, email, status (`ACTIVE`, `INACTIVE`, `BLOCKED`), mustChangePassword, lastLoginAt, roles, employeeNumber, phone, jobTitle, siteId, siteName. |
| `POST` | `{ fullName (3+), email, role, siteId?, employeeNumber?, phone?, jobTitle?, status? }`. Returns `{ user, temporaryPassword }` once. 409 `EMAIL_IN_USE`, `EMPLOYEE_NUMBER_IN_USE`; 400 `INVALID_PHONE`, `ROLE_NOT_ASSIGNABLE`, `ADMIN_NOT_SITE_SCOPED`, `SITE_NOT_AVAILABLE`. |
| `PUT /{id}` | Edits profile, role, site and status together in one transaction. The sign-in email is not editable. Role or status changes end the account sessions; a profile-only edit does not. |
| `PUT /{id}/role`, `PUT /{id}/status`, `POST /{id}/reset-password` | Finer-grained forms of the same changes. |

Mapping of the page fields to the schema (no schema change): Employee ID -> `organization_memberships.employee_number` (unique, checked by the service); Phone -> `users.phone`; Department -> `users.job_title`; Primary site -> a site-scoped `membership_roles` row (or "All Sites" = company-wide `user_roles`); the three account statuses of the page -> `users.status`. Only `ACTIVE` can sign in.

The installer administrator and the caller own account cannot be changed through this API. Because the caller is always an active Admin, the company can never be left without an active Admin through it.

Page: `admin/users/` in server mode loads the directory, adds, edits, blocks, unblocks, activates and resets passwords through the API; the add form has no password field (the server generates the temporary password, shown once in a dialog and cleared when dismissed); site options come from `/api/sites`; no sample employees; no browser copy. Verified by `UsersApiTests`, `UserProfileApiTests` (integration, 31 tests in total) and by `tools/e2e-server-mode.cjs` (33 checks).

### Slice 4c: Permit types and company settings (2026-11-06)

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/permit-types?includeInactive=` | any product role | Active types (all of them for an Admin with `settings.manage` who asks). Each: id, name, code, status, controlLevel (`STANDARD`/`HIGH`), validityHours, and the fixed rules (`safetyReview: "Required"`, checklist and risk assessment always required). `requiresPassport` is true/false while `Safety:PassportRequirements:Enabled` is on and its migration is applied, otherwise null. |
| `POST /api/permit-types`, `PUT /{id}`, `PUT /{id}/status` | Admin + `settings.manage` | name 3-70, code 1-20 (upper-case, unique), description 10+, validity 4/8/12/24 hours, control level, status. Optional `requiresPassport` (omitted = unchanged; 409 `PASSPORT_REQUIREMENT_UNAVAILABLE` while the feature is off): a permit of that type then needs, from the Safety stage on, its own worker's verified safety passport valid through the planned end. |
| `GET /api/settings` | any product role | Company settings; defaults while nothing is saved (`isDefault: true`). |
| `PUT /api/settings`, `POST /api/settings/reset` | Admin + `settings.manage` | `{ supportEmail, defaultPermitValidity (4/8/12/24), maximumPermitDuration (8/12/24/48), notifications { reviewAssignment, returnedRejected, finalApproval, permitExpiry, expiryAlertMinutes (15/30/60/120) }, version? }`. Default may not exceed maximum; a stale `version` is a 409. |

Decisions made here (no schema surprises): the page "control level" needed a column, so `permit_types.control_level` (`STANDARD`/`HIGH`, CHECK) was added through the model and a migration (`AddPermitTypeControlLevel`, applied to `SafePermit_Dev`, verified). The maximum validity stored is `max(12, default)`. Safety review, checklist and risk assessment are fixed rules, so they are returned as constants and not stored. Settings map to `organization_settings` (task length hours, notification options JSON, alert lead minutes, support contact). Auto-expiry, decision confirmation, activation recheck and the closure note are reported as always on and never stored.

The six standard categories (electrical, hot work, height, confined space, excavation, general) are **reference data, not demo records**. They are inserted only by the installer: `dotnet run --project src/SafePermit.Web -- --seed-standard-permit-types` (idempotent by code). Without it a new installation starts with no permit types and the Admin defines its own.

Pages: `admin/permit-types/` and `admin/settings/` in server mode load, add, edit, (de)activate and save through the API; both start empty/default (no sample data), show server errors, keep no browser copy. Verified by `PermitTypesApiTests` and `SettingsApiTests` (integration, 36 tests in total) and `tools/e2e-server-mode.cjs` (42 checks).

Not yet switched: the consumers of these values (the account menu support link, task and permit forms) still read the browser-local keys; they move with slices 4d and 4e.

### Slice 4d: Tasks with planned hazards (2026-11-06)

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/tasks`, `GET /api/tasks/{id}` | worker, supervisor | A worker sees the **released** tasks they are named on; a supervisor sees their own tasks (all stages). Others get 404/403. |
| `GET /api/tasks?queue=safety` | Safety Officer | Tasks awaiting a recommendation (limited to the officer's sites if site-scoped). |
| `GET /api/tasks/workers?siteId=` | supervisor | Active workers who may work at that site. |
| `POST /api/tasks` | supervisor | `{ title<=80, description<=500, permitTypeId, siteId, areaId, plannedStartAt, plannedEndAt (ISO with offset), workerIds (1-50), hazards (1-20) }`. |
| `PUT /api/tasks/{id}` | owning supervisor | Edit scope. 409 `SCOPE_LOCKED` while a worker permit of the task is under review or approved; 409 `SCOPE_LOCKED_AFTER_RELEASE` for a change of work type, site or area after release; a recommended task whose scope changes goes back to the Safety Officer. |
| `POST /api/tasks/{id}/recommendation` `{ hazards, comment? }`, `POST /api/tasks/{id}/return` `{ comment (5+) }` | Safety Officer | From `AWAITING_SAFETY` only. A recommendation may edit the hazards (recorded as `changed`). Each answer is appended to `task_recommendations` with a snapshot. |
| `POST /api/tasks/{id}/resend` `{ hazards }`, `POST /api/tasks/{id}/release` | owning supervisor | Resend only from `RETURNED`; release only from `RECOMMENDED`. |

Stages: `AWAITING_SAFETY` then `RECOMMENDED` or `RETURNED`, `RETURNED` then `AWAITING_SAFETY` (resend), `RECOMMENDED` then `RELEASED`. Rules enforced by the server from the database: roles and their site scope (a site-limited supervisor assigns only at their site, a site-limited worker can be named only for that site), active workers/site/area/permit type, area belongs to the site, schedule (end after start, end not passed, length within the Admin maximum, default 24 h), hazard scoring (ratings 1-5, residual below 10 and below the starting score; the server computes every score). State changes are optimistic: two simultaneous decisions on one task leave exactly one winner (the other gets 409). Every change is audited.

Pages in server mode: `supervisor/assignments/` (form with work types and workers from the server, list, edit scope, release, fix and resend), the Safety Officer panel on `safety/review-queue/` (recommend or return) and `worker/tasks/` (released tasks only) run on this API through a server adapter in `shared/js/work-assignments.js` that keeps the same function names the pages use. The adapter keeps only an in-memory copy of what the server returned (nothing in `localStorage`) and sends every change to the server.

Verified by `TasksApiTests` (integration; 42 tests in total) and `tools/e2e-tasks.cjs` (13 real-browser checks across four roles: assign with hazards, a bad residual score refused, recommend, release, the named worker sees it, another worker does not).

Not on the server yet and therefore empty or inactive in server mode: the permit pages themselves (the permit API exists, see slice 4e), and the notification badge counts.

### Slice 4e: Permits (2026-11-06) - API, rules and the permit pages

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/permits[?status=]`, `GET /api/permits/{id}` | worker (own), assigned supervisor, Safety Officer (their sites, never other people's drafts), Admin | Role-filtered list and detail: details, hazards (BASELINE copied from the task and WORKER added), checklist answers, approval steps of every cycle. Anyone else gets 404. |
| `POST /api/permits` `{ taskId }` | worker named on a released task | Creates a DRAFT. The server issues the number (`PTW-` + next value of `permit_number_sequences`, starting at 1201), copies the task's planned hazards as baseline risk rows and links the checklist template. 409 `PERMIT_EXISTS` while the worker has a live permit for the task (rejected, cancelled and expired permits free it); 404 if the task is not released or the worker is not named; 400 `SCHEDULE_PASSED`. |
| `PUT /api/permits/{id}/details` | the permit's worker, DRAFT or RETURNED | Worker count 1-50; work details, required PPE, emergency instructions and tools are optional (the wizard has no such fields; the checklist covers them). |
| `PUT /api/permits/{id}/risk` `{ hazards }` | same | Replaces the worker-added hazards (0-20) with the same scoring rules as planned hazards (ratings 1-5, residual below 10 and below the starting score). The server computes scores and levels from the default 5x5 matrix. |
| `PUT /api/permits/{id}/checklist` `{ answers }` | same | Exactly the ten items; Yes / No / Not applicable; a mandatory item cannot be No; No needs a comment. |
| `POST /api/permits/{id}/submit` | same | Re-validates everything (details, acceptable risk, complete checklist, task still released, work type active), starts review cycle N (snapshot of the submission and of the configuration), creates the three approval steps, status `PENDING_SUPERVISOR_REVIEW`. A resubmission after a return raises the revision and writes a `permit_revisions` row. |
| `POST /api/permits/{id}/decision` `{ decision: approve/return/reject, comment, version? }` | the reviewer of the open stage | Supervisor (assigned to the permit), then Safety Officer (their sites), then company-wide Admin; nobody skips a stage, nobody reviews their own permit, one person cannot decide two steps of one cycle. Return and reject need a reason of 5+ characters; approve needs acceptable risk, a complete checklist and an end time that has not passed. The final approval sets `APPROVED` (approval is not activation). |
| `POST /api/permits/{id}/activate` | Admin (`permit.activate`) | Only APPROVED, start time reached, end not passed, all three approvals recorded, risk and checklist still valid. |
| `POST /api/permits/{id}/close` `{ note, withoutReport }` | Admin (`permit.close`) | Only ACTIVE; note 10+ chars; a task permit needs an acknowledged completion report or the explicit `withoutReport` exception (stored as `closed_without_report`). |
| `POST /api/permits/{id}/cancel` `{ reason }` | Admin | Only APPROVED or STOPPED; reason 3+ chars. |

Every state change is a version-checked update in one transaction, so two simultaneous decisions leave one winner (the other gets 409 `CONCURRENT_UPDATE`); a client may also send the `version` it read. A background service (`PermitExpiryService`, every minute) turns APPROVED, ACTIVE and STOPPED permits past their scheduled end into EXPIRED with a system audit entry (no actor). Every action is audited.

Server rules that are new and need confirmation from the owner (the browser module had no equivalent): one live permit per worker per task, cancel and close restricted to the company-wide Admin.

Verified by `PermitsApiTests` (17 integration tests, 59 in total): the full journey, numbering, visibility, every validation code, role and order of reviews, return and resubmission with history, rejection, simultaneous decisions, schedule rules, activation, cancel, close with and without a report, and system expiry.

Permit pages in server mode: `shared/js/data-adapter.js` binds the same repository the pages already use (`SafePermitData.repository`, `readKnownPermits`, `getPermit`, `applyDecision`, `savePermit`, `createPermit`, `resubmitPermit`) to this API and translates between the page shape (`basicInfo`, `riskAssessment`, `safetyChecklist`, `supervisorDecision`, status labels such as "Pending Supervisor Review") and the server record. The first copy of the permit list is fetched once, synchronously, when the page starts (pages read it while they are being built); every change is an API call followed by a refresh. The permit keys in `localStorage` (`safePermitSubmittedPermits` and friends) answer from the server's copy and ignore writes, so no page can keep a permit the server does not have. The wizard keeps its working draft in the browser (account-scoped, never a permit); only the final submit reaches the server: the page creates (or reuses) the draft permit for the task, writes details, worker-added hazards and checklist, then submits. Permit numbers shown to people are the server's `PTW-` numbers. Admin Activate / Close / Cancel on `admin/active-permits` call `activate`, `close` and `cancel`.

Verified by `tools/e2e-permits.cjs` (20 real-browser checks: wizard from a released task, submit, another worker cannot see it, supervisor returns, worker corrects and resubmits (cycle 2, revision 1, history kept), the three approvals through the real review pages, activation checks, activate, close) plus the 59 integration tests, the 13 task checks and the 537 legacy browser tests (local mode unchanged).

Known limits until the next slices:
- **LOTO / isolation, gates, stop-work and resume are on the server** (slice 4f part 1, below). Risk register, SIMOPS conflicts, passports, incidents and corrective actions are on the server too (part 2).
- Completion reports are on the server (slice 4g); `savePermit` accepts only activate, close and cancel (stop, resume and the report have their own endpoints).
- Some pages still contain bundled sample rows in their HTML (for example PTW-1045 on the admin pending list); they are removed in phase 5.
- Browsers cache the `.js` files: after an upgrade, hard-refresh once (the page URLs carry a version query).

### Slice 4f (part 1): Safety records that stop a permit (2026-11-06)

Gates, isolations (LOTO), stop-work cases and controlled resume now live on the server. `SafetyController` (`/api/safety`), `SafetyService` (the blockers).

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/safety/gates`, `/isolations`, `/stop-work` (`?permit=`) | everyone who can see the permit | Role-filtered lists (worker: own permits, supervisor: assigned, Safety Officer: their sites, Admin: all). |
| `GET /api/safety/review/{permit}` | same | The blockers: `{ eligible, blockers[], unverifiedGates, openStopWork, isolationsToVerify, isolationMissing }`. `{permit}` is the id or the PTW number. |
| `POST /api/safety/gates` `{ permit, title, requiredEvidence }`, `POST .../gates/{id}/verify` `{ evidence 10+ }` | **Safety Officer** of the permit's site (`safety.manage`) | PENDING then VERIFIED. Refused on a finished permit. |
| `POST /api/safety/isolations` `{ permit, title, location?, energyAndControlDetails }`, `.../verify`, `.../release` `{ evidence, expectedVersion }` | Safety Officer | PENDING, VERIFIED, then CLOSED (released). Evidence 10+ characters each time. **`expectedVersion` (the record's `version` as shown to the user) is required**: missing or non-positive → 400 `EXPECTED_VERSION_REQUIRED`; a different current version → 409 `CONCURRENT_UPDATE`; right version but wrong state → 409 `WRONG_STATE`. The state change and its audit row commit in one transaction. (Gate verification is unchanged.) |
| `GET /api/safety/isolations/{id}/structured` | everyone who can see the isolation's permit | Structured isolation plan (M3-b1). `{ available: false }` (HTTP 200) when the switch `Safety:StructuredIsolation:Enabled` is off (default), or the plan tables, their two migrations or the verified retention guard are not in place (document 74; a disabled, altered, sealed or unreadable guard counts as not in place), with `reason: DISABLED \| SCHEMA_MISSING` only for the site's Safety Officer and company administrators; `404 RECORD_NOT_FOUND` for anyone who may not see the record, whatever the availability; otherwise the latest **recorded** revision with its points, the revision list, `canRecord`, and (Safety Officer only) the open draft. Recorder names only for Safety Officers and company administrators; workers and supervisors get the role label (a fixed rule, not stored) and the time. A recorded revision is *recorded, not approved*. |
| `GET /api/safety/isolations/{id}/structured/revisions/{number}` | everyone who can see the isolation's permit | Exactly one recorded revision with its own points, `isCurrent` and `supersededBy`. Read-only; drafts have no number and are never returned. Same name and availability rules as above. `404 REVISION_NOT_FOUND`, `404 RECORD_NOT_FOUND`. `GET /api/permits/{id}/safety-evidence` isolation items carry `structured` (number, point count, time) when available, or `structuredUnavailable: DISABLED \| SCHEMA_MISSING` for the same authorised viewers only; others receive the legacy shape. |
| `POST /api/safety/isolations/{id}/plan/drafts` `{ basedOnRevision }`, `PUT .../plan/drafts/{draftId}` `{ expectedVersion, points[] }`, `POST .../plan/drafts/{draftId}/record` `{ expectedVersion, recordNote? }`, `DELETE .../plan/drafts/{draftId}?expectedVersion=` | Safety Officer for the permit's site with `safety.manage` | Draft, save, record (immutable, next revision number, SHA-256 content hash) and discard. Each write is one transaction with its audit row. `400 INVALID_REQUEST` (with `fields`), `400 EXPECTED_VERSION_REQUIRED`, `400 NO_POINTS`, `403 FORBIDDEN`, `404 RECORD_NOT_FOUND`, `409 DRAFT_EXISTS`, `409 CONCURRENT_UPDATE` (with the current draft), `409 DRAFT_ALREADY_RECORDED` (no second revision), `409 ISOLATION_CLOSED`, `409 PERMIT_FINISHED`, `503 STRUCTURED_LOTO_UNAVAILABLE`. Recording never changes the legacy isolation status or version and feeds no gate. |
| `POST /api/safety/stop-work` `{ permit, title, unsafeCondition, location? }` | the permit's worker (own live permit, `permit.stop`), the assigned supervisor, a Safety Officer at the site, an Admin | Opens a case, writes a `permit_suspensions` row (previous stage kept) and moves the permit to STOPPED in one transaction. Only a live permit (pending review, approved or active); one open case per permit. |
| `POST /api/safety/stop-work/{id}/close` `{ evidence 10+, resumptionConditions? }` | Safety Officer | Closes the case. It does **not** resume the permit. |
| `POST /api/safety/resume/request` `{ permit, reason 5+ }` | same people as stop | Only for a STOPPED permit whose case is closed and with no request pending. |
| `POST /api/safety/resume/decide` `{ permit, decision: approve/reject, evidence 5+ }` | Safety Officer (`stop.resume.decide`) | Reject keeps the permit STOPPED. Approve re-checks the other blockers, that the end has not passed and that the previous stage is resumable; the permit returns to its previous stage, except **Active work, which goes back to Pending Safety Review**: the Safety and Admin steps of the current cycle are reopened, the old decisions are kept in a `permit_revisions` row and the revision number rises. |

What the blockers are (computed from the database, never from the browser): an open stop-work case, the permit being STOPPED or having a pending resume request, any gate not VERIFIED, any isolation not VERIFIED or CLOSED, and LOTO "Yes" on the checklist with no isolation recorded (not required at the Supervisor stage, so the chain cannot deadlock). The server consults them when a reviewer approves (Safety and Admin stages), when the Admin activates, and when a stopped permit resumes; closing a permit is refused while a stop-work case is open or an isolation is still applied (verified but not released). Every action is audited.

Pages in server mode: `shared/js/safety-suite-store.js` sends gates, isolations and stop-work records to this API (the command center, Digital LOTO and Stop-Work tabs, with an extra **evidence** field that the server requires to mark Verified / Closed); `shared/js/safety-workflow.js` answers `getReview`, `recordStopWork`, `requestResume` and `decideResume` from the server; the worker's stop-work button, `safety/controlled-resume` and the Admin closure check use them unchanged. The permit record shows stopped / resume information (`previousStatusBeforeStop`, `stopWorkCaseId`, `resumeRequest`, `resumeReview`).

Verified by 4 new integration tests (63 in total: roles, blockers at approval / activation / closure, isolation release, stop and resume including reject, re-authorization of Active work and the supervisor-stopped path) and by `tools/e2e-permits.cjs` (27 real-browser checks; the new ones drive the Safety Officer review page, the command center, the worker stop button and the controlled-resume page with a LOTO "Yes" permit).

All safety collections are now on the server (part 2, below), and so is the completion report with its automatic incident (4g).

Rules added by the server that the browser prototype did not have, for the owner to confirm: only a Safety Officer verifies gates and isolations and closes a stop-work case; evidence minimums (10 characters, 5 for a resume); a closed case does not resume the permit; an isolation must be released before the permit closes.

### Slice 4f (part 2): The remaining safety records (2026-11-06)

`SafetyRecordsController` (`/api/safety/records/{kind}`), kinds `risks`, `zones` (risk map observations), `indicators`, `conflicts` (SIMOPS), `passports`, `incidents`, `actions` (corrective actions and compliance findings).

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/safety/records/{kind}` | Safety Officer (their sites), Admin (all); a supervisor or worker only sees records linked to permits they can see | Role-filtered list. |
| `POST /api/safety/records/{kind}`, `PUT .../{kind}/{id}` | **Safety Officer** (`safety.manage`) at the site | `{ title, permitId?, otherPermitId?, site?, area?, owner?, controls?, status?, severity?, likelihood?, residualLikelihood?, due?, incidentId?, priority?, mandatory?, level? }`. The server resolves **people** (exact name, employee number or email of an active employee; owner defaults to the caller where one is optional), **sites** (the permit's site, else the site name, else the only active site) and **work areas** (by name) from the database. 400 with a clear code when one cannot be resolved. |
| `POST /api/safety/records/conflicts/scan` | Safety Officer | Records every pair of live permits (under review, approved or active) in the same work area with overlapping schedules, except the worker permits of one task. Existing records are left alone. |
| `POST /api/safety/records/actions/{id}/verify` `{ evidence }` | Safety Officer | HSE verification: incident-linked action (evidence required, incident open) or compliance finding (evidence 20+ characters, action details present). Writes `corrective_action_verifications` (one per cycle) and the verifier is the signed-in officer. |
| `POST /api/safety/records/incidents/{id}/close` `{ evidence }` | Safety Officer | Needs at least one linked action and every mandatory action verified. |

Rules enforced by the server: risk ratings 1-5 (all three required); a risk cannot be marked Controlled / Verified / Resolved / Closed while its residual score is above the initial score or 10 or more; a passport needs an expiry date (`YYYY-MM-DD`), training evidence and a worker; marking a passport Verified records who did and when; a conflict is resolved only with 10+ characters of resolution evidence; verified, closed or resolved actions and closed incidents cannot be edited or reopened; Verified / Closed cannot be set by an ordinary edit (use verify / close). Records are never deleted (audit).

New permit blockers, evaluated by the server at every approval, activation and resume together with the earlier ones: **High residual risk requires HSE review** (a risk recorded against the permit with severity x residual likelihood of 10 or more); **Safety Passport competency verification required** (a linked passport that is not Verified or is past its expiry date, or a permit flagged as needing a competency check with none linked); **SIMOPS conflict review required** (an open recorded conflict involving the permit, or an overlapping live permit in the same work area without a finished conflict record). SIMOPS applies from the first review stage. Expiry dates are compared with the current UTC date; the site's own time zone is not stored yet.

Pages in server mode: the whole command center (`safety/risk-command-center`) and the incident investigation panel run on the API; a **Site name** field appears on risks, zones, indicators, passports, incidents and actions (needed when no permit is named and the company has several sites).

Verified by 5 new integration tests (68 in total) and by 5 more real-browser checks in `tools/e2e-permits.cjs` (32): a risk with high residual score blocks and then clears, a verified passport, an incident, the SIMOPS scan.

Still not on the server: an explicit per-site time zone for date rules.

### Slice 4g: Final report, audit trail, notifications and Contact Us (2026-11-06)

**Final work report** (`POST /api/permits/{id}/report`, `/report/withdraw`, `/report/review`; the report, its revisions and the review are part of every permit record as `report`):

| Who | Rule |
|---|---|
| The permit's worker | Writes it on an **Active or Expired** permit; one live report at a time; answers for **every** hazard of the permit (controls worked: yes / partly / no, a comment of 5+ characters unless "yes"); says whether an unplanned hazard appeared (description 5+); incident level none / near miss / incident (description 10+); confirms the site was left safe; optional notes (500). May withdraw a submitted report. A returned report is rewritten as the next revision and earlier revisions are kept as history. |
| The assigned supervisor | Acknowledges the report, or returns it with a reason of 5+ characters. Nobody else can. |
| The server | An incident or near miss opens an **incident record** automatically (once per permit, even if the report is withdrawn and filed again) that the Safety Officer sees in the command center. Closing a task permit needs an **acknowledged** report or the explicit no-report exception (unchanged, now backed by real reports). |

New column `permit_completion_reports.notes` (migration `AddCompletionReportNotes`).

Review and withdrawal accept an optional `reportId` identifying the report shown to the caller. Current report controls always send the captured ID; if another revision or replacement is now latest, the server returns `409 CONCURRENT_UPDATE` without changing it. IDs, not just revision numbers, are necessary because withdrawal followed by submission can reuse a revision number. Callers omitting the ID retain the legacy latest-report contract. Review and withdrawal compete atomically for a still-SUBMITTED row, with the decision/deletion and audit in one transaction. No migration is needed.

**Audit trail**: every permit record carries `auditTrail`, built from `audit_logs` (who did what and when: created, submitted, each decision, activated, stopped, resumed, report submitted / withdrawn / returned / acknowledged, closed, cancelled, and the system's expiry with no actor). The permit pages and the Admin reports and audit page read it through the same permit repository as before.

**Notifications**: the notification pages keep deriving their entries from the server's permit records (decisions, returns, activation, stop, closure, report acknowledgments, assignments), so they follow the real data on every device. Only the read / unread marks stay in this browser for each account (a personal convenience, not a record). The `notifications` table is reserved for pushed or e-mailed notifications and is not written yet.

**Contact Us and the Admin inbox**: `POST /api/contact` (public, CSRF-protected, 5 per minute per address) stores the message with the time it arrived; `GET /api/admin/messages` and `POST /api/admin/messages/{id}/read` are for the company-wide Admin. Topics, lengths and the e-mail format are validated by the server.

Verified by 3 new integration tests (71 in total) and by 7 more real-browser checks in `tools/e2e-permits.cjs` (39): the worker files the report on the page, the near miss reaches the Safety Officer, the supervisor acknowledges it, the Admin closes without the exception and the audit trail names the actors, a visitor sends a message that the Admin reads and marks read, and the reports and audit page shows the server permits.

## What is left

Phase 4 (everything that was stored in the browser) is done: accounts, sites, work types, settings, tasks, permits, safety records, reports, audit trail and messages are all stored and enforced by the server. What remains is in `MVC-MIGRATION-PLAN.ar.md`: phase 5 (make `server` the default, remove all demo and sample data, browser-local accounts and the bundled sample rows, and add a test that fails on leftovers), phase 6 (port the 537 browser tests to run against the server), phase 7 (real payment) and phase 8 (QR codes and Zoom).

## Why not one big switch

The pages call synchronous browser storage in hundreds of places and the review, approval and safety rules are implemented in the browser. Moving them means rewriting those call sites as asynchronous server calls and re-implementing the rules on the server. Doing that slice by slice keeps the site working and every step verified.
