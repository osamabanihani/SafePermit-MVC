# 70 — Plan 62 / M3-b: structured isolation (LOTO) — design and review package

Status (2026-12-02): **design only — nothing in this document is implemented, migrated, installed or approved.** No application code, schema, configuration or database was changed to produce it, and no SQL was run. Every "proposed" name below is a proposal for review. Nothing here is an HSE or isolation-engineering decision; decisions are listed in section 9 and stay with their owners. New Arabic wording is **unreviewed** (no independent review has taken place).

Evidence legend: **[V]** verified by reading the source named at the time of writing (HEAD `98f5b04`); **[C]** to confirm in the implementation slice (not traced to the end); **[P]** proposal.

## 1. Verified baseline

| Item | State |
|---|---|
| HEAD | `98f5b04` (docs: M3-a record) on `a0e1552` (M3-a code and tests), branch `main`, local commits only [V: `git log`]. Working tree has no tracked modifications; only untracked evidence/output folders. |
| M3-a acceptance | Two complete rounds on `a0e1552` (`docs/qa/m3a/acceptance-01`, git-ignored): frontend 570/570, server 316/316, backend 761/761, recovery 126/126, three e2e tools green, exit 0, no retries [V: `results.json` and logs read after the run; doc 60 and doc 62 section 10 record the same]. |
| Durable M2 | Code-complete, tested on disposable databases, **not installed** (docs 68, 69). Unchanged by this task. |
| S4/S5 migrations | Not installed on any non-disposable database; AGENTS.md forbids installing them or `AddSimopsAdvisoryNotices` without their own approval. This design keeps its schema decision independent of them (section 7). |
| G05 / G06 | Open — waiting for policy (docs 66, 67). Nothing in this design resolves them. |
| EF migrations | Nine in the repository; Release A uses the first six (`AddEmailOutbox` is the sixth) [V: `Migrations/`, AGENTS.md]. |

## 2. What the data model and code actually contain

### 2.1 `permit_isolations` (entity `PermitIsolation`, `ModelConfiguration.cs` 674–697) [V]

| Column | Type | Meaning in code | Set by |
|---|---|---|---|
| `id` | char(36) | key | creation |
| `organization_id`, `permit_id` | char(36) FK | ownership; **no `site_id` column** (site comes from the permit) | creation, from the permit |
| `title` | nvarchar(160) | name of the isolation | Safety Officer, create |
| `energy_and_control_details` | nvarchar(max) | **one free-text field** (API limit 4000, min 3) | create |
| `location_reference` | nvarchar(300) null | optional free text; **not** a key to any equipment or area table | create (`Location`) |
| `status` | nvarchar(30) | `PENDING` → `VERIFIED` → `CLOSED` (code name "Released") | create / verify / release |
| `verification_evidence` | nvarchar(max) null | verification text; **release appends** `"\nRelease: " + text` to the same column | verify / release |
| `verified_at` | datetime2 null | set at verification, **left unchanged at release** | verify |
| `verified_by_id` | FK users null | verifier; **left unchanged at release** | verify |
| `verifier_id` | FK users null | **Correction to doc 66 and to the manual UI wording:** set at creation to the *creating* Safety Officer (`CreateIsolation`, `VerifierId = UserId`); it is not the verifier and no API or screen exposes it | create |
| `version` | int | optimistic counter, +1 on verify/release | verify / release |
| `created_at`, `updated_at` | datetime2 | | |
| index | `(organization_id, permit_id, status)` | | |

There is no isolation point, equipment, lock/tag, plan-revision, execution, assignment or attachment-row structure. `Attachment.IsolationId` and its FK exist in the model [V], but **no web code writes or reads it** [V: no match for `IsolationId` in `SafePermit.Web`], so file evidence for isolations is not wired.

### 2.2 Behavior [V unless marked]

* **Create** `POST api/safety/isolations`: Safety Officer for the permit's site holding `safety.manage` (`OfficerPermitAsync`); permit must not be in a finished status (409 `PERMIT_FINISHED`). Audit `ISOLATION_CREATED` with `{permit}` only.
* **Verify / release** `POST api/safety/isolations/{id}/verify|release` with `{evidence, expectedVersion}` (evidence 10 chars or more): same authority. **Corrected after this design was first written (commit `4ebde2c`, see section 2.4):** the version the user saw is now required and enforced, and the status update and its audit row commit together. Wrong state is still 409 `WRONG_STATE`; a version that differs from the stored one is 409 `CONCURRENT_UPDATE`. Audit actions `ISOLATION_VERIFIED` / `ISOLATION_RELEASED` store the acting user, time, entity id and `{permit}`.
* **Previously (design baseline, now fixed):** the client sent no expected version, the guard used the version the server had just read, and the update and audit row were saved separately.
* **Release facts**: release actor and time exist **only** as the `ISOLATION_RELEASED` audit row; the entity keeps no release actor/time column [V]. `ReportService.Audit` (`ReportService.cs` 310–318) projects audit rows (time, action, actor name, entity type and id) for reporting [V]; which roles may call it was **not** traced [C].
* **Gates** (`SafetyService.ReviewAsync`, doc 66): the only effect of isolations is the blocker "LOTO isolation verification required" (when required, none recorded or any still `PENDING`) and the closure blocker while one is `VERIFIED` (applied). Nothing reads `location_reference`, the details text or evidence content [V].
* **Read APIs**:
  * `GET api/permits/{id}/safety-evidence` (`PermitEvidenceController` 84–88): isolation items carry `id, title, status, state, details, evidence, at` only; location, verifier, version are not selected [V].
  * `GET api/safety/isolations` (`SafetyRecordView`): **does** return `Location`, `DecidedByName` (the verifier's full name), `DecidedAt`, `Version` for every permit the caller may see (admin, requester, assigned supervisor, or Safety Officer in scope) [V]. **Correction/qualification of M3-a's note:** the evidence panel does not show location, verifier or version because the *panel's endpoint* omits them, not because the data is unavailable; and verifier names are already visible to requesters and supervisors through the list API even though the panel hides them. Whether that exposure is intended is decision D-NAMES (section 9).
* **Manual UI** (`risk-command-center`, `safety-suite-ui.js`/`-store.js`): the server-mode form sends `permit, title, location (area field), energyAndControlDetails (controls field)`; the "Authorized verifier" value is read-only from `DecidedByName` and the form's `owner` input is **not** sent [V: `safety-suite-store.js` 93, 120].
* **Authority** [V]: write = Safety Officer in site scope with `safety.manage` only. `SYSTEM_ADMIN`/Org Admin appear in `IsAdminAsync`, which grants **visibility** (read), not write. `PLATFORM_OWNER` is a separate installer-created role; that it cannot reach `api/safety` (`Policies.AnyRole`) is **not** traced here [C: add a test].
* **Reusable existing structures**: `Site`, `Zone`, `WorkArea` (permit has `SiteId`, `WorkAreaId`), `PermitRevision` (permit-level), `PermitReviewCycle`, `PermitWorker` (briefing acknowledgement bound to a review cycle — a precedent for "acknowledgement against a revision"), `SafetyPassport` (training evidence text, `ValidUntil`, per site), `PtwPolicy*` (S4; signed policy documents, **not installed**), `Attachment` (hash, storage key, per-owner FK incl. isolation), `AuditLog`, `PtwInfrastructure` probe and the `SCHEMA_MISSING` status pattern (M2 durable). **There is no equipment master, no lock/tag inventory, no competency-to-task mapping, and no isolation-point or plan entity.**

### 2.3 M3-a limitations, confirmed or corrected

| Statement | Result |
|---|---|
| Energy/control details are free text | Confirmed (one field, `energy_and_control_details`). |
| Physical execution is not recorded | Confirmed. |
| Verification and release lack separate structured fields | Confirmed, and worse than stated: release **shares** the verification evidence column (appended text) and keeps verification's actor/time. Parsing `"Release:"` would be unsafe. |
| Evidence API does not expose all entity fields | Confirmed for the evidence API; **qualified**: the safety list API exposes location, verifier name, version. |
| Evidence freshness not linked to a plan revision | Confirmed: nothing links an isolation to any revision; `PermitRevision` is permit-level and unrelated to isolations. |
| (new) `verifier_id` is the creator | Corrects doc 66 wording and avoids misuse in any new design. |
| (new) Client sends no expected version on verify/release | Found in this design; fixed in `4ebde2c` for existing verify/release (section 2.4). New endpoints must also require one. |
| (new) Status update and audit row are not one transaction | Found in this design; fixed in `4ebde2c` (section 2.4). |

### 2.4 Verify/release correction (verified locally; full acceptance achieved on 89f8f02)

* **Change (commit `4ebde2c`):** `expectedVersion` is required (missing or not positive: 400 `EXPECTED_VERSION_REQUIRED`); a different version is 409 `CONCURRENT_UPDATE` even when the state alone would permit the action. The guarded update and the audit row are one execution-strategy transaction; audit failure rolls the status change back; an internal retry writes one audit row. The page captures the version at form open, sends it, and for a stale form sends nothing, keeps the notes, refreshes and never resubmits; review means reloading and reopening the record. No schema, migration, permission or policy change.
* **Callers audited:** the manual page, create-then-verify path, backend tests, server tests and `e2e-permits` (all updated; no bypass). Gate routes were not changed.
* **Focused results:** backend 17/17 (red first: 12 failed), server/browser 13/13, frontend focused 283/283; disposable databases, Release.
* **History, runs on `4ebde2c`: not achieved (corrected after investigation; source of truth: `results.json` and each group log).** Run 1 (`acceptance-01`, round 1 only): five groups passed with exit 0 and no failures, cancellations or skips (frontend 570/570, server-browser 318/318, backend 777/777, recovery 126/126, e2e-tasks 13/13 checks); `e2e-permits` exited 1 (25/26 checks, timeout at the controlled-resume step); the runner stopped, so round 1 is incomplete and round 2 did not run. (An earlier note that only two groups were clean was wrong.) Run 2 (new folder): `page-loader-browser` failed once (reported twice by the runner: subtest and parent; 568/570); the runner stopped. Separate runs are never combined. Source unchanged.
* **Full acceptance on `89f8f02a`: ACHIEVED (2026-12-02, `docs/qa/lotov/acceptance-05`, `runner-05.meta`: build_exit=0, runner_exit=0, 21:07:37 to 23:54:00).** Two complete rounds, 14 of 14 groups, every group exit 0, no signal, no failure, cancellation, skip or retry (`automaticRetries` 0), source unchanged (HEAD `89f8f02`, no tracked change), diagnostic delay variable unset, no test, timeout or assertion edited. Per round: frontend 570/570, server-browser 318/318, backend 777/777, recovery, e2e-tasks, e2e-permits and e2e-server-mode exit 0. Earlier runs (01, 02 failed; 03 killed by a reboot; 04 round 2 interrupted by machine sleep) are not combined into this result and their evidence is kept. The page-loader slow load (6.4 s) was not reproduced in 05 and its cause remains unknown.
* **Investigation (2026-12-02):**
  * *e2e-permits, controlled-resume:* reproduced deterministically by slowing only the page's own post-request evidence refresh (`/api/safety/review`, `/api/safety/stop-work`) by 4 s: same 25/26 and same timeout message (`docs/qa/lotov/diag-resume-delay-unfixed.log`). Cause: the script waited for the server to show the resume request, then immediately clicked the HSE decision button; the page's `run()` keeps the controls disabled while it refreshes (`resume.js` `controls()`), so the click did nothing. Product behavior is correct; the script lacked a readiness wait. Correction (working tree, not committed): the script now waits until the page's own request/decision button is enabled and `#result` is not busy; with the same 4 s delay it passes 40/40 (`diag-resume-delay-fixed.log`, `diag-e2e-permits-stress-fixed.log`; the delay is an optional env switch, off by default). The probe line in the diagnostic log does not discriminate (it was read after the click); the proof is the reproduction plus the passing run.
  * *page-loader-browser:* the loader's maximum timeout is 5000 ms by design; the failing login-page load took 6.4 s (document ready at 6.2 s, nine scripts ~0.65 s each), so the loader correctly released with `maximum-timeout`. Why the page took 6.4 s is **not established**. Evidence of a slow machine in those windows: slowest non-intentional page loads of 6.1-6.6 s in three unrelated tests (`ui-admin-safety`, `skip-link`, `page-loader`) against at most 2.4 s in the passing M3-a runs; backend group 1444 s against 528-589 s (the 17 new tests take 20 s in total); frontend 1197 s against 820-851 s. No sleep or wake event overlaps either failure, no overlapping acceptance run existed, SQL Server logged only normal create/drop of the per-run databases. The only named contender seen is the login page's WebGL scene under software rendering (hypothesis, not tested). A synthetic CPU saturation (24 busy threads on 16 logical cores) did not reproduce the failure (8/8). The test's failure message now also records request, response and first-script timings for the next occurrence.
* **Ambiguous commit:** a 409 after a lost commit acknowledgement does not prove the original operation failed. The UI must not encourage automatic resubmission or a different isolation action; the user must inspect the authoritative state. Not mitigated here.
* **Gates:** a separate candidate that needs investigation; no evidence yet that the defect is identical.

## 3. Minimum structured model (proposal)

Principles: record **facts and human statements**, never conclusions. A structured record never changes `permit_isolations.status`, never feeds `ReviewAsync`, and never authorizes anything in the first slices. Role is not competence; a name is not a signature; absence is shown as "not recorded".

Three new additive tables, all organization- and site-scoped, all written only by the existing authority (Safety Officer in scope with `safety.manage`):

```
permits ──1:N── permit_isolations (existing, unchanged)
                     │ 1:N
                     ▼
        isolation_plan_revisions   (DRAFT → RECORDED, immutable once recorded)
                     │ 1:N
                     ▼
        isolation_plan_points      (belong to exactly one revision)
                     ▲ 0..1
                     │
        isolation_events (S2)      (append-only: EXECUTION / VERIFICATION / RELEASE statements,
                                    each tied to one RECORDED revision and optionally one point)
```

### 3.1 Field-by-field specification

Legend — *Type*: recorded **fact/statement** (F) or **decision** (D). *Blocked*: a policy decision gates its use.

**`isolation_plan_revisions`**

| Field | Purpose for users | Reuses | Type / null / validation | Ownership | Recorder | F/D | Blocked |
|---|---|---|---|---|---|---|---|
| `id` | key | pattern `char(36)` | PK | — | system | F | no |
| `organization_id`, `site_id` | scoping, IDOR tests | `Permit.OrganizationId/SiteId` | char(36) NN FK; `site_id` copied from the permit in code (never from the client) | org + site | system | F | no |
| `permit_id`, `isolation_id` | which record it describes | `permit_isolations` | NN FK; isolation must belong to the permit | — | system | F | no |
| `revision_number` | human reference "Revision 2" | — | int, NULL while DRAFT, unique per isolation when not null | — | system, assigned at record | F | no |
| `status` | `DRAFT`, `RECORDED`, `DISCARDED` | — | nvarchar(20) NN, CHECK in set. **No "APPROVED" value exists** | — | system | F | no |
| `version` | optimistic concurrency | `Version` pattern | int NN default 1 | — | system | F | no |
| `created_by_id`, `created_at` | provenance of the draft | `users` | NN | — | authenticated user / server time | F | no |
| `recorded_by_id`, `recorded_at` | who recorded this revision and when | `users` | NULL until RECORDED; CHECK: RECORDED ⇒ both, `revision_number`, `content_hash` NOT NULL | — | server sets from session, never from body | F | no |
| `record_note` | why this revision (e.g. "scope changed") | — | nvarchar(1000) null, trimmed | — | Safety Officer | F (statement) | no |
| `supersedes_revision_id` | chain of revisions | self | null FK; must be the previous RECORDED revision of the same isolation | — | system | F | no |
| `content_hash` | proves the recorded points were not altered | — | char(64) SHA-256 of canonical points JSON | — | system | F | no |

Constraints: unique `(isolation_id, revision_number)` where not null; unique `(isolation_id)` where `status='DRAFT'` (one open draft); index `(organization_id, permit_id)`.

**`isolation_plan_points`** (rows of a RECORDED revision are never updated or deleted; a DRAFT's rows are replaced wholesale on save)

| Field | Purpose | Reuses | Type / null / validation | F/D | Blocked |
|---|---|---|---|---|---|
| `id`, `revision_id` (NN FK), `organization_id` | key, parent, scope | — | char(36) | F | no |
| `sequence` | order shown | — | int NN ≥1; unique per revision; ≤50 points (engineering limit, not a safety rule) | F | no |
| `label` | point name as written ("Breaker 4A") | — | nvarchar(160) NN, ≥3 | F (statement) | no |
| `equipment_reference` | tag/asset text as typed | none exists | nvarchar(200) null; **free text, not validated against an inventory** | F (statement) | no (a structured equipment key is M4) |
| `location_text` | where, as typed | `Zone`/`WorkArea` could be referenced later | nvarchar(300) null | F (statement) | no for text; an area FK is optional later |
| `energy_type` | electrical / pressure / thermal / … | — | nvarchar(40) null; **vocabulary not fixed in slice 1** (free value, normalized trim) | F (statement) | list decision D-VOCAB |
| `energy_description` | what the energy/hazard is | legacy details text | nvarchar(1000) NN | F (statement) | no |
| `isolation_method` | how it is meant to be isolated | — | nvarchar(300) null | F (statement of the plan) | no |
| `required_state` | the state the plan expects ("open, locked, tagged") | — | nvarchar(200) null | F (statement of the plan) | no |
| `lock_tag_reference` | planned lock/tag identifier as typed | none | nvarchar(100) null; **no uniqueness, no inventory check** | F (statement) | format D-VOCAB |

**`isolation_events`** (slice S2; append-only)

| Field | Purpose | Type / validation | F/D | Blocked |
|---|---|---|---|---|
| `id`, `organization_id`, `site_id`, `permit_id`, `isolation_id` | identity/scope | as above | F | no |
| `revision_id` NN FK, `point_id` null FK | the exact RECORDED revision (and point) the statement is about; point must belong to that revision | F | no |
| `kind` | `EXECUTION`, `VERIFICATION`, `RELEASE` | CHECK in set | F | what each *means* for gates is G05 |
| `statement` | what was done/observed, in the recorder's words | nvarchar(2000) NN, ≥10 (mirrors the existing evidence minimum) | F (statement) | no |
| `performed_by_user_id` null FK / `performed_by_text` nvarchar(200) null | who the recorder says did the physical step | at most one of the two; **no default**: if neither is given the UI shows "not stated" | F (statement by the recorder) | D-ASSIGN (who may be named, competence) |
| `lock_tag_reference_actual` | identifier actually applied | nvarchar(100) null | F (statement) | no |
| `occurred_at` | time asserted by the recorder | datetime2 null; not later than server time + 5 min (engineering sanity check) | F (statement) | no |
| `recorded_by_id`, `recorded_at` | provenance (who typed it, server time) | NN; session user, never from body | F | no |
| `corrects_event_id` | correction chain instead of edit/delete | null self-FK, same isolation | F | no |

### 3.2 Deliberately **not** in the proposed model

* Assignment of a named permitted person / competence reference (`SafetyPassport` exists but is training evidence per site, not task authorization) — needs D-ASSIGN; the later addition is an additive column.
* Plan approval, independent second-person sign-off, validity windows, expiry, shift handover — policy decisions (docs 62 §8, 66 items 3–5, 67). No `APPROVED` status, no timer, no required-actor-differs rule.
* Shared isolations across permits and release-blocking by dependants — **M4**. The only structural prerequisite described: points live under one isolation; a future table may map one point to several isolations/permits without changing these three tables.
* Attachments: `Attachment.IsolationId` already exists, so file evidence needs **no schema change**, only an upload/list endpoint and its own review (virus/size/MIME rules sit with the existing attachment code). Not in S1/S2.
* An equipment master, a lock/tag inventory, QR for locks.

### 3.3 Provenance rules
Every recorder and time on a new row comes from the authenticated session and server clock. `performed_by_*` is displayed only as "stated by the recorder". Nothing is back-filled; legacy rows get no actors or dates they do not have.

## 4. Compatibility and legacy preservation

1. All current rows, evidence and audit history stay untouched; no column of `permit_isolations` is altered, renamed or re-typed; `VERIFIED`/`CLOSED` keep their present meanings until G05 is answered.
2. A legacy isolation shows two clearly separate blocks: **"Recorded isolation details (free text — not an approved isolation plan)"** (the M3-a text, unchanged) and **"Structured plan: none recorded"** until a Safety Officer records revision 1.
3. No automatic conversion of free text into points, no parsing of `"Release:"`, no synthesized events, no inferred "executed". A structured plan recorded later does not imply that earlier legacy verification related to it: the panel states "Verification below was recorded before structured plans existed / is not linked to a plan revision" for legacy VERIFIED/CLOSED.
4. **Decoupling (slice 1 and 2):** structured records do not move the legacy status, and the legacy Verify/Release buttons keep their exact semantics. The UI says so in words. Coupling the two (e.g. "verified only when every point has a verification event") is a safety rule → D-COUPLE (section 9). Because the two can legitimately disagree (legacy `VERIFIED` with no structured events; structured events with legacy `PENDING`), both are displayed side by side and the disagreement is labelled, never reconciled silently.
5. Display classes are kept apart everywhere: **display fact** (a stored value shown as stored), **recorded human statement** (text/names a person entered, shown with recorder role and time), **operational authorization** (only the existing gates; unchanged).

## 5. Backend and API contracts (additive; all under `api/safety`, none changes an existing route)

Common rules [P]: authorization on every call; organization and site come from the permit loaded server-side (never from the request); an isolation or revision outside the caller's scope answers 404 (same as `PERMIT_NOT_FOUND` today); anti-forgery token as the other POST/PUT routes; JSON errors use `ErrorResponse(code, message)`; every write is **one transaction** containing the data change **and** its audit row (`PermitTransactions.ExecuteAsync` pattern); the permit must not be finished (409 `PERMIT_FINISHED`); and a legacy isolation with status `CLOSED` accepts no new draft (409 `ISOLATION_CLOSED`); no GET writes.

### 5.1 Read

`GET api/safety/isolations/{id}/structured` — same visibility rule as `GET api/safety/isolations` (`visible` query). Response:

```json
{
  "available": true,
  "isolationId": "…", "permitNumber": "PTW-…", "legacyStatus": "VERIFIED", "isolationVersion": 3,
  "currentRevision": { "id": "…", "revisionNumber": 2, "status": "RECORDED", "recordedAt": "…", "recordedByRole": "Safety Officer",
                        "recordedByName": null, "recordNote": "…", "contentHash": "…", "points": [ { "sequence":1, "label":"…", "equipmentReference":null, "locationText":"…", "energyType":null, "energyDescription":"…", "isolationMethod":null, "requiredState":null, "lockTagReference":null } ] },
  "draft": null,
  "revisions": [ { "revisionNumber": 1, "recordedAt": "…", "supersededBy": 2 } ],
  "events": [],
  "linkage": { "legacyEvidenceLinkedToRevision": false, "statement": "Legacy verification is not linked to a plan revision." }
}
```

* `recordedByName` and any actor name are present only for roles allowed by D-NAMES; default for Worker/Supervisor is `null` with the role label (matches M3-a's panel).
* `draft` is returned only to a Safety Officer in scope.
* When the tables are absent: **HTTP 200** with `{ "available": false, "reason": "SCHEMA_MISSING" }` and no other fields; legacy endpoints are unaffected. When disabled by setting: `reason: "DISABLED"` (same status vocabulary as M2 durable). Detection reuses the `PtwInfrastructure`-style probe [C].
* Evidence API, additive: `safety-evidence` isolation items gain an optional `structured` summary (`currentRevisionNumber`, `pointCount`, `recordedAt`, `eventCounts`) — omitted when unavailable. Existing consumers ignore unknown fields (the M3-a panel is expected to read only known fields [C: confirm in `permit-safety-evidence.js` during implementation]); a regression test pins the legacy shape.

### 5.2 Draft and record (S1)

| Call | Body | Success | Errors |
|---|---|---|---|
| `POST …/{id}/plan/drafts` | `{ "basedOnRevision": 2 \| null }` (copies that revision's points; `null` = empty) | 201 draft view with `version` | 403 `FORBIDDEN`, 404, 409 `DRAFT_EXISTS` (returns the existing draft id), 409 `ISOLATION_CLOSED`, 409 `PERMIT_FINISHED`, 503 `STRUCTURED_LOTO_UNAVAILABLE` |
| `PUT …/{id}/plan/drafts/{draftId}` | `{ "expectedVersion": n, "points": [ … ] }` (replaces all points) | 200 new `version` | 400 `INVALID_REQUEST` (field list: `{ "field": "points[2].label", "message": … }`), 409 `CONCURRENT_UPDATE` with the **current** draft in the body so the page can show it without a blind retry, 409 `DRAFT_ALREADY_RECORDED` |
| `POST …/{id}/plan/drafts/{draftId}/record` | `{ "expectedVersion": n, "recordNote": "…" \| null }` | 200 the RECORDED revision (number, hash, recorder, time) | 409 `CONCURRENT_UPDATE`; 409 `DRAFT_ALREADY_RECORDED` (idempotent duplicate: carries the revision that was recorded, makes **no second revision**); 400 when the draft has no points |
| `DELETE …/{id}/plan/drafts/{draftId}?expectedVersion=n` | — | 200, status `DISCARDED` (row kept) | as above |

Validation: field lengths as in section 3.1; label ≥3; description ≥3; ≤50 points; control characters rejected; strings trimmed; nothing from the body may set recorder, site, organization, hash or revision number.

Operations implementable **under current policy**: all of S1 (read, draft, edit, record, discard) — it only stores statements by the already-authorized role and decides nothing.

### 5.3 Events (S2; implementable under current policy only as *statements by the existing authority*)

`POST …/{id}/events` body `{ "kind": "EXECUTION|VERIFICATION|RELEASE", "revisionId": "…", "pointId": null|"…", "statement": "…", "performedByUserId": null|"…", "performedByText": null|"…", "lockTagReferenceActual": null, "occurredAt": null, "expectedIsolationVersion": n, "correctsEventId": null }`.

* The revision must be RECORDED and belong to this isolation (409 `REVISION_NOT_RECORDED`); a newer RECORDED revision existing is **allowed** and merely visible as "recorded against revision N; newer revision M exists" — no automatic invalidation (D-STALE).
* `expectedIsolationVersion` (the legacy row's `version`) protects against a record that changed meanwhile → 409 `CONCURRENT_UPDATE` with current state; **the event is never retried by the page**.
* Recording an event does **not** call verify/release and never changes legacy status (409 is not raised for status mismatches; it is displayed).
* What this does **not** allow without HSE answers: any new authority (e.g. an isolator or supervisor recording events), independence checks, or making events gate anything.
* Audit actions (distinct from the legacy ones): `ISOLATION_PLAN_DRAFT_CREATED`, `ISOLATION_PLAN_DRAFT_SAVED`, `ISOLATION_PLAN_DISCARDED`, `ISOLATION_PLAN_RECORDED` (`{permit, isolation, revision, hash}`), `ISOLATION_EVENT_RECORDED` (`{permit, isolation, kind, revision, point}`).

### 5.4 Missing infrastructure
Reads degrade to `available:false`; writes answer 503 `STRUCTURED_LOTO_UNAVAILABLE` before touching anything; the legacy list, create, verify, release, gates, closure blocker, M1/M2, QR and Stop Work behave exactly as today. The UI shows "Structured plan is not available on this installation" and keeps the legacy block.

## 6. Frontend journeys (existing design system and pages; no new prototype)

Surfaces: (a) the **permit evidence panel** (`shared/js/permit-safety-evidence.js`, shown in Worker, Supervisor, Safety and Admin permit pages), (b) the **Safety LOTO list** (`safety/risk-command-center/#isolations`, generic list/dialog `safety-suite-ui.js`), (c) a new **"Structured plan" dialog** opened from an isolation row or from the panel's link for the Safety Officer — built from the existing dialog/editor components (focus containment, Escape, Keep/Discard dirty handling, `aria-invalid`), and (d) a read-only **history** list (revisions and events) inside the same dialog and panel.

### 6.1 Role matrix

| Role | Sees | Can edit | Actions available (current permissions) | What is missing / who acts next | Where it leads |
|---|---|---|---|---|---|
| Worker (requester) | Panel: legacy block (M3-a), then "Structured plan: revision N, recorded <date> by Safety Officer" with points read-only, or "none recorded" | nothing | none; no write call is possible | Missing plan → "The Safety Officer records the plan"; no names | stays on permit page |
| Supervisor (assigned) | Same as Worker, plus revisions/events summary | nothing | none | Same | same |
| Safety Officer (site scope + `safety.manage`) | Panel and list; dialog with plan, draft, history | draft points, record note; record events (S2) | create draft, save, record revision, discard; (S2) record execution/verification/release **statement**; existing Verify/Release buttons unchanged | After recording a plan: legacy Verify is still the gate action → shown as separate step with explicit text; next actor stated per state | dialog → panel refresh |
| SYSTEM_ADMIN / Org Admin | Read-only view identical to Safety Officer's read (no draft contents unless D-DRAFTVIS) | nothing | none (**no isolation authority is assumed**) | "Isolation records are managed by the site Safety Officer." | read only |
| PLATFORM_OWNER | **No access**; routes refuse (test required [C]) | — | — | — | commercial workspace only |

### 6.2 Evidence panel layout (per isolation item, after M3-a block)

```
[ Isolation title ]                              legacy status chip (as M3-a)
 ── Recorded isolation details (free text — not an approved isolation plan) ──   (M3-a, unchanged)
 ── Structured plan ──────────────────────────────────────────────
   Revision 2 (recorded <date>, by role: Safety Officer)  · "Recorded, not approved"
   #  Point        Equipment      Location     Energy        Method / required state   Lock/tag (planned)
   1  Breaker 4A   MCC-4          Pump room    Electrical    …                         L-12
   Newer draft exists (Safety Officer only)  ·  Revisions: 1, 2 (history)
 ── Execution / Verification / Release statements ───────────────  (S2; until then: "Not separately recorded")
   <kind> · revision 2 · point 1 · "stated by recorder": … · recorded <time> by role
 ── Notes ──
   "Verification below is not linked to a plan revision" (legacy) / "Recorded against revision 1; revision 2 exists" (S2)
```

States: loading skeleton; empty "No structured plan recorded"; error with retry; `available:false` banner; stale (`CONCURRENT_UPDATE`) banner with "Review the current version" (no auto-repeat, input retained); duplicate-submit guard (button disabled and re-entry ignored while a request is pending; server idempotent on `record`).

### 6.3 Structured plan dialog (Safety Officer)

| Field | Control | Required | Notes |
|---|---|---|---|
| Point label | text | yes | per row, add/remove/reorder rows (keyboard operable) |
| Equipment reference | text | no | "as written; not checked against an inventory" helper |
| Location | text | no | |
| Energy type / description | text + textarea | description yes | |
| Isolation method, required state | text | no | |
| Planned lock/tag reference | text | no | "as written; not checked" |
| Record note | textarea | no | shown in history |

Actions: **Save draft** (explicit; no autosave to the server), **Record revision** (confirm dialog stating "This records the plan as written. It does not approve it, apply any lock or change the isolation status."), **Discard draft**. Unsaved input is held in the dialog's DOM state and, per AGENTS.md "UX recovery data such as drafts", may be kept as a browser draft keyed to isolation id and draft version; it is cleared only by the user's Keep/Discard choice, never as a rollback shortcut. On 400/409/503 the form stays open with every value retained and the first invalid field focused.

### 6.4 Wording proposals (EN / AR — **Arabic unreviewed**)

| Key | EN | AR (proposal) |
|---|---|---|
| plan.heading | Structured plan | الخطة المنظّمة |
| plan.none | No structured plan recorded | لا توجد خطة منظّمة مسجّلة |
| plan.recorded | Revision {n}, recorded {date} — recorded, not approved | النسخة {n}، سُجّلت في {date} — مسجّلة وليست معتمدة |
| plan.notApproved | This plan has not been approved by anyone in SafePermit. | لم يعتمد أحد هذه الخطة داخل SafePermit. |
| plan.decoupled | Recording a plan does not change the isolation status or any permit gate. | تسجيل الخطة لا يغيّر حالة العزل ولا أي بوابة للتصريح. |
| plan.legacyUnlinked | Earlier verification is not linked to a plan revision. | التحقق السابق غير مرتبط بنسخة من الخطة. |
| plan.newerExists | Recorded against revision {a}; revision {b} exists. | سُجّل على النسخة {a}؛ وتوجد النسخة {b}. |
| plan.unavailable | Structured plans are not available on this installation. | الخطط المنظّمة غير متاحة في هذا التثبيت. |
| plan.conflict | This record changed while you were editing. Your entries are kept. Review the current version before deciding. | تغيّر هذا السجل أثناء التحرير. أُبقيت مدخلاتك. راجع النسخة الحالية قبل أي قرار. |
| plan.statedBy | Stated by the recorder | بحسب إفادة المسجِّل |
| plan.notStated | Not stated | غير مذكور |
| event.notRecorded | Not separately recorded | غير مسجّل بشكل منفصل |

RTL/LTR: logical CSS properties; the points table becomes stacked cards below 768 px with the label first; every row keeps its label text for screen readers; no horizontal page scroll at 320/390/768 (as `loto-evidence-display.test.cjs` already asserts for M3-a).

## 7. Schema and migration review package

**Delta A (proposed, additive only):** `isolation_plan_revisions`, `isolation_plan_points` (S1) and `isolation_events` (S2) with the keys, CHECKs and indexes in section 3.1 and FKs `ON DELETE RESTRICT` (as the rest of the model). No existing table, column, index or constraint changes.

* **History/order:** EF history is linear. A new migration placed after `AddSimopsAdvisoryNotices` would be pulled by `dotnet ef database update`, and that command on a Release-A database would also apply S4 and S5 (doc 69, section 2 step 4). Therefore, as in doc 69, deliver **(1)** the EF migration for disposable-database tests and **(2)** a reviewed **standalone, idempotent SQL script plus rollback script** that inserts its own `__EFMigrationsHistory` row. EF tolerates unrecorded predecessors (doc 69, section 6, tested there for M2). The script depends only on the first-six tables (`organizations`, `sites`, `permits`, `permit_isolations`, `users`) — **not** on M2 durable, S4 or S5. M2 installation and this delta are separate decisions and may be done in either order or never.
* **Compatibility:** old binaries ignore the tables; new binaries tolerate their absence (section 5.4). `GetPendingMigrations` will list the new migration on databases that have not applied it — existing `--verify-deployment` behavior for pending migrations applies [C].
* **Switch:** an application setting (name to be agreed, e.g. `Safety:StructuredIsolation:Enabled`, default **off**, server configuration only, same style as M2's durable switch [C]) hides the dialog and answers `DISABLED` without touching data.
* **Soft rollback (data-preserving):** switch off. Tables and rows remain; legacy flows are unaffected.
* **Hard rollback (destructive):** the rollback script drops three tables and the history row and therefore **destroys recorded plans and events**. The script must refuse to run when any row exists unless a separate explicit parameter is given; removing data is a separate approval.
* **Immutability:** enforced in code and tests; an optional DB-level guard (trigger or revoke UPDATE/DELETE on recorded rows) is a DBA option, not assumed.
* **Not done here:** no migration file, no SQL execution, no access to `SafePermit_Dev`, no backup/restore.

## 8. Acceptance specification (proposed; **none of it has been run**)

Slice S1 (backend `PermitsTests.StructuredIsolation*.cs`, server-browser `tests/server/structured-isolation*.test.cjs`, frontend where the legacy adapter is touched):

1. **Legacy unchanged:** with the tables absent and with them present but empty, create/verify/release, gates (`ReviewAsync`), closure blocker, list API and evidence API return byte-identical JSON to today (golden comparison for pending/verified/closed); M3-a panel tests still pass unchanged.
2. **Incomplete historical data:** legacy isolation with null location/evidence renders "none recorded"; mixed legacy + structured; revision chain with a discarded draft.
3. **Authorization and isolation:** Worker, Supervisor, wrong-site Safety Officer, Safety Officer without `safety.manage`, Admin, SYSTEM_ADMIN → write refused (403/404 as designed) and read as specified; PLATFORM_OWNER and anonymous refused on all new routes; cross-organization and cross-site IDOR on isolation, revision, draft and point ids; body-supplied `organizationId/siteId/recordedBy` ignored.
4. **Concurrency:** two simultaneous drafts → exactly one (`DRAFT_EXISTS`); two saves with the same `expectedVersion` → one 200, one 409 carrying the current draft; two `record` calls → one revision, the second `DRAFT_ALREADY_RECORDED` and no revision gap; record while another officer discards.
5. **Provenance/audit:** each write produces exactly one audit row in the same transaction (fault injection: audit failure rolls back the data change); recorder/time from session/server; `content_hash` verifies; recorded points cannot be updated through any endpoint (and a direct-update test on a disposable database documents the DB guard decision).
6. **Missing infrastructure:** tables absent → reads `available:false`, writes 503, no 500, legacy intact; setting off → `DISABLED`.
7. **No automatic action:** recording a plan or event never changes `status`, `version`, `verified_*`, any `ReviewAsync` result or any permit status; no GET writes (row counts before/after).
8. **UX (browser):** EN/AR, RTL/LTR, light/dark, widths 320/390/768/1440, four roles; dialog focus trap/Escape/Keep-Discard; retained input after 400, 409 and 503; duplicate-click protection; stale banner without automatic repeat; no CSP violation; no user names for Worker/Supervisor unless D-NAMES.
9. **Regression:** M1/M2 (on-demand and, where installed on a disposable DB, durable), M3-a, QR verification, Stop Work/resume, report flows, then the full two-round acceptance per AGENTS.md after any code change.
10. **Rollout scripts** (disposable DB only, in a later authorized slice): apply, re-apply (idempotent), upgrade over existing data, rollback guard with and without rows, coexistence with and without S4/S5/M2 history rows.

## 9. Decisions required (owners; none is assumed)

| Id | Decision | Owner |
|---|---|---|
| D-COUPLE | Does structured verification/release ever gate or set legacy `VERIFIED`/`CLOSED` (G05 items 1, 2, 6)? Until answered: decoupled, display only. | Isolation engineer + HSE |
| D-ACTORS | Who may record execution, verification, release statements (isolator, authorized person, second person, supervisor)? Today only the site Safety Officer. | HSE + operating company |
| D-INDEP | Any independence rule (executor ≠ verifier, creator ≠ verifier)? | HSE |
| D-STALE | What a newer revision means for earlier verification (informational only vs. insufficient vs. blocking)? Until answered: facts shown, no judgement. | Isolation engineer + HSE |
| D-ASSIGN | Naming an assigned/performing person, competence evidence, relation to `SafetyPassport`. | HSE + operating company |
| D-VOCAB | Energy-type vocabulary, lock/tag identifier format, whether equipment must come from an inventory. | Isolation engineer |
| D-NAMES | Whether verifier/recorder **names** are shown to Worker and Supervisor (the list API already returns the verifier name to them; the panel hides it). | Owner + privacy/HSE |
| D-DRAFTVIS | Whether Admin may read drafts. | Owner |
| G05 items 1–9 | Remain open and independent of M3-b (doc 66). | HSE |
| DBA-1 | Approve Delta A form (three tables vs. staged), script + EF delivery, setting name, install order relative to M2/S4/S5, backups before apply, target databases. | Owner / DBA |
| OWNER-1 | Authorization to implement S1 (below). | Owner |

## 10. Smallest next executable slice and Definition of Done

**M3-b1 — "Record and show a structured plan" (S1):** Delta A tables `isolation_plan_revisions` and `isolation_plan_points` only (events table deferred to M3-b2 with its own review, unless DBA-1 prefers one delta), the read endpoint, draft/save/record/discard endpoints, the additive `structured` summary on the evidence API, the plan dialog for the Safety Officer, the read-only plan block in the evidence panel for all four roles, the feature switch (default off), missing-schema behavior, EN/AR strings. No events, no gates, no status coupling, no attachments, no assignment.

**Definition of Done**
1. Owner/DBA approvals for DBA-1 and OWNER-1 exist in writing; schema applied **only** to disposable test databases by the existing harness.
2. All section 8 items for S1 implemented and green, with legacy golden-output tests proving no behavior change; no weakened test, retry or timeout change.
3. Two complete acceptance rounds per AGENTS.md on the committed code (new folder under `docs/qa`), counts read from the run, exit 0.
4. Rollout and rollback scripts reviewed and tested on disposable databases (idempotent, guard with rows, coexistence with S4/S5/M2 rows); nothing applied to `SafePermit_Dev` or any existing database.
5. Docs updated (plan 62, doc 60, API docs, README test counts) in a separate commit; Arabic text recorded as unreviewed; limits stated: "recorded, not approved", no certification claim.
6. Switch default off; soft rollback demonstrated.

**Separate, not part of S1 (own authorization each):** the legacy verify/release hardening is done and committed (section 2.4) and its full acceptance passed on `89f8f02` (section 2.4); gate verification is a separate candidate to investigate; the events table and endpoints (M3-b2); attachments for isolations; anything gating (M4).

## 11. Authorization needed to proceed
Implementation of M3-b1 needs, in writing: (1) owner approval to write application code and tests for S1; (2) DBA/owner approval of the Delta A form and scripts for **disposable** databases only; (3) confirmation of the open choices D-NAMES and D-DRAFTVIS (everything else defaults to the conservative option stated above). Applying the schema to any existing database, installing durable M2 or S4/S5, push and deployment each remain separate approvals.

## 12. Implementation status (2026-12-03)
M3-b1 (S1) is implemented and locally committed (`1f2a534`; test-expectation fixes `297224c`, `d09e678`); two-round acceptance passed on `d09e678`. See Plan 62 section 11. **D-NAMES** and **D-DRAFTVIS** were decided by the owner as application visibility choices (recorder/verifier names only for authorised Safety Officers and company administrators in scope; role and time for Worker/Supervisor; administrators read recorded revisions, not drafts; PLATFORM_OWNER none): product decisions, not HSE approval or new authority. **D-ASSIGN** and **D-STALE** do not block S1 and remain open for later slices. Migration `20261202214849_AddIsolationPlanRevisions` is additive, authored and tested on disposable databases only; not applied to any existing database; no standalone SQL script. `Down` drops both tables and the recorded plans. Not built: execution events, competence, evidence invalidation, gates (M3-b2/M4).

## 13. M3-b1 verification follow-up (2026-12-03; no code changed)

**Acceptance evidence.** `docs/qa/m3b1/acceptance-03` (ignored by Git): 14 groups, all exit 0, no signal, no automatic retries; counts read from each log, per round: frontend 570/570, server browser 328/328, backend 794/794, recovery 126/126, E2E 13/13, 40/40, 42/42; no skipped or cancelled tests in the TAP and `dotnet` summaries. Neither `results.json` nor the runner meta file records the revision. `d09e678` is inferred from the reflog (commit 03:54:44, run start 03:54:44), build outputs of 03:54, no tracked file under `src`, `tests` or `tools` modified afterwards, and `c5e509b` (06:30:27, after the run ended) changing only documents 60, 62 and 70.

**Provenance of "role and time".** Time: stored `recorded_at` (server UTC). Name: the **current** `FullName` of the stored `recorded_by_id`, not a name snapshot. Role: **not stored and not looked up**; the controller returns the constant "Safety Officer". The only write path requires that role for the site plus `safety.manage`, so the label follows from enforcement for rows written through the API, but it is not stored evidence (audit rows hold the actor id only). Legacy verification has a stored time and verifier id, no role, and none is shown or invented. Release time and releaser are not columns of the legacy record. No execution fact is derived from any of these.

**Rollback.** Switch off: stored plans and open drafts are preserved and invisible; shown on a disposable database (record with the switch on, read through a second host with it off, read again with it on: revision and draft identical). This is a manual script, not a committed test. EF `Down`: drops both tables and their data; **do not run it against a populated database.**

**Differences from this document (open; nothing changed to hide them):**

| This document requires | Delivered |
|---|---|
| Section 7: standalone idempotent apply and rollback scripts that insert their own history row | Not authored (standalone SQL was outside the authorization). A routine `dotnet ef database update` would also apply other missing migrations |
| Section 7: destructive rollback refuses when any row exists unless a separate explicit parameter is given | EF `Down` has **no guard** |
| Sections 8.10 and 10 item 4: rollout/rollback tests, including the guard with rows and coexistence with S4/S5/M2 history | Only EF down/up with empty plan tables on a disposable database |
| Section 10 item 6: soft rollback demonstrated | No committed test with stored rows (manual demonstration above) |
| Section 10 item 1 and section 11: DBA approval of Delta A in writing | None recorded |
| Sections 8.1 and 10 item 2: byte-identical golden comparisons of legacy responses | No golden comparison; tests compare selected legacy values and results |
| Section 5.4: the page says "not available on this installation" | With the switch off or tables absent the evidence item has no summary (section 5.1), so the page shows no plan block and no message |

So section 10's Definition of Done is **not fully met**; the passing acceptance run does not close these rows. Earlier revisions' content is not readable through the API or page (numbers and supersession only), as section 5.1 specifies.

**Visual review** (Chrome with emulated viewports on throwaway databases; not a physical device or screen reader; captures in ignored `docs/qa/m3b1-review`) found three defects, listed in the gap register. M3-b2 decisions: document 71.

## 14. Display remediation (V1-V3) and Definition of Done reconciliation (2026-12-03)

Sections 8 and 10 are unchanged: no requirement is removed or relaxed here.

**Fixed** (`cb14571`; no API, permission, data or migration change):

* V1: stored point values, record note and recorder name are rendered inside `<bdi data-i18n-ignore>`; the translator honours the attribute for nested and dynamically added text. Only interface labels are translated.
* V2: feedback and the "recording does not approve the plan" text sit in a dialog footer beside the actions (not an overlay); focus moves to the feedback after a conflict; entries and notes are kept; nothing is resubmitted automatically. When the viewport is 640px high or less the whole dialog scrolls and the page scrolls the message or focused control into view.
* V3: the page no longer says "Recorded by: Safety Officer". It says that recording requires that role (localized) and that the role is not stored with the revision. The name is labelled "current account name". The API field `recordedByRole` is unchanged and is still a constant, not historical evidence.

**Verification.** The new browser tests failed on the original code (`red-1.log`: 12 of 12 fail; `red-2-dialog.log`: all seven dialog sizes fail on the off-screen confirmation) and pass after the fix. Dialog sizes: 1440x800 (EN light, AR dark), 390x740 (EN dark, AR light), 320x568 (EN light, AR dark), 740x360 (EN light). 768px width, a physical device and a screen reader were not used. Evidence is in `docs/qa/m3b1-display` (ignored by Git).

**Acceptance.** `acceptance-01` on `cb14571` **failed**: frontend 570/570, server browser 334/335, later groups not run. The A4 demo-seed test could not host on port 5357: the Windows Function Discovery service holds `http://*:5357/` on this machine (bind refused, HTTP 503 page). Reproduced alone on unchanged source (`a4-repro-5357.log`); why the port was free in earlier runs is not established. `624126d` moves that test to port 5412 (one line in a test; assertions, timeouts and product source unchanged). `acceptance-02` on `624126d` **passed**: 14 groups, exit 0, no signal, no automatic retries; per round: frontend 570/570, server browser 340/340, backend 794/794, recovery 126/126, E2E 13/13, 40/40, 42/42. The tested commit and an empty tracked diff before and after are in `runner-02.meta`, written by the launch script; `results.json` still does not record the revision.

**Section 10 Definition of Done against the implemented scope:**

| Item | Status | What is and is not shown |
|---|---|---|
| 1 Written Owner/DBA approvals; schema on disposable databases only | **Not met** | The owner authorized implementation in the working session. No DBA approval (DBA-1) is recorded. The schema was applied only to disposable test databases |
| 2 All S1 items of section 8 green, with golden legacy comparisons; no weakened test, retry or timeout | **Not met** | The acceptance run is green, but there is no byte-identical golden comparison (8.1) and no rollout/rollback test (8.10). No item-by-item audit of 8.2-8.9 is claimed. No retry or timeout was added |
| 3 Two complete acceptance rounds on the committed code | **Met** for `624126d` | Counts above; revision capture relies on the launch script |
| 4 Rollout and rollback scripts reviewed and tested | **Not met** | No scripts; EF `Down` is destructive and has no guard |
| 5 Docs in a separate commit; Arabic unreviewed; limits stated | **Met** with this documentation commit | Arabic text, including the new strings, is unreviewed |
| 6 Switch default off; soft rollback demonstrated | **Met by manual demonstration only** | Shown by a script before this fix (section 13), not repeated on `624126d`; no committed test |

**The Definition of Done is not fully met.** No DBA or HSE approval is claimed.

**Still open:** no message when the switch is off or the tables are absent; earlier revision contents cannot be read; destructive `Down` and the unmet rollback requirements; legacy-response compatibility not fully demonstrated; the shown name is the current account name, not the identity as it was at recording; acceptance artifacts do not capture the exact source revision.

## 15. User-facing gaps closed and acceptance on c36152f (2026-12-04)

Sections 8 and 10 are unchanged: no requirement is removed or relaxed here. Sections 13 and 14 are kept as written at their date.

### 15.1 Completed (`c36152f`; no migration, data, safety-policy or switch-default change)

* **Availability states.** A viewer allowed to know the reason (the site Safety Officer with `safety.manage`, company administrators, SYSTEM_ADMIN) sees "switched off" or "not installed", with "Check again"; loading, failure and retry are separate states, and 401/403/404 are shown as refusals without a retry. "No structured plan recorded" is shown only when the feature is available. Workers and Supervisors get no plan block and no reason when it is unavailable. This settles the page side of M3b1-O1 and replaces the single wording proposed in section 5.4.
* **Earlier recorded revisions.** New `GET api/safety/isolations/{id}/structured/revisions/{number}` returns exactly that recorded revision and its own points, read-only, to those who may see the isolation. Drafts are never returned. The recorder name follows D-NAMES; the role is a constant label, not stored evidence; no historical name, role, execution or approval is derived. The page keeps the open revision in the URL, restores it after reload and language switch, and reports invalid, missing, refused and failed reads.
* **Behaviour changes.** An unknown or unauthorised record now answers 404 `RECORD_NOT_FOUND` whether or not the feature is available (previously `available:false` or 503). Writes check visibility, then role, then availability, then permit state. The `reason` field is omitted for viewers who may not know it. Evidence isolation items gain `structuredUnavailable` for authorised viewers only.

### 15.2 LEGACY compatibility contract

* **Baseline:** commit `9f219a21f4bd8db54feb7d98b6b33fbdfc82cafc` (`1f2a534^`, the parent of the first M3-b1 commit), extracted with `git archive`; the same test file was run against it to write `tests/SafePermit.Web.Tests/Golden/legacy-isolation-contract.json` (86 steps including 5 audit rows). Captures 3 and 4 are identical to each other and to the committed file. Captures 1 and 2 used an earlier normalization and are kept.
* **Compared:** create and gate create; in the pending, verified and released states, for worker, supervisor, safety officer, administrator and system administrator: isolation list, gates, review, safety evidence and permit; activation with a pending isolation; verify by a worker, without a version, stale and valid; gate verify; release and repeated release; audit rows (action, entity type, entity, actor, before, after). Status codes and bodies are compared as parsed JSON.
* **Normalization (each string value, recursively):** the five fixture users' id, e-mail and full name become per-role placeholders; ISO date-times become `<time>` and dates `<date>`; GUIDs become `<id-n>` and `PTW-`/`TSK-`/`TASK-` numbers `<number-n>`, numbered by first appearance; fixture names `Type|Site|Area <6 hex>` become `<fixture>`.
* **Authorized differences, each asserted:** (1) `decidedByName` is null on Worker and Supervisor isolation list rows (the baseline did send at least four such names); (2) additive `structured` on evidence isolation items with the switch on, for all five viewers; (3) additive `structuredUnavailable: "DISABLED"` with the switch off, for safety officer, administrator and system administrator only. Everything else must be equal, with the same step keys.
* **Limits:** switch off and switch on (with a plan recorded beside the legacy record) only. The tables-absent state is not part of this contract. It is a normalized parsed-JSON comparison of these endpoints, not a byte-identical comparison, and it does not cover the closure blocker, M1/M2, QR or Stop Work, which rely on their own tests.

### 15.3 Acceptance on c36152fa63b5ffb8e41b63ef75540c035bed5704

`docs/qa/m3b1-gaps/acceptance-01` (ignored by Git), Release, 2026-12-03 21:51 to 2026-12-04 01:00 local: build 0 errors; 14 groups, all exit 0, no signal, no automatic retries, runner exit 0. Each round: frontend 570/570, server browser 361/361, backend 798/798, recovery 126/126, E2E 13/13, 40/40, 42/42; no failed, cancelled or skipped test was reported. HEAD was the same before and after, with no tracked change before or after and no change under `src`, `tests` or `tools` before the run (all recorded in `runner-01.meta`) or at verification after it; the revision comes from the hand-written launch script, because `results.json` still does not record the revision. Earlier failing logs (`red-backend-1.log`, `red-browser-1.log`, `regress-browser-1.log`) are kept; `evidence-manifest.sha256` lists file hashes taken after the run.

**Test changes to disclose:** the feature-off browser expectation (safety officer sees no block) was replaced by role-specific assertions, which is the new requirement; two installation expectations changed to 404 for unknown records. The pre-existing installation test still executes migration `Down` on its own disposable database; no new `Down` execution was added.

**Visual check:** 78 captures in `shots-1` and contact sheets: English and Arabic, light and dark, 1440, 768, 390 and 320 wide. Emulated viewports; no physical device or screen reader; the new Arabic is unreviewed.

### 15.4 Definition of Done after this slice

| Item (section 10) | Status | What is and is not shown |
|---|---|---|
| 1 Written Owner/DBA approvals | **Not met** | No DBA approval (DBA-1) is recorded |
| 2 All S1 items of section 8, golden legacy comparisons | **Not met** | The contract of 15.2 narrows the gap in 8.1 but is not byte-identical and omits the tables-absent state; 8.10 is not done; no item-by-item audit of 8.2-8.9 is claimed |
| 3 Two complete acceptance rounds on the committed code | **Met** for `c36152f` | 15.3 |
| 4 Rollout and rollback scripts reviewed and tested | **Not met** | No scripts |
| 5 Docs in a separate commit; Arabic unreviewed; limits stated | **Met** with this documentation commit | |
| 6 Switch default off; soft rollback demonstrated | **Met by manual demonstration only** | Not repeated on `c36152f` as a rollback demonstration; no committed soft-rollback test |

**M3-b1 is not complete.**

### 15.5 Installation blockers (open; each needs a separate correction design)

* EF `Down` destroys recorded plans and has no guard. It must not be used.
* No standalone rollout or rollback script, no rollback guard tests (8.10), no committed soft-rollback test.
* No written DBA approval. No HSE approval.

Passing acceptance is **not** approval to install, migrate an existing database, activate the switch or run `Down`.

### 15.6 Other open items

* **Separate engineering defect (test harness, not fixed):** `startHost` continues when its own host never becomes healthy, so a foreign listener on the port can answer the tests.
* `results.json` does not record the tested revision.
* The shown recorder name is the current account name; the name and role at recording are not stored.
* No link from the LOTO list; a missing plan does not say who records it. The empty state also keeps the line "This plan has not been approved by anyone in SafePermit." under "No structured plan recorded".

## 16. Installation-safety correction design (2026-12-04, design only)

Document 72 proposes the correction for section 15.5 and for the test-harness defect in 15.6. Nothing in it is implemented or approved; the blockers stay open. Correction to 15.3: the installation test is not the only existing test that executes `Down` on a disposable database (document 72, section 3.1).
