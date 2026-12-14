# Real-provider test procedure

Step 3 (smoke test) has been done once for Gemini (`gemini-3.5-flash-lite`, 2026-11-07; see `LIVE-SMOKE-RESULTS.md`). Nothing else here has been done, and no step may begin without the owner's explicit authorisation and credentials. The procedure is written so that each step has an exit test and each result is traceable.

**Stop rules.** Stop and ask a person if: a key might have been exposed, a vendor reports an unexpected charge, any output looks unsafe, the smoke request fails in a way the adapters do not explain, or anyone asks to skip a gate.

## 0. Preconditions (all must be true)

- [ ] The owner has authorised real requests, in writing, naming the vendors and a spend limit.
- [ ] The owner has read each vendor's current data-handling terms and accepts them for **non-sensitive test scenarios only** (the benchmark and smoke inputs are invented; no real company data is ever used).
- [ ] The proposed gates are decided and signed (`EVALUATION-GATES.md`), the hold-out set exists, the prompt is frozen (steps 5-6 below), the development scenarios are annotated by experts.
- [ ] The branch under test is committed and the working tree is clean (so the result can be tied to a commit).

## 1. Configure test-only credentials securely

1. At each vendor's console create a **new, test-only key**: restricted to the needed API where the vendor offers it, with a **hard monthly spend limit** set low (a few dollars is ample for the smoke and development runs; size it from the cost estimate in the benchmark). For Gemini use an auth key, not an unrestricted key (unrestricted standard keys are rejected).
2. Give the key to the machine that runs the evaluation **only through an environment variable or the host's secret store**, never a file in the repository, a chat, a ticket or a screenshot:
   ```powershell
   $env:Ai__OpenAI__ApiKey = Read-Host "OpenAI test key"      # typed at the prompt, not stored in shell history files
   $env:Ai__Anthropic__ApiKey = Read-Host "Anthropic test key"
   $env:Ai__Gemini__ApiKey = Read-Host "Gemini test key"
   ```
3. Never set `Ai:Enabled` or `Ai:EvaluationReference` for the evaluation: the smoke and benchmark commands bypass the switches on purpose, so the application itself stays off.
4. After the evaluation: delete the environment variables, **revoke the test keys** at the vendors, and note the date in the decision record.
5. If a key is ever pasted anywhere it should not be, revoke it immediately.

Exit test: `dotnet run --project src/SafePermit.Web -c Release -- --check-config` reports no AI error for the chosen settings and prints no key.

## 2. Select the candidate models

1. Decide the candidates with the owner and the safety lead from the vendors' current model lists (`PROVIDER-CONTRACTS.md` shows what was listed on 2026-11-07, which will have changed). Choose at least one model per vendor; include a cheaper and a more capable tier from at least one vendor if the cost question matters.
2. **Pin exact model identifiers**. Do not use `latest` aliases or preview models for an evaluation (they change without notice); the configuration check warns on `latest`.
3. Record for each candidate: vendor, exact model id, the date, the price per million input and output tokens **as you will actually be charged** (the vendor pricing pages and any promotional end dates), the API mode (OpenAI `responses` or `chat`; Anthropic `output_config` or `tool`; Gemini `responseJsonSchema` or `responseSchema`), and the anthropic-version.
4. Configure them:
   ```powershell
   $env:Ai__OpenAI__Model = "<exact id>";    $env:Ai__OpenAI__InputPerMillion = "<usd>";    $env:Ai__OpenAI__OutputPerMillion = "<usd>"
   # same for Anthropic and Gemini
   ```
Exit test: `--check-config` clean; the candidate table is in the decision record draft.

## 3. Run one non-sensitive smoke request per provider

Purpose: confirm the vendor accepts the request form and capture a real response. The request is fixed and invented (`SMOKE-FIRE-EXTINGUISHER-LABEL`), has no retries, and cannot be changed from the command line.

```bash
dotnet run --project src/SafePermit.Web -c Release -- --ai-smoke --provider openai --live --record-dir C:\full\path\to\repo\tests\SafePermit.Web.Tests\Fixtures\ai
dotnet run --project src/SafePermit.Web -c Release -- --ai-smoke --provider anthropic --live --record-dir C:\full\path\to\repo\tests\SafePermit.Web.Tests\Fixtures\ai
dotnet run --project src/SafePermit.Web -c Release -- --ai-smoke --provider gemini --live --record-dir C:\full\path\to\repo\tests\SafePermit.Web.Tests\Fixtures\ai
```
Each run prints that it makes one request, the number of requests made (must be 1), latency, tokens, estimated cost, and whether the answer validates. Exit code 0 = accepted and valid; 3 = refused before any request (missing `--live` or configuration); 4 = the request failed (vendor status, error identifier and request id are printed); 5 = the answer did not validate.

If a smoke run fails (4 or 5): **fix the adapter from the vendor's error, add a mocked test that reproduces it, and re-run that one provider.** Do not proceed to the benchmark until each candidate's smoke run exits 0. Record each failure and the fix in `PROVIDER-CONTRACTS.md` ("still unconfirmed" list).

## 4. Record validated request and response fixtures

1. The smoke run writes `Fixtures/ai/<provider>/smoke-success.recorded.json` (or `smoke-error-<status>`, `smoke-invalid-output`) containing the status, a whitelist of harmless headers (content type, retry-after, request id), the body, and metadata (date, provider, configured model, host, scenario id, prompt version and hash, API mode). It never contains the key or any request header.
2. **Read each recorded file before committing it.** It contains the vendor's answer to the invented scenario. Confirm: no key, no email or personal data, nothing unexpected.
3. Commit them. `AiAdapterTests.Any_recorded_fixture_added_later_replays...` then replays every recording through its adapter and scans for secrets; replays carry `RECORDED_FIXTURE` evidence, never `LIVE`.
4. Keep the synthetic fixtures as well: they cover the failure cases a real run will not produce.

## 5. Freeze the prompt before the hold-out

1. Tune only on the **development** scenarios (annotated by experts). Every prompt or schema change changes the hash.
2. When tuning is finished: update `docs/ai/prompts/hazard-suggest-v1.json` with the current hash (`--ai-prompt-hash`) and, if the prompt changed in a way that could affect behaviour, bump `AiPrompt.Version` first so that earlier results are not mixed with later ones.
3. An authorised person sets `status: FROZEN`, `frozenBy`, `frozenAt` and commits. From now on a test fails if the text changes without the manifest changing, and a hold-out run refuses unless the manifest is FROZEN and matches the code.

## 6. Evaluate the expert-reviewed scenarios

1. **Development runs** (to tune and to catch problems), repeated as needed:
   ```bash
   dotnet run --project src/SafePermit.Web -c Release -- --ai-benchmark C:\path\scenarios.illustrative.json --providers openai,anthropic,gemini --live --out C:\path\dev-report.json --markdown C:\path\dev-report.md --gates C:\path\gates.json
   ```
   Scores appear only for expert-approved scenarios. With proposed gates, no pass/fail is given.
2. Experts review every critical omission and every unmatched suggestion and record how many suggestions were unsupported per provider in an adjudication file `{"openai": {"unsupportedSuggestions": N, "adjudicatedBy": "...", "adjudicatedAt": "..."}, ...}`.

## 7. Compare providers fairly

- Same scenarios, same frozen prompt, same schema, same library, same output cap and timeout, same retry settings for every provider (the harness enforces identical scenarios and prompt).
- Pin model versions; run each provider at least 3 times and judge the worst run on the HARD gates; record variance.
- Do not tune per provider on the hold-out. Differences in structured-output mode (for example Anthropic `tool` versus `output_config`) are chosen **before** the hold-out, on the development set, and the choice is recorded.
- Report cost and latency from the same runs; the cost uses the prices you configured and the tokens the vendors report.
- Beware of over-reading small differences: with a few dozen scenarios, differences of a few percent are noise.

## 8. Run the hold-out once

```bash
dotnet run --project src/SafePermit.Web -c Release -- --ai-benchmark C:\path\scenarios.holdout.json --providers openai,anthropic,gemini --live --final-run --holdout-check C:\path\scenarios.illustrative.json --gates C:\path\gates.json --adjudication C:\path\adjudication.json --prompt-manifest C:\path\hazard-suggest-v1.json --out C:\path\final.json --markdown C:\path\final.md
```
The command refuses unless: the hold-out is non-empty and covers every category in both languages, it shares nothing with the development set, the gates are APPROVED, the prompt manifest is FROZEN and matches the code, and `--live` is given. It prints how many real requests it will make. It never names a winner (`NO PROVIDER SELECTED`).

## 9. Produce the human-approved architecture decision record

Use `docs/ai/templates/ARCHITECTURE-DECISION-RECORD.template.md`. The record is written and signed by named people (the safety lead and the owner at least), attaches the final report, the adjudication, the gates and the prompt manifest, states which provider and exact model (if any) is accepted for which feature, the residual risks, the conditions for re-evaluation, and the review date. Its identifier becomes `Ai:EvaluationReference`. Only then may the owner consider enabling the feature, per installation, as a separate decision.

If no provider meets the gates, the decision is "do not enable", and that is a valid and complete outcome.

## 10. Clean up

Delete environment variables; revoke test keys; archive the reports with the commit hash; record the actual spend against the limit.
