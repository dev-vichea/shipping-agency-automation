# 005 — Show approved review values in the import print preview

- **Status** — DONE
- **Commit** — `86faac2`
- **Priority** — High
- **Category** — Correctness
- **Finding and rule** — 4 · Beyond the scan
- **Scope** — Import route data, approved print preview, one browser regression and architecture map

## Problem

The import route already loads `workflow` at `apps/web/src/app/(workspace)/imports/[id]/page.tsx:29`, but passes `workflow={workflow}` to `ImportDetailView` without filling its separate `saved` prop. There is a second omission at `apps/web/src/features/imports/import-document-review.tsx:579`.

```tsx
invoiceExt={invoiceExt}
packingExt={packingExt}
blExt={blExt}
selectedMaster={selectedMaster}
mappings={saved?.mappings ?? []}
candidates={saved?.candidates ?? analysis?.candidates ?? []}
```

`PermitDraftPreview` checks `reviewedFields` first at `apps/web/src/features/review/verification/permit-draft-preview.tsx:323`. Without the map it uses extracted values. Verification supplies the map at `verification-workspace.tsx:1595`.

## Target

In the import route, add `StaffReview` to its type imports. Replace the current `permitPending` lookup with the following and pass `saved={saved}` to `ImportDetailView`. The workflow decision includes `review_id` and `import_id` from `apps/api/src/shipping_ai/approvals/routes.py:166`. Use the linked approved review when present and the current workflow review for older or draft records without a review ID.

```tsx
const approval = workflow?.decisions.find(
  (event) => event.scope === "intake" &&
    event.decision === "approved" &&
    event.import_id === record.id
);
const permitPending = approval?.permit_pending;
const currentReview = workflow?.review ?? null;
let saved = currentReview;
if (record.intake_case_id && approval?.review_id && approval.review_id !== currentReview?.id) {
  saved = await api<StaffReview>(
    `/intakes/${record.intake_case_id}/review/${approval.review_id}`
  );
}
```

`ImportDetailView` already passes its `saved` prop to `ImportDocumentReview` at `:252`. In `import-document-review.tsx` import `reviewKey` from `@/features/review/staff-review`, add the map after the local state declarations, and pass `reviewedFields={reviewedFields}` beside `mappings`.

```tsx
const reviewedFields = useMemo(
  () => new Map(saved?.changes.map(({ edit, after }) => [reviewKey(edit), after])),
  [saved]
);
```

## Repository conventions and steps

1. Follow the existing authenticated server loader, and the same review key used in `apps/web/src/features/review/document-review-workspace.tsx:68`. When the linked review is already present, make zero additional requests. If the linked review must be loaded, let the existing route error handling cover a failed read so the approved preview cannot silently substitute another review.
2. Pass the review through the existing `saved` prop and the preview's existing `reviewedFields` prop. Leave the source-document tab and original download linked to archived originals. Preserve the no-review preview fallback for legacy imports and drafts.
3. Add a focused test to `apps/web/e2e/approval.spec.ts` named `approved preview keeps staff corrections`. Use its synthetic origin header and workspace setup. Save a review with an invoice description correction and a separate packing-list header correction that the preview consumes. Approve the exact saved review ID using the test API after clearing ordinary review blockers. Use the resulting import ID to open `/imports/{id}?tab=documents` and verify the printable sheet identified by `[data-permit-print-sheet]` uses the staff values. Open PL and check its independent correction. Assert the original values still appear in the extraction or are retrievable from the source.
4. Add an uncorrected field assertion so partial reviews keep extracted values in other cells. Update the `/imports/[id]` row in `docs/architecture/frontend-map.md:48` with the approved-review lookup and preview value precedence.

## Boundaries

Use `/Users/kiddd/Development/shipping-agency-automate` and verify the files against the commit above before applying. The existing XLSX permit builder, CDC matching policy, print layouts, source files and import tables are outside this change. Use the already saved staff review, without writing a second review during rendering.

## Verification

- Run `pnpm --dir apps/web typecheck`, `pnpm --dir apps/web lint` and `pnpm --dir apps/web build`. Check changed files with `npx react-doctor@0.9.23 apps/web --scope changed --no-score --no-supply-chain`.
- Run `pnpm --dir apps/web exec playwright test e2e/approval.spec.ts --grep "approved preview keeps staff corrections"` with synthetic credentials against the isolated local stack.
- Done when approved invoice and packing previews show the same confirmed values as Verification, and uncorrected fields and original documents retain their existing behavior.
