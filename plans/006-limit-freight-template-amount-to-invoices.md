# 006 — Show the Freight Agency amount in words only on invoices

- **Status** — TODO
- **Commit** — `86faac2`
- **Priority** — High
- **Category** — Correctness
- **Finding and rule** — 5 · Beyond the scan
- **Scope** — One Freight Agency template branch and a focused browser assertion

## Problem

The Freight Agency template at `apps/web/src/features/review/verification/permit-draft-preview.tsx:1915` displays `TOTAL AMOUNT` for every document type.

```tsx
<div className="pt-3 space-y-0.5">
  <div className="text-[9pt] font-bold uppercase tracking-wider text-black">
    TOTAL AMOUNT:
  </div>
  <div className="text-[10pt] font-serif italic text-neutral-900 pl-4">
    &ldquo; {numberToWordsUSD(sheetTab === "inv" ? totalInvAmount : totalPlNw)} &rdquo;
  </div>
</div>
```

The fallback `totalPlNw` is packing-list net weight, as derived at `:528`. `numberToWordsUSD` applies to money, so the preview can turn a measured weight into a dollar amount.

## Target

```tsx
{sheetTab === "inv" && (
  <div className="pt-3 space-y-0.5">
    <div className="text-[9pt] font-bold uppercase tracking-wider text-black">
      TOTAL AMOUNT:
    </div>
    <div className="text-[10pt] font-serif italic text-neutral-900 pl-4">
      &ldquo; {numberToWordsUSD(totalInvAmount)} &rdquo;
    </div>
  </div>
)}
```

Packing List and Bill of Lading continue to show their existing cargo totals and units. The invoice uses the existing formatter and monetary total.

## Repository conventions and steps

1. Replace only the `Total Amount in Words` block inside the `freight_agency` branch. Follow the existing sheet-specific conditional rendering pattern in the Corporate template at `permit-draft-preview.tsx:2212`.
2. Extend `apps/web/e2e/verification-editor.spec.ts:188`, which uploads `verification-invoice.pdf`, `verification-packing.pdf` and `draft-bl-review.pdf`. Open `/review/{caseId}/verification` directly after analysis completes if the old test's **Verification** button locator fails. With Freight Agency selected, scope assertions to `[data-permit-print-sheet]`. On Invoice check the exact `TOTAL AMOUNT:` label and amount in words for the fixture's USD invoice. On Packing List and Bill of Lading check that the amount label and `US Dollars` sentence are absent and the cargo table remains visible. Return to Invoice and confirm the amount label returns. Use the existing `BL (Bill of Lading)` button and sheet marker to confirm that the correct print page is active.
3. Compare the Packing List and Bill of Lading numeric totals to the fixture's weight and package values, using the same formatting already expected by the template. Keep the other template coverage active.

## Boundaries

Use `/Users/kiddd/Development/shipping-agency-automate` and verify the source at the stated commit. Leave other templates, the currency formatter, general handling for non-USD invoice totals, source documents and generated permit workbooks outside this change. The user-facing change is the removal of the currency sentence from the two non-invoice sheets.

## Verification

- Run `pnpm --dir apps/web typecheck`, `pnpm --dir apps/web lint` and `pnpm --dir apps/web build`. Check changed files with `npx react-doctor@0.9.23 apps/web --scope changed --no-score --no-supply-chain`.
- Run `pnpm --dir apps/web exec playwright test e2e/verification-editor.spec.ts --grep "restores all three printable templates"` on an isolated local stack with synthetic staff credentials.
- Done when the Freight Agency invoice still spells out its monetary total and its Packing List and Bill of Lading keep their cargo totals without a currency sentence.
