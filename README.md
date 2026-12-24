<h1 align="center"><img src="docs/readme/permit-machine.svg" width="100%" alt="SafePermit. Paper permits ride a conveyor belt past three stamps, then get a hard hat at activation. Only then can work start." /></h1>

Somewhere right now, someone is about to weld next to a fuel line because a signed paper in a back pocket says it's fine. Nobody remembers who signed it, or for which day.

SafePermit replaces that paper. Before risky work starts, someone has to ask, three people have to agree, and the server has to check it all once more. Everyone sees the same permit, in English or Arabic, and every decision keeps a name and a time.

| [How it works](#how-a-permit-earns-its-hat) | [Six journeys](#six-people-six-journeys) | [Features](#what-is-in-the-toolbox) | [Business side](#the-business-side) | [Run it](#run-it) | [Manual](#the-manual) |
| :-: | :-: | :-: | :-: | :-: | :-: |

> [!IMPORTANT]
> **Demonstration software — not an operational authorization system.** SafePermit records that named accounts took decisions in a fixed order. It does not verify that controls exist on site, that people are competent or appointed, or that any procedure meets a regulation or site standard. It is not certified and has not been accepted by any HSE authority. **No permit, approval, QR result or safety panel shown by this application authorizes real work.** Use synthetic data only.

## How a permit earns its hat

1. **The job gets a plan.** A supervisor writes the task, names the workers and lists the known hazards. A safety officer checks the plan before anyone can start a permit.
2. **Each worker asks.** One worker, one permit. They fill in the basics, score the risks, tick the safety checklist and submit.
3. **Three people stamp it, in order.** Supervisor, safety officer, administrator. Nobody can skip the line.
4. **It still can't start.** Approved is not active. The administrator activates it separately, and the server checks the schedule, approvals, risks, checklist and open safety issues again at that moment.
5. **Now it gets the hat.** The work can go ahead inside its time window, and anyone can scan the permit's QR code to see if it is active.
6. **It says goodbye properly.** The worker sends a final report, the supervisor acknowledges it, and the administrator closes the permit with a note.

The belt is not always smooth:

- **Sent back.** The worker fixes the permit and every review starts again from the first stamp.
- **Rejected or cancelled.** The trip ends there. A new job needs a new permit.
- **Out of time.** An approved, active or stopped permit expires when its end time passes.

## See it for real

<img src="docs/readme/tour.webp" width="100%" alt="Tour of five real SafePermit screens: planning a task, scoring a risk, the safety review, the activation checks, and the public QR result." />

## Six people, six journeys

Think of each one as a board game. The hat moves one square at a time, and some squares send it back.

### <img src="docs/readme/hat-worker.svg" width="58" alt="" /> The worker

*"I just want to do my job and go home in one piece."*

<img src="docs/readme/flow-worker.svg" width="100%" alt="The worker journey: get a task, fill in the basics, score the risks, tick the checklist, submit the permit, follow the three reviews, work while it is active, send the final report. A permit can be sent back for correction." />

- **Drafts wait for you.** Leave halfway through and pick the permit up again later.
- **No guessing.** Approval tracking shows where the permit is and whose turn it is.
- **Clear corrections.** A returned permit comes with the reviewer's comment.
- **You can stop.** If your active job turns dangerous, you can stop it yourself.

### <img src="docs/readme/hat-supervisor.svg" width="58" alt="" /> The supervisor

*"I know the job, and I know who should be doing it."*

<img src="docs/readme/flow-supervisor.svg" width="100%" alt="The supervisor journey: plan the task, name the workers, wait for safety advice, release the task, review each permit, watch the active work, read the final report, acknowledge the report. Safety can ask for changes to the plan." />

- **One task, many workers.** Each named worker still prepares a separate permit.
- **First stamp.** Approve, return with a reason, or reject.
- **Eyes on the work.** Active supervision lists what is running now and what starts next.
- **Last word on the report.** Acknowledge it, or send it back for more detail.

### <img src="docs/readme/hat-safety.svg" width="58" alt="" /> The safety officer

*"Show me the evidence. Then we can talk."*

<img src="docs/readme/flow-safety.svg" width="100%" alt="The safety officer journey: check the task plan, recommend it, verify the evidence, review the permit, watch for conflicts, stop unsafe work, close the case, decide if work resumes. Work that was active returns to review." />

- **In early.** Safety sees the task before the workers do.
- **Second stamp.** Open safety gates and other blockers show up next to the decision.
- **A whole command center.** Risks, isolations, conflicts, competency and incidents live in one place. [See the tools](#the-safety-command-center).
- **Holds the restart.** Stopped work only resumes on a safety officer's decision.

### <img src="docs/readme/hat-admin.svg" width="58" alt="" /> The administrator

*"Approved? Lovely. Now let's check everything again."*

<img src="docs/readme/flow-admin.svg" width="100%" alt="The administrator journey: add sites and people, set the permit types, read the evidence, give final approval, run the last checks, activate the permit, close it with a note, export the reports." />

- **Sets the stage.** People, roles, sites, areas and permit types.
- **Third stamp, then a separate switch.** Final approval and activation are two different acts.
- **Closes the loop.** Closing needs a note, and a task permit needs its acknowledged report or a recorded exception.
- **Knows what happened.** Reports, the audit trail and the company's subscription are all here.

### The platform owner

*"I run the shop. I never touch the permits."*

<img src="docs/readme/flow-owner.svg" width="100%" alt="The platform owner journey: read the request, contact the company, write the quotation, record the answer, make the agreement, issue the invoice, confirm the payment, record the setup. An expired quotation needs a new one." />

- **A separate door.** The owner has a different sign-in and no company role.
- **From hello to paid.** Requests, customers, quotations, agreements and invoices follow one path.
- **Walled off.** The owner cannot open permits, safety records or employee accounts.

### The visitor

*"Is this job really allowed to be happening?"*

<img src="docs/readme/flow-visitor.svg" width="100%" alt="The visitor journey: find the QR code, scan it, the server checks it, read the live status." />

- **No account needed.** Scan the code and read the answer.
- **Live, not printed.** The page asks the server, so a stopped permit reads as stopped.
- **Hard to fake.** Each code is signed. A changed or made-up one is refused.
- **Polite about privacy.** It shows the permit number, status, times, work type and place, and no names.

## What is in the toolbox

### Risk that has to shrink

<img src="docs/readme/risk.svg" width="100%" alt="Shrink the risk. A little flame starts at score 16, high. A fire watch, fire blankets and an extinguisher push it down the risk grid to score 4, low." />

Every hazard is scored twice: how likely and how bad, before the controls and after them. The second score must be below 10 and lower than the first, or the server refuses the permit. A hazard that already scores 1 can stay at 1. A missing score never counts as safe.

### Stop work

<img src="docs/readme/stop-work.svg" width="100%" alt="Smell gas? Hit stop. A gloved hand presses a big red button, the gears freeze and the sign turns from Active to Stopped." />

The worker, their supervisor, the safety officer and the administrator can all stop a job. Starting again is harder, on purpose. Closing the stop-work case does not restart anything. Someone has to ask, and a safety officer has to agree. Even then, a job that was active goes back to safety review.

### The safety command center

| Tool | What it is for |
| --- | --- |
| Risk register | Hazards found on site, with their scores and controls |
| Safety gates | Checks a permit must clear. An open gate blocks approval |
| Digital LOTO | Each energy isolation, the evidence that it was verified, and its release |
| SIMOPS conflicts | Two permits, same area, same time. Can they safely run side by side? |
| Safety passports | Training and competency records, with expiry dates |
| Stop-work center | Open cases and how each one was closed |
| Controlled resume | Requests to restart stopped work, and the decisions |
| Incidents and near misses | What went wrong, and what nearly did |
| Compliance and actions | Fixes with an owner and a due date, checked when done |
| Live risk map and risk intelligence | A list of site zones, and indicators drawn from the stored records |

People enter these records. No sensors or gas detectors are connected.

### Saif, the talking hard hat

<img src="docs/readme/saif.svg" width="100%" alt="Saif, a talking hard hat, answers questions about using SafePermit. Asked to approve permits, he refuses: that is your job." />

Saif is the built-in assistant. Type or talk to him in English or Arabic, and he can:

- explain a page and take you there
- tell you what is waiting for you, and what changed this week
- check a permit for gaps and draft the reason for returning it
- warn you about problems and read back the risks
- prepare an action, then wait for you to confirm it

He never approves, activates or closes a permit, and he never tells you work is safe. His language model runs on your own machine through Ollama. He is off until you [turn him on](#usage-assistant-local-ollama--المساعد-الذكي). Voice input can send sound to your browser's speech service, so read the privacy notes there first.

### Two languages, day and night

<img src="docs/readme/arabic.webp" width="100%" alt="The administrator dashboard in Arabic with the dark theme, on a computer and on a phone." />

Every workspace works in English and Arabic, reads in the right direction, and has light and dark themes. It fits a phone too. Press `Ctrl K` to jump to any page.

### Reports and memory

- **Nine company reports:** permits, approvals, tasks, incidents, corrective actions, risks, stop-work, sites and the audit trail.
- **Filter and take away:** narrow by date, site or person, then export to CSV.
- **An audit trail:** who did what, to which record, and when.
- **Notifications:** each person hears about the permits that need them.

## The business side

Companies subscribe. Workers never pay for a permit. There are three plans, Essential, Business and Enterprise, and the price comes in a quotation instead of on a price tag.

```mermaid
flowchart LR
    A[Pick a plan] --> B[Add company details]
    B --> C[Agree on a quotation]
    C --> D[Pay the invoice]
    D --> E[Company setup]
```

The company's administrator follows these five steps on one page. The platform owner works the other side of the same path. Bank transfers are checked and recorded by hand. Online payment is off until it is configured, and live payment keys are refused by default.

## Run it

You need Windows, the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0), Node.js 22 or newer, and a local SQL Server (2019 or newer) where your Windows account can create a database. There is no `npm install`.

```powershell
git clone https://github.com/osamabanihani/SafePermit-MVC.git
cd SafePermit-MVC
dotnet build SafePermit.slnx -c Release
```

Create a new demo database with made-up people and permits. This takes a few minutes, and the tool refuses to touch a database that already exists:

```powershell
node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_ReleaseA --confirm-create SafePermit_Demo_ReleaseA
```

Show the demo accounts and their passwords, which are generated on your machine:

```powershell
node tools/demo-setup.cjs accounts --database SafePermit_Demo_ReleaseA --reveal-passwords
```

Start it, then sign in at <http://localhost:5203/auth/login/>:

```powershell
node tools/demo-setup.cjs start --server localhost --database SafePermit_Demo_ReleaseA
```

Next time, you only need the last command. Demo permits expire about 20 hours after setup, which is normal. If your SQL Server has another name, use it in place of `localhost`, for example `localhost\SQLEXPRESS`.

<p dir="rtl">خطوات التشغيل كاملة بالعربي في <a href="START-HERE.ar.md">START-HERE.ar.md</a>.</p>

## Under the hood

| Part | Built with |
| --- | --- |
| Server | ASP.NET Core MVC on .NET 10, with Razor views |
| Data | SQL Server through EF Core |
| Front end | HTML, CSS and plain JavaScript, with no framework |
| Access | The server reads your role on every request, so borrowing a colleague's link gets you nowhere |
| QR codes | Signed by the server and checked live |

Some things are not finished, and it is better to say so here. There are no file attachments. Email and Zoom meetings need your own accounts, and have only been tested against stand-ins. Online payment has never handled real money. The [full list is in the manual](#what-is-not-available).

SafePermit is a graduation project. The [project documentation](docs/SafePermit-Project-Documentation.docx) (Word) covers the analysis, design, testing and limits.

## The manual

The serious part. Open the drawer you need.

<details>
<summary><b>About this copy</b></summary>

## About this copy

Independent ASP.NET Core MVC demonstration project. The frozen application source at `c9da36b776bdf678c349b305f8626c94bb57843e` passed two consecutive complete acceptance rounds: 14 groups and 4,358 successful results. A clean source/dependency workspace on the same Windows machine also completed sign-in and the permit workflow using its own disposable database. See the [final acceptance report and limitations](docs/mvc/FINAL-ACCEPTANCE-2026-12-15.ar.md) and [Arabic setup guide](START-HERE.ar.md). Database contents, real credentials, and the private runtime are not included.

This folder is the separate Razor MVC version of the backend at `f80be38`. Start with [START-HERE.ar.md](START-HERE.ar.md). All 74 pages now render through MVC controllers and Razor views with a shared layout; `wwwroot` contains their static assets. Existing business APIs remain in place. The backend source folder and GitHub repository were not changed by this conversion. Local secrets and database contents were not copied. The original backend documentation below remains useful, but its static-page instructions are superseded by [the MVC migration notes](docs/mvc/MIGRATION.md).

</details>

<details>
<summary><b>Handbook and plans</b></summary>

## Comprehensive project documentation · التوثيق الشامل

Read the [Arabic project handbook](docs/handbook/README.ar.md), or open its [offline HTML edition](docs/handbook/index.html). It covers architecture, roles, workflows, safety, integrations, data, operations, testing and development, with source-derived API, entity and page indexes. The handbook describes source inspected on 2026-12-07; it distinguishes the approved academic release from installation or activation on the existing database, which was not inspected. Older status snapshots below retain their historical context.

Next additions are planned in the [system strengthening, AI assistant and payment plan (Arabic)](docs/ai/AI-AND-PAYMENTS-IMPLEMENTATION-PLAN.ar.md): strengthen account/session security, authorization, performance and operations; compare local and cloud AI before choosing; build a scoped assistant; prove Sandbox payments; and treat live payments as a separate launch. This is a plan, not an activation or installation approval.

</details>

<details>
<summary><b>Handoff notes, November 2026</b></summary>

## Current handoff — 2026-11-23

**Post-acceptance repairs:** report guidance and permit-list query batching have changed after the earlier delivery snapshot. [Report 58](docs/ptw-audit/d3/58-gap-remediation-and-verification.ar.md) is the source for current repair scope and verification. Reports 56/57 and the `e80ee2` package describe the earlier candidate; they must not be treated as acceptance of later code. Existing HSE policy and LEGACY authority remain unchanged.

Start with the [Arabic delivery and discussion guide](docs/deployment/FINAL-HANDOFF.ar.md). The two complete final acceptance rounds passed on the same source: 558 frontend, 270 server/browser, 728 backend, 126 recovery and 13/40/42 E2E checks **in each round**; see [report 56](docs/ptw-audit/d3/56-final-two-round-acceptance.ar.md). The owner chose the existing local installation, not a new demo database. Delivery snapshot verification is recorded in [report 57](docs/ptw-audit/d3/57-final-delivery-package.ar.md); A6 sign-off is still pending. No operational D2/D3 or live provider is activated.

</details>

<details>
<summary><b>Release A status, written before this copy was published</b></summary>

## Status

This repository is the code and documentation for **Release A**: an academic / demonstration release of the LEGACY permit-to-work workflow, run by a presenter on one machine against a synthetic database. The authoritative scope, evidence and no-go list is the [Release A readiness audit](docs/ptw-audit/d3/29-release-a-readiness-audit.md).

| Ticket | Subject | State |
|---|---|---|
| A1 | Correct false storage and simulation notices in server mode | Done, committed (`cfefc6d`); [report 30](docs/ptw-audit/d3/30-release-a-a1-storage-notices-verification.md) |
| A2 | Bilingual demonstration disclosure | Done, committed (`9df3ebb`); [report 32](docs/ptw-audit/d3/32-release-a-a2-disclosure-verification.md) |
| A2-Q1 | Public QR page no longer requests the private permit list | Done, committed (`0e3636b`); [report 34](docs/ptw-audit/d3/34-a2-q1-public-qr-status-loading-defect.md) |
| A3 | Setup, operations and testing documentation | This documentation set |
| A4 | Synthetic demo dataset and setup tool | Tool built and verified on two disposable databases; see [the demo setup guide](docs/deployment/DEMO-SETUP.md). There is deliberately no reset script. |
| A5 | Manual acceptance plans executed on the A4 dataset | Executed 2026-11-20 in a real browser: 67 of 67 recorded checks pass, plus a follow-up (admin paths, Arabic lifecycle, 200/1,000-permit lists, reflow, QR decode). 6 defects filed: D1 (blocked A6), D4 and D6 fixed; D2 and D3 deferred; D5 awaits a fluent Arabic review. The A6 gate, the required manual checks (screen reader, physical phone with an optical QR scan, fluent Arabic review) and their protocols are in [report 38](docs/ptw-audit/d3/38-a6-readiness-gate-and-manual-protocols.md); [report 35](docs/ptw-audit/d3/35-release-a-a5-browser-walkthrough-verification.md), [defects](docs/ptw-audit/d3/36-a5-defects.md) |
| A6 | Demo owner sign-off and commit freeze | **Not started** |

The repository has no Git remote. Nothing here has been pushed or deployed, and a hosted demo that other people can reach is a **no-go** under the current infrastructure proposal. A presenter-run demo is **not approved to be presented** until A1–A5 are complete and A6 is signed off.

</details>

<details>
<summary><b>What each workspace can do</b></summary>

## Capabilities

One installation serves one company. Accounts are ASP.NET Identity users; their roles are read from SQL Server on every request, so a page or API a role may not use is refused by the server, not merely hidden.

| Workspace | What it provides | Entry point |
| --- | --- | --- |
| **Worker** | Tasks released to the worker, the four-step permit wizard (Basic Info, Risk Assessment, Safety Checklist, Review & Submit), recoverable drafts, correction of returned permits, tracking, permit details, signed QR, notifications, profile. | `/worker/dashboard/` |
| **Supervisor** | Task creation with planned hazards and controls, assignment of named workers (one permit per worker), review queue and decisions, active-work supervision, final-report acknowledgment. | `/supervisor/dashboard/` |
| **Safety Officer / HSE** | Recommendation or return of task hazards, safety review queue, Safety Command Center (risk register, safety gates, SIMOPS, LOTO/isolations, passports, incidents, compliance actions), Stop-Work, controlled resume. | `/safety/dashboard/` |
| **Admin** | Final approval, separate activation, closure and cancellation, users, sites and areas, permit types, settings, reports and audit log, notifications. | `/admin/dashboard/` |
| **Platform Owner** | Separate commercial workspace (subscriptions, requests, billing views). It has no company role and no access to company permit data. | `/platform-owner/` |
| **Public** | Landing, about, pricing, contact, request-demo, resources, sign-in and password recovery, and anonymous signed-QR verification. | `/`, `/permit-verify/` |

Also present: reports and an audit log, Arabic/English with RTL/LTR, light/dark themes, reduced-motion support, and a read-only Safety Evidence Panel on permit pages (it shows stored facts and blockers and grants nothing).

The Safety Command Center records are **server-backed** and reviewed by people. There is **no IoT or sensor feed**; a recorded item never authorizes work.

</details>

<details>
<summary><b>Every permit state and rule</b></summary>

## Permit lifecycle

SafePermit separates **preparing**, **reviewing**, **approving**, **activating** and **monitoring** work. Final Admin approval is **not** activation.

```mermaid
flowchart TD
    D[Worker prepares permit] --> S[Submit validated permit]
    S --> SUP[Pending Supervisor Review]
    SUP -->|Approve| HSE[Pending Safety Review]
    HSE -->|Approve| ADM[Pending Admin Approval]
    ADM -->|Approve| APP[Approved]
    APP -->|Admin activation; current checks pass| ACT[Active]
    ACT -->|Authorized closure with note| CLS[Closed]
    SUP -->|Return for correction| COR[Returned for Correction]
    HSE -->|Return for correction| COR
    ADM -->|Return for correction| COR
    COR -->|Correct and resubmit| SUP
    SUP -->|Reject| REJ[Rejected]
    HSE -->|Reject| REJ
    ADM -->|Reject| REJ
    ACT -->|Stop-Work| STOP[Stopped]
    STOP -->|Closed case, request, Safety Officer decision| RES[Controlled resume]
    RES -->|Formerly Active work| HSE
    APP -->|Scheduled end passed| EXP[Expired]
    ACT -->|Scheduled end passed| EXP
    STOP -->|Scheduled end passed| EXP
```

*Simplified explanatory diagram. Cancellation is also available to authorized roles. The exact transitions are in `src/SafePermit.Web/Permits/PermitLifecycle.cs` and [the lifecycle and authorization model](docs/ptw-audit/d3/01-lifecycle-and-authorization-model.md).*

### Rules the server enforces

1. **Ordered review:** Supervisor → Safety Officer → Administrator; no role skips a stage and each decision records the reviewer, stage and rationale.
2. **Approved is not Active.** Activation is a separate Admin act that re-checks the schedule, the three approvals, risk, checklist and safety blockers at that moment. Only an Active permit inside its time window reads as authorized in QR verification.
3. **Correction restarts review.** A resubmission starts a new review cycle; earlier approvals do not carry forward.
4. **Risk evidence:** the 1–25 scale groups Low (1–4), Medium (5–9), High (10–16) and Critical (17–25). Approval needs complete hazards and controls and a residual score **below 10 and lower than the starting score**.
5. **Stop-Work persists.** Closing a stop case does not resume the permit. Resumption needs a request and a Safety Officer decision, and formerly Active work returns to **Pending Safety Review**, never straight to Active.
6. **Expiry:** Approved, Active and Stopped permits whose scheduled end has passed become Expired (checked every `Permits:ExpiryCheckSeconds`, default 60; audited as a system action).
7. **Workers per permit:** the established range is 1–50.

Known open decisions (for example how a checklist item answered "NA" counts, and the missing D2 work-type controls and D3 issue/pre-start/handover steps) are listed in the readiness audit, section 4. They are not defects to patch silently.

</details>

<details>
<summary><b>Developer setup, step by step</b></summary>

## Getting started

### Prerequisites

| For | You need |
| --- | --- |
| Running the application | **.NET 10 SDK** (`dotnet tool restore` installs the pinned `dotnet ef`), and **SQL Server 2019 or newer** reachable from your machine (LocalDB works for development). |
| Running the automated tests | Everything above, plus **Node.js 22 or newer**, **Chrome or Edge** (set `CHROME_PATH` if it is not found), and a local SQL Server that accepts Windows authentication (set `SAFEPERMIT_TEST_SERVER` if it is not `localhost`). |

There is no `npm install`, bundler or front-end framework. Fonts, vendor assets and media are bundled in `src/SafePermit.Web/wwwroot`.

### Build

```powershell
dotnet restore SafePermit.slnx
dotnet build SafePermit.slnx -c Release
```

### Database and first run (development)

Use a **new, empty database with its own name** that holds nothing you care about, for example `SafePermit_Local`. Never point these commands at a database that contains real or valuable data. The commands below create tables and accounts in whatever database the connection string names.

1. Store the connection string in user secrets, not in a file in the repository (replace the server and database with your own):

   ```powershell
   dotnet user-secrets set "ConnectionStrings:SafePermit" "Server=localhost;Database=SafePermit_Local;Integrated Security=True;TrustServerCertificate=True" --project src/SafePermit.Web
   ```

2. Apply the schema to that empty database. The design-time connection comes from one environment variable for this single command:

   ```powershell
   dotnet tool restore
   $env:SAFEPERMIT_CONNECTION = "Server=localhost;Database=SafePermit_Local;Integrated Security=True;TrustServerCertificate=True"
   dotnet tool run dotnet-ef database update AddEmailOutbox --project src/SafePermit.Data --configuration Release --no-build
   ```

   Naming `AddEmailOutbox` stops after the six LEGACY migrations (`InitialCreate` through `AddEmailOutbox`), which is the scope the readiness audit recommends for Release A. That scope is what `tools/demo-setup.cjs` applies (below), and it has been exercised on two new disposable databases; the test harnesses build their throwaway databases with all migrations. This step is for an empty database: **on a database that already holds later migrations, naming an earlier one is a rollback** and runs their `Down`. Never pass `0` as the migration name: it reverts every migration. A plain `database update` with no name also applies every newer migration (the inert S4/S5 foundation, the durable SIMOPS advisory tables, the structured isolation plan tables and their retention guard), none of which is part of the Release A scope. For a reviewed, idempotent script instead, see [the deployment guide](docs/deployment/DEPLOYMENT-GUIDE.md), section 5.

3. Create the reference data and the first accounts. No account exists by default. Each command prompts for what it needs, and the password prompt is hidden:

   ```powershell
   dotnet run --project src/SafePermit.Web -- --seed-reference-data
   dotnet run --project src/SafePermit.Web -- --seed-standard-permit-types   # optional: the six standard categories
   dotnet run --project src/SafePermit.Web -- --create-first-admin
   dotnet run --project src/SafePermit.Web -- --create-platform-owner         # optional: the commercial workspace
   ```

   `--create-first-admin` refuses to run when other users exist, and the Platform Owner must use a different email from the Admin. If your terminal mishandles the hidden prompt, use `tools/create-first-admin.ps1` (add `-PlatformOwner` for the owner), or set `SAFEPERMIT_FIRST_ADMIN_PASSWORD` / `SAFEPERMIT_PLATFORM_OWNER_PASSWORD` for that one command only.

4. Start the host and open it. In Development the launch profiles listen on `http://localhost:5203` (and `https://localhost:7195`):

   ```powershell
   dotnet run --project src/SafePermit.Web
   ```

   `GET /healthz` answers `{"status":"ok"}` and `GET /healthz/db` checks the database. Sign in at `/auth/login/` with the account you created, then add employees from the Admin pages; each receives a temporary password that must be changed at first sign-in.

If the connection string is missing, a plain `dotnet run` in Development stops with an explanation and starts nothing. With no database configured, `/api` answers 503.

### Release A demo database (recommended for a presenter-run demo)

Instead of the manual steps above, `tools/demo-setup.cjs` builds a complete synthetic demo database in one repeatable run: a **new** database named `SafePermit_Demo_<letters/digits>` on a **local** SQL Server you name explicitly, the six LEGACY migrations only (explicit target `AddEmailOutbox`), the installer commands, a demo company with six accounts, ten scenario records for the A5 walkthroughs, the demonstration disclosure on, and AI, Stripe, Zoom and email off. It refuses `SafePermit_Dev`, existing databases and remote or ambiguous servers, and it has no drop, truncate or reset. Passwords and the QR key are generated and kept under your user profile, outside the repository.

```powershell
node tools/demo-setup.cjs plan  --server localhost --database SafePermit_Demo_ReleaseA
node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_ReleaseA --confirm-create SafePermit_Demo_ReleaseA
node tools/demo-setup.cjs start --server localhost --database SafePermit_Demo_ReleaseA
```

Build Release first (`dotnet build SafePermit.slnx -c Release`). The site opens on `http://localhost:5203`. To see the generated accounts and passwords, run `node tools/demo-setup.cjs accounts --database SafePermit_Demo_ReleaseA --reveal-passwords`. The same steps in Arabic are in [START-HERE.ar.md](START-HERE.ar.md).

Run setup the day of the demonstration, because the scenario permits expire about 20 hours after it. How to verify a run, what to do if it stops partway, the accounts and scenarios, and what was and was not tested are in [docs/deployment/DEMO-SETUP.md](docs/deployment/DEMO-SETUP.md).

### Try it without creating a database

`node tools/e2e-permits-setup.cjs` starts the real host on a **throwaway** database (`SafePermit_E2E_xxxxxxxx`) with a company, a released task and one synthetic account per role, prints the address and the accounts, and drops the database when you stop it with Ctrl+C. It needs the test prerequisites above and builds the web project itself.

### Checking a configuration

```powershell
dotnet src/SafePermit.Web/bin/Release/net10.0/SafePermit.Web.dll --check-config         # configuration only; prints setting names, never values
dotnet src/SafePermit.Web/bin/Release/net10.0/SafePermit.Web.dll --verify-deployment    # also database reachability, migrations, roles, first admin
```

Outside Development the same checks run at start-up and the host refuses to start while an error remains. Deployment steps (publish, SQL logins, proxy, HTTPS, backup) are in [the deployment guide](docs/deployment/DEPLOYMENT-GUIDE.md) and its [production checklist](docs/deployment/PRODUCTION-CHECKLIST.md); none of it has been carried out for Release A.

</details>

<details>
<summary><b>Settings</b></summary>

## Configuration

Settings come from configuration only: user secrets in development, environment variables or a protected file outside the repository in production. ASP.NET Core maps `__` to `:`, so `Qr__SigningKey` is the setting `Qr:SigningKey`. Never commit a filled-in configuration. Templates with no secrets: [`deploy/safepermit.env.template`](deploy/safepermit.env.template) and [`deploy/appsettings.Production.template.json`](deploy/appsettings.Production.template.json). The full reference is [docs/deployment/ENVIRONMENT.md](docs/deployment/ENVIRONMENT.md).

| Setting | Purpose | When absent |
| --- | --- | --- |
| `ConnectionStrings:SafePermit` | SQL Server connection. Required. | The site serves pages but `/api` answers 503. |
| `Qr:SigningKey` | Random value of 32+ characters that signs permit QR codes (`openssl rand -base64 48`). Changing it invalidates every printed code. | QR codes and their verification are switched off. |
| `PublicBaseUrl` | The real `https://` origin; QR and payment return links are built from it. | Required outside Development. |
| `Demo:Enabled`, `Demo:ReleaseReference` | The [demonstration disclosure](#demonstration-disclosure). | Off. |
| `Security:TrustedProxies` / `TrustedNetworks`, `AllowedHosts` | Reverse-proxy and host restrictions. | Warned about outside Development. |
| `Email:*`, `DataProtection:KeysPath` | SMTP for password-recovery and notification email. | No email is sent. |
| `Payments:Stripe:*`, `Payments:AllowLiveKeys` | Online payment. Test keys only; a live key is refused unless `AllowLiveKeys` is set on purpose. | Payment stays off. |
| `JoPacc:BaseUrl`, `JoPacc:InitiationPath`, `JoPacc:Environment` | CliQ payment requests through the JoPACC **sandbox** for JOD invoices. Environment must be `Sandbox`; any other value stops start-up. Sending a request never marks an invoice paid: the owner records the transfer, as for a bank transfer. Settlement confirmation is not built because the status meanings and callback are not documented. | CliQ off. |
| `Payments:Stripe:PublishableKey` | Optional. With it the card form opens inside the Subscription page (the provider's own iframe; card numbers never reach SafePermit). Without it the customer is sent to the provider's hosted page. Set only together with `SecretKey` and `WebhookSecret`; a live key still needs `AllowLiveKeys`. | Embedded form off. |
| `Zoom:*` | Task video meetings. | Meetings stay off. |
| `Ai:Enabled`, `Ai:Provider`, `Ai:EvaluationReference` | AI suggestions. | Off. Leave it off (see below). |
| `Assistant:*` | The [local usage assistant](#usage-assistant-local-ollama--المساعد-الذكي). | Off. |
| `Auth:Mode` | `local` is a legacy browser-test harness mode, rejected outside Development. | Server mode. |

Example with no secrets (values are placeholders):

```powershell
$env:ASPNETCORE_ENVIRONMENT = "Development"
$env:Qr__SigningKey = "<random value of 32 or more characters>"
```

</details>

<details>
<summary><b>The demonstration notice</b></summary>

## Demonstration disclosure

Release A pages must say what they are. The **bilingual demonstration disclosure** is a single English/Arabic notice placed at the top of every HTML page the server delivers (all workspaces, the Platform Owner workspace, public and sign-in pages, error pages and QR verification). On the QR verification page one extra sentence says the result comes from a demonstration environment.

To switch it on, set both settings in the server's configuration and restart the host:

```powershell
$env:Demo__Enabled = "true"
$env:Demo__ReleaseReference = "<identifier of the approved demonstration configuration>"
dotnet run --project src/SafePermit.Web
```

- It is **off by default**. When off, the notice code is not registered and pages are delivered unchanged.
- The setting is read **once at start-up from server configuration only**. No cookie, query string, header or browser storage can turn it on or off, and it is independent of `safepermit_mode`.
- `Demo:Enabled` must be `true` or `false`. Enabled without a `Demo:ReleaseReference`, or any other value, stops the host at start-up with exit code 1 in every environment, and `--check-config` reports it.
- In Production the host starts but logs a warning. The reference appears in the log only, not on the page.
- Pages that carry the notice are sent with `Cache-Control: no-store`.
- The approved wording is the demo owner's own text. **No independent fluent-speaker review of the Arabic is on record.** See [report 32](docs/ptw-audit/d3/32-release-a-a2-disclosure-verification.md) and [report 33](docs/ptw-audit/d3/33-release-a-arabic-review-table.md).

</details>

<details>
<summary><b>Saif, the local assistant · سيف</b></summary>

## Usage assistant (local Ollama) · المساعد الذكي

A chat panel on the workspace pages, for every role, in English and Arabic. It explains how to use the system and answers from the records the signed-in account may already read. It runs on a **local** [Ollama](https://ollama.com) model and is **separate from the safety AI** (`Ai:*`), which stays off. It is off by default; the Visual Studio `MVC Demo` profile switches it on.

### Set it up

1. Install Ollama and keep it running (it listens on `http://127.0.0.1:11434`).
2. Download the two models (the download is large):

```powershell
ollama pull qwen2.5:7b
```

```powershell
ollama pull embeddinggemma:300m
```

The second one only improves the search of the help guide; without it the assistant matches keywords.

3. Start the application with the assistant on. For a demo database made by `tools/demo-setup.cjs`, set the switch in the same window first:

```powershell
$env:Assistant__Enabled = "true"
node tools/demo-setup.cjs start --server localhost --database SafePermit_Demo_ReleaseA
```

On the owner's machine the `MVC Demo` profile switches it on by itself (it names the owner's own database, see [DATABASE-SETUP](docs/mvc/DATABASE-SETUP.md)):

```powershell
dotnet run --project src/SafePermit.Web -c Release --launch-profile "MVC Demo"
```

On any other host set `Assistant__Enabled=true`.

### What it does

The assistant is called **Saif** · «سيف». It answers to its name ("Saif, …" · «يا سيف …»), and once after each sign-in it greets the person by name and says how many permits wait for them.

A floating button opens it on every workspace page. The company roles also have a full page, **Smart assistant** · «المساعد الذكي» in the sidebar (`/worker/assistant/`, `/supervisor/assistant/`, `/safety/assistant/`, `/admin/assistant/`), which explains what it can do for that role and shows the same conversation at a larger size. While the assistant is off, the sidebar keeps the older "Review help" link.

| Feature | Who | Try |
| --- | --- | --- |
| How to use a page, with a link to it | Every role | "How do I create a permit?" |
| Written Arabic answers to common questions (creating, correcting, stopping, resuming and closing a permit, risk scores and more), the same words every time and without the model | Every role, by its own steps | «كيف بعمل تصريح جديد؟»، «شو أعمل إذا الضوابط مش كافية؟» |
| Open a page by name at once, from a fixed list for the role; an inexact name is asked back ("Did you mean …?") | Every role | "Open notifications" · «افتحلي الإشعارات» |
| Change the language or the theme at once, in this browser only | Every role | "Switch to Arabic", "Dark mode" · «حوّل اللغة»، «غيّر الثيم» |
| Questions about your own records | Every role, within its own scope | "What is waiting for me?", "Which permits are stopped?" |
| Prepare an action; **nothing happens until you confirm** | By role | "Create a new task" |
| Download the existing CSV reports | Administrator, Platform Owner | "Download the weekly report" |
| Check a permit and draft a return reason; the decision stays with the reviewer | Reviewers; a worker on their own permit | "افحص التصريح PTW-1201" |
| Latest news: what was recorded in the last 24 hours (or the last seven days when that day was quiet), newest first | Roles that read company permits | "What's new?" · «اعطيني آخر الأخبار» |
| Summary of the last seven days | Roles that read company permits | "This week's summary" · «ملخص هذا الأسبوع» |
| Early warnings, with a count on the button | Supervisor, Safety Officer, Administrator | "Any warnings?" · «في تنبيهات؟» |
| Risk analysis of current permits (under review, approved or active; **not stopped ones**) | Supervisor, Safety Officer, Administrator | "Analyze the risks" · «حلل المخاطر» |

The permit check, latest news, summary, warnings, risk analysis and "waiting for me" are computed by the server from records and do not use the model. The written Arabic answers do not either: they and the words that call them are in `content/assistant-guide.json` (`answers`), and no independent review of their Arabic is on record. Other how-to questions need Ollama; when it is not running the assistant says it is unavailable.

**Talking.** One press on the microphone starts a conversation: Saif listens, answers aloud and listens again until the microphone is pressed, the person says "goodbye" · «شكرًا سيف», or three silences pass. It also ends when the panel is closed, the person leaves the page or its tab is hidden. A page that Saif himself opens by name carries the conversation on, in a small panel beside the page; a filled form does not. The microphone is closed while he speaks. For a new site or area he asks for each missing value in turn. It is saved by voice only when its details have just been read out and the person says exactly "confirm" · «أكّد». Tasks, users and permit types are only filled in, for the person to review and save. Decisions about a permit have no voice confirmation. The tests use stand-in speech engines; recognition of real microphones and dialects has not been measured.

### What it never does

It does not approve, return, reject, activate, close or resume a permit, and it does not say that work is safe or may start. Questions asking for that get a fixed refusal without a model call, and a model answer that reads as a clearance is discarded. **Both checks match wording patterns and cannot cover every phrasing.** The assistant can be wrong: the permit's page is the reference.

### Privacy

- Questions and records go only to the Ollama on this machine; a remote `Assistant:OllamaUrl` is refused.
- **Voice input is different:** it uses the browser's speech recognition, which **sends the sound to the browser's provider** (Google for Chrome, Microsoft for Edge). It is off by default, but the `MVC Demo` profile and the launcher switch above turn it on. Set `Assistant__VoiceInput=false` to keep it off.
- Listening starts only when the person presses the microphone. It resumes by itself only on a page that Saif opened during that conversation, and the panel shows it.
- "Answer when I say Saif" is the one exception. It is off until the person turns it on, for their account in that browser, and it is not offered on phones. While it is on, the microphone stays open on visible workspace pages, so the browser's provider (Google or Microsoft) hears whatever is said near it, before the name too. A small bar under the helmet shows this: write, microphone (press to close it), talk now, and Saif's voice on or off. Words without the name are dropped in the page: they are not shown, kept or sent to SafePermit. It closes while Saif talks or thinks and when the tab is hidden.
- Speaking uses voices installed on the device, a man's voice where one is recognized; without a voice for the language, answers stay in writing.

### Settings (`Assistant:*`)

| Setting | Default |
| --- | --- |
| `Enabled`, `VoiceInput` | `false` |
| `OllamaUrl` | `http://127.0.0.1:11434` (loopback only) |
| `Model`, `EmbeddingModel` | `qwen2.5:7b`, `embeddinggemma:300m` |
| `KeepAlive`, `TimeoutSeconds`, `ContextTokens`, `RequestsPerMinute` | `30m`, `120`, `8192`, `10` |

The thresholds behind the warnings and the risk analysis, and the Arabic wording, have **not been reviewed** by a safety specialist or an independent language reviewer. Designs are in [docs/superpowers/specs](docs/superpowers/specs).

</details>

<details>
<summary><b>What is switched off or missing</b></summary>

## What is not available

Out of Release A, off, or only ever exercised against fakes:

| Area | State |
| --- | --- |
| **AI suggestions** | **Off.** `Ai:Enabled` defaults to false and operational use is refused without signed activation evidence. AI never approves or activates. Leave it off. |
| **Stripe payments** | Code exists but has only been exercised against a fake gateway. No live keys; `Payments:AllowLiveKeys` stays off. |
| **Zoom meetings, SMTP email** | Exercised against fakes only. Leave unconfigured or point at a local sink. |
| **Attachments / file uploads** | Not implemented. |
| **D2 work-type controls; D3 issuer identity, issue, verified pre-start, briefing, separate start authorization, extension, handover (S6)** | Not implemented. Activation performs issue and start in one act. |
| **PTW policy records and readiness (S4/S5)** | Inert and not part of the Release A database. |
| **Durable SIMOPS advisory notices (`AddSimopsAdvisoryNotices`)** | Code-complete and tested on disposable databases only; not part of the Release A database and not applied anywhere without separate approval. Without it the application works and the page reports the capability as not installed. See `docs/ptw-audit/d3/68-simops-advisory-m2.md` and `69-simops-durable-m2-deployment-review.md`. |
| **Hosted demo reachable over a network** | No-go: no approved isolated host, TLS, key custody or restore rehearsal exists. |
| **Backup and restore** | Tooling exists (`tools/SafePermit.Recovery`, [BACKUP-RESTORE.md](docs/deployment/BACKUP-RESTORE.md)) but recovery acceptance has not been completed or signed off. |
| **IoT / sensor feeds, live GIS** | None. |
| **Real-person accessibility testing** | No real screen reader or physical-device testing has been executed. |

</details>

<details>
<summary><b>Tests and acceptance runs</b></summary>

## Testing and acceptance

### Test layers

| Layer | Command | What it covers | Database |
| --- | --- | --- | --- |
| Front-end and legacy browser tests | `node --test tests/*.test.cjs` | Static-site behaviour, documentation checks, and the legacy browser-local harness. These start a plain static server, not the ASP.NET host. | None |
| Server and browser tests | `node --test tests/server/*.test.cjs` | The real host, the real installer commands and a real browser. | Throwaway `SafePermit_T_xxxxxxxx`, dropped at the end |
| Backend tests | `dotnet test tests/SafePermit.Web.Tests -c Release` | API, authorization, lifecycle, QR, reports, fake providers. | Throwaway `SafePermit_Test_xxxxxxxx` |
| Recovery tests | `dotnet test tests/SafePermit.Recovery.Tests -c Release` | The recovery tool, with mocks. | None |
| End-to-end scripts | `node tools/e2e-tasks.cjs`, `e2e-permits.cjs`, `e2e-server-mode.cjs` | Journeys through a real host and browser. | Throwaway `SafePermit_E2E_xxxxxxxx` |

The demo setup tool has its own tests: `tests/demo-setup.test.cjs` (no database) and `tests/server/demo-seed.test.cjs` (a throwaway database).

The harnesses own their disposable databases and are the only supported way for a test to write data. **No test or tool in this repository is permitted to touch `SafePermit_Dev`**, and tests must not be pointed at any database that holds data you want to keep. All accounts and data in tests are synthetic.

Run one file while developing (build Release first; a running Debug host locks the Debug output):

```powershell
node --test tests/a2-static-fallbacks.test.cjs
$env:Configuration = "Release"; node --test tests/server/a2-demo-disclosure.test.cjs
```

A browser test that is skipped or unable to launch does **not** count as a verified run.

### Select verification by risk

The owner-approved [risk-based testing policy](docs/deployment/TESTING-POLICY.md) governs future changes: documentation checks for prose-only edits; focused regressions for bounded slices; affected groups and journeys at integration checkpoints; one complete seven-group round at a stable high-risk milestone; two complete rounds at the final release freeze. Do not run two whole-project rounds after every intermediate code commit, or the complete frontend group after every documentation edit. Record the selected level, affected coverage and outstanding acceptance honestly. Tests, assertions, safety coverage and failed evidence remain intact. Do not interrupt an already-running acceptance to change policy.

### The acceptance runner

`tools/test-acceptance.cjs` runs the whole suite in a fixed order, one group at a time, with **no retries and no skips**. A round is seven groups: front end, server/browser, backend, recovery, and the three end-to-end scripts. The backend and recovery groups run with `--no-build --no-restore`, so **build Release first**.

```powershell
dotnet build SafePermit.slnx -c Release
node tools/test-acceptance.cjs --out docs/qa/<name>/acceptance-01 --concurrency 1,1
```

- `--out` must be a **new** folder inside `docs/qa`; the runner refuses to reuse one. `docs/qa/*` is git-ignored, so evidence is never committed (only `docs/qa/phase4/source-inventory.json` is tracked and must stay).
- `--concurrency` gives the browser-file concurrency (1 or 2) of each round, comma-separated: `1,1` is two rounds at concurrency 1. The default is `1,2`. A single value runs one round.
- Full acceptance is expensive and duration depends on the current suite and machine; recent runs can take several hours. Use the risk-based policy to select when it is required. Keep the computer awake: a machine that sleeps mid-run produces an interrupted run.
- Only one runner may run at a time. It holds the lock `safepermit-qa-acceptance.lock.json` in your temporary folder (`%TEMP%`) and refuses to start while that file exists.

**What it writes into the `--out` folder**

| File | Content |
| --- | --- |
| `results.json` | One entry per **finished** group: id, command, start time, duration, `exitCode`, `signal` and, for the Node test groups, `counts` (tests, pass, fail, cancelled, skipped, todo). Rewritten after every group. It has no "finished" marker. |
| `<group>.log` | Full output of a group. The file is created when the group **starts**. |
| `<group>-loads.jsonl` | Slowest page load recorded by each browser test file (diagnostic). |

The runner's own output is `Starting <group>` and `<group>: exit <code>, <seconds>s`; redirect it to a file if you want to keep it.

**A complete round**: the runner exits 0, and `results.json` holds all seven groups of the round (14 entries for two rounds) with `exitCode` 0 and `signal` null. For the Node groups `counts` shows `fail`, `cancelled` and `skipped` all 0 and `tests` above 0. The .NET and end-to-end groups leave `counts` empty, so read their logs: `Passed! - Failed: 0 ... Skipped: 0`, and `N/N checks passed`. Never assume counts from an earlier report; read them from this run.

**A failed run**: the last entry in `results.json` has a non-zero `exitCode`. The runner stops at the first failing group, so later groups did not run. Investigate the real cause; do not weaken a test, assertion or timeout.

**An interrupted run**: fewer entries than expected and **no** entry for the group that was running, but a `<group>.log` exists for it and ends mid-output with no summary line; the runner is killed, or exits non-zero without recording a failure. Treat it as **incomplete, not as passed or failed**: keep its folder as evidence, do not count its finished groups as a round, and repeat the run in a new folder. One earlier run recorded a test as timed out after a duration of about five hours, which points to a paused machine rather than a product failure (the cause was not proven); it was treated as incomplete and repeated. After an interrupted run the lock file may remain. Check that its owner process is really gone, then **move it aside rather than deleting it** before starting again.

Latest recorded results, commit `624126d` (two complete rounds at `1,1`, runner exit 0): front end 570, server/browser 340, backend 794, recovery 126, end-to-end 13 / 40 / 42, with no failures, cancellations or skips (design 70 section 14, including the preceding failed run).

Recorded results at the A2-Q1 commit (`0e3636b`, two complete rounds at `1,1`, runner exit 0): front end 539, server/browser 224, backend 703, recovery 126, end-to-end 13 / 40 / 42, with no failures, cancellations or skips. These numbers change as tests are added; the current run's `results.json` is the evidence.

Where to read about earlier runs, including failed and interrupted ones: [report 32](docs/ptw-audit/d3/32-release-a-a2-disclosure-verification.md) and [report 34](docs/ptw-audit/d3/34-a2-q1-public-qr-status-loading-defect.md).

</details>

<details>
<summary><b>Where things live in the repository</b></summary>

## Repository map

```text
SafePermit.slnx                     Solution (web host, data, tests, recovery tool)
src/SafePermit.Web/                 ASP.NET Core host: API controllers, security, installer commands
  wwwroot/                          The site: public pages, role workspaces, shared JS/CSS, locales, assets
    shared/js/data-adapter.js       Front-end data boundary (server mode talks to /api; local mode is the legacy harness)
    shared/locales/{en,ar}.json     English and Arabic strings
src/SafePermit.Data/                EF Core model, migrations, reference-data seeding
tests/                              Front-end tests (*.test.cjs), tests/server (real host), xUnit projects
tools/                              test-acceptance.cjs, demo-setup.cjs (+ demo-lib/), e2e-*.cjs, installer and database helpers, recovery tool
deploy/                             Templates with no secrets: environment, appsettings, nginx, SQL logins, recovery
docs/                               Operations, deployment, API and audit documentation
postman/                            Mock/simulation collections
```

</details>

<details>
<summary><b>Which document to read</b></summary>

## Documentation map

| Document | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Engineering guidance, safety invariants, safeguards for tools and agents |
| [BACKEND-READY.md](BACKEND-READY.md) | Server architecture hand-over and what remains before production |
| [PRODUCT.md](PRODUCT.md) | Product purpose, decisions and constraints |
| [DESIGN.md](DESIGN.md) | Visual-system rules |
| [docs/ptw-audit/d3/29-release-a-readiness-audit.md](docs/ptw-audit/d3/29-release-a-readiness-audit.md) | Release A scope, evidence, no-go list and tickets |
| [docs/AUTH-API.md](docs/AUTH-API.md), [SERVER-DATA-API.md](docs/SERVER-DATA-API.md), [COMMERCIAL-SERVER-API.md](docs/COMMERCIAL-SERVER-API.md) | Implemented server APIs |
| [docs/deployment/DEMO-SETUP.md](docs/deployment/DEMO-SETUP.md) | Release A demo database: setup, verification, partial failure, accounts and scenarios |
| [docs/deployment/](docs/deployment/DEPLOYMENT-GUIDE.md) | Deployment, environment, email, backup/restore, integrations |
| [docs/database/README.md](docs/database/README.md) | Database model, ERD and DDL for review |
| [docs/ai/AI-FOUNDATION.md](docs/ai/AI-FOUNDATION.md) | Why AI is off and what activation would need |

</details>

<details>
<summary><b>History: SafePermit v13.9</b></summary>

## Historical baseline: SafePermit v13.9 static prototype

Until the server phases began on 2026-11-06 this project was **SafePermit v13.9**, a static, browser-only frontend prototype (HTML/CSS/vanilla JavaScript, data in `localStorage`, no server). That stage was verified with 405 automated tests and is recorded here as history only; **it is not the current application**. The browser-local mode survives solely as a legacy test harness used by `tests/*.test.cjs`.

| Milestone | Focus | Commit |
| --- | --- | --- |
| Phase 1 | Accessibility, contrast, dialogs and validation feedback | `a343244` |
| Phase 2 | Role navigation, contextual QR and safe navigation context | `c169ead` |
| Phase 3 | Draft recovery, operational readiness and controlled-resume clarity | `8b819f7` |
| Phase 4 | Unified visual system and responsive polish | `10a8de5` |
| Phase 5 | ID integrity, dialog/mobile accessibility and reliable feedback | `a80b7bf` |
| Phase 6 | Validation at submission/approval/activation and Risk/Checklist save reliability (405 tests) | `67ef1b5` |
| Final delivery | Consolidated documentation, cleanup and package verification | `ba35d451` |

Detailed historical reports, screenshots and QA logs were retained outside the deployable source package in `SafePermit-v13.9-Historical-QA.zip`; that archive is not needed to run this repository. Older Arabic-language reports under `docs/` (for example the 2026-11-01 frontend restoration report) describe earlier stages and are historical.

---

<div align="center">

**Arabic summary — ملخص بالعربية** (the demo owner's approved demonstration wording): هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه.

</div>

</details>
