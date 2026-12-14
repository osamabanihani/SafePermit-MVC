# G. User journeys and navigation

Sidebars below are what `shared/js/nav-config.js` defines today; findings and the proposed changes follow each.

## Worker

**Today:** Dashboard; Work assignments (the task list and the start of a permit); All my permits; Drafts; Approval tracking; Needs correction; Rejected; Awaiting activation; Active work; Stopped work; Safety guidance; Notifications; AI assistant (entry only, off); Profile.

| Finding | Recommendation |
|---|---|
| "Work assignments" is where a permit is prepared, so a task and a permit share one word ("My tasks / Request permit" in the page, "Work assignments" in the menu) | Name the menu items by what the worker does: **My tasks** and **My permits**; show "next step and who" on every task and permit |
| Seven status shortcuts duplicate one list | Keep one list with status tabs and counts; keep "Needs correction" and "Active work" as prominent attention items on the dashboard |
| "Awaiting activation" hides why a permit is waiting | Show the next required step and its owner ("Waiting for Supervisor", "Waiting for Safety Officer", "Waiting for start time") |
| No way to raise a concern or stop work except through a permit the worker owns | A visible **Stop work** action on every task the worker is named on (specification E-05) |
| Layout defect on Work assignments | **Fixed** (own stylesheet; tests at desktop, tablet, phone, English and Arabic) |

## Supervisor

**Today:** Dashboard; Pending reviews; Reviewed permits; Returned permits; Work assignments (create and release tasks); Active supervision; Notifications; AI entry; Profile.

Recommendations: split "Work assignments" into **Plan a job** (request, hazards, workers) and **My tasks**; make **Active supervision** an action page (pre-start verification, check-ins, handover, handback) once those features exist; show on the pending-review card which blockers will stop approval (the server already computes them).

## Safety Officer

Safety dashboard, Pending safety reviews, Permit safety gates, Review history, Risk register, Live risk map, SIMOPS conflicts, Digital LOTO, Safety passports, Stop-Work center, Controlled resume, Incidents and near misses, Compliance and actions, Risk intelligence, Notifications, AI entry, Profile. The role has the richest workspace and the most defined responsibilities. Recommendation: lead the dashboard with *blocked permits and why*, *pending isolations to verify* and *resume requests*.

## Admin and System Admin

Admin dashboard, Pending final approvals, Permit control, Activation checks, Stopped / on hold, Messages, Users and roles, Sites and areas, Permit types, Reports and audit, Operational reports, Notifications, Subscription and invoices, Settings, AI entry, Profile. Recommendation: separate **Configuration** (people, sites, work types, requirements) from **Permit decisions** (final approval, exceptions), and make the issue and start steps role-appropriate once specified (F, C part 2).

## Platform Owner

Commercial dashboard, requests, companies, quotes, subscriptions, invoices, reports, audit, profile. Reached only at `/platform-owner/`; company roles and the Platform Owner are mutually excluded by the server. Recommendation: add the missing subscription lifecycle screens (renewal, suspension, cancellation) together with the written policy in F section 6.

## Cross-cutting

* One layout contract for every workspace (a shared shell stylesheet instead of per-workspace copies); the new `WorkspaceAssetTests` guard already stops pages from borrowing another workspace's files.
* Show why an action is blocked at the decision point (the safety review endpoint already returns blockers).
* Arabic RTL and English LTR, desktop, tablet and phone were verified for the Worker pages in this audit (J).
