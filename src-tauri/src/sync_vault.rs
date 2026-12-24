//! Secure storage for the sync bearer token.
//!
//! The token used to travel from the webview to every Rust sync command and sit
//! in `store.json` in plaintext. This module is the one owner of the credential:
//! sync commands resolve it from here, and the frontend only ever receives
//! presence/storage metadata (never the stored value after it has been saved).
//!
//! # Storage layers
//!
//! * **OS keyring** — Windows Credential Manager, macOS Keychain, the Linux
//!   Secret Service through the pure-Rust `async-secret-service`/`zbus` backend,
//!   and Android Keystore (AES-256-GCM via the local secure-store plugin).
//!   All keyring calls run on a blocking worker, never on the Tauri main thread
//!   (the async Secret Service bridge otherwise deadlocks on its Tokio runtime).
//! * **Process memory** — the active session copy. It lets sync keep working
//!   when the keyring is unavailable, without silently persisting plaintext.
//! * **Legacy/opt-in plaintext in `store.json`** — never written by this module.
//!   The TypeScript vault policy orchestrates migration and the explicit
//!   insecure fallback; Rust only adopts the loaded value into memory and
//!   writes/verifies/deletes the OS keyring entry.
//!
//! # Write/verify/restore
//!
//! A keyring rotation reads the previous value first, writes the new one, then
//! reads it back. If the write or read-back fails, the previous value is put
//! back before the call returns an error, so a failed rotation never discards a
//! working token. Error values never contain the token or the keyring's raw
//! platform error (which could echo credential data).

use std::sync::{Arc, Mutex, MutexGuard};

use serde::Serialize;
use tauri::Manager;

#[cfg(not(target_os = "android"))]
use keyring::Entry;

/// Service/account under which the desktop stores its sync token.
#[cfg(not(target_os = "android"))]
const KEYRING_SERVICE: &str = "store.kassir.desktop";
#[cfg(not(target_os = "android"))]
const KEYRING_ACCOUNT: &str = "sync-token";

/// The store file the frontend writes through `tauri-plugin-store`.
const STORE_FILE: &str = "store.json";

/// A safe failure value crossing back to JavaScript. `message` never contains
/// the token or an underlying error chain.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultError {
    pub code: String,
    pub message: String,
}

impl VaultError {
    fn new(code: &str, message: &str) -> Self {
        Self {
            code: code.to_string(),
            message: message.to_string(),
        }
    }

    fn unavailable() -> Self {
        Self::new(
            "keyring_unavailable",
            "Penyimpanan aman sistem tidak dapat diakses.",
        )
    }

    fn failed() -> Self {
        Self::new(
            "keyring_failed",
            "Penyimpanan aman sistem menolak operasi token.",
        )
    }

    fn verification() -> Self {
        Self::new(
            "verification_failed",
            "Token gagal diverifikasi setelah disimpan ke penyimpanan aman.",
        )
    }

    fn bad_request(message: &str) -> Self {
        Self::new("bad_request", message)
    }
}

/// Presence and storage metadata returned to the frontend.
///
/// `storage`: `"os"`, `"memory"`, `"legacy"`, `"plaintext-optin"` or `"none"`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenStatus {
    pub stored: bool,
    pub storage: String,
    pub keyring_available: bool,
    pub message: Option<String>,
}

/// A platform credential backend, abstracted so tests never touch a real OS
/// keyring and so failure cases can be scripted deterministically.
pub trait TokenBackend: Send + Sync {
    /// `Ok(None)` means no entry exists; errors mean the store is unavailable
    /// or refused access.
    fn get(&self) -> Result<Option<String>, VaultError>;
    fn set(&self, token: &str) -> Result<(), VaultError>;
    fn delete(&self) -> Result<(), VaultError>;
}

/// The production backend: one OS keyring entry.
struct KeyringBackend;

// Android has no backend in the `keyring` crate (it falls back to a non-persistent
// mock), so use the local Android Keystore plugin instead. The token is encrypted
// with an AES-256-GCM key that never leaves Android Keystore; only ciphertext and
// IV are stored in app-private SharedPreferences.
#[cfg(target_os = "android")]
impl TokenBackend for KeyringBackend {
    fn get(&self) -> Result<Option<String>, VaultError> {
        kassir_secure_store::get_token().map_err(|error| {
            log::warn!("sync vault: Android secure store read failed: {error}");
            VaultError::unavailable()
        })
    }

    fn set(&self, token: &str) -> Result<(), VaultError> {
        kassir_secure_store::set_token(token).map_err(|error| {
            log::warn!("sync vault: Android secure store write failed: {error}");
            VaultError::failed()
        })
    }

    fn delete(&self) -> Result<(), VaultError> {
        kassir_secure_store::delete_token().map_err(|error| {
            log::warn!("sync vault: Android secure store delete failed: {error}");
            VaultError::unavailable()
        })
    }
}

#[cfg(not(target_os = "android"))]
impl KeyringBackend {
    fn entry() -> Result<Entry, VaultError> {
        Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT).map_err(|_| VaultError::failed())
    }
}

#[cfg(not(target_os = "android"))]
impl TokenBackend for KeyringBackend {
    fn get(&self) -> Result<Option<String>, VaultError> {
        match Self::entry()?.get_password() {
            Ok(token) => Ok(Some(token)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(VaultError::unavailable()),
        }
    }

    fn set(&self, token: &str) -> Result<(), VaultError> {
        Self::entry()?
            .set_password(token)
            .map_err(|_| VaultError::failed())
    }

    fn delete(&self) -> Result<(), VaultError> {
        match Self::entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err(VaultError::unavailable()),
        }
    }
}

struct VaultInner {
    loaded: bool,
    token: Option<String>,
    storage: String,
    keyring_available: bool,
    message: Option<String>,
}

impl Default for VaultInner {
    fn default() -> Self {
        Self {
            loaded: false,
            token: None,
            storage: "none".to_string(),
            keyring_available: false,
            message: None,
        }
    }
}

/// Tauri-managed token vault. Cheap to clone: all clones share the same memory
/// cache and backend.
#[derive(Clone)]
pub struct SyncTokenVaultState {
    inner: Arc<Mutex<VaultInner>>,
    backend: Arc<dyn TokenBackend>,
}

impl Default for SyncTokenVaultState {
    fn default() -> Self {
        Self::with_backend(Box::new(KeyringBackend))
    }
}

fn lock(inner: &Mutex<VaultInner>) -> MutexGuard<'_, VaultInner> {
    inner
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn status_of(inner: &VaultInner) -> TokenStatus {
    TokenStatus {
        stored: inner.token.is_some(),
        storage: inner.storage.clone(),
        keyring_available: inner.keyring_available,
        message: inner.message.clone(),
    }
}

impl SyncTokenVaultState {
    /// Constructs a vault over a custom backend. Production uses `default`;
    /// tests inject an in-memory backend.
    pub fn with_backend(backend: Box<dyn TokenBackend>) -> Self {
        Self {
            inner: Arc::new(Mutex::new(VaultInner::default())),
            backend: Arc::from(backend),
        }
    }

    /// Reads the OS keyring once and caches the active token in process memory.
    ///
    /// When an OS entry exists it wins over any session copy. When access
    /// fails, an already-adopted session token is preserved (so migration
    /// blocked by a locked keyring keeps working this run), while a first load
    /// reports `keyring_available: false` and no stored token.
    pub fn load(&self) -> TokenStatus {
        let mut inner = lock(&self.inner);
        inner.loaded = true;
        match self.backend.get() {
            Ok(Some(token)) => {
                inner.token = Some(token);
                inner.storage = "os".to_string();
                inner.keyring_available = true;
                inner.message = None;
            }
            Ok(None) => {
                inner.keyring_available = true;
                inner.message = None;
                if inner.storage == "os" || inner.token.is_none() {
                    inner.token = None;
                    inner.storage = "none".to_string();
                }
            }
            Err(error) => {
                inner.keyring_available = false;
                inner.message = Some(error.message);
                if inner.token.is_none() {
                    inner.storage = "none".to_string();
                }
            }
        }
        status_of(&inner)
    }

    /// Adopts a token loaded from a legacy/opt-in plaintext store into active
    /// process memory, without touching the OS keyring.
    pub fn adopt(&self, token: &str, source: &str) -> Result<TokenStatus, VaultError> {
        if token.trim().is_empty() {
            return Err(VaultError::bad_request("Token sinkronisasi kosong."));
        }
        if !matches!(source, "memory" | "legacy" | "plaintext-optin") {
            return Err(VaultError::bad_request(
                "Sumber penyimpanan token tidak dikenal.",
            ));
        }
        let mut inner = lock(&self.inner);
        inner.token = Some(token.to_string());
        inner.storage = source.to_string();
        inner.loaded = true;
        Ok(status_of(&inner))
    }

    /// Writes, verifies and (on failure) restores the OS keyring entry.
    pub fn store(&self, token: &str) -> Result<TokenStatus, VaultError> {
        if token.trim().is_empty() {
            return Err(VaultError::bad_request("Token sinkronisasi kosong."));
        }
        let mut inner = lock(&self.inner);
        self.store_locked(&mut inner, token)
    }

    /// Moves the active in-memory token into the OS keyring, used when the
    /// keyring becomes available after a session-only start.
    pub fn promote_memory(&self) -> Result<TokenStatus, VaultError> {
        let mut inner = lock(&self.inner);
        let Some(token) = inner.token.clone() else {
            return Ok(status_of(&inner));
        };
        self.store_locked(&mut inner, &token)
    }

    fn store_locked(&self, inner: &mut VaultInner, token: &str) -> Result<TokenStatus, VaultError> {
        // Read the old value before writing so a failed rotation can restore it.
        // A backend that cannot even be read is not safe to rotate.
        let previous = self.backend.get()?;
        if let Err(error) = self.backend.set(token) {
            self.restore(previous.as_deref());
            return Err(error);
        }
        match self.backend.get() {
            Ok(Some(actual)) if actual == token => {
                inner.token = Some(token.to_string());
                inner.storage = "os".to_string();
                inner.keyring_available = true;
                inner.message = None;
                inner.loaded = true;
                Ok(status_of(inner))
            }
            _ => {
                self.restore(previous.as_deref());
                Err(VaultError::verification())
            }
        }
    }

    fn restore(&self, previous: Option<&str>) {
        let result = match previous {
            Some(token) => self.backend.set(token),
            None => self.backend.delete(),
        };
        if result.is_err() {
            // Do not include the platform error: it could echo credential data.
            log::warn!("sync vault: previous keyring value could not be restored");
        }
    }

    /// Clears memory and deletes the OS keyring entry. Even when the OS delete
    /// fails, the in-memory copy is cleared and the status carries a warning so
    /// the caller can still remove legacy plaintext.
    pub fn clear(&self) -> TokenStatus {
        let mut inner = lock(&self.inner);
        inner.token = None;
        inner.storage = "none".to_string();
        inner.loaded = true;
        match self.backend.delete() {
            Ok(()) => {
                inner.message = None;
            }
            Err(error) => {
                inner.keyring_available = false;
                inner.message = Some(format!(
                    "Token di memori dihapus, tetapi penyimpanan aman sistem tidak dapat dibersihkan: {}",
                    error.message
                ));
            }
        }
        status_of(&inner)
    }

    /// The active token for Rust sync commands. Never serialized to the frontend.
    pub fn active_token(&self) -> Option<String> {
        lock(&self.inner).token.clone()
    }
}

// ============================================================================
// Commands
// ============================================================================

/// Runs a keyring operation on a dedicated OS thread, never on the Tokio
/// runtime threads. The Linux Secret Service backend (zbus blocking) runs its
/// own little Tokio current-thread runtime; calling it from inside a Tokio
/// blocking thread would risk nested-runtime deadlocks.
async fn run_vault_task<T: Send + 'static>(
    task: impl FnOnce() -> T + Send + 'static,
) -> Result<T, VaultError> {
    let (sender, receiver) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let _ = sender.send(task());
    });
    receiver.await.map_err(|_| VaultError::failed())
}

#[tauri::command]
pub async fn sync_token_load(
    state: tauri::State<'_, SyncTokenVaultState>,
) -> Result<TokenStatus, VaultError> {
    let vault = state.inner().clone();
    run_vault_task(move || vault.load()).await
}

#[tauri::command]
pub async fn sync_token_store(
    state: tauri::State<'_, SyncTokenVaultState>,
    token: String,
) -> Result<TokenStatus, VaultError> {
    let vault = state.inner().clone();
    run_vault_task(move || vault.store(&token)).await?
}

#[tauri::command]
pub async fn sync_token_promote_memory(
    state: tauri::State<'_, SyncTokenVaultState>,
) -> Result<TokenStatus, VaultError> {
    let vault = state.inner().clone();
    run_vault_task(move || vault.promote_memory()).await?
}

#[tauri::command]
pub fn sync_token_adopt(
    state: tauri::State<'_, SyncTokenVaultState>,
    token: String,
    source: String,
) -> Result<TokenStatus, VaultError> {
    state.adopt(&token, &source)
}

#[tauri::command]
pub async fn sync_token_clear(
    state: tauri::State<'_, SyncTokenVaultState>,
) -> Result<TokenStatus, VaultError> {
    let vault = state.inner().clone();
    run_vault_task(move || vault.clear()).await
}

/// Applies owner-only permissions to `store.json` on Unix after the explicit
/// plaintext fallback writes a token. Windows credentials are ACL-protected by
/// the OS and this is a no-op there.
#[tauri::command]
pub fn sync_token_secure_store_file(app: tauri::AppHandle) -> Result<(), VaultError> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        let dir = app
            .path()
            .app_data_dir()
            .map_err(|_| VaultError::failed())?;
        let path = dir.join(STORE_FILE);
        let metadata = std::fs::metadata(&path).map_err(|_| {
            VaultError::new(
                "store_file_missing",
                "Berkas store.json belum tersedia untuk mengatur izin.",
            )
        })?;
        let mut permissions = metadata.permissions();
        permissions.set_mode(0o600);
        std::fs::set_permissions(&path, permissions).map_err(|_| {
            VaultError::new(
                "store_file_permission_failed",
                "Izin aman untuk store.json tidak dapat diterapkan.",
            )
        })?;
        Ok(())
    }
    #[cfg(not(unix))]
    {
        let _ = app;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[derive(Default)]
    struct MockState {
        token: Option<String>,
        unavailable: bool,
        fail_set: bool,
        fail_delete: bool,
        fail_get_after_set: bool,
        corrupt_readback: bool,
    }

    struct MockBackend {
        state: Mutex<MockState>,
        gets: AtomicUsize,
        sets: AtomicUsize,
        deletes: AtomicUsize,
    }

    impl MockBackend {
        fn new(token: Option<&str>) -> Self {
            Self {
                state: Mutex::new(MockState {
                    token: token.map(str::to_string),
                    ..MockState::default()
                }),
                gets: AtomicUsize::new(0),
                sets: AtomicUsize::new(0),
                deletes: AtomicUsize::new(0),
            }
        }
    }

    impl TokenBackend for MockBackend {
        fn get(&self) -> Result<Option<String>, VaultError> {
            self.gets.fetch_add(1, Ordering::SeqCst);
            let state = self.state.lock().unwrap();
            if state.unavailable {
                return Err(VaultError::unavailable());
            }
            if state.corrupt_readback {
                return Ok(Some("not-the-token".to_string()));
            }
            Ok(state.token.clone())
        }

        fn set(&self, token: &str) -> Result<(), VaultError> {
            self.sets.fetch_add(1, Ordering::SeqCst);
            let mut state = self.state.lock().unwrap();
            if state.fail_set || state.unavailable {
                return Err(VaultError::failed());
            }
            state.token = Some(token.to_string());
            state.corrupt_readback = state.fail_get_after_set;
            Ok(())
        }

        fn delete(&self) -> Result<(), VaultError> {
            self.deletes.fetch_add(1, Ordering::SeqCst);
            let mut state = self.state.lock().unwrap();
            if state.fail_delete {
                return Err(VaultError::unavailable());
            }
            state.token = None;
            Ok(())
        }
    }

    fn vault_with(token: Option<&str>) -> (SyncTokenVaultState, Arc<MockBackend>) {
        let backend = Arc::new(MockBackend::new(token));
        struct Shared(Arc<MockBackend>);
        impl TokenBackend for Shared {
            fn get(&self) -> Result<Option<String>, VaultError> {
                self.0.get()
            }
            fn set(&self, token: &str) -> Result<(), VaultError> {
                self.0.set(token)
            }
            fn delete(&self) -> Result<(), VaultError> {
                self.0.delete()
            }
        }
        let vault = SyncTokenVaultState::with_backend(Box::new(Shared(backend.clone())));
        (vault, backend)
    }

    #[test]
    fn load_reports_none_and_keyring_availability() {
        let (vault, _) = vault_with(None);
        let status = vault.load();
        assert!(!status.stored);
        assert_eq!(status.storage, "none");
        assert!(status.keyring_available);
    }

    #[test]
    fn load_keeps_os_token_only_in_memory_for_sync() {
        let (vault, _) = vault_with(Some("kst_secure"));
        let status = vault.load();
        assert!(status.stored);
        assert_eq!(status.storage, "os");
        assert_eq!(vault.active_token().as_deref(), Some("kst_secure"));
    }

    #[test]
    fn store_writes_reads_back_and_updates_memory() {
        let (vault, backend) = vault_with(None);
        let status = vault.store("kst_new").unwrap();
        assert_eq!(status.storage, "os");
        assert_eq!(vault.active_token().as_deref(), Some("kst_new"));
        assert_eq!(
            backend.state.lock().unwrap().token.as_deref(),
            Some("kst_new")
        );
    }

    #[test]
    fn rotation_failure_preserves_the_previous_os_token_and_memory_token() {
        let (vault, backend) = vault_with(Some("kst_old"));
        vault.load();
        backend.state.lock().unwrap().fail_set = true;

        let error = vault.store("kst_new").unwrap_err();
        assert_eq!(error.code, "keyring_failed");
        assert_eq!(
            backend.state.lock().unwrap().token.as_deref(),
            Some("kst_old")
        );
        assert_eq!(vault.active_token().as_deref(), Some("kst_old"));
    }

    #[test]
    fn verification_failure_restores_the_previous_token() {
        let (vault, backend) = vault_with(Some("kst_old"));
        vault.load();
        backend.state.lock().unwrap().fail_get_after_set = true;

        let error = vault.store("kst_new").unwrap_err();
        assert_eq!(error.code, "verification_failed");
        assert_eq!(
            backend.state.lock().unwrap().token.as_deref(),
            Some("kst_old")
        );
        assert_eq!(vault.active_token().as_deref(), Some("kst_old"));
    }

    #[test]
    fn first_write_verification_failure_deletes_the_partial_entry() {
        let (vault, backend) = vault_with(None);
        backend.state.lock().unwrap().fail_get_after_set = true;

        let error = vault.store("kst_new").unwrap_err();
        assert_eq!(error.code, "verification_failed");
        backend.state.lock().unwrap().fail_get_after_set = false;
        assert_eq!(backend.state.lock().unwrap().token, None);
        assert_eq!(vault.active_token(), None);
    }

    #[test]
    fn unavailable_keyring_load_does_not_expose_a_token() {
        let (vault, backend) = vault_with(Some("kst_old"));
        backend.state.lock().unwrap().unavailable = true;
        let status = vault.load();
        assert!(!status.stored);
        assert!(!status.keyring_available);
        assert_eq!(status.storage, "none");
        assert!(status.message.is_some());
        assert!(!status.message.unwrap().contains("kst_"));
    }

    #[test]
    fn adopt_keeps_legacy_or_optin_token_in_memory_without_os_write() {
        let (vault, backend) = vault_with(None);
        let before = backend.sets.load(Ordering::SeqCst);
        let status = vault.adopt("kst_legacy", "legacy").unwrap();
        assert!(status.stored);
        assert_eq!(status.storage, "legacy");
        assert_eq!(backend.sets.load(Ordering::SeqCst), before);
        assert_eq!(vault.active_token().as_deref(), Some("kst_legacy"));
    }

    #[test]
    fn adopt_rejects_unknown_sources_and_empty_tokens() {
        let (vault, _) = vault_with(None);
        assert!(vault.adopt("", "memory").is_err());
        assert!(vault.adopt("kst", "os").is_err());
    }

    #[test]
    fn clear_removes_memory_and_keyring_entry() {
        let (vault, backend) = vault_with(Some("kst_old"));
        vault.load();
        let status = vault.clear();
        assert!(!status.stored);
        assert_eq!(status.storage, "none");
        assert_eq!(backend.state.lock().unwrap().token, None);
        assert_eq!(vault.active_token(), None);
    }

    #[test]
    fn clear_with_unavailable_backend_still_clears_memory_and_warns() {
        let (vault, backend) = vault_with(Some("kst_old"));
        vault.load();
        backend.state.lock().unwrap().fail_delete = true;
        let status = vault.clear();
        assert!(!status.stored);
        assert_eq!(status.storage, "none");
        assert!(!status.keyring_available);
        assert!(status.message.is_some());
        assert!(!status.message.unwrap().contains("kst_"));
    }

    #[test]
    fn promote_memory_moves_session_token_to_os_and_verifies() {
        let (vault, backend) = vault_with(None);
        vault.adopt("kst_session", "memory").unwrap();
        let status = vault.promote_memory().unwrap();
        assert_eq!(status.storage, "os");
        assert_eq!(
            backend.state.lock().unwrap().token.as_deref(),
            Some("kst_session")
        );
    }

    #[test]
    fn failed_promote_preserves_session_token() {
        let (vault, backend) = vault_with(None);
        vault.adopt("kst_session", "memory").unwrap();
        backend.state.lock().unwrap().fail_set = true;
        let error = vault.promote_memory().unwrap_err();
        assert_eq!(error.code, "keyring_failed");
        assert_eq!(vault.active_token().as_deref(), Some("kst_session"));
    }

    #[test]
    fn errors_never_include_the_token() {
        let (vault, backend) = vault_with(Some("kst_secret_value"));
        vault.load();
        backend.state.lock().unwrap().fail_set = true;
        let error = vault.store("kst_secret_value_next").unwrap_err();
        assert!(!error.message.contains("kst_secret"));
        assert!(!error.code.contains("kst_secret"));
    }
}
