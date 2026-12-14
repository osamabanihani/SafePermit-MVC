# SafePermit — Risk-based verification policy

Owner decision: 2026-12-05. The owner authorized reducing repeated test time without removing coverage or weakening assertions. This policy replaces the blanket requirement to run two full rounds after every code change once linked from AGENTS.md and README.md.

## Application boundary

Do not interrupt an active acceptance run or change its frozen source to adopt this policy. Complete or record that run according to its original contract. Apply the prepared documentation update afterward. The new policy governs subsequent work; it does not retroactively turn failed or incomplete runs into acceptance.

## Verification levels

| Level | Trigger | Required verification |
| --- | --- | --- |
| D — documentation only | Prose, links and guidance with no executable/configuration/contract change | Diff and secret review, affected links/commands, relevant documentation checks only. Do not run the full frontend/browser group simply because a Markdown file changed. |
| T — bounded slice | Localized presentation or logic change with a clear dependency boundary and no high-risk trigger below | Build where compiled code changes; targeted regression and affected callers; real-browser checks for changed interactions, languages, focus and layouts as applicable. Add defect-sensitive regression coverage where appropriate. No automatic whole-project run. |
| I — integration checkpoint | Several related slices combined, shared frontend utility or contract change, broad role journey, or uncertain dependency boundary | Relevant complete test groups and affected end-to-end journeys. Broaden the selected groups when evidence or dependencies justify it. A whole-suite two-round run is not the default. |
| F — full checkpoint | Cross-cutting authorization/identity/tenant boundaries, shared lifecycle or safety-gate behavior, transaction/audit integrity, schema/migration/installation/rollback protection, payment settlement/webhook integrity, shared test-host/runner changes that affect confidence in all suites | Targeted red/green or equivalent sensitivity evidence first, affected integration checks during development, then one complete seven-group round at the stable milestone. Intermediate commits in the same coherent correction do not each require another complete run. |
| R — release freeze | Final academic handover candidate, deployment candidate, or an explicit owner request for final acceptance | Build Release, freeze the exact source, then two consecutive complete seven-group rounds using the existing acceptance runner, normally concurrency 1,1. Record exact commit and source drift. |

Risk follows behavior, not the filename or line count. A CSS label change can be a safety-communication change; a documentation command that operators execute can require command verification. If risk/impact cannot be bounded, use I or F and explain why.

## Definition of a completed slice

Before execution, record the selected level, actual behavior changed, affected modules/callers, chosen tests and why that scope is sufficient. Use a concise entry in the slice report or gap register, not a new framework or report for every small edit.

A slice can be committed after its required focused/integration checks pass. State exactly what passed and which broader acceptance is pending. Passing T or I is not full product acceptance or release approval. Do not infer production readiness, HSE approval or external-provider acceptance from test selection.

Reuse earlier evidence only for unchanged behavior with a verified revision/diff relationship. Do not say old full acceptance covers new source.

## Changes after verification

- After a fix, rerun the tests that detect the defect and affected regressions. Do not rerun unrelated groups without a documented reason.
- If source changes during a full candidate run, preserve evidence and do not claim the modified candidate completed that run.
- A product-code, executable-configuration or test change after a release freeze requires the changed checks and a new final two-round run on the final candidate before release sign-off. Prefer combining reviewed fixes before freezing again.
- Documentation-only changes after acceptance need D checks, with the tested code revision and later documentation commit stated separately. They do not require either a full group or two new rounds.
- After an unexplained test failure, investigate. A focused rerun may gather evidence, but does not erase the failure. Do not keep launching hours-long runs without diagnosis. Any material unresolved failure must remain visible and cannot be hidden by selecting fewer tests.

## Existing acceptance runner

The runner and all existing tests remain unchanged. For an approved F milestone, one full round uses `--concurrency 1`. For R, use `--concurrency 1,1`. Both are existing runner options; do not modify timeouts, assertions or test inventory to shorten a run.

Build Release before its no-build backend groups. Keep existing rules for all seven groups, exit codes, signals and direct .NET/E2E summary inspection. A partial run remains incomplete; never combine groups from separate runs to construct a successful round. Keep exact source revision, logs and final runner exit status. Existing historical acceptance evidence remains unchanged.

## Safeguards that do not change

- No removal or disabling of tests, weakened assertions, hidden failures/skips/cancellations, blind retries or inflated timeouts.
- No parallel acceptance runs. Do not raise browser/SQL concurrency merely to reduce duration. Use established harness resource limits.
- Use only existing guarded disposable harness databases and synthetic records. No SafePermit_Dev access or installation on existing databases.
- No operational AI, live payment/email/Zoom calls, new permission grants, database cleanup, migrations outside authorized harnesses, push or deployment implied by this policy.
- Do not stop the user's running application. Use Release where the Debug host is running.
- Do not replace physical-device, independent language, accessibility, HSE or operational acceptance with automated-suite success. Record untested coverage honestly.

## Examples for current work

- Correcting a report's prose: D, affected links and relevant documentation tests, not 15 minutes of unrelated frontend tests.
- Fixing a localized UI label: T, relevant translation/component/browser coverage, not two whole-project rounds by default.
- Completing related advisory display slices: T per slice, I at the combined integration checkpoint.
- Correcting retention seals or installation tools: targeted disposable tests during development, F once the coherent milestone is stable; R before the final delivery freeze.
- Final academic package: R on the final source, then D for evidence-summary wording corrections only.

## Success criterion

Reduce repeated verification of unchanged modules and reserve the most expensive repeated runs for stable milestones/releases. No promise of a fixed time saving: measure actual group durations. The acceptance standard is preserved; its scheduling becomes risk-based.
