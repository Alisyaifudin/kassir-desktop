//! Android Keystore-backed secure storage plugin for Kassir.
//!
//! The token is encrypted with an AES-256-GCM key held in Android Keystore;
//! only the IV and ciphertext are written to app-private SharedPreferences.
//! The Rust side exposes the backend as plain functions because `sync_vault`
//! calls them from its keyring worker thread.

use serde::{Deserialize, Serialize};
use std::sync::OnceLock;
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    Manager,
};

const PLUGIN_IDENTIFIER: &str = "app.kassir.securestore";

#[derive(Clone)]
pub struct SecureStore {
    handle: PluginHandle<tauri::Wry>,
}

static GLOBAL: OnceLock<SecureStore> = OnceLock::new();

#[derive(Serialize)]
struct EmptyPayload {}

#[derive(Serialize)]
struct SetTokenPayload<'a> {
    token: &'a str,
}

#[derive(Deserialize)]
struct TokenResponse {
    token: Option<String>,
}

impl SecureStore {
    fn new(handle: PluginHandle<tauri::Wry>) -> Self {
        Self { handle }
    }

    fn get(&self) -> Result<Option<String>, String> {
        self.handle
            .run_mobile_plugin::<TokenResponse>("getToken", EmptyPayload {})
            .map(|response| response.token)
            .map_err(|error| format!("secure store read failed: {error}"))
    }

    fn set(&self, token: &str) -> Result<(), String> {
        self.handle
            .run_mobile_plugin::<serde_json::Value>("setToken", SetTokenPayload { token })
            .map(|_| ())
            .map_err(|error| format!("secure store write failed: {error}"))
    }

    fn delete(&self) -> Result<(), String> {
        self.handle
            .run_mobile_plugin::<serde_json::Value>("deleteToken", EmptyPayload {})
            .map(|_| ())
            .map_err(|error| format!("secure store delete failed: {error}"))
    }
}

pub fn init() -> TauriPlugin<tauri::Wry> {
    Builder::<tauri::Wry>::new("kassir-secure-store")
        .setup(|app, api| {
            let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "SecureStorePlugin")?;
            let store = SecureStore::new(handle);
            let _ = GLOBAL.set(store.clone());
            app.manage(store);
            Ok(())
        })
        .build()
}

fn global() -> Result<&'static SecureStore, String> {
    GLOBAL
        .get()
        .ok_or_else(|| "secure store plugin not initialized".to_string())
}

pub fn get_token() -> Result<Option<String>, String> {
    global()?.get()
}

pub fn set_token(token: &str) -> Result<(), String> {
    global()?.set(token)
}

pub fn delete_token() -> Result<(), String> {
    global()?.delete()
}
