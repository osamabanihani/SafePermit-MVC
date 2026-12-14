# AI providers: adapters and configuration

Three hosted-provider adapters exist: `OpenAiProvider`, `AnthropicProvider`, `GeminiProvider` (`src/SafePermit.Web/Ai/AiAdapters.cs`), all implementing `IAiProvider`. **Only one real provider request has succeeded so far (Gemini, `gemini-3.5-flash-lite`, 2026-11-07, see `LIVE-SMOKE-RESULTS.md`); OpenAI and Anthropic have never been called.** They are tested offline against a fake HTTP handler replaying *synthetic* fixtures. A fourth name, `selfhosted`, is reserved and has no adapter. AI stays off in the UI and on the server unless every switch in [AI-FOUNDATION.md](AI-FOUNDATION.md) is set; the adapters add nothing to that.

What each vendor's documentation says, how the adapters follow it, and what is still unconfirmed: **[PROVIDER-CONTRACTS.md](PROVIDER-CONTRACTS.md)** (verified against the vendors' pages on 2026-11-07, corrected in phase 16). How to run the first real request, safely: **[REAL-PROVIDER-TEST-PROCEDURE.md](REAL-PROVIDER-TEST-PROCEDURE.md)**.

## What every adapter does

| Requirement | Implementation |
|---|---|
| Server-side only, credentials never in the browser | the key is read from server configuration (`Ai:<Vendor>:ApiKey`, in practice an environment variable such as `Ai__OpenAI__ApiKey` or a secret store); no key exists in any script or file; sent only in a request header; never in a URL, body, log, audit row, error message, response or recorded fixture (tests assert this for each vendor) |
| Fixed destinations | each adapter has a constant `https` vendor URL; there is no URL setting, so configuration cannot redirect a request; the Gemini model name must be a plain token because it is part of the URL path |
| Structured output | OpenAI Responses API `text.format` json_schema strict (Chat Completions selectable); Anthropic `output_config.format` json_schema (strict tool selectable); Gemini `responseMimeType` JSON plus `responseJsonSchema` (legacy `responseSchema` selectable). One answer schema in three dialects (`AiSchema`); the server validates the answer regardless |
| No sampling parameters | none is sent: newer models reject or ignore them (Anthropic from version 2026-10-21, Gemini 3.6+/4) |
| Timeouts | one overall limit (`Ai:TimeoutSeconds`) from the service; each attempt is cancelled by it; the HTTP client itself has no separate timeout |
| Bounded retries | only transient failures: 429 rate limits, 408, 500, 502, 503, 504, 529, network errors and per-attempt timeouts; at most `Ai:MaxRetries` (default 2, hard cap 5); exponential back-off with jitter capped by `Ai:MaxRetryDelayMs`; a `Retry-After` is honoured but capped; **never** retried: 400/401/403/404/409/413/422, billing (402), exhausted quotas and spend caps (OpenAI `insufficient_quota` and the spend-limit codes, Anthropic `enforced_spend_limit_reached`, Gemini `quota_exceeded`); a cancelled caller is never retried |
| Provider-specific errors | mapped to `AiFailureKind` (`Authentication`, `RateLimited`, `QuotaExceeded`, `BadRequest`, `ContentBlocked` for refusals and safety blocks, `InvalidResponse` for truncated, unfinished or unexpected shapes, `Timeout`, `Transport`); the message carries the HTTP status, the vendor's short error identifier and its request id only, never the vendor's text; the service turns every kind into a safe "unavailable" answer and the manual workflow continues |
| Rate limiting and cost control | per-user throttle (`Ai:RequestsPerMinute`), answer cap (`Ai:MaxOutputTokens`), installation-wide daily ceilings (`Ai:MaxRequestsPerDay`, `Ai:DailyBudgetUsd`, in memory, UTC day) enforced before a request is made, and a cost estimate per analysis from the operator's own prices and the vendor's reported tokens (Anthropic cache tokens and Gemini thinking tokens included); the estimate is written to the audit row |
| Data minimisation | input is title, description, permit type and existing hazard names only; e-mail, phone numbers and links are redacted; no user, id or company data; OpenAI is also asked not to store the response |
| No model-generated actions | the answer is text; the validator rejects any field that could carry a command; the service has no database or permit access |
| No calls when disabled | `Ai:Enabled` false, no evaluation reference, a provider that is not configured, or an exhausted budget all end before any HTTP request (tests count requests: zero). The offline evaluation commands are separate and need `--live` |

## Configuration

Settings (all optional; nothing is enabled by default). Put keys in environment variables or the host's secret store, never in `appsettings*.json` in the repository (a test fails if one appears).

| Setting | Meaning |
|---|---|
| `Ai:Provider` | `disabled` (default), `openai`, `anthropic`, `gemini`, `selfhosted` (no adapter), `mock` (Development/tests) |
| `Ai:OpenAI:ApiKey`, `Ai:Anthropic:ApiKey`, `Ai:Gemini:ApiKey` | server-side secrets (Gemini: create an auth key; unrestricted keys are rejected) |
| `Ai:OpenAI:Model`, `Ai:Anthropic:Model`, `Ai:Gemini:Model` | **required, no default**: the exact model chosen by the evaluation (a `latest` alias triggers a warning) |
| `Ai:<Vendor>:InputPerMillion`, `OutputPerMillion` | the price you pay in USD per million tokens (needed for cost estimates and a daily budget; not hard-coded because prices, promotions and tiers change) |
| `Ai:OpenAI:Api` | `responses` (default) or `chat` |
| `Ai:Anthropic:StructuredMode`, `Ai:Anthropic:ToolChoice`, `Ai:Anthropic:StrictTool`, `Ai:Anthropic:ApiVersion` | `output_config` (default) or `tool`; in tool mode `auto` (default) or `tool` and strict on/off; the `anthropic-version` header (default `2026-10-21`) |
| `Ai:Gemini:SchemaField` | `responseJsonSchema` (default) or `responseSchema` |
| `Ai:MaxOutputTokens` 1500, `Ai:MaxRetries` 2, `Ai:RetryBaseDelayMs` 500, `Ai:MaxRetryDelayMs` 5000, `Ai:MaxRequestsPerDay` 0, `Ai:DailyBudgetUsd` 0 | limits (0 = no ceiling). Gemini thinking models may spend `MaxOutputTokens` on thinking and end as MAX_TOKENS: raise it if so |
| `Ai:Enabled`, `Ai:EvaluationReference` | the master switch and the sign-off required to turn the feature on (not needed for the offline smoke and benchmark commands) |

`--check-config` fails when AI is enabled without the key or model of the chosen vendor, with a daily budget but no prices, or with an unknown mode, naming the setting and never a value.

## Credentials and decisions needed from people

See [REAL-PROVIDER-TEST-PROCEDURE.md](REAL-PROVIDER-TEST-PROCEDURE.md) section 0 and 1: written authorisation and a spend limit from the owner, a test-only key per vendor, the exact models and the prices actually paid, a legal and security read of each vendor's current data terms, and (optionally) a GPU host if a self-hosted model is to be added.
