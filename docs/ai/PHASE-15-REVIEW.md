# Phase 15 — review of phase 14, test-count reconciliation and the browser-test flake

## 1. Phase 14 security guarantees re-checked

Each guarantee below is covered by an automated test that still passes after phase 15 (and, where noted, was shown to fail when the control is removed).

| Guarantee | Evidence |
|---|---|
| AI is off by default; nothing is sent unless `Ai:Enabled`, a provider that can answer and `Ai:EvaluationReference` are all present | `Nothing_is_sent_to_any_provider_unless_…` (5 cases), `By_default_AI_is_off_for_every_role…`, and in phase 15 the same for the real adapters: a disabled/unreferenced service makes **zero** HTTP requests (`Contact_details_and_links_never_reach_the_wire_and_nothing_is_sent_when_AI_is_disabled`) |
| The analysis service cannot touch permits, users or the database | reflection tests on `AiAnalysisService` and (new) on each adapter's constructor; the endpoint takes no permit id; the permits/tasks/risk/roles snapshot is unchanged after a request |
| No output can carry a command | 17 forbidden field names × 2 depths; whole answer rejected; in phase 15 the same hostile answer is replayed through the OpenAI, Anthropic and Gemini envelopes and rejected each time |
| Unsafe wording, markup, links rejected | 11 phrase cases (English and Arabic) in text and rationale |
| Prompt injection | user text only inside `untrustedInput`; a model that obeys an injected instruction is rejected |
| Data minimisation | redaction of e-mail, phone and links; verified on the real adapter's request body |
| Role gating, CSRF, rate limit, audit without content | `AiEndpointTests` (13) |
| Mutation check | removing the clearance-wording check and the forbidden-field check made 26 tests fail (phase 14); the adapter retry/auth classification is covered by explicit cases |

Gaps found while reviewing, now recorded rather than hidden: the benchmark's published reports could previously show scores for a mock; they are now withheld unless evidence is `LIVE` (see EVALUATION-PROCEDURE.md). The "AI" relabelling of fixed rules was extended beyond the single button in phase 14.

## 2. xUnit count reconciliation

Phase 14's report said "158 new xUnit tests". **That was wrong.** The correct figures:

| | Count |
|---|---|
| xUnit before phase 14 (phase 13 final) | 196 |
| Added in phase 14: `AiFoundationTests` 80 + `AiEndpointTests` 13 | 93 |
| xUnit after phase 14 | 289 (= 196 + 93) |
| Why "158" was reported | I cannot reconstruct it exactly. The only count I took was with the filter `FullyQualifiedName~Ai`, which also matches unrelated tests whose names contain "ai" (it matched 131), so the figure came from a careless count; the **289 total and the 196 baseline were measured and are correct**, and the verified number added in phase 14 is 93 |
| Added in phase 15: `AiAdapterTests` 63 + `AiEvaluationToolsTests` 15 (`AiFoundationTests` stays at 80: one theory became one fact plus a four-case theory) | 78 |
| xUnit after phase 15 | 367 (= 289 + 78), 0 failed |

## 3. The intermittent commercial-payments / server-mode timeouts

**What was observed.** In one full run of the server-mode suite right after the full xUnit run (phase 14), 8 tests failed, starting with `Page load timed out: /platform-owner/login/` (a 15-second limit) in `commercial-payments.test.cjs`; the later failures in that file were consequences (the owner session was never created). That file passed alone (10/10), and two later full runs passed 97/97.

**What I did to investigate (phase 15).**
1. Added opt-in tracing (`SP_TRACE_LOADS=<file>`) of each browser's slowest page load.
2. Ran the full suite on an otherwise idle machine three times, all test files at once (16 CPUs, node's default of 15 parallel files) and with a cap of four hosts at a time.

| Run | Result | Duration | Slowest page load |
|---|---|---|---|
| capped (4 hosts) #1 | 97/97, exit 0 | 214 s | 2.07 s (reports) |
| capped (4 hosts) #2 | 97/97, exit 0 | 202 s | 2.07 s (reports) |
| uncapped (15 files at once) | 97/97, exit 0 | 160 s | 4.94 s (reports) |

**Conclusions, with their limits.**
- Page-load time grows with concurrency (about 2 s capped, about 5 s uncapped), and every observed value is far below the 15 s limit. So the failure needed an additional slowdown of roughly three times beyond a fully loaded idle machine.
- **I could not reproduce the phase-14 failure, and I did not find its exact cause.** Candidates I could not separate: the machine was busy right after the xUnit run (test hosts, build servers and virus-scanner activity on freshly built binaries), and concurrent `dotnet build` runs (each test file builds the project at start-up; with a changed source an in-use apphost makes the copy step fail). Neither can be proven from the one failing run, which was not traced.
- It is therefore **not** assumed harmless. Mitigations now in the harness: (a) one build at a time across all test files; (b) at most `SP_SERVER_TEST_SLOTS` (default 4) hosts-with-browsers at once, reclaimed if a process dies; (c) tracing to catch a slow environment early. If a failure recurs, run with `SP_TRACE_LOADS=<file>` and attach that file.
- A real product defect was **not** found: every failing assertion was a timeout, not a wrong answer.

**A mistake of mine during the investigation, disclosed.** My first tracing patch declared a variable in the wrong scope; when tracing was on, closing the browser threw, hosts were not stopped, ports stayed busy and several experiment runs hung or failed with `EADDRINUSE`. Overlapping experiment runs made it worse. The scope bug is fixed; the three runs in the table were made after the fix, one run at a time, and the other attempts are not counted as evidence. The bug only existed when `SP_TRACE_LOADS` was set; normal runs were never affected.
