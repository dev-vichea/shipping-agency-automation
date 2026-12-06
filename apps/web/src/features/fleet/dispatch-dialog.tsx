"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Edit2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { FormDialog } from "@/components/ui/form-dialog";
import { toast } from "@/lib/toast";
import type { DispatchTrip, Driver, Vehicle } from "@/lib/contracts";
import { createDispatch, fetchDrivers, fetchVehicles, updateDispatch } from "./fleet-api";

type DispatchDefaults = Partial<Pick<
  DispatchTrip,
  "shipment_ref" | "company_name" | "direction" | "eta" | "truck_plate" | "driver_name" | "driver_phone"
>>;

type Directory = { vehicles: Vehicle[]; drivers: Driver[] };

export function DispatchDialog({
  trip,
  vehicles,
  drivers,
  defaults,
  createTrigger,
  onSaved,
}: {
  trip?: DispatchTrip;
  vehicles?: Vehicle[];
  drivers?: Driver[];
  defaults?: DispatchDefaults;
  createTrigger?: ReactNode;
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pending = useRef(false);
  const editTrip = trip?.id ? trip : undefined;

  return (
    <FormDialog
      title={editTrip ? "Update Dispatch Trip" : "Create Dispatch / Haulage Trip"}
      description="Assign truck, driver, container, and seal numbers to transport cargo."
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending.current) setOpen(nextOpen);
      }}
      trigger={editTrip ? (
        <Button size="icon-xs" variant="ghost" title="Edit Dispatch" aria-label="Edit Dispatch">
          <Edit2 size={13} aria-hidden />
        </Button>
      ) : createTrigger ?? (
        <Button size="sm" className="gap-1.5">
          <Send size={15} aria-hidden /> New Dispatch
        </Button>
      )}
    >
      {open && (
        <DispatchDirectory vehicles={vehicles} drivers={drivers}>
          {(directory) => (
            <DispatchForm
              {...directory}
              trip={editTrip}
              defaults={defaults}
              onSaveStart={() => {
                if (pending.current) return false;
                pending.current = true;
                return true;
              }}
              onSaveFinish={() => {
                pending.current = false;
              }}
              onCancel={() => setOpen(false)}
              onSaved={() => {
                setOpen(false);
                onSaved?.();
              }}
            />
          )}
        </DispatchDirectory>
      )}
    </FormDialog>
  );
}

function DispatchDirectory({ vehicles, drivers, children }: {
  vehicles?: Vehicle[];
  drivers?: Driver[];
  children: (directory: Directory) => ReactNode;
}) {
  const [directory, setDirectory] = useState<Directory>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (vehicles && drivers) return;
    let active = true;
    void Promise.all([vehicles ?? fetchVehicles(), drivers ?? fetchDrivers()]).then(
      ([vehicleList, driverList]) => {
        if (active) setDirectory({ vehicles: vehicleList, drivers: driverList });
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => { active = false; };
  }, [vehicles, drivers, attempt]);

  const vehicleList = vehicles ?? directory?.vehicles;
  const driverList = drivers ?? directory?.drivers;
  if (vehicleList && driverList) return children({ vehicles: vehicleList, drivers: driverList });
  if (!error) return <p role="status">Loading trucks and drivers…</p>;
  return (
    <div className="flex items-center gap-3">
      <p role="alert" className="text-sm text-destructive">Could not load trucks and drivers.</p>
      <Button variant="outline" size="sm" onClick={() => {
        setError(false);
        setAttempt((previous) => previous + 1);
      }}>Retry</Button>
    </div>
  );
}

function DispatchForm({ trip, defaults, vehicles, drivers, onSaveStart, onSaveFinish, onCancel, onSaved }: Directory & {
  trip?: DispatchTrip;
  defaults?: DispatchDefaults;
  onSaveStart: () => boolean;
  onSaveFinish: () => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [shipmentRef, setShipmentRef] = useState(trip?.shipment_ref ?? defaults?.shipment_ref ?? "");
  const [companyName, setCompanyName] = useState(trip?.company_name ?? defaults?.company_name ?? "");
  const [direction, setDirection] = useState<"inbound" | "outbound">(
    trip?.direction ?? defaults?.direction ?? "inbound"
  );
  const [containerNo, setContainerNo] = useState(trip?.container_no ?? "");
  const [sealNo, setSealNo] = useState(trip?.seal_no ?? "");
  const [truckPlate, setTruckPlate] = useState(trip?.truck_plate ?? defaults?.truck_plate ?? "");
  const [driverName, setDriverName] = useState(trip?.driver_name ?? defaults?.driver_name ?? "");
  const [driverPhone, setDriverPhone] = useState(trip?.driver_phone ?? defaults?.driver_phone ?? "");
  const [origin, setOrigin] = useState(trip?.origin ?? "");
  const [destination, setDestination] = useState(
    trip?.destination ?? ""
  );
  const [milestone, setMilestone] = useState<
    "dispatched" | "gate_out" | "in_transit" | "at_factory" | "empty_returned"
  >(trip?.milestone ?? "dispatched");
  const [eta, setEta] = useState(trip?.eta ?? defaults?.eta ?? "");
  const [notes, setNotes] = useState(trip?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);

  const handleSelectTruck = (plate: string) => {
    setTruckPlate(plate);
    const matched = vehicles.find((v) => v.plate_number === plate);
    const assignedName = matched?.assigned_driver_name ?? "";
    const assignedDriver = drivers.find((driver) => driver.name === assignedName);
    setDriverName(assignedName);
    setDriverPhone(assignedName ? assignedDriver?.phone ?? matched?.driver_phone ?? "" : "");
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (![shipmentRef, truckPlate, driverName, containerNo, sealNo].every((value) => value.trim())) {
      toast.error("Enter a shipment reference, truck, driver, container, and seal.");
      return;
    }

    if (!onSaveStart()) return;
    setSubmitting(true);
    try {
      const payload: Partial<DispatchTrip> = {
        trip_number: trip?.trip_number ?? `TRIP-2026-${Math.floor(100 + Math.random() * 900)}`,
        shipment_ref: shipmentRef.trim(),
        company_name: companyName.trim(),
        direction,
        truck_plate: truckPlate.trim(),
        driver_name: driverName.trim(),
        driver_phone: driverPhone.trim(),
        container_no: containerNo.trim().toUpperCase(),
        seal_no: sealNo.trim().toUpperCase(),
        origin: origin.trim(),
        destination: destination.trim(),
        milestone,
        eta: eta.trim() || null,
        notes: notes.trim() || null,
      };

      if (trip) {
        await updateDispatch(trip.id, payload);
        toast.saved("Dispatch trip updated!");
      } else {
        await createDispatch(payload);
        toast.saved("New trip dispatched successfully!");
      }
      onSaved();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save dispatch");
    } finally {
      onSaveFinish();
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor="sref">Shipment / Invoice Ref *</Label>
          <Input
            id="sref"
            placeholder="e.g. RE2612049"
            value={shipmentRef}
            onChange={(e) => setShipmentRef(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cname">Client / Consignee</Label>
          <Input
            id="cname"
            placeholder="e.g. XIN CAI FU"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tdir">Direction</Label>
          <NativeSelect
            id="tdir"
            value={direction}
            onChange={(e) => setDirection(e.target.value as "inbound" | "outbound")}
          >
            <option value="inbound">Inbound · Import</option>
            <option value="outbound">Outbound · Export</option>
          </NativeSelect>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="cno">Container No (ISO 6346) *</Label>
          <Input
            id="cno"
            placeholder="e.g. TGHU1234567"
            value={containerNo}
            onChange={(e) => setContainerNo(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="sno">Seal No (Carrier / Bolt Seal) *</Label>
          <Input
            id="sno"
            placeholder="e.g. ML-KH84920"
            value={sealNo}
            onChange={(e) => setSealNo(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="tpl">Assigned Truck *</Label>
          <NativeSelect
            id="tpl"
            value={truckPlate}
            onChange={(e) => handleSelectTruck(e.target.value)}
            required
          >
            <option value="">Select a truck</option>
            {truckPlate && !vehicles.some((vehicle) => vehicle.plate_number === truckPlate) && (
              <option value={truckPlate}>{truckPlate}</option>
            )}
            {vehicles.map((v) => (
              <option key={v.id} value={v.plate_number}>
                {v.plate_number} ({v.vehicle_type} - {v.haulier_name})
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tdr">Assigned Driver *</Label>
          <NativeSelect
            id="tdr"
            value={driverName}
            onChange={(e) => {
              const name = e.target.value;
              setDriverName(name);
              setDriverPhone(drivers.find((driver) => driver.name === name)?.phone ?? "");
            }}
            required
          >
            <option value="">Select a driver</option>
            {driverName && !drivers.some((driver) => driver.name === driverName) && (
              <option value={driverName}>{driverName}</option>
            )}
            {drivers.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name} ({d.phone})
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="torg">Origin (Port / Border / Depot)</Label>
          <Input
            id="torg"
            placeholder="e.g. PAS (Sihanoukville Port)"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tdst">Destination (Factory / Warehouse)</Label>
          <Input
            id="tdst"
            placeholder="e.g. Xin Cai Fu Factory (Prey Sar, Dangkao, Phnom Penh)"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="tmil">Trip Milestone Status</Label>
          <NativeSelect
            id="tmil"
            value={milestone}
            onChange={(e) => setMilestone(e.target.value as "dispatched" | "gate_out" | "in_transit" | "at_factory" | "empty_returned")}
          >
            <option value="dispatched">Dispatched</option>
            <option value="gate_out">Port Gate-Out</option>
            <option value="in_transit">In Transit (Highway)</option>
            <option value="at_factory">At Factory (Unloading/Stuffing)</option>
            <option value="empty_returned">Empty Returned (Completed)</option>
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="teta">Expected Arrival (ETA)</Label>
          <Input
            id="teta"
            placeholder="e.g. Today, 17:00"
            value={eta}
            onChange={(e) => setEta(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="tnot">Dispatch Notes / Gate Pass Info</Label>
        <Input
          id="tnot"
          placeholder="e.g. Driver carries customs release permit and original B/L"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div className="flex justify-end gap-2 pt-3 border-t">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving…" : trip ? "Update Dispatch" : "Confirm & Dispatch"}
        </Button>
      </div>
    </form>
  );
}
