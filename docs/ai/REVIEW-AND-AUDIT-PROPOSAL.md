# Human review and audit — proposal (not implemented)

Today (implemented): every request writes one `AuditLog` row `AI_SUGGESTIONS_REQUESTED` with the actor, provider, model, prompt version, status, suggestion count, latency, token counts, an input hash and error codes — **never** the work text or the model's text. A suggestion that a worker adds becomes an ordinary hazard card; it is reviewed through the normal Supervisor → Safety → Admin chain and carries `source = ai-unreviewed | ai-library | reminder` in the browser draft only.

## Proposed persistence (build when a real provider is approved)

`AiAnalysis` — `Id`, `OrganizationId`, `Purpose` (`HAZARD_SUGGESTION`), `SubjectType/SubjectId` (task or permit draft), `RequestedById`, `CreatedAt`, `Provider`, `Model`, `PromptVersion`, `SchemaVersion`, `InputHash`, `Status`, `LatencyMs`, `InputTokens`, `OutputTokens`, `CostMicros` + `Currency` (from a configured price table), `LibraryVersion`, `OutputJson` (validated output only; retention policy set by the company).

`AiSuggestion` — `Id`, `AnalysisId`, `Position`, `Kind`, `Text`, `LibraryId` (nullable), `Source` (`LIBRARY | AI_UNREVIEWED`), `Rationale`, `Confidence`, `Decision` (`PENDING | ACCEPTED | EDITED | REJECTED`), `FinalText` (when edited), `DecidedById`, `DecidedAt`, `DecisionNote`.

Rules: rows are append-only except `Decision*` (set once); a decision is made by an authenticated person under their own role (the same roles that may edit that hazard list); an accepted suggestion creates/edits a normal `TaskHazard`/`RiskAssessment` row through the existing endpoints, never directly; every decision also writes an `AuditLog` event (`AI_SUGGESTION_ACCEPTED|EDITED|REJECTED`); no table has a foreign key that lets an analysis change a permit; reports (Admin) show acceptance rate, edit rate, rejection reasons, cost per analysis and critical-omission feedback.

Prerequisites: a retention/privacy decision for stored model output, expert sign-off of the library, and the provider evaluation in [BENCHMARK-PLAN.md](BENCHMARK-PLAN.md). Until then no migration is created.
