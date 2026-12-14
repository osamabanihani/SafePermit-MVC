# D2 ELEC evidence prototype (synthetic, non-operational)

Static, fixture-only browser prototype for the D2 first slice ([doc 40](../../docs/ptw-audit/d3/40-d2-first-slice-evidence-contract.md), [matrix 14](../../docs/ptw-audit/d3/14-d2-work-type-hse-review-matrix.md)). It is not connected to any permit, route, database, migration, permission or configuration. Nothing in it authorizes work.

## Run the preview

```bash
node prototypes/d2-elec-evidence/serve.cjs      # http://127.0.0.1:5179/
```

The server is read-only, loopback-only and has no API. Its exact prototype allow-list is `index.html`, `proto.css`, `proto.js` and `proto-data.js`; `/` maps to `index.html`. The separate `/ref/` allow-list serves only `tokens.css` and the bundled cinematic `.woff2` fonts from `wwwroot`, without copying them. Internal tests, screenshots, reports and other application assets are not served. Deep links: `/#role=worker|supervisor|safety|admin&case=c1..c8&lang=en|ar&theme=light|dark`.

## What is here

| File | Purpose |
| --- | --- |
| `index.html`, `proto.css` | Page shell. Reuses the app design tokens (`--color-*`, `--radius-*`, fonts, dark theme) and the `sp-evidence` conventions (read-only notice, facts grid, blockers list). |
| `proto-data.js` | Eight synthetic permits (SYNTH-ELEC-001 to 008), seven candidate requirements, EN and AR copy. Every rule, threshold, freshness window, authority and qualification is absent and displayed as **Unset**. |
| `proto.js` | One `derive()` function feeds all four role views, so they cannot disagree. State is in memory only (no storage, cookies or network). |
| `serve.cjs` | The local server above. |
| `test/run.cjs` | Real Chrome test (repo CDP helper). Writes `test-output/results.json` and `screenshots/*.png`. |

## Reuse decisions

- Reused: design tokens, fonts, dark theme, the evidence-panel layout idea, the "read-only, not permission to start" wording pattern, and the existing split between recorded result and verifier decision.
- Not reused: `permit-safety-evidence.js` and `PermitEvidenceController` read paths. They require a server session and real permits, which would break isolation. The LOTO and isolation records are only referenced conceptually (ISO, ZERO and LOCK requirements).
- Locales: strings live in `proto-data.js`, so `shared/locales/*.json` is untouched. **All Arabic here is unreviewed** and each Arabic view says so. It is not part of the pending A6 Arabic review pack.

## Design choices that avoid implying authorization

- Applicability, recorded result and verifier decision are shown as three separate fields (doc 40). The single status pill is only a summary of them.
- No status says approved, safe, ready or passed. A verifier decision uses a neutral info tone, not green, and always carries "does not authorize work".
- An adverse, stale, revision-changed or not-applicable record states that its effect is **Unset** and has not been decided.
- Verifier authority is a placeholder appointment in the fixtures (S-1 holds it, S-2 does not). A refused attempt changes nothing and is logged as `blocked`.
- The prototype log is labelled `PROTOTYPE` and is not an audit record.

## Test results (2026-11-20)

`node prototypes/d2-elec-evidence/test/run.cjs`: **68 of 68 checks passed** in headless Chrome. See `test-output/results.json`. Coverage:

- All eight scenarios (recorded, missing, adverse, stale, not applicable, revision change, mixed work, verifier without role): the Worker, Supervisor, Safety and Admin views show the same status for every requirement.
- Interactions: Worker records evidence (empty reference refused), reports a change; Supervisor flags mixed work, cannot remove the last ELEC type, needs a rationale for not applicable, creates revision R2; Safety records or is refused (S-2), rejection needs a note; Admin has no inputs and every decision shows Unset.
- English LTR and Arabic RTL (`dir`, `lang`, tab order), no horizontal overflow at 1280 and 390 px, dark theme, no off-origin requests, no storage or cookies, no page errors.

Not done: no screen-reader pass, no review of the Arabic wording, no run in Firefox or Safari.

## Screenshots

### Committee re-verification (2026-11-21)

See [report 48](../../docs/ptw-audit/d3/48-committee-d2-scope-and-prototype-verification.ar.md) for the scope boundary, static-server correction and current evidence. The complete prototype browser run passed **68/68** checks again, and the static-server boundary suite passed **25/25** tests (24 subtests plus their parent), with no failures, cancellations or skips. No application host or SQL database was used.

```bash
node --test prototypes/d2-elec-evidence/test/server-boundaries.test.cjs
node prototypes/d2-elec-evidence/test/run.cjs --out docs/qa/<new-prototype-run>
```

Use `--out` with a new directory to preserve earlier evidence. An existing target is refused before the browser starts. Without `--out`, the historical command still writes to `test-output/` and `screenshots/` and can overwrite those files. The new run is under `docs/qa/committee-stage3-d2-20261121/prototype-acceptance/` (git-ignored), with 20 screenshots. Two additional viewport screenshots were visually inspected: Arabic/dark Worker at 390px and English/light Admin at 1280px. This is a bounded visual check, not a full accessibility or language review.

`screenshots/role-<role>-<scenario>-<en|ar>.png` (all four roles, both languages), `scenario-c1..c8-*` (each scenario, including the refused S-2 attempt in EN and AR), `mobile-worker-c7-ar-390.png`, `theme-dark-worker-c1-en.png`.

## Decisions that need qualified company HSE review

Nothing below is decided by this prototype. Each answer needs site scope, source and edition, reviewer and authority, date and rationale.

1. **Who may record "not applicable", and when is it valid?** Example: gas testing marked not applicable (SYNTH-ELEC-005).
2. **How are undecided applicability answers handled** at each checkpoint? (Seven of eight fixtures have one.)
3. **What does an adverse result do?** Block, trigger escalation, or only require a note.
4. **Which changes make earlier evidence invalid?** Equipment substitution and isolation disturbance are used as examples; the list and any elapsed-time limit are Unset.
5. **Does evidence carry over to a new permit revision**, and does a verifier decision?
6. **Verifier qualification, appointment and independence** for isolation, absence-of-energy and lock records. A product role alone grants no qualification.
7. **Freshness window** for recorded evidence.
8. **Mixed-work composition**: how ELEC requirements combine with HOT, CSE, WAH, EXC and GEN, and who assesses the combination.
9. **Checkpoint mapping**: which requirements apply at submission, review or pre-start, and what an operator sees when evidence is missing or out of date.
10. Also open from matrix 14: the energized-work exception authority, the zero-energy evidence format, the PPE selection method, and re-energization ownership.

## Stop point

This prototype is not wired to the operational workflow and should stay that way until the HSE answers above are approved and implementation is separately authorized. LEGACY is unchanged.
