# Provider response fixtures

**These are synthetic fixtures, not recordings.** Each file is a hand-written response shaped after the vendor's documented format as read on 2026-11-07 (see `docs/ai/PROVIDER-CONTRACTS.md`), used to test the adapters offline. They are labelled `*.synthetic.json` and carry a `_fixture` note. No real provider request has been made.

- `status` / `headers` / `body`: what the fake HTTP handler replays.
- `__ANSWER__` (JSON string) and `__ANSWER_OBJECT__` (JSON object) are replaced by the test with a valid or deliberately unsafe answer.
- Secrets inside error messages (`...SYNTHETIC-DO-NOT-ECHO`) check that adapters never echo vendor text.
- Names: `success`, `error-*` and the shape-failure files belong to each vendor's default mode (OpenAI Responses, Anthropic output_config, Gemini generateContent); `chat-*` is OpenAI Chat Completions; `tool-*` is Anthropic strict-tool mode.

Real recordings come from the smoke command (`--ai-smoke`, see `docs/ai/REAL-PROVIDER-TEST-PROCEDURE.md`): it writes `*.recorded.json` files (no key, no headers other than a whitelist) next to these, labelled with the date, model and API version. A test replays every recorded file through the adapter and checks it for secrets; replays report `RECORDED_FIXTURE` evidence. Until then every fixture here is `synthetic`.
