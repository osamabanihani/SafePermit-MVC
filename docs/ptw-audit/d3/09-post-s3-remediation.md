# Post-S3 remediation — Phase A

2026-11-08. Baseline `ae534db`. Acceptance report [08](08-post-s3-acceptance-and-next-safe-phase.md) retained as the historical reproduction evidence and included in this commit.

| Finding | Smallest fix | Regression evidence |
|---|---|---|
| Four unnamed completion-report fields | Stable textarea IDs; fieldset legends connected with aria-labelledby; explicit hazard-comment label association | Four textareas named in EN/AR, both themes |
| Stop Work pale text on white | Scope surface text token override to nested Stop Work paragraphs only | Computed foreground/background >=4.5:1 in light/dark, EN/AR |
| Invalid/unavailable QR errors remain old language | Retain explicit error view state; redraw either verified result or error on language change | 404 and 503 switch EN→AR→EN in the same document, remain unauthorized |
| Ambiguous dashboard filter scope | State in the filter panel (aria-describedby) and Other list that filters affect chart/table only; existing secondary lists remain consistently unfiltered | Both language labels and programmatic association verified |
| Migration/rollback assumptions | Document existing status CHECK, future intentional constraint migration, evidence-preserving rollback and distinction between inert metadata and operational grants | Documentation regression guard |

No authorization, safety predicate, lifecycle status, role grant, database or external integration changed. No unrelated redesign. Unfiltered-list scope was made explicit rather than silently changing existing operational queues.

Validation: `node --test tests/server/post-s3-remediation.test.cjs tests/server/status-compatibility.test.cjs`: 12 passed, 0 failed. `node --test tests/post-s3-documentation.test.cjs tests/permit-status-display.test.cjs tests/v13_6-cockpit.test.cjs tests/v13_1-permit-status.test.cjs tests/v12_5-lifecycle.test.cjs`: 35 passed, 0 failed. Source/whitespace reviewed. Full backend/browser/E2E regressions are also required after the separate S4 foundation.
