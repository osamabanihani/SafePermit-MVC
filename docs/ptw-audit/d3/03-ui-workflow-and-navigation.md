# D3: UI workflow and role-based navigation (proposal)

Principle: every screen answers three questions for the person using it: **what must I do next, who else is waiting on me or I on them, and why is an action blocked.** The server already returns blockers (`/api/safety/review/{permit}`); the new screens show them at the decision point. Existing sidebar destinations are kept; new destinations are **added**, and only for companies on the STAGED model (under LEGACY nothing appears or changes).

## Status vocabulary shown to people (English and Arabic)

| Status | English | Arabic | Meaning to the reader |
|---|---|---|---|
| `APPROVED` | Approved, waiting to be issued | موافَق عليه، بانتظار الإصدار | reviews done; **not** authorised |
| `ISSUED` | Issued, pre-start checks due | صادر، بانتظار فحوص ما قبل البدء | live document, checks outstanding |
| `PRESTART_VERIFIED` | Checks complete, awaiting start authorisation | اكتملت الفحوص، بانتظار إذن البدء | verified, not yet authorised |
| `READY_TO_START` | Ready to start | جاهز للبدء | authorised; the worker starts |
| `ACTIVE` | Work in progress | العمل جارٍ | started |
| `COMPLETED` | Work finished, handback pending | انتهى العمل، بانتظار التسليم | awaiting handback verification |
| `STOPPED` | Stopped | موقوف | stop-work case open |
| `CLOSED` | Closed | مغلق | |

Wording must never say "approved" where "authorised to start" is meant (the existing email already says "The work may start only after the permit is activated").

## Worker

| Screen | Content | Primary action |
|---|---|---|
| My tasks (today's "Work assignments"; label to be clarified, see the first audit G) | released tasks, each with its next step and owner | Prepare permit |
| My permits | status tabs with counts; each row shows the next step and who it waits on | open |
| Permit details, "Before you start" panel (new) | progress through issue, pre-start checks (read-only), briefing; **Acknowledge briefing and conditions** for each named worker; **why start is blocked** | **Acknowledge**, later **Start work** (only when `READY_TO_START`) |
| Active work | permit, validity countdown, **Stop work**, **Declare completion** | Start / Stop / Complete |
| Notifications | derived list extended with the new events | |

The worker never sees an "Activate" button.

## Supervisor

| Screen | Content | Primary action |
|---|---|---|
| Pending reviews (exists) | unchanged | review |
| **Pre-start verification** (new queue) | issued permits for the supervisor's jobs: site-readiness checks, **briefing record** (conducted by, time, attendees; optional meeting link), outstanding blockers | **Record checks**, **Record briefing** |
| Active supervision (exists) | gains check-ins and a **Conditions changed** action | Check-in, Suspend |
| **Handback** (new) | completed permits: area, tools, people, temporary controls | **Verify handback** |
| Plan a job and My tasks (exists) | unchanged | |

## Safety Officer

| Screen | Content | Primary action |
|---|---|---|
| Pending safety reviews, gates, Digital LOTO, SIMOPS, Stop-Work center, Controlled resume (exist) | unchanged | |
| **Safety pre-start items** (new queue) | isolations to verify, mandatory gates, SIMOPS clearance, competence, for issued permits | **Verify** with evidence |
| **Permits to issue / start authorisation** (new, only where `permit.issue` / `permit.authorize.start` is granted) | approved permits awaiting issue; pre-start-complete permits awaiting authorisation, with every blocker visible | **Issue**, **Authorise start**, **Withdraw / revoke** |
| Isolation release at handback | owner-based release | **Release** |

## SYSTEM_ADMIN / ORG_ADMIN

Unchanged destinations (users, sites, permit types, reports, settings, messages, subscription). Final approval stays where the tier requires it (D3-4). **No pre-start or start screens by default.** If the company grants an Admin the issue or authorisation permission as a documented exception, the same issuer screens appear for that account and the grant is shown on the Users page and in reports. Admin screens for configuration add: **Permit lifecycle model** (LEGACY or STAGED, with a warning and a record of who changed it and when) and the **permissions** for issue and start authorisation.

## Platform Owner

No change. No screen references lifecycle states; the owner workspace never shows operational data.

## Public QR verification

Keeps the signed link and the same minimal answer. New wording by status: "Issued, not started", "Ready to start", "Work in progress: authorised" (only when `ACTIVE` within the window), "Stopped: not authorised", "Expired".

## Layout and quality rules for every new screen

* Arabic RTL and English LTR with equal completeness; desktop, tablet and phone; keyboard accessible.
* Only own-workspace and `shared/` assets (guarded by `WorkspaceAssetTests`); layout contract guarded by the browser layout test pattern.
* Server-driven: the UI shows only what the server allows and the reason when it does not; no client-side status changes.
* Loading, empty and error states for every list; no dead ends: every blocked action links to the owner of the blocker.
