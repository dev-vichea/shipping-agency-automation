# 004 — Create dispatches from confirmed assignments

- **Status** — DONE
- **Commit** — `86faac2`
- **Priority** — High
- **Category** — Correctness
- **Finding and rule** — 3 · Beyond the scan
- **Scope** — Shared Fleet dispatch dialog, Vehicles and Import tracker entry points, focused browser coverage and architecture map

## Problem

At `apps/web/src/features/imports/import-shipment-tracker.tsx:114`, clicking `Dispatch Delivery Truck` calls `createDispatch` directly. The request submits literal truck, driver, phone, container and seal data. The registered assignment is stored by `apps/api/src/shipping_ai/fleet/routes.py:779`.

At `apps/web/src/features/fleet/fleet-vehicles-view.tsx:571`, the idle vehicle row constructs `<DispatchDialog trip={{ id: "", … }} />`. The shared dialog sets `const isEdit = !!trip` at `dispatch-dialog.tsx:26` and calls `updateDispatch(trip.id, payload)` at `:85`. Ordinary `New Dispatch` also initializes its inputs with literal examples at `:28–45`.

## Target

Keep one dispatch dialog. A persisted trip activates Edit. The create form accepts optional context from either entry point. Shipment context may supply the invoice, company, inbound direction and recorded ETA. Vehicle context may supply data from the selected vehicle. Staff enter or choose any missing fields before the create request.

In `dispatch-dialog.tsx`, add type `DispatchDefaults`, optional props `defaults?: DispatchDefaults` and `createTrigger?: React.ReactNode`, and implement this initialization in the form.

```tsx
type DispatchDefaults = Partial<Pick<
  DispatchTrip,
  "shipment_ref" | "company_name" | "direction" | "eta" |
  "truck_plate" | "driver_name" | "driver_phone"
>>;

const [shipmentRef, setShipmentRef] = useState(trip?.shipment_ref ?? defaults?.shipment_ref ?? "");
const [companyName, setCompanyName] = useState(trip?.company_name ?? defaults?.company_name ?? "");
const [direction, setDirection] = useState<DispatchTrip["direction"]>(
  trip?.direction ?? defaults?.direction ?? "inbound"
);
const [containerNo, setContainerNo] = useState(trip?.container_no ?? "");
const [sealNo, setSealNo] = useState(trip?.seal_no ?? "");
const [truckPlate, setTruckPlate] = useState(trip?.truck_plate ?? defaults?.truck_plate ?? "");
const [driverName, setDriverName] = useState(trip?.driver_name ?? defaults?.driver_name ?? "");
const [driverPhone, setDriverPhone] = useState(trip?.driver_phone ?? defaults?.driver_phone ?? "");
const [origin, setOrigin] = useState(trip?.origin ?? "");
const [destination, setDestination] = useState(trip?.destination ?? "");
const [milestone, setMilestone] = useState<DispatchTrip["milestone"]>(trip?.milestone ?? "dispatched");
const [eta, setEta] = useState(trip?.eta ?? defaults?.eta ?? "");
const [notes, setNotes] = useState(trip?.notes ?? "");
```

Keep `FormDialog` and its existing Edit trigger. Use `createTrigger ?? existingNewDispatchButton` in the create branch. Put the field state and form in a local `DispatchForm` component under `FormDialog`, mounted only while open. Pass `trip?.id ? trip : undefined` into the form. Route writes through the existing `createDispatch` and `updateDispatch` wrappers. On success, close the dialog and invoke `onSaved` once. Preserve the retry state while a submission fails.

Replace the idle Vehicles row's fake trip with this call.

```tsx
<DispatchDialog
  defaults={{
    truck_plate: v.plate_number,
    driver_name: v.assigned_driver_name ?? undefined,
    driver_phone: v.assigned_driver_name ? v.driver_phone ?? undefined : undefined,
  }}
  vehicles={vehicles}
  drivers={drivers}
  onSaved={refresh}
/>
```

Replace the import tracker's direct-write button with this call. The tracker still owns the predicted route.

```tsx
<DispatchDialog
  defaults={{
    shipment_ref: invoiceNo,
    company_name: company || consignee || "",
    direction: "inbound",
    eta: eta ?? undefined,
  }}
  createTrigger={
    <Button size="sm" className="gap-1.5 shadow-xs">
      <Truck className="h-3.5 w-3.5" aria-hidden />
      Dispatch Delivery Truck
    </Button>
  }
  onSaved={() => { void loadTrip(); }}
/>
```

## Repository conventions and steps

1. Use `apps/web/src/components/ui/form-dialog.tsx` for the trigger lifecycle. Keep `DispatchDialog` in Fleet. Keep the authorized same-origin `fetchVehicles` and `fetchDrivers` endpoints from `apps/web/src/features/fleet/fleet-api.ts:4`. Honor provided lists, including empty arrays. On open, load just the missing lists in one `Promise.all`. Display loading and an inline error with Retry if the fetch fails. Ignore late results after closure. Allow a later reopening to retry.
2. Give truck and driver selects an explicit empty option and `required`. Preserve the label associations. Use a real assigned driver and phone when available for the selected truck, otherwise clear the previous driver and phone. When a driver is chosen, set the corresponding phone from the list or clear it. On Edit, include the saved value as an option if a truck or driver is absent from the current directory, so legacy rows remain editable.
3. Before either mutation check that the trimmed invoice reference, truck, driver, container and seal are present. Keep the server payload keys at `dispatch-dialog.tsx:67`, the existing create trip-number convention and uppercase container and seal formatting. Keep optional ETA and notes nullable. Remove hard-coded values from state initialization. Example text in placeholders may remain.
4. Update the two callers above. Remove `creatingTrip`, `handleQuickDispatch` and its `createDispatch` import from `import-shipment-tracker.tsx`. Keep that component's existing milestone update and predicted route when no dispatch exists. Fleet Dispatches and Fleet Radar continue to use the shared dialog. An existing trip still uses PATCH with its original ID.
5. In `docs/architecture/frontend-map.md` update the `/imports/[id]` and Fleet dialog descriptions to record that the import route uses the Fleet assignment form and a confirmed POST.

## Boundaries

Use `/Users/kiddd/Development/shipping-agency-automate`. The Fleet API, dispatch database, authorization, vehicle matching, routing provider and past records stay outside this change. Use only a disposable stack containing synthetic vehicle, driver and import records. Verify the audited source before applying the plan.

## Verification

- Run `pnpm --dir apps/web typecheck`, `pnpm --dir apps/web lint` and `pnpm --dir apps/web build`. Check changed files with `npx react-doctor@0.9.23 apps/web --scope changed --no-score --no-supply-chain`.
- Extend `apps/web/e2e/fleet.spec.ts` with scenarios named `confirmed dispatch`. Reuse the existing synthetic login and vehicle creation, create one synthetic driver and use a synthetic approved import. Run `pnpm --dir apps/web exec playwright test e2e/fleet.spec.ts --grep "confirmed dispatch"`.
- Verify ordinary New Dispatch opens with empty shipment and assignment fields. On the idle vehicle row verify the plate is prefilled and that confirming POSTs once with the selected details. On an import without a dispatch, verify opening and cancelling the dialog sends zero mutations, then complete it and verify one POST with the real invoice, selected truck and driver, and entered container and seal. Reload and confirm the saved details. Edit that dispatch and verify one PATCH with its persisted ID. Simulate an option-loading failure and confirm Retry enables completion without a partial dispatch.
- Done when every create entry point submits only after confirmation and the values match the selected or entered assignment.
