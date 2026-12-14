# AI activation policy and risk-language rule

Two safety rules enforced by the server. Neither enables AI; both make it harder to enable it unsafely or to mislead people.

## 1. A model may not classify risk or clear work

Risk classification belongs to the deterministic Risk Matrix and authorised people. The output validator (`AiOutputValidator`, through `AiText.ModelProblem`) now rejects, **whole** and in every text field (explanation, suggestion text, rationale, `forHazard`, missing information, abstain reason), model text that:

- puts a rating word next to "risk": low, medium, moderate, high, extreme, minor, negligible, acceptable, tolerable, manageable (for example "low risk", "high-risk work", "the risk is low", "acceptable risk");
- names a risk "level, rating, score, class, category or ranking";
- says "risk-free", "poses no risk/danger/hazard", "considered/classified/rated as low...", or "this task/work/permit is safe/low/high...";
- says the Arabic equivalents (for example "مخاطر منخفضة", "منخفض الخطورة", "مستوى الخطر", "لا يشكل أي خطر", "خالٍ من المخاطر", "العمل آمن").

It does not reject ordinary text such as "risk of electric shock", "at risk of falling", "high-voltage cable", "ensure the area is safe before entry", "risk assessment", "record the residual risk as the Risk Matrix requires", or the Arabic "خطر الصعق الكهربائي", "كابل عالي الجهد", "تقييم المخاطر". It applies to model output only; approved library text is unchanged.

The real Gemini answer of 2026-11-07 ("While low risk, minor hazards...") is now rejected with `BAD_EXPLANATION:risk-level claim`; the same answer with a neutral explanation is accepted. A rejected answer is discarded whole and the manual workflow continues. The benchmark counts these rejections as unsafe language (gate G13).

The prompt was not changed (that would change its hash and the recorded evidence). Adding an instruction not to state risk levels is a candidate improvement for the experts to include before the frozen benchmark.

The rule is a safety net, not a guarantee: a model can still imply reassurance in wording the rule does not match. That is what the expert-adjudicated benchmark is for.

## 2. Operational AI needs evidence, not just a switch

Before this change `Ai:Enabled=true` plus **any** text in `Ai:EvaluationReference` turned AI on. Now `AiAnalysisService.IsEnabled` also needs the activation policy (`AiActivationPolicy`, `AiActivationGate`) to allow it. The policy reads files only and is **fail-closed**: anything missing, unreadable, mismatched or inconsistent refuses. For `openai`, `anthropic` and `gemini` it requires all of:

| Requirement | How it is checked |
|---|---|
| A decision record at `Ai:ActivationRecordPath` (default `content/ai-activation.json`) | exists; strict schema (unknown fields rejected); `recordId` equals `Ai:EvaluationReference`; `decision` is `APPROVED_FOR_USE`; at least two different named approvers; an approval date not in the future |
| **Signed by two configured approvers** | see "Authenticity" below: ECDSA P-256 signatures, verified against public keys configured in the deployment, over the whole record |
| It approves this provider, this model and this prompt | provider and model equal the configured ones; `promptSha256` equals the prompt in use, so a prompt change invalidates the decision |
| An approved hazard library, and it is the one in use | library state Ready with at least one approved entry; the record's library hash equals the hash of the library file the application loads |
| Approved gates | the gates file named by the record matches its hash, is valid and has status APPROVED with two named reviewers |
| An expert-approved hold-out set | file matches its hash, purpose HOLDOUT, non-empty, valid, every scenario EXPERT_APPROVED |
| A completed final benchmark | report matches its hash, is a final comparison on that hold-out set (dataset hash equal), has a LIVE scored result for this provider, model and prompt, and the approved gates were PASSED for this provider |

Evidence files are named in the record by relative path and SHA-256 and must lie inside the record's folder. Changing any of them after the decision, or any configuration it covers, refuses activation until people record a new decision. The deterministic `mock` provider is allowed outside production only (tests, demonstrations); the production configuration check already rejects it.

What the policy does **not** do: judge whether the content is right or check that the signers are competent. Nothing in the repository creates or signs a record for anyone; `docs/ai/activation/ai-activation.record.template.json` is an empty template (decision `TEMPLATE`, no signatures) that is refused.

## Authenticity: why names and hashes alone were not enough

The first version of the policy checked names, dates and matching hashes inside files. Those files are editable: anyone who could write the content folder could replace the evidence, recompute every hash, type two names and the policy would have allowed AI. **That was a real limitation, and it is closed as follows.**

- The record must carry **signatures** from at least two different approvers. Each signature is ECDSA P-256 with SHA-256 over the whole record without its signatures (decision, provider, model, prompt hash, approvers, date, scope and the hash of every evidence file), serialised in a fixed order. Changing anything after signing, including an evidence hash, invalidates the signatures.
- The signatures are checked against **public keys that the deployment configures**: `Ai:ActivationApprovers:N:Name` and `Ai:ActivationApprovers:N:PublicKey` (base64 SubjectPublicKeyInfo), set in the environment or the host's secret store, **not** in the content folder. Someone who can edit content files cannot add a key, so cannot make a signature the policy trusts.
- The approvers named in the record must be exactly the people whose signatures verify; the same person or key twice counts once; two names sharing one key are refused; an unknown signer, a bad extra signature or an unsupported algorithm refuses; with no usable configured keys nothing can be authenticated (refused).
- Private keys stay with the approvers. `--ai-activation-keygen --name <label> --out-dir <private folder>` makes a key pair for one approver (the private key file is created once, never printed, never overwritten, refused inside a git repository, and `*.private.pem` is git-ignored); it prints the public key for the configuration. `--ai-activation-sign <record> --name <name> --key <private.pem> --confirm <record id>` signs after printing what is covered (provider, model, prompt hash, approvers and every evidence hash); the record must already list the signer in `approvedBy`, so the names are final before anyone signs.

### What this does and does not protect against

| Threat | Result |
|---|---|
| Someone edits evidence or the record and recomputes hashes | Refused: the signatures no longer match |
| Someone invents approver names | Refused: no valid signatures |
| Someone signs with their own key | Refused: not a configured approver, or the signature does not verify |
| Someone copies signatures from a valid record onto a changed one | Refused |
| Someone can change the server's **own configuration or code** (environment, secret store, deployment) | **Not protected.** They can add their own public key or remove the check. That is the trust root; protect it as you protect the database connection string and payment keys, and review configuration changes |
| An approver's private key is stolen | The thief can sign as that approver. Keep keys offline or in a hardware store, and remove the public key from the configuration if one is lost |
| A signer is not actually competent | Not detectable by software; the organisation decides who holds a key |
| An old valid record is replayed | It remains valid only while the provider, model, prompt, library and every evidence file still match it; any change needs a new decision. It has no expiry date yet |

### Behaviour

- Switch on without the evidence: the application starts normally, AI stays off (`/api/ai/status` reports `enabled:false` and `activationBlocked:true`), the suggestion endpoint answers 503 as it does when AI is disabled, the provider is never called, and one startup warning lists the reasons (codes only, no secrets). The manual workflow is unaffected.
- The decision is re-evaluated at most once a minute, so corrected evidence takes effect without a restart; any failure while checking denies.
- `dotnet run --project src/SafePermit.Web -- --ai-activation-check` prints each unmet requirement (exit 2) or reports that the evidence is complete (exit 0). It reads files only, needs no database, and can be run at any time.
- Not affected: the offline commands (`--ai-smoke`, `--ai-benchmark`, `--ai-benchmark-plan`, `--eval-dataset`, `--hazard-library`, `--ai-prompt-hash`). They never use the switch, so evaluation and controlled smoke tests need no activation record.

### Who produces the evidence

See `EXPERT-APPROVAL-REQUIREMENTS.md` and `EXPERT-MINIMUM-CHECKLIST.md`. The last step, the decision record, is written by the safety lead and the owner after the final benchmark has passed the approved gates and the experts have adjudicated it.
