# Evidence and source fields

A library entry can be approved only if each control and the hazard itself can be traced to a document. Record the following for **every source** of an entry (`sources[]` in the library file). Fields marked required are enforced by the validator before an entry can be APPROVED; the others are strongly expected and checked at review.

| Field | Required to approve | Meaning |
|---|---|---|
| `title` | yes | The document's title exactly as printed |
| `reference` | expected (the reviewer rejects an entry without it) | The section, clause, table or page that supports the entry. "The whole document" is not a reference |
| `issuer` | expected | Who issued it (the organisation, regulator, manufacturer or standards body) |
| `edition` | expected | Edition, revision, issue date or number, so a later change can be detected |
| `url` | optional | A link, if the document is public |
| `accessedAt` | expected | The date you read it |
| `applicability` | expected | Where and for what it applies (jurisdiction, equipment, site, work type) and whether it is mandatory or guidance |
| `verificationNote` | expected | What you checked: that the document says what the entry says, that it is current, and any difference between the document and local practice |

## Evidence rules

1. **One claim, one source.** If a control comes from a different document than the hazard description, list both and say which supports which in `verificationNote`.
2. **Mandatory versus guidance.** Say which. A recommendation is not a legal requirement and the entry must never present it as one.
3. **No invented references.** If you cannot name the document, the section and the edition, you cannot approve the entry.
4. **Conflicts.** If two sources disagree, write both, state which the installation follows and why (and who decided), or leave the entry unapproved.
5. **Superseded documents.** Record the edition. When a document is replaced, every entry citing it goes back to review.
6. **Local procedures win over generic text.** If the organisation's procedure is stricter than a general source, the entry follows the procedure and cites it.
7. **Nothing is derived from model output.** No suggestion produced by an AI model may be used as a source or as evidence for an approval.

## Verification record per entry

In addition to sources, the review trail of the entry records `reviewedBy` / `reviewedAt` (independent reviewer) and `approvedBy` / `approvedAt` (a different person). The library validator rejects an APPROVED entry that lacks a control, an Arabic name, a titled source, two different named people, or ordered dates; it cannot judge whether the content is right. That judgement is yours.
