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

## Running it

Ollama must be running with the model installed (`ollama list` shows `qwen2.5:7b`). In the MVC demo, republish `.mvc-run/current` (see `docs/mvc/DATABASE-SETUP.md`), then set `SAFEPERMIT_ASSISTANT=1` and start `node tools/start-mvc-demo.cjs`. Elsewhere set `Assistant__Enabled=true`. The first answer is slow while the model loads.

The guide (`content/assistant-guide.json`) is written from this build's behaviour; update it when a flow changes. It has had no independent Arabic or safety review.

## Review focus

Arabic question matching no guide entry; Ollama not running or model missing (clear message, no crash); a record title carrying instructions; a model answer claiming a permit is safe or approved; a narrow phone screen.
