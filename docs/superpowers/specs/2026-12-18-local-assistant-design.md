# Local usage assistant (Ollama) — design and plan

Date: 2026-12-18. Approved by the owner in chat ("yes, in two phases"). The same approval allows calls to the **local** Ollama for manual trials. It does not enable operational AI (`Ai:*`, hazard suggestions), which is unchanged.

## Intent

A chat assistant for every signed-in role, to make the system easier to use. Arabic and English.

- Phase 1: how to use the system, from a small guide written for this build, with links to pages.
- Phase 2: "my records" — the server reads only what the account may already see; the model only words it.

Non-goals: approving, activating or changing anything; judging risk or safety; stored chat history; schema changes; cloud providers; embeddings.

## Approaches considered

1. Guide only — simplest, cannot answer about the user's records.
2. **Guide, then server-read records (chosen)** — the server decides what is visible; the model cannot ask for more.
3. Model calls tools itself — unreliable with a small local model and harder to bound.

## Decisions

- Own folder `src/SafePermit.Web/Assistant/`, own switch `Assistant:Enabled` (default off). `Assistant:OllamaUrl` must be loopback. `Assistant:Model` default `qwen2.5:7b`.
- Policy `Assistant`: active account, password change not pending, one of the four company roles or Platform Owner. Roles come from the server.
- `GET /api/assistant/status`, `POST /api/assistant/chat` (antiforgery, per-user rate limit). The browser never talks to Ollama.
- Guide: `content/assistant-guide.json`; entries are picked by role, current page and keyword overlap, with a length cap, so `num_ctx` is never exceeded.
- "Is it safe / may I start / approve it" gets a fixed reply without a model call. Model text that reads as a clearance or a risk rating is replaced. URLs are removed; links come only from the server.
- Audit: metadata only, never question or answer text.
- Widget: loaded only on workspace pages when enabled; no request until opened; text rendered with `textContent`.

## Tasks

- [ ] 1. Server: options, guide, Ollama client, service, controller, policy, configuration check. Tests with a fake HTTP handler (`AssistantTests`).
- [ ] 2. Widget, layout hook, demo launcher switch (`SAFEPERMIT_ASSISTANT=1`). Browser test.
- [ ] 3. Manual trial against the local Ollama; record what it gets wrong.
- [ ] 4. Phase 2: share the permit and task visibility queries with the controllers, add server-built facts and record cards. Tests: another user's records never appear.
- [ ] 5. Run the related tests; review the diff. Nothing is committed without the owner's request.

## Second round (2026-12-19): faster, wider, stronger

The owner asked for a faster, more complete and stronger assistant. This replaces two points above: a local embedding model is now used, and the audit/visibility rules are unchanged.

- Questions of record (where is my permit, how many, why was it returned, what is waiting) are answered by the server without a model. A permit title that reads as a clearance is left out of the server's sentence.
- The reviewer's reason for a returned or rejected permit is shown on the record card only. It is never sent to the model.
- Opening the panel loads the chat model (same `num_ctx` as a question, or Ollama loads it twice) and embeds the guide. `Assistant:KeepAlive` (default 30m).
- Guide entries are ranked by keywords, the previous question, the current page and meaning (`Assistant:EmbeddingModel`, default `embeddinggemma:300m`; empty or missing means keywords only).
- The guide grew from 17 to 45 entries. A test opens every page it names, for every role it names. Button and menu names were searched for in the site's files.
- When the model cites nothing, the page of the best entry named by the question's own words is offered.

Measured with 19 fixed questions on a throwaway database, one run each, graded by expected words and links (not by an independent reader): before 11/19, warm median 0.9 s, slowest 6.1 s; after 18/19, warm median 0.7 s. `qwen2.5:7b` was kept: `gemma3:4b` scored lower and started slower. The model still words some sequences loosely, so the permit's page and the guide remain the reference.

## Running it

Ollama must be running with the model installed (`ollama list` shows `qwen2.5:7b`, and `embeddinggemma:300m` for search by meaning). In the MVC demo, republish `.mvc-run/current` (see `docs/mvc/DATABASE-SETUP.md`), then set `SAFEPERMIT_ASSISTANT=1` and start `node tools/start-mvc-demo.cjs`. Elsewhere set `Assistant__Enabled=true`. The first answer is slow while the model loads.

The guide (`content/assistant-guide.json`) is written from this build's behaviour; update it when a flow changes. It has had no independent Arabic or safety review.

## Review focus

Arabic question matching no guide entry; Ollama not running or model missing (clear message, no crash); a record title carrying instructions; a model answer claiming a permit is safe or approved; a narrow phone screen.
