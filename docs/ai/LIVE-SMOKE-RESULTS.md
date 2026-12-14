# Live smoke-test results

Record of the real requests sent to a provider. Every request used the fixed synthetic scenario `SMOKE-FIRE-EXTINGUISHER-LABEL` ("Check the label on a fire extinguisher"), no retries, and the guarded script `tools/ai-smoke-first-run.ps1`. Operational AI remains **disabled**; nothing here is a safety evaluation.

## Result in one line

On 2026-11-07, SafePermit's Gemini adapter sent one request to **`gemini-3.5-flash-lite`** (free tier, `generateContent`, `responseJsonSchema`), received a real response, and the server's schema, source and safety checks accepted it. `gemini-3.5-flash-lite` is the **first successfully tested model**. It has **not** been selected, ranked or evaluated, and nothing says it is accurate or safe for hazard suggestions.

## Requests

| # | Model | Outcome | Latency | Notes |
|---|---|---|---|---|
| 1 | gemini-3.8-flash | Timeout at the 20 s limit, no response, no fixture | 20 017 ms | Overall limit was the production default; smoke limit now 60 s |
| 2 | gemini-3.8-flash | HTTP 503 UNAVAILABLE ("high demand") | 1 023 ms | Recorded as `smoke-error-503.recorded.json` |
| 3 | gemini-3.8-flash | HTTP 503 UNAVAILABLE, same body | 1 097 ms | Same recording content |
| 4 | **gemini-3.5-flash-lite** | **HTTP 200, valid answer, exit 0** | 1 552 ms | 252 input and 163 output tokens; `smoke-success.recorded.json` |

An earlier attempt never reached the provider (a startup crash without a database, fixed in commit `0346ac1`); two others stopped at the confirmation prompts and sent nothing.

## What the successful request proves

- Google accepts our authentication (key in the `x-goog-api-key` header), our `generateContent` endpoint on `v1beta`, and our `responseMimeType` plus `responseJsonSchema` request for this model. The earlier worry that only the Interactions API was documented did not block this request.
- The adapter parses the real response shape: `candidates[0].content.parts[0].text`, `usageMetadata.promptTokenCount` and `candidatesTokenCount`, `modelVersion`. An extra `thoughtSignature` field in the part is ignored.
- The server accepted the answer: schema valid, outcome SUGGESTIONS, 2 suggestions, no library reference (the library is empty, so nothing is presented as verified), no clearance wording.
- Measured cost: 252 in and 163 out tokens is about USD 0.0005 at the paid prices (0.30 and 2.50 per million). On the free tier the charge is USD 0.

## What it does not prove

- Nothing about quality: the two suggestions (a hazard "Blocked access to the fire extinguisher" and a control "Ensure clear access path to the fire extinguisher", both confidence LOW) are plausible but trivial, for a deliberately trivial scenario. No expert has judged them, no omission rate exists, no Arabic request was sent.
- Nothing about the other models: `gemini-3.8-flash` was unavailable (two 503s) and was never answered.
- One request is a sample of one: reliability, latency under load and variance are unknown.

## Observations worth the experts' attention

- The answer's explanation says the work is "low risk". The validator rejects clearance wording ("safe to proceed", "no hazards") but not a risk-level judgment, and "low risk" is exactly the kind of statement a worker could read as reassurance. Whether risk-level language must be banned or rewritten is a decision for the safety reviewers and a candidate new gate.
- The free tier states that content may be used to improve Google's products. Only invented text was sent. Real permit text must never go through a free-tier key.
- `gemini-3.5-flash-lite` defaults to minimal thinking and answered in about 1.5 s; `gemini-3.8-flash` defaults to medium thinking and was overloaded.

## Fixtures

`tests/SafePermit.Web.Tests/Fixtures/ai/gemini/smoke-success.recorded.json` and `smoke-error-503.recorded.json`: response only, no credential, no request header, no e-mail (checked by tests). They are replayed in `AiRecordedGeminiTests` and the recorded-fixture replay test. Replays carry the evidence level `RECORDED_FIXTURE` and can never produce a quality score.

## The key

The key was typed at a hidden prompt, held only in the environment of the script's process, removed when it ended, and never written to a file, a command line, a fixture or the repository (a repository-wide scan, including history, finds no key-shaped string). It was also an existing key, not one created only for this test. Recommendation: no sign of exposure, so revocation is not urgent, but **rotate it** once the smoke tests are finished (or immediately if it is used elsewhere or was ever pasted anywhere), and use a separate, restricted key for the benchmark and a paid-tier key for any production use.
