# Harborway React implementation plans

These plans cover audit findings 1–5 against commit `86faac2`. Finding 2 has separate plans for the request and response defects.

| Order | Plan | Audit finding | Status | Dependency |
| --- | --- | --- | --- | --- |
| 1 | [Render Telegram drafts as plain text](001-render-telegram-preview-as-text.md) | 1 | DONE | None |
| 2 | [Send the current review ID with audit saves](002-send-review-id-with-audit-saves.md) | 2 | DONE | None |
| 3 | [Refresh decision status without overwriting review state](003-keep-decision-responses-out-of-review-state.md) | 2 | DONE | Apply 002 first because both edit the review workspace |
| 4 | [Create dispatches from confirmed assignments](004-use-real-assignments-for-dispatch.md) | 3 | DONE | None |
| 5 | [Show approved review values in the import print preview](005-preserve-reviewed-values-in-approved-previews.md) | 4 | DONE | None |
| 6 | [Show the Freight Agency amount in words only on invoices](006-limit-freight-template-amount-to-invoices.md) | 5 | TODO | None |

Run the behavior checks in a disposable Harborway stack with a synthetic staff account and synthetic shipment records. [Development setup](../docs/development.md#phase-3-staff-approval-and-reporting)

For scanner comparisons use React Doctor 0.9.23 with `--no-score --no-supply-chain`, matching the audit's local configuration. Compare changed diagnostics against the baseline. For full frontend regression checks retain the existing build, type check and lint steps.
