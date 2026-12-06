import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { DispatchTrip, ImportDetail, ReviewAnalysis, StaffReview } from "../src/lib/contracts";

test("staff register a fleet vehicle and keep access to driver and dispatch forms", async ({ page }) => {
  const email = process.env.SHIPPING_E2E_EMAIL;
  const password = process.env.SHIPPING_E2E_PASSWORD;
  if (!email || !password) throw new Error("Configure the local E2E staff account.");

  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Operations overview" })).toBeVisible();

  await page.goto("/fleet");
  const plate = `TEST-${randomUUID().slice(0, 8)}`;
  const vehicle = page.getByRole("dialog", { name: "Register New Vehicle" });
  await page.getByRole("button", { name: "Add Vehicle" }).click();
  await vehicle.getByLabel("Truck Head Plate").fill(plate);
  const save = () => page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/v1/fleet/vehicles" && response.request().method() === "POST",
  );
  const created = save();
  await vehicle.getByRole("button", { name: "Save Vehicle" }).click();
  expect((await created).status()).toBe(201);
  await expect(vehicle).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: plate })).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("row").filter({ hasText: plate })).toHaveCount(1);

  await page.getByRole("button", { name: "Add Vehicle" }).click();
  await vehicle.getByLabel("Truck Head Plate").fill(plate);
  const duplicate = save();
  await vehicle.getByRole("button", { name: "Save Vehicle" }).click();
  expect((await duplicate).status()).toBe(409);
  await expect(vehicle).toBeVisible();
  await expect(page.getByRole("alert", { includeHidden: true }).filter({ hasText: "already exists" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/fleet/drivers");
  await expect(page.getByRole("heading", { name: "Drivers Directory" })).toBeVisible();
  await page.getByRole("button", { name: "Add Driver" }).click();
  await expect(page.getByRole("dialog").getByLabel("Full Name")).toBeVisible();

  await page.goto("/fleet/dispatches");
  await expect(page.getByRole("heading", { name: "Active Dispatch Trips" })).toBeVisible();
  await page.getByRole("button", { name: "New Dispatch" }).click();
  await expect(page.getByRole("dialog").getByLabel("Shipment / Invoice Ref")).toBeVisible();
});

async function approveFixtureImport(page: Page): Promise<ImportDetail> {
  const filename = "supplier-review.xlsx";
  const bytes = await readFile(resolve("../api/tests/fixtures", filename));
  const documents = new FormData();
  documents.set("provider_message_id", randomUUID());
  documents.append("files", new File([new Uint8Array(bytes)], filename));
  const receipt = await page.request.post("/api/v1/intakes/simulate", { multipart: documents });
  expect(receipt.ok(), await receipt.text()).toBe(true);
  const { case_id: caseId } = await receipt.json();
  const path = `/api/v1/intakes/${caseId}`;
  const analysis = async (): Promise<ReviewAnalysis> => (await page.request.get(`${path}/analysis`)).json();
  await expect.poll(async () => (await analysis()).state, { timeout: 30_000 }).toBe("available");
  const current = await analysis();
  const packing = current.extractions.find(({ role }) => role === "packing_list");
  const item = packing?.items[0];
  if (!packing || !item) throw new Error("The fixture needs a packing-list row.");
  const saved = await page.request.post(`${path}/review`, {
    data: {
      expected_revision: current.revision,
      expected_review_id: null,
      corrections: [
        { name: "quantity", value: "12" },
        { name: "unit_price", value: "2.50", currency: "USD" },
      ].map((correction) => ({
        document_id: packing.document_id,
        role: packing.role,
        row: item.row,
        note: "Verified against the synthetic invoice.",
        ...correction,
      })),
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const review: StaffReview = await saved.json();
  expect(review.blockers).toEqual([]);
  const approved = await page.request.post(`${path}/approve`, {
    data: { expected_revision: current.revision, review_id: review.id, notes: "Approved synthetic dispatch fixture." },
  });
  expect(approved.ok(), await approved.text()).toBe(true);
  const { import_id: importId } = await approved.json();
  return (await page.request.get(`/api/v1/imports/${importId}`)).json();
}

test("confirmed dispatch uses the selected assignment in Fleet and Imports", async ({ page }) => {
  const email = process.env.SHIPPING_E2E_EMAIL;
  const password = process.env.SHIPPING_E2E_PASSWORD;
  if (!email || !password) throw new Error("Configure the synthetic E2E staff account.");
  const origin = process.env.SHIPPING_E2E_URL ?? "http://localhost:3000";
  await page.context().setExtraHTTPHeaders({ Origin: origin });
  for (const pattern of ["https://telegram.org/**", "https://*.tile.openstreetmap.org/**", "https://router.project-osrm.org/**"]) {
    await page.route(pattern, (route) => route.abort());
  }
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Operations overview" })).toBeVisible();

  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const workspace = await page.request.post("/api/v1/workspaces", { data: { name: `Dispatch ${suffix}` } });
  expect(workspace.ok(), await workspace.text()).toBe(true);
  const driverName = `Synthetic Driver ${suffix}`;
  const phone = "8555550100";
  const driver = await page.request.post("/api/v1/fleet/drivers", { data: { name: driverName, phone } });
  expect(driver.ok(), await driver.text()).toBe(true);
  const { id: driverId } = await driver.json();
  const plate = `TEST ${suffix}`;
  const vehicle = await page.request.post("/api/v1/fleet/vehicles", {
    data: { plate_number: plate, assigned_driver_id: driverId, assigned_driver_name: driverName, driver_phone: phone },
  });
  expect(vehicle.ok(), await vehicle.text()).toBe(true);

  const writes: string[] = [];
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith("/api/v1/fleet/dispatches") && ["POST", "PATCH"].includes(request.method())) {
      writes.push(`${request.method()} ${pathname}`);
    }
  });
  const createDialog = page.getByRole("dialog", { name: "Create Dispatch / Haulage Trip" });
  const formRef = createDialog.getByLabel("Shipment / Invoice Ref");
  const truck = createDialog.getByLabel("Assigned Truck");
  const driverChoice = createDialog.getByLabel("Assigned Driver");
  const fillCargo = async (container: string, seal: string) => {
    await createDialog.getByLabel("Container No").fill(container);
    await createDialog.getByLabel("Seal No").fill(seal);
  };
  const confirm = async (): Promise<DispatchTrip> => {
    const [response] = await Promise.all([
      page.waitForResponse((entry) => new URL(entry.url()).pathname === "/api/v1/fleet/dispatches" && entry.request().method() === "POST"),
      createDialog.getByRole("button", { name: "Confirm & Dispatch" }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(201);
    await expect(createDialog).toBeHidden();
    return response.json();
  };

  await page.goto("/fleet/dispatches");
  await page.getByRole("button", { name: "New Dispatch" }).click();
  await expect(formRef).toHaveValue("");
  await expect(truck).toHaveValue("");
  await expect(driverChoice).toHaveValue("");
  await createDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(writes).toEqual([]);

  await page.goto("/fleet");
  const vehicleRow = page.getByRole("row").filter({ hasText: plate });
  await vehicleRow.getByRole("button", { name: "New Dispatch" }).click();
  await expect(truck).toHaveValue(plate);
  await expect(driverChoice).toHaveValue(driverName);
  const vehicleReference = `VEHICLE-${suffix}`;
  await formRef.fill(vehicleReference);
  await fillCargo("abcd1234567", "vehicle-seal");
  expect(await confirm()).toMatchObject({
    shipment_ref: vehicleReference, truck_plate: plate, driver_name: driverName,
    driver_phone: phone, container_no: "ABCD1234567", seal_no: "VEHICLE-SEAL",
  });

  const record = await approveFixtureImport(page);
  await page.goto(`/imports/${record.id}`);
  const fromImport = page.getByRole("button", { name: "Dispatch Delivery Truck" });
  await fromImport.click();
  await expect(formRef).toHaveValue(record.invoice_no);
  await createDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(writes).toEqual(["POST /api/v1/fleet/dispatches"]);

  await page.route("**/api/v1/fleet/drivers", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await fromImport.click();
  await expect(createDialog.getByRole("alert")).toContainText("Could not load");
  expect(writes).toHaveLength(1);
  await createDialog.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(formRef).toHaveValue(record.invoice_no);
  await truck.selectOption(plate);
  await driverChoice.selectOption(driverName);
  await fillCargo("efgh7654321", "import-seal");
  const dispatch = await confirm();
  expect(dispatch).toMatchObject({
    shipment_ref: record.invoice_no, company_name: record.company, truck_plate: plate,
    driver_name: driverName, driver_phone: phone, container_no: "EFGH7654321", seal_no: "IMPORT-SEAL",
  });
  await expect(fromImport).toBeHidden();
  await page.reload();
  await expect(page.getByText(plate, { exact: false }).first()).toBeVisible();

  await page.goto("/fleet/dispatches");
  await page.getByRole("row").filter({ hasText: record.invoice_no }).getByRole("button", { name: "Edit Dispatch" }).click();
  const edit = page.getByRole("dialog", { name: "Update Dispatch Trip" });
  await expect(edit.getByLabel("Assigned Truck")).toHaveValue(plate);
  await edit.getByLabel("Seal No").fill("edited-seal");
  const [saved] = await Promise.all([
    page.waitForResponse((entry) => new URL(entry.url()).pathname === `/api/v1/fleet/dispatches/${dispatch.id}` && entry.request().method() === "PATCH"),
    edit.getByRole("button", { name: "Update Dispatch", exact: true }).click(),
  ]);
  expect(saved.ok(), await saved.text()).toBe(true);
  expect(await saved.json()).toMatchObject({ id: dispatch.id, seal_no: "EDITED-SEAL", truck_plate: plate });
  expect(writes).toEqual([
    "POST /api/v1/fleet/dispatches", "POST /api/v1/fleet/dispatches", `PATCH /api/v1/fleet/dispatches/${dispatch.id}`,
  ]);
});
