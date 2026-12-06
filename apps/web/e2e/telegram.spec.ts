import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { ReviewAnalysis, TelegramPreview } from "../src/lib/contracts";

test("a Telegram rejection link keeps the exact review and workspace through sign-in and initializes the Mini App", async ({ page }) => {
  const caseId = randomUUID();
  const workspaceId = randomUUID();
  const reviewId = randomUUID();
  const deepLink = `/open/${caseId}?workspace=${workspaceId}&revision=2&review=${reviewId}&decision=reject`;

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(deepLink);
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  const signIn = new URL(page.url());
  expect(signIn.pathname).toBe("/login");
  expect(signIn.searchParams.get("next")).toBe(deepLink);

  await expect.poll(async () => {
    return page.evaluate(() => (window as unknown as { Telegram?: { WebApp?: { isExpanded?: boolean } } }).Telegram?.WebApp?.isExpanded);
  }).toBe(true);
});

test("the Telegram draft preview preserves the notification as plain text", async ({ page }) => {
  const email = process.env.SHIPPING_E2E_EMAIL;
  const password = process.env.SHIPPING_E2E_PASSWORD;
  if (!email || !password) throw new Error("Configure a synthetic staff account for browser tests.");

  const origin = process.env.SHIPPING_E2E_URL ?? "http://localhost:3000";
  await page.route("https://telegram.org/**", (route) => route.abort());
  await page.context().setExtraHTTPHeaders({ Origin: origin });
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Operations overview" })).toBeVisible();

  const workspace = await page.request.post("/api/v1/workspaces", {
    data: { name: `Telegram preview ${randomUUID().slice(0, 8)}` },
  });
  expect(workspace.ok()).toBe(true);

  // Shipment text can include entity text copied verbatim from supplier records.
  const companyName = "River Freight &amp; Parts";
  const company = await page.request.post("/api/v1/companies", {
    data: { name: companyName },
  });
  expect(company.ok()).toBe(true);

  const files = new FormData();
  files.set("company_id", (await company.json()).id);
  files.set("provider_message_id", randomUUID());
  for (const name of ["supplier-review.xlsx", "draft-bl-review.pdf"]) {
    const bytes = await readFile(resolve("../api/tests/fixtures", name));
    files.append("files", new File([new Uint8Array(bytes)], name));
  }
  const receipt = await page.request.post("/api/v1/intakes/simulate", { multipart: files });
  expect(receipt.ok()).toBe(true);
  const caseId: string = (await receipt.json()).case_id;
  const path = `/api/v1/intakes/${caseId}`;
  await expect.poll(async () => {
    const analysis: ReviewAnalysis = await (await page.request.get(`${path}/analysis`)).json();
    return analysis.state;
  }, { timeout: 30_000 }).toBe("available");

  const notification = await page.request.get(`${path}/telegram`);
  expect(notification.ok()).toBe(true);
  const { message }: TelegramPreview = await notification.json();
  expect(message).toContain(companyName);
  expect(message).toContain("\n");

  await page.goto(`/review/${caseId}`);
  await page.getByRole("button", { name: "Share draft" }).click();
  const share = page.getByRole("dialog", { name: "Telegram draft notification" });
  const preview = share.getByText(message, { exact: true });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS("white-space", "pre-wrap");
  expect(await preview.textContent()).toBe(message);
  expect(await preview.evaluate((element) => element.childElementCount)).toBe(0);
});
