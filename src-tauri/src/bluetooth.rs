//! Bluetooth devices and their battery, the same numbers Windows Settings shows. Paired devices
//! are checked every few seconds; changes are pushed to the island as `bluetooth://devices`.
use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BtDevice {
    pub name: String,
    pub connected: bool,
    /// Percent, when the device reports it (usually only while connected).
    pub battery: Option<u8>,
    /// "le" for Bluetooth Low Energy (mice, keyboards…), "classic" for headphones and speakers.
    pub kind: String,
}

#[cfg(windows)]
fn scan() -> windows::core::Result<Vec<BtDevice>> {
    use std::collections::HashMap;
    use windows::core::{Interface, HSTRING};
    use windows::Devices::Bluetooth::{BluetoothDevice, BluetoothLEDevice};
    use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationKind};
    use windows::Foundation::IReference;
    use windows_collections::IIterable;

    const BATTERY: &str = "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";
    const CONNECTED: &str = "System.Devices.Aep.IsConnected";

    // Battery lives on the devices' driver nodes (BTHENUM / BTHLE), keyed here by name.
    let mut battery: HashMap<String, u8> = HashMap::new();
    let props = IIterable::<HSTRING>::from(vec![HSTRING::from(BATTERY)]);
    let aqs = HSTRING::from(r#"System.Devices.DeviceInstanceId:~<"BTHENUM\" OR System.Devices.DeviceInstanceId:~<"BTHLE\""#);
    if let Ok(nodes) = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(&aqs, &props, DeviceInformationKind::Device).and_then(|op| op.get()) {
        for d in nodes {
            let Ok(v) = d.Properties().and_then(|p| p.Lookup(&HSTRING::from(BATTERY))) else { continue };
            if let Ok(level) = v.cast::<IReference<u8>>().and_then(|r| r.Value()) {
                let name = d.Name().map(|n| n.to_string()).unwrap_or_default();
                battery.insert(name.to_lowercase(), level.min(100));
            }
        }
    }

    let mut out: Vec<BtDevice> = Vec::new();
    let props = IIterable::<HSTRING>::from(vec![HSTRING::from(CONNECTED)]);
    for (kind, selector) in [("classic", BluetoothDevice::GetDeviceSelectorFromPairingState(true)?), ("le", BluetoothLEDevice::GetDeviceSelectorFromPairingState(true)?)] {
        let Ok(list) = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(&selector, &props, DeviceInformationKind::AssociationEndpoint).and_then(|op| op.get()) else { continue };
        for d in list {
            let name = d.Name().map(|n| n.to_string()).unwrap_or_default();
            if name.trim().is_empty() || out.iter().any(|x| x.name == name) {
                continue;
            }
            let connected = d
                .Properties()
                .and_then(|p| p.Lookup(&HSTRING::from(CONNECTED)))
                .and_then(|v| v.cast::<IReference<bool>>())
                .and_then(|r| r.Value())
                .unwrap_or(false);
            let key = name.to_lowercase();
            // The driver node is sometimes named a little differently ("… Hands-Free"): match on the start too.
            let level = battery.get(&key).copied().or_else(|| battery.iter().find(|(k, _)| k.starts_with(&key)).map(|(_, v)| *v));
            out.push(BtDevice { name, connected, battery: level, kind: kind.into() });
        }
    }
    out.sort_by(|a, b| b.connected.cmp(&a.connected).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

#[cfg(not(windows))]
fn scan() -> Result<Vec<BtDevice>, ()> {
    Ok(vec![])
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        #[cfg(windows)]
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        let mut last: Option<Vec<BtDevice>> = None;
        loop {
            if let Ok(list) = scan() {
                if last.as_ref() != Some(&list) {
                    let _ = app.emit("bluetooth://devices", &list);
                    last = Some(list);
                }
            }
            // Often enough that connecting your earbuds shows within seconds; a scan is cheap.
            std::thread::sleep(Duration::from_secs(8));
        }
    });
}

/// The current list, for when the island starts.
#[tauri::command(async)]
pub fn bluetooth_devices() -> Vec<BtDevice> {
    #[cfg(windows)]
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
    }
    scan().unwrap_or_default()
}
