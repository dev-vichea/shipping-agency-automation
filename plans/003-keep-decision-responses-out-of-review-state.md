# 003 — Refresh decision status without overwriting review state

- **Status** — DONE
- **Commit** — `86faac2`
- **Priority** — High
- **Category** — Correctness
- **Finding and rule** — 2, response side · Beyond the scan
- **Scope** — Review workspace, focused decision regression and architecture map

## Problem

`apps/web/src/features/review/document-review-workspace.tsx:139` expects every action to return a `StaffReview`.

```ts
async function updateReview(action: () => Promise<StaffReview>) {
  // …
  const review = await action();
  setRecent({ revision: analysis.revision, base: remoteId, review });
  // …
}
```

At `:161`, `decide` calls `updateReview` for three decision endpoints. Rejection and fallback approval return a decision result. Add to Processed returns an activity result. Neither has `changes`. The next render at `:68` calls `saved?.changes.map(...)` and can throw after the server has already committed the action. The backend response helpers are in `apps/api/src/shipping_ai/approvals/routes.py:74` and `:289`.

## Target

Extract the existing busy, error and refresh wrapper into a generic action runner. Only the existing review-save helper may populate `recent`.

```ts
async function runReviewAction<T>(
  action: () => Promise<T>,
  onSuccess?: (result: T) => void,
) {
  setSaving(true);
  setActionError("");
  try {
    const result = await action();
    onSuccess?.(result);
    startRefresh(() => router.refresh());
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Review update failed";
    setActionError(message);
    toast.error(message);
    throw error;
  } finally {
    setSaving(false);
  }
}

function updateReview(action: () => Promise<StaffReview>) {
  return runReviewAction(action, (review) => {
    setRecent({ revision: analysis.revision, base: remoteId, review });
  });
}
```

In `decide` change the outer call to `await runReviewAction(() => write<unknown>(…))`. Retain the existing endpoint selection, bodies and success toasts. Leave the separate `VerificationWorkspace.validateAndApprove` path intact.

## Repository conventions and steps

1. Apply the wrapper and change the one `decide` call. Keep the existing successful review snapshot update synchronous with the decision to refresh. The typed `StaffReview` write in `apps/web/src/features/review/verification/use-verification-review.ts:39` is the type boundary to follow.
2. In `apps/web/e2e/approval.spec.ts` add focused cases named with `decision response`. Use synthetic intake setup and avoid the retired document-tab locators from the existing long approval scenario. Attach a `pageerror` listener before interacting.
3. For one reviewed intake, open Audit & findings and submit Reject with a note. Assert the write succeeds, refreshed state is rejected, and the page emitted no exceptions. Confirm the persisted state on a fresh read.
4. Seed and approve a separate synthetic intake using the test API and the exact current review ID. Reopen the case, click Add to Processed and assert the API response and refreshed Processed state. Reload and verify the status persists. Check the approved review still has its prior corrections.
5. In `docs/architecture/frontend-map.md:71` document that decision writes refresh the workflow and only review writes update local staff-review state.

## Boundaries

Use `/Users/kiddd/Development/shipping-agency-automate` and apply after plan 002, which modifies the adjacent `saveReview` helper. Preserve review IDs, expected revision, validation, role permissions, toasts and pending behavior. Avoid a null guard around `changes` as the only fix. That would still leave a decision object stored as a staff review.

## Verification

- Run `pnpm --dir apps/web typecheck`, `pnpm --dir apps/web lint` and `pnpm --dir apps/web build`. Check the changed scope with `npx react-doctor@0.9.23 apps/web --scope changed --no-score --no-supply-chain`.
- Run `pnpm --dir apps/web exec playwright test e2e/approval.spec.ts --grep "decision response"` on an isolated stack with synthetic staff credentials. Keep Telegram disabled during the rejection test.
- Done when both decisions persist without a page error and only a real review response can replace the local review snapshot.
