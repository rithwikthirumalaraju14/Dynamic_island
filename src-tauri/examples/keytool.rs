//! The author's license-key tool. Runs on your PC only; the private key never goes in the repo.
//!
//!   cargo run --example keytool -- gen
//!       makes the key pair: private key in D:\My-Island-Keys\license.key, prints the public key
//!       to paste into src/license.rs (PUBLIC_KEY_HEX)
//!   cargo run --example keytool -- make --kind team --name "Grandeur team" [--expires 2027-01-31]
//!       prints a license key to give out (kind: team or pro)
//!   cargo run --example keytool -- check <key>
//!       says whether a key is valid for the app as built
//!
//! `--key <path>` picks another private-key file.

#[path = "../src/license.rs"]
mod license;

use ed25519_dalek::SigningKey;
use std::{env, fs, path::PathBuf, process::exit};

const DEFAULT_KEY: &str = r"D:\My-Island-Keys\license.key";

fn flag(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1).cloned())
}

fn load(path: &str) -> SigningKey {
    let text = fs::read_to_string(path).unwrap_or_else(|e| {
        eprintln!("can't read the private key at {path}: {e}\nrun `keytool gen` first");
        exit(1)
    });
    let bytes: Vec<u8> = (0..text.trim().len())
        .step_by(2)
        .filter_map(|i| u8::from_str_radix(&text.trim()[i..i + 2], 16).ok())
        .collect();
    let seed: [u8; 32] = bytes.try_into().unwrap_or_else(|_| {
        eprintln!("{path} isn't a license private key");
        exit(1)
    });
    SigningKey::from_bytes(&seed)
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let key_path = flag(&args, "--key").unwrap_or_else(|| DEFAULT_KEY.to_string());
    match args.first().map(String::as_str) {
        Some("gen") => {
            if PathBuf::from(&key_path).exists() {
                eprintln!("{key_path} already exists. Not overwriting it: keys made with the old one would stop working.");
                exit(1);
            }
            let mut seed = [0u8; 32];
            getrandom::fill(&mut seed).expect("no random numbers");
            let sk = SigningKey::from_bytes(&seed);
            fs::write(&key_path, license::hex(&seed)).expect("can't write the key file");
            println!("Private key saved to {key_path}  (back it up; never share it or put it in the repo)");
            println!("Public key, for src/license.rs:\n\n    pub const PUBLIC_KEY_HEX: &str = \"{}\";", license::hex(sk.verifying_key().as_bytes()));
        }
        Some("make") => {
            let kind = flag(&args, "--kind").unwrap_or_else(|| "team".into());
            let name = flag(&args, "--name").unwrap_or_else(|| "team".into());
            if !matches!(kind.as_str(), "pro" | "team") || name.contains('|') {
                eprintln!("--kind must be pro or team, and --name can't contain |");
                exit(1);
            }
            let expires = flag(&args, "--expires");
            let mut id = [0u8; 4];
            getrandom::fill(&mut id).expect("no random numbers");
            let key = license::make(&load(&key_path), &kind, &name, expires.as_deref(), &license::hex(&id));
            println!("{key}");
            eprintln!("\nkind {kind} · for {name} · expires {} · id {}", expires.as_deref().unwrap_or("never"), license::hex(&id));
        }
        Some("check") => {
            let info = license::check(args.get(1).map(String::as_str).unwrap_or(""));
            println!("{info:#?}");
        }
        _ => eprintln!("usage: keytool gen | make --kind team|pro --name \"...\" [--expires YYYY-MM-DD] | check <key>"),
    }
}
