# SafePermit

## Platform
A server-backed web application: an ASP.NET Core host and a SQL Server database, with a responsive HTML/CSS/vanilla JavaScript front end (no front-end framework). Release A is a **demonstration build** for presenter-run use on one machine with synthetic data. It is not certified, not approved for hosting for other people, and nothing it shows authorizes real work. See README.md for status and the Release A readiness audit (`docs/ptw-audit/d3/29-release-a-readiness-audit.md`) for scope and evidence.

## Users and purpose
A permit-to-work system installed for one company (one installation, one database). Admin manages employees, sites and areas. Supervisor creates tasks with planned hazards, assigns named workers and reviews operational readiness; Worker prepares a permit; Safety Officer reviews safety; Admin makes the final approval and separately activates. A Platform Owner account runs the commercial workspace and has no access to company permit data. Approval and permission to start work are separate stages. Roles are enforced by the server, not by what the interface shows.

## Confirmed workflow decisions
On 2026-11-02 the user confirmed: a supervisor assigns multiple named workers to a task, and each worker prepares a separate permit. Keep the four-step permit wizard and ordered review stages. Workers must be able to report unsafe work and stop their own active permit; stopping is not resumption. HSE controlled resume and separate activation remain. Preserve existing records and histories.

## Constraints
Preserve the existing design, routes, logo, motion, bilingual (English/Arabic, LTR/RTL) presentation and company roles. No front-end framework or new runtime dependency without an authorized requirement, no bulk storage reset, and no invented safety evidence. Operational AI stays off. No live payment, video-meeting, email or AI provider is used for Release A. The system records that named accounts took decisions; it does not certify safety, competence or compliance.

Every page served in a demonstration carries the bilingual demonstration disclosure when `Demo:Enabled` is on in the server configuration (see README.md). Its wording is the demo owner's approved text; no independent language review of the Arabic is on record.

## Open decisions
Hosting for other people, production resource authorization and deployment, recovery acceptance, site-specific HSE acceptance, work-type controls (D2) and issue / pre-start / handover steps (D3) are outside Release A. They are tracked in the readiness audit.
