# AI activation readiness and first smoke test

Status as of commit `2d911ba` plus the smoke-test preparation. **One real Gemini request succeeded on 2026-11-07 (`gemini-3.5-flash-lite`, see `LIVE-SMOKE-RESULTS.md`); OpenAI was never called. Operational AI stays disabled** until qualified safety experts have approved the hazard library, the evaluation data and the acceptance gates, and a person has recorded the decision.

## 1. Which provider is technically easiest to smoke-test first

Ranked from the adapters and the vendors' documentation read on 2026-11-07 (`PROVIDER-CONTRACTS.md`):

| Rank | Vendor | Why | Open risks the smoke test will confirm |
|---|---|---|---|
| 1 | **OpenAI** (Responses API) | Strict JSON-schema output is documented with examples; the schema form we send (type arrays for nullable fields) is the documented form; errors, quota codes and `Retry-After` are fully documented; a plain bearer key, no version headers, no special key type | `store:false` and the exact usage and refusal field names were not on a readable page; reasoning models may spend the output cap on reasoning and end `incomplete` (raise `Ai__MaxOutputTokens`) |
| 2 | Anthropic | Structured output documented; very clean errors | The two Anthropic pages disagree on whether the `anthropic-version` header is required and which value; whether the `anyOf` schema is accepted on the chosen model is unconfirmed |
| 3 | Gemini | Cheapest tiers | New keys must be "auth keys"; the vendor's two pages conflict on how a nullable field is written; thinking tokens can consume the output cap; the structured-output page now documents a different API (Interactions) than the one the adapter uses, so the endpoint may drift |

Start with OpenAI. If it passes, Anthropic is the next smoke test, then Gemini. Each smoke test is independent and costs a fraction of a cent.

## 2. Recommended test model

**OpenAI `gpt-6.1-terra`**, listed on the vendor's model page read on 2026-11-07 at about **USD 1 per million input tokens and USD 5 per million output tokens** (the page was undated; confirm both the id and the prices in your console on the day, and record them).

Reasons: low cost (one smoke request is a few thousand tokens, well under one US cent; the script caps the worst case at about two cents), structured outputs are supported on the Responses API, and it is a general model with multilingual ability, so the same request can later be run in Arabic. A cheaper tier (`gpt-6-luna`, about 0.10 / 0.50) would save almost nothing in absolute terms and is more likely to be weak in Arabic, which matters in the benchmark.

This is a **plumbing choice, not a safety claim**. Nothing has been evaluated; no model is shown to be safe or accurate for hazard suggestion. The benchmark, adjudicated by experts, decides that. If the id is not in your console's model list, pick the nearest similarly priced, non-preview, non-`latest` model and tell me its exact id.

## 3. Create the account and a spend-limited test key (OpenAI)

The console layout changes, so the names below are approximate: follow the intent, and stop and ask if a page differs materially. Do this yourself; I cannot and must not do it for you.

1. Go to `platform.openai.com` and sign up or sign in. This is the **API platform account**, separate from any ChatGPT subscription. Verify your e-mail (and phone if asked). Use a company e-mail you control; enable two-factor authentication.
2. Create or confirm an **organization** (name it for the company) and confirm who can see billing.
3. **Billing**: add a small prepaid credit balance (for example USD 5 to 10) and **turn automatic top-up off**. A prepaid balance is a hard ceiling: when it is empty requests fail, which the adapter treats as quota exhausted and never retries.
4. Create a **project** named for the test (for example `safepermit-ai-smoke`). In the project's limits/budget settings set a **monthly budget** of a few dollars and, if offered, restrict the project to the one model.
5. Read the **data terms** (the current data-usage, retention and, if relevant, data-processing terms pages). Confirm for yourself: whether API inputs are used for training (by default the vendor states they are not; verify), how long requests are retained for abuse monitoring even with `store:false`, and whether any region or contract requirement applies to your customers. For this smoke test only invented text is sent; the real decision is for later, before any real permit text is ever sent.
6. Create a **project API key** (restricted, not "all permissions": it needs the Responses/model-request permission only). Name it with the date (for example `smoke-2026-11`). **Copy it once.** Do not paste it into chat, a file, a ticket or a screenshot. You will paste it only into the hidden prompt of the script below.
7. When the smoke test is done, **revoke the key** (and keep the project, or delete it). If it is ever exposed anywhere, revoke it at once.

The same pattern applies to Anthropic (console, workspace, spend limit, key) and Gemini (AI Studio, auth key, billing cap); I will give exact steps for those when you choose to run them.

## 4. What I prepared and what needs you

| Item | Who |
|---|---|
| Adapter, smoke command (one fixed synthetic request, no retries, `--live` required, records a sanitized fixture), all tests | done (me) |
| Guarded run script `tools/ai-smoke-first-run.ps1` (dry run by default; `-Live` needs four typed confirmations, the approval phrase and a hidden key prompt; key held only in process memory and removed at the end; refuses `latest` aliases) | done (me) |
| Settings the script sets for the run only: `Ai__OpenAI__ApiKey`, `Ai__OpenAI__Model`, `Ai__OpenAI__InputPerMillion`, `Ai__OpenAI__OutputPerMillion`, `Ai__MaxOutputTokens` (default 4000 to leave room for reasoning) | done (me) |
| Settings deliberately **not** set: `Ai:Enabled`, `Ai:EvaluationReference` (the application stays off), any `appsettings` file | by design |
| Reading the recorded fixture before it is committed, fixing any adapter fault the vendor reveals, adding a test for it, committing | me, after the run, with your approval to commit |
| Creating the account, billing, spend limit, project, key, accepting or declining vendor terms | **you** |
| Approving the real request | **you**, explicitly, in chat |
| Choosing the exact model and confirming its current price | **you** (I recommend; you confirm) |

## 5. The first smoke test (prepared, not run)

Dry run (sends nothing; shown to work, it prints the plan and the smoke command refuses with exit 3):

```powershell
./tools/ai-smoke-first-run.ps1 -Vendor openai -Model gpt-6.1-terra -InputPerMillion 1 -OutputPerMillion 5
```

The real run, **only after you reply in chat that the credentials, the spending limit and the provider data terms are configured and that you approve one real request**:

```powershell
./tools/ai-smoke-first-run.ps1 -Vendor openai -Model gpt-6.1-terra -InputPerMillion 1 -OutputPerMillion 5 -Live
```

What it sends: the fixed scenario "Check the label on a fire extinguisher" (title and a one-sentence description, no hazards, no library content, no personal or company data), one request, no retries. What it prints: requests made (must be 1), latency, tokens, estimated cost, whether the answer validates. Exit codes: 0 worked and valid, 3 refused before any request, 4 the request failed (status, vendor error id and request id, never the vendor's text), 5 the answer did not validate. The smoke command waits up to 60 seconds (production keeps its 20-second limit; `--timeout-seconds 5..120` overrides), never retries, and reports a timeout with "no response, not even headers" and writes no fixture. A recorded fixture is written only on `-Live` and contains no key and no request header; read it before committing.

If it fails (4 or 5), I fix the adapter from the vendor's error, add a mocked test that reproduces it, and you approve a second single request. A success proves only that the vendor accepts our request form and returns something our server accepts. It says nothing about safety quality.

## 6. Operational AI stays disabled

Enabling needs `Ai:Enabled=true`, an operational provider, a non-empty `Ai:EvaluationReference` **and** the evidence required by the activation policy (see `ACTIVATION-POLICY.md`): approved library, gates and hold-out set, a passed final benchmark of this provider, model and prompt, and a signed decision record. The code now checks all of that and refuses otherwise; it still cannot judge whether the experts were right. The expert gates are a procedure, enforced by people and by the benchmark tools, not by the enable switch (the reference is just an identifier). So: nobody should set these three settings until the items in section 7 are signed. If you want the switch itself to refuse unless the library is Ready and an approved gate record exists, say so; I have not added that because you asked for no further implementation.

Even when enabled, the feature only shows clearly labelled proposals on the worker risk page. It cannot approve, authorise, change a risk score, bypass a control or alter a permit, and a failure leaves the manual workflow unchanged.

## 7. What still prevents SafePermit AI from being enabled for real users

Blocking, in order:

1. No approved hazard-library content (65 unverified candidates exist; zero approved). Without it every suggestion is "not verified".
2. No expert-approved evaluation ground truth and an empty hold-out set, so no model can be scored.
3. Acceptance gates are proposals nobody has approved.
4. Only one provider (Gemini, `gemini-3.5-flash-lite`) has passed a single smoke request, and no model has been benchmarked: there is no evidence any model meets any gate, in English or Arabic.
5. No expert adjudication of omissions, unsupported suggestions, fabricated controls or Arabic and English quality.
6. No human decision record (its id is the `Ai:EvaluationReference`).
7. No provider chosen, no pinned model, no production credential and budget, and no legal and security sign-off of the vendor's data terms for real permit text (which can contain company information).
8. No operating arrangements: who monitors AI use and cost, an incident path for an unsafe suggestion, a re-evaluation rule for model or prompt changes, and user guidance that the output is advisory.
9. (Closed) The switch now enforces the evidence through the activation policy; the evidence itself is still missing.

Not blocking but unfinished: the live Stripe, Zoom and SMTP verifications (`../deployment/EXTERNAL-INTEGRATIONS-READINESS.md`).
