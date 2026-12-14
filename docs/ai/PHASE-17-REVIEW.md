# Phase 17 review: safety knowledge validation and benchmark preparation

**Status at the end of phase 17: ready for expert review and controlled provider testing. Nothing is approved, no real provider had been called (the first smoke request came afterwards: `LIVE-SMOKE-RESULTS.md`), AI is disabled by default and is not in the production UI.**

## 1. Review of phases 14 to 16

| Area | Finding | Action in phase 17 |
|---|---|---|
| Provider adapters, endpoints, authorization | Consistent: AI off by default, one provider abstraction, adapters read credentials from server-side configuration only, no key in responses or logs, endpoints are authenticated and rate limited | None needed |
| Output restrictions | Validator already rejects clearance wording and command fields; AI has no write path to permits or risk scores | Clearance rejections are now counted in the benchmark (previously the rejected answer simply vanished) |
| Hazard library validation | Approved entries needed a source *title* only, no per-claim citation | Approved entries now need a consequence, per-claim citations to the entry's own sources, and complete source records with a human verification note |
| Hazard library gating | Only APPROVED, active, verified entries of an EXPERT_REVIEWED library reached a model | Same rule, now proven by tests against **every** library file in the repository, including a status-flipped copy of each |
| Evaluation dataset | 40 scenarios in 10 categories; two scenarios were ambiguous; ground truth lacked controls, missing information, unacceptable recommendations and reference evidence | 48 scenarios in 12 categories (hazardous substances and machinery added), two scenarios clarified, ground truth extended, reference evidence required for an approved answer key |
| Gates | 9 gates; no gate for unacceptable recommendations, clearance language, fabricated controls, expected controls, missing information or language quality | 16 gates, all PROPOSED and unsigned; HARD gates that cannot be measured give NOT_EVALUATED, never PASS |
| Benchmark | A live run needed `--live` only | A live run also needs an APPROVED plan whose models, prices, prompt hash, dataset hashes, gates hash and budget match |
| Prompt and schema versioning | Hash manifest and freeze test; hold-out needs a FROZEN prompt | None needed |

### Documentation inconsistencies found and corrected

1. **Test counts.** The phase 16 commit message and report said "142 new xUnit tests (431 total)". That is wrong for phase 16 alone: phase 16 added **64** tests (367 to 431). The figure 142 is the cumulative increase since the 289 tests that existed before phase 15. Phase 15 and phase 16 together added 142. This page is the correction; the commit history is not rewritten.
2. **Stale counts in documents.** READINESS, the review-package README and the dataset document still said "53 empty candidate hazards" and "40 scenarios" after the files had grown to 65 and 48. They are corrected, and a test now fails if the documents and files disagree again.
3. **Gates document** listed nine gates while the file had more; it now lists all 16 and says plainly that every threshold is a proposal.

## 2. What was prepared

| Deliverable | Where |
|---|---|
| Candidate hazard library: 65 entries across 11 categories, 45 with candidate controls, 43 with potential consequences, each claim cited to an OSHA or HSE public page read on 2026-11-07; unsupported hazards left empty; Arabic of controls and consequences left blank for reviewers | `docs/ai/review-package/candidate-content/` |
| Reviewer sheets (English, Arabic, both), source verification checklist, category tables (English, Arabic) | `docs/ai/review-package/sheets/`, `tables/` |
| Approval and rejection procedures, import procedure, source checklist | `review-package/09`, `10`, `11` |
| Annotation sheets (English, Arabic, both) and blank ground-truth template for the 48 scenarios | `docs/ai/evaluation/annotation/` |
| Proposed gates v0.2.0 | `docs/ai/evaluation/gates.proposed.json` |
| Benchmark plan template and validator | `docs/ai/benchmark/benchmark-plan.template.json`, `--ai-benchmark-plan validate` |
| Expert approval requirements | `EXPERT-APPROVAL-REQUIREMENTS.md` |
| Real benchmark execution plan | `BENCHMARK-EXECUTION-PLAN.md` |

## 3. How the candidate content is protected from being treated as authoritative

- The candidate library status is UNVERIFIED_PLACEHOLDER; every entry is DRAFT, `unverified`, has no reviewer or approver and carries the origin ENGINEERING_CANDIDATE and a visible "[CANDIDATE]" name prefix.
- Entries become visible to a model only if they are APPROVED, active, not unverified, and the whole library validates. One invalid claim of approval withdraws every entry.
- Marking an engineering candidate APPROVED by hand is refused unless every source has a section, an edition or access date, an issuer and a human verification note, and the reviewer and approver differ.
- The import tool publishes only APPROVED and RETIRED entries and refuses silent changes to approved text.
- Tests cover all of this for the placeholder, the template, the structure drafts and the candidate file, including the dangerous mistake of changing the library status without approving entries.

## 4. Limits of the candidate content

The text is an engineering paraphrase of public web pages that were read by an automated reader (second-hand). It is not a standard, not complete, not verified and not translated. It exists to save the reviewers typing and to give them something concrete to correct or reject. Standards and clauses were deliberately not added from memory.

## 5. Safety invariants (unchanged and tested)

AI never approves a permit, authorises work, changes a risk score, bypasses a mandatory control or overrides a human decision. Deterministic rules remain authoritative. An AI failure, timeout, rejection or quota error leaves the manual workflow exactly as it was.

## 6. Tests

xUnit: 463 passed, 0 failed (431 before; 32 new in `AiSafetyKnowledgeTests.cs`, plus updated AI tests). Legacy browser tests: 535 tests, 510 passed, 25 skipped, 0 failed (run one at a time; an earlier concurrent run timed out from contention). Server-mode browser tests: 97 of 97 passed. The three end-to-end scripts (server mode, permits, tasks) exited 0.
