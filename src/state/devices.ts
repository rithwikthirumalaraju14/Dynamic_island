/** Bluetooth devices and their battery (from Windows), with a one-time card when one runs low. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { isTauri } from "../lib/bridge";

export interface BtDevice {
  name: string;
  connected: boolean;
  battery: number | null;
  kind: "le" | "classic";
}

interface DevicesState {
  devices: BtDevice[];
  loaded: boolean;
}

export const useDevices = create<DevicesState>(() => ({ devices: [], loaded: false }));

/** Low means at or under this. */
export const LOW_BATTERY = 15;

export function startDeviceWatch(onLow: (d: BtDevice) => void, onChange?: (d: BtDevice, connected: boolean) => void) {
  if (!isTauri) return () => {};
  const warned = new Set<string>();
  let first = true;
  const apply = (devices: BtDevice[]) => {
    const before = new Set(useDevices.getState().devices.filter((d) => d.connected).map((d) => d.name));
    useDevices.setState({ devices, loaded: true });
    // Connected / disconnected since last time (not on the first reading at start-up).
    if (!first && onChange) {
      const now = new Set(devices.filter((d) => d.connected).map((d) => d.name));
      devices.forEach((d) => d.connected && !before.has(d.name) && onChange(d, true));
      before.forEach((n) => !now.has(n) && onChange(devices.find((d) => d.name === n) ?? { name: n, connected: false, battery: null, kind: "classic" }, false));
    }
    first = false;
    for (const d of devices) {
      const low = d.connected && d.battery !== null && d.battery <= LOW_BATTERY;
      if (low && !warned.has(d.name)) {
        warned.add(d.name);
        onLow(d);
      }
      // Charged back up: it may warn again next time.
      if (d.battery !== null && d.battery > LOW_BATTERY + 10) warned.delete(d.name);
    }
  };
  void invoke<BtDevice[]>("bluetooth_devices").then(apply).catch(() => useDevices.setState({ loaded: true }));
  const off = listen<BtDevice[]>("bluetooth://devices", (e) => apply(e.payload));
  return () => void off.then((f) => f());
}
