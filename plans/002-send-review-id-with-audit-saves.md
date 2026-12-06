# 002 — Send the current review ID with audit saves

- **Status** — DONE
- **Commit** — `86faac2`
- **Priority** — High
- **Category** — Correctness
- **Finding and rule** — 2, request side · Beyond the scan
- **Scope** — Review workspace, focused audit regression and architecture map

## Problem

`apps/web/src/features/review/document-review-workspace.tsx:157` builds the request for Save resolution, Request correction and Clear request without the required prior review ID.

```ts
async function saveReview(draft: ReviewDraft) {
  return updateReview(() => write(`${path}/review`, { ...draft, expected_revision: analysis.revision }));
}
```

`apps/api/src/shipping_ai/approvals/review.py:95` declares `expected_review_id: UUID | None` without a default. The request must contain a UUID or explicit null. `apps/api/src/shipping_ai/approvals/routes.py:238` compares it to the latest review under a lock.

## Target

```ts
async function saveReview(draft: ReviewDraft) {
  return updateReview(() =>
    write<StaffReview>(`${path}/review`, {
      ...draft,
      expected_revision: analysis.revision,
      expected_review_id: saved?.id ?? null,
    })
  );
}
```

`saved` at `document-review-workspace.tsx:61` resolves the current local response or the active server review. The ID must come from the same `saved` snapshot used to build `draft` in the audit handlers at `:483–493`. Repeating a save after a 409 must start from a refreshed review and a newly built draft.

## Repository conventions and steps

1. Apply the target in `saveReview`. Keep draft fields first and the revision and review ID last. Follow the request used by `apps/web/src/features/review/verification/use-verification-review.ts:39`.
2. Extend or isolate the audit portion of `apps/web/e2e/approval.spec.ts:125`. Reach the drawer directly through `Audit & findings` on a synthetic analyzed case. Choose a resolvable issue from `GET /api/v1/intakes/{case}/review` and use its existing visible label and `Save resolution`. Verify the response persists the note and sends null on the first save.
3. On the same case, request a correction using a nonempty note, then clear it. Verify each outgoing `expected_review_id` equals the previous response ID and `request_correction` in the response matches the action. Use the current controls in `apps/web/src/features/review/staff-review.tsx:109`, independent of retired document tabs.
4. With the page holding an old review ID, create a newer review using the test's authorized local request context. Attempt the audit action and confirm 409, a visible error and the newer review ID still present in a fresh GET. Reload and confirm the action can be saved against the refreshed review.
5. Update the `Inline editor, audit/suggestions, useVerificationReview` row in `docs/architecture/frontend-map.md:70` to record that the audit request sends the revision and prior review ID.

## Boundaries

Use `/Users/kiddd/Development/shipping-agency-automate`. If the cited save path or API contract has drifted, report it before applying this plan. Keep the API model, concurrency validation, review permissions and Verification save queue intact. Plan 003 covers the separate decision-response issue and should follow this change.

## Verification

- Run `pnpm --dir apps/web typecheck`, `pnpm --dir apps/web lint` and `pnpm --dir apps/web build`. Check changed code with `npx react-doctor@0.9.23 apps/web --scope changed --no-score --no-supply-chain`.
- Against an isolated local stack with synthetic staff credentials, run `pnpm --dir apps/web exec playwright test e2e/approval.spec.ts --grep "audit actions"` after naming the focused test accordingly.
- Done when the first audit save includes an explicit null ID, later actions use the latest displayed ID, all three actions persist, and a stale save preserves the newer review.
