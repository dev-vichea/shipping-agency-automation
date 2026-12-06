# 001 — Render Telegram drafts as plain text

- **Status** — DONE
- **Commit** — `86faac2`
- **Priority** — High
- **Category** — Security
- **Finding and rule** — 1 · `react-doctor/dangerous-html-sink`
- **Scope** — Telegram preview component and one focused browser regression

## Problem

In `apps/web/src/features/integrations/connector-forms.tsx:222`, `TelegramSendForm` renders the message as HTML.

```tsx
<div
  className="whitespace-pre-wrap break-words font-sans text-xs sm:text-[13px] leading-relaxed text-foreground select-text"
  dangerouslySetInnerHTML={{ __html: preview.message }}
/>
```

The authenticated preview route at `apps/api/src/shipping_ai/integrations/routes.py:420` returns `draft_notification` text from `format_summary`. This is plain text that includes shipment data, as shown in `apps/api/src/shipping_ai/integrations/telegram.py:487` and `:542`. Browser interpretation of that string as HTML is unintended.

## Target

Use the structured React rendering recommended by `react-doctor rules explain react-doctor/dangerous-html-sink`. The endpoint already provides a text string, so React can render it as a text child. The existing whitespace class preserves its line breaks.

```tsx
<div className="whitespace-pre-wrap break-words font-sans text-xs sm:text-[13px] leading-relaxed text-foreground select-text">
  {preview.message}
</div>
```

## Repository conventions and steps

1. Replace only the preview body. Follow the existing text-child rendering of the preview's button names in the same component at `connector-forms.tsx:229`.
2. Keep the form submit request at `:209` with its existing `recipient_id`, `revision` and `payload_hash`. Keep the preview action labels and the recipient authorization checkbox.
3. Add a focused regression in `apps/web/e2e/telegram.spec.ts` using the synthetic staff setup and workbook from `apps/web/e2e/approval.spec.ts`. Create a synthetic workspace and upload the workbook. Wait for the analysis and open the case as workspace administrator. Click **Share draft** to open the **Telegram draft notification** sheet, defined in `apps/web/src/features/review/review-case.tsx:32`. Read `GET /api/v1/intakes/{case}/telegram` using the same test context and compare its `message` with the exact preview text, including line breaks. Assert that the preview element contains text and has no element children. Leave the send form unsubmitted.

## Boundaries

Use the repository at `/Users/kiddd/Development/shipping-agency-automate`. If the cited component or API differs from the commit above, report the drift before applying the plan. Preserve the backend formatter, payload hash, recipient eligibility, revision checks and deduplication. Use an isolated stack with external integrations disabled.

## Verification

- From the repository root run `pnpm --dir apps/web typecheck`, `pnpm --dir apps/web lint` and `pnpm --dir apps/web build`.
- Run `npx react-doctor@0.9.23 apps/web --scope changed --no-score --no-supply-chain`. Confirm the preview diagnostic disappears and the changed scope introduces no new diagnostics.
- Run `pnpm --dir apps/web exec playwright test e2e/telegram.spec.ts --grep "draft preview"` against the local isolated stack with `SHIPPING_E2E_EMAIL` and `SHIPPING_E2E_PASSWORD` set.
- Done when the browser displays the preview as literal text and the send request code remains byte-for-byte unchanged.
