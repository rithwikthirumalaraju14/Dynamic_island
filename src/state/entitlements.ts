/**
 * What this install is allowed to do: the one place that answers "is this feature allowed?".
 *
 * - `remote.json` (on the author's domain, fetched by Rust) says when Pro starts, which features
 *   are Pro, the lowest supported version and any blocked license ids.
 * - A license key (offline, checked by Rust) unlocks Pro: the team's shared key, or a paying
 *   customer's.
 *
 * Nothing is locked until `proLockDate` has passed AND the feature is listed in `proFeatures`;
 * both start empty, so today everything is free. To gate something, wrap it:
 *   const pro = useFeature("clip-history-long");   // true = allowed
 */
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { create } from "zustand";
import { isTauri } from "../lib/bridge";
import { persist } from "../lib/persist";

export interface RemoteConfig {
  /** From this date (YYYY-MM-DD) the Pro features need a license. */
  proLockDate?: string;
  /** Feature ids that are Pro. Empty until chosen. */
  proFeatures?: string[];
  /** Versions below this must update before use. */
  minVersion?: string;
  /** A short note shown with the update prompt. */
  message?: string;
  /** Blocked license ids (a key that spread beyond its owner). */
  revoked?: string[];
  /** Show the "enter license key" box to everyone (once Pro is on sale). */
  showUnlock?: boolean;
}

export interface LicenseInfo {
  valid: boolean;
  kind: string;
  name: string;
  expires: string | null;
  id: string;
  reason: string | null;
}

interface EntitlementState {
  key: string;
  license: LicenseInfo | null;
  /** The last remote settings that arrived (kept for offline use). */
  remote: RemoteConfig;
  remoteAt: number;
  appVersion: string;
  /** Checks and stores a key. Returns what was found (valid or not); only valid keys are kept. */
  setKey: (key: string) => Promise<LicenseInfo>;
  clearKey: () => void;
  refresh: () => Promise<void>;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Compares dotted versions ("0.9.1" vs "1.0.0"); a pre-release suffix is ignored. */
export function compareVersions(a: string, b: string): number {
  const n = (v: string) => v.split("-")[0].split(".").map((x) => parseInt(x, 10) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Keeps only the fields we know, with the right types, whatever the file says. */
function clean(raw: unknown): RemoteConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : undefined);
  const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  return {
    proLockDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.proLockDate)) ? String(r.proLockDate) : undefined,
    proFeatures: list(r.proFeatures),
    minVersion: /^\d+(\.\d+){0,2}/.test(String(r.minVersion)) ? String(r.minVersion) : undefined,
    message: str(r.message),
    revoked: list(r.revoked),
    showUnlock: r.showUnlock === true,
  };
}

export const useEntitlements = create<EntitlementState>((set) => ({
  key: "",
  license: null,
  remote: {},
  remoteAt: 0,
  appVersion: "",
  setKey: async (key) => {
    const info = isTauri
      ? await invoke<LicenseInfo>("license_check", { key })
      : ({ valid: false, kind: "", name: "", expires: null, id: "", reason: "keys only work in the app" } as LicenseInfo);
    if (info.valid) set({ key: key.trim(), license: info });
    return info;
  },
  clearKey: () => set({ key: "", license: null }),
  refresh: async () => {
    if (!isTauri) return;
    try {
      const text = await invoke<string>("remote_config");
      set({ remote: clean(JSON.parse(text)), remoteAt: Date.now() });
    } catch {
      // Offline or the file isn't there yet: carry on with the last one we had.
    }
  },
}));

/** A license counts only if it's genuine, unexpired and not on the blocked list. */
export function hasPro(s: Pick<EntitlementState, "license" | "remote">): boolean {
  const l = s.license;
  return !!l && l.valid && !s.remote.revoked?.includes(l.id) && (!l.expires || l.expires >= today());
}

/** The rule itself, on a snapshot: free unless the feature is Pro AND the lock date has passed. */
export function allowed(s: Pick<EntitlementState, "license" | "remote">, feature: string): boolean {
  const { proFeatures, proLockDate } = s.remote;
  if (!proFeatures?.includes(feature)) return true;
  if (!proLockDate || today() < proLockDate) return true;
  return hasPro(s);
}

export const isAllowed = (feature: string) => allowed(useEntitlements.getState(), feature);
export const useFeature = (feature: string) => useEntitlements((s) => allowed(s, feature));

/** This version is below the minimum the author set: it must update. */
export const useMustUpdate = () =>
  useEntitlements((s) => !!s.remote.minVersion && !!s.appVersion && compareVersions(s.appVersion, s.remote.minVersion) < 0);

export const hydrateEntitlements = () =>
  persist(useEntitlements, {
    key: "entitlements",
    version: 1,
    pick: (s) => ({ key: s.key, remote: s.remote, remoteAt: s.remoteAt }),
    apply: (d) => d,
  });

/** Loads the saved key and settings, then refreshes the remote file now and every 12 hours. */
export function startEntitlements() {
  void getVersion().then((appVersion) => useEntitlements.setState({ appVersion })).catch(() => {});
  const { key, setKey, refresh } = useEntitlements.getState();
  if (key) {
    // Re-check the saved key (it may have expired since); drop it only if it's no longer genuine.
    void setKey(key).then((info) => !info.valid && useEntitlements.setState({ license: info.reason === "expired" ? info : null }));
  }
  void refresh();
  const t = setInterval(() => void refresh(), 12 * 3_600_000);
  return () => clearInterval(t);
}
