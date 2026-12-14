# Manifest: what this copy contains and what it leaves out

Built 2026-11-05 with `git archive HEAD` of `SafePermit-Cinematic-Preview` (commit `9f99c3a`), so only committed files are present. A hash comparison of all committed files found no duplicate content (only empty `.gitkeep` placeholders, which are kept).

## Removed from the export (still in the original working copy)

| Item | Why it is not needed for the backend |
|---|---|
| `.git/` | History stays in the original repository. |
| `docs/qa/*` except `phase4/source-inventory.json` | Generated screenshots and logs (about 146 MB, git-ignored). The phase4 file is a required test fixture and is kept. |
| `.impeccable/`, `.claude/` | Design-tool configuration and caches. |
| `docs/V13-BLUEPRINT.html`, `docs/brand-preview/`, `docs/examples/`, `docs/ANIMATED-THEME-TOGGLER.md` | Old design/brand pages, referenced by no code or test. |
| `docs/PROJECT-AUDIT-2026-10-28.ar.md`, `docs/WORKFLOW-AUDIT-2026-10-29.ar.md` | Superseded audits. |
| `docs/WORKER-CYCLE-ACCEPTANCE-2026-11-02.ar.md`, `docs/WORKER-NINE-FINDINGS-2026-11-02.ar.md`, `docs/RISK-SELECTION-CLARITY-2026-11-02.ar.md`, `docs/WORKER-UI-NAVIGATION-2026-11-02.ar.md` | Point-in-time QA notes; their rules are in `AGENTS.md` and the workflow document. |
| `docs/BUSINESS-ANALYSIS-2026-11-04.ar.html` | Business and monetization analysis, not backend material. |

## Kept on purpose

`archive/classic-home/` and `tests/` (required by the project rules and tests), `postman/`, `docs/architecture/` (documentation viewer), `docs/QA-RELEASE-2026-10-30.ar.md` and `docs/SITE-QA-2026-11-01.ar.md` (linked from `README.md`), `docs/backend-reference/` (historical MVC database reference).

## Not in the export

The ASP.NET Core MVC project (`SafePermit.Mvc`: `src/`, `tools/`, migrations, build logs) is not part of this package. Only its documentation and SQL reference were copied into `docs/backend-reference/`.
