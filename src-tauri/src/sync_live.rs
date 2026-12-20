//! Persistent live-sync WebSocket transport (`/v2/live`).
//!
//! # What this owns
//!
//! The app keeps one long-lived WebSocket open to `{base}/v2/live`. The server
//! sends `hello`, `changed`, `resync` and `ping` frames; the client sends only
//! `pong`. This module owns the connection and its retry/backoff/heartbeat
//! policy. It does not move rows: a `changed` frame becomes a `sync-live-hint`
//! event and the normal v2 pull/merge path wakes for that group; a `resync`
//! wakes a full catch-up (used after an in-process admin data wipe).
//!
//! # Why the handshake identity lives here
//!
//! Every HTTP request already carries `X-Kassir-Client-Id` through
//! [`crate::sync::SyncState::client_id`] and the shared `RequestIdentity`. The
//! WebSocket handshake sends the same process-stable id (plus the same device
//! and version identity headers), so the server can correlate the live socket
//! with the pushes that came from this app process.
//!
//! # State and cancellation
//!
//! [`LiveState`] holds a generation counter and the current task handle.
//! `sync_live_start` increments the generation, aborts the old task and spawns a
//! new connect loop; `sync_live_stop` increments the generation, aborts, and
//! emits a `stopped` state event. The generation is checked before every emit
//! and before sleeping, so a task being replaced can never publish stale state
//! over its successor.

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::net::TcpStream;
use tokio::time::{sleep, timeout};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::{header, HeaderName, HeaderValue};
use tokio_tungstenite::tungstenite::{Error as WsError, Message};
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

use crate::sync::{header_safe, trim_base, user_agent, valid_group, SyncState};
use crate::sync_vault::SyncTokenVaultState;

const STATE_EVENT: &str = "sync-live-state";
const HINT_EVENT: &str = "sync-live-hint";
const RESYNC_EVENT: &str = "sync-live-resync";

/// A dead TCP path should not hold the connect loop forever.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);

/// The server pings every 25 s and drops a silent client after 75 s. Requiring a
/// frame within 70 s detects a half-open socket before the server has to.
const READ_INACTIVITY: Duration = Duration::from_secs(70);

/// Backoff bounds for transient failures, in milliseconds.
const BACKOFF_MIN_MS: u64 = 1_000;
const BACKOFF_MAX_MS: u64 = 30_000;

type LiveSocket = WebSocketStream<MaybeTlsStream<TcpStream>>;
type SharedInner = Arc<Mutex<LiveInner>>;

// ============================================================================
// Managed state
// ============================================================================

struct LiveInner {
    generation: u64,
    task: Option<tauri::async_runtime::JoinHandle<()>>,
}

impl Default for LiveInner {
    fn default() -> Self {
        Self {
            generation: 0,
            task: None,
        }
    }
}

/// Tauri-managed handle for the live-sync task.
#[derive(Clone, Default)]
pub struct LiveState {
    inner: SharedInner,
}

fn lock_live(inner: &SharedInner) -> MutexGuard<'_, LiveInner> {
    inner
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn is_current(inner: &SharedInner, generation: u64) -> bool {
    lock_live(inner).generation == generation
}

// ============================================================================
// Events
// ============================================================================

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LiveStateEvent {
    state: &'static str,
    attempt: u32,
    retry_in_ms: Option<u64>,
    message: Option<String>,
}

impl LiveStateEvent {
    fn new(
        state: &'static str,
        attempt: u32,
        retry_in_ms: Option<u64>,
        message: Option<String>,
    ) -> Self {
        Self {
            state,
            attempt,
            retry_in_ms,
            message,
        }
    }
}

#[derive(Clone, Serialize)]
struct LiveHintEvent {
    group: String,
    seq: Option<i64>,
}

#[derive(Clone, Serialize)]
struct LiveResyncEvent {
    reason: Option<String>,
}

fn emit_state(
    app: &AppHandle,
    inner: &SharedInner,
    generation: u64,
    event: LiveStateEvent,
) -> bool {
    if !is_current(inner, generation) {
        return false;
    }
    if let Err(error) = app.emit(STATE_EVENT, event) {
        log::warn!("sync live: gagal mengirim status: {error}");
    }
    true
}

// ============================================================================
// Commands
// ============================================================================

/// Starts (or restarts) the persistent `/v2/live` connection.
///
/// Idempotent while a connection is already running: the old task is aborted
/// first and a fresh connect loop starts at attempt 0.
#[tauri::command]
pub fn sync_live_start(
    app: AppHandle,
    sync_state: tauri::State<'_, SyncState>,
    vault: tauri::State<'_, SyncTokenVaultState>,
    live: tauri::State<'_, LiveState>,
    base_url: String,
    device_id: String,
) -> Result<(), String> {
    let token = vault
        .active_token()
        .filter(|token| !token.trim().is_empty())
        .ok_or_else(|| {
            "Token sinkronisasi belum diatur. Isi di Pengaturan → Sinkronisasi.".to_string()
        })?;
    let client_id = sync_state.client_id().to_string();
    let inner = live.inner.clone();
    let mut slot = lock_live(&inner);
    slot.generation = slot.generation.wrapping_add(1);
    let generation = slot.generation;
    if let Some(old) = slot.task.take() {
        old.abort();
    }
    let task = tauri::async_runtime::spawn(run_live(
        app,
        inner.clone(),
        generation,
        client_id,
        base_url,
        token,
        device_id,
    ));
    slot.task = Some(task);
    Ok(())
}

/// Stops the persistent connection and tells the frontend it is stopped.
#[tauri::command]
pub fn sync_live_stop(app: AppHandle, live: tauri::State<'_, LiveState>) -> Result<(), String> {
    let inner = live.inner.clone();
    let mut slot = lock_live(&inner);
    slot.generation = slot.generation.wrapping_add(1);
    if let Some(task) = slot.task.take() {
        task.abort();
    }
    // Emit before releasing the generation lock so a concurrently starting
    // task cannot publish a newer state ahead of this `stopped` event.
    let _ = app.emit(STATE_EVENT, LiveStateEvent::new("stopped", 0, None, None));
    Ok(())
}

// ============================================================================
// Connect loop
// ============================================================================

enum SessionEnd {
    Retry(String),
    Unauthorized(String),
    Unsupported(String),
    /// The task's generation was superseded (restart/stop); emit nothing.
    Stale,
}

async fn run_live(
    app: AppHandle,
    inner: SharedInner,
    generation: u64,
    client_id: String,
    base_url: String,
    token: String,
    device_id: String,
) {
    let mut attempt: u32 = 0;
    loop {
        if !is_current(&inner, generation) {
            return;
        }

        let end = match live_url(&base_url) {
            Ok(url) => match build_request(&app, &url, &token, &client_id, &device_id) {
                Ok(request) => match timeout(CONNECT_TIMEOUT, connect_async(request)).await {
                    Ok(Ok((ws, _response))) => {
                        if !emit_state(
                            &app,
                            &inner,
                            generation,
                            LiveStateEvent::new("connecting", attempt, None, None),
                        ) {
                            return;
                        }
                        run_session(ws, &app, &inner, generation, &mut attempt).await
                    }
                    Ok(Err(WsError::Http(response))) => {
                        let status = response.status().as_u16();
                        match status {
                            401 | 403 => SessionEnd::Unauthorized(
                                "Token sinkronisasi ditolak server".to_string(),
                            ),
                            404 | 405 | 426 => SessionEnd::Unsupported(
                                "Server tidak mendukung sinkronisasi langsung".to_string(),
                            ),
                            _ => SessionEnd::Retry(format!(
                                "Server membalas HTTP {status} saat membuka koneksi langsung"
                            )),
                        }
                    }
                    Ok(Err(error)) => SessionEnd::Retry(ws_error_message(&error)),
                    Err(_) => SessionEnd::Retry("Waktu koneksi langsung habis".to_string()),
                },
                Err(end) => end,
            },
            Err(message) => SessionEnd::Unsupported(message),
        };

        match end {
            SessionEnd::Stale => return,
            SessionEnd::Unauthorized(message) => {
                let _ = emit_state(
                    &app,
                    &inner,
                    generation,
                    LiveStateEvent::new("unauthorized", attempt, None, Some(message)),
                );
                return;
            }
            SessionEnd::Unsupported(message) => {
                let _ = emit_state(
                    &app,
                    &inner,
                    generation,
                    LiveStateEvent::new("unsupported", attempt, None, Some(message)),
                );
                return;
            }
            SessionEnd::Retry(message) => {
                attempt = attempt.saturating_add(1);
                let delay = backoff_ms(attempt);
                if !emit_state(
                    &app,
                    &inner,
                    generation,
                    LiveStateEvent::new("reconnecting", attempt, Some(delay), Some(message)),
                ) {
                    return;
                }
                sleep(Duration::from_millis(delay)).await;
                if !is_current(&inner, generation) {
                    return;
                }
            }
        }
    }
}

async fn run_session(
    mut ws: LiveSocket,
    app: &AppHandle,
    inner: &SharedInner,
    generation: u64,
    attempt: &mut u32,
) -> SessionEnd {
    let mut hello = false;

    loop {
        if !is_current(inner, generation) {
            return SessionEnd::Stale;
        }

        let message = match timeout(READ_INACTIVITY, ws.next()).await {
            Err(_) => {
                return SessionEnd::Retry("Koneksi langsung tidak aktif".to_string());
            }
            Ok(None) => {
                return SessionEnd::Retry("Koneksi langsung terputus".to_string());
            }
            Ok(Some(Err(error))) => return SessionEnd::Retry(ws_error_message(&error)),
            Ok(Some(Ok(message))) => message,
        };

        match message {
            Message::Text(text) => {
                let Ok(frame) = serde_json::from_str::<serde_json::Value>(text.as_str()) else {
                    continue;
                };
                let Some(kind) = frame.get("t").and_then(|value| value.as_str()) else {
                    continue;
                };

                match kind {
                    "hello" => {
                        let version = frame.get("v").and_then(|value| value.as_i64());
                        if version != Some(1) {
                            return SessionEnd::Unsupported(
                                "Versi protokol sinkronisasi langsung tidak didukung".to_string(),
                            );
                        }
                        if !hello {
                            hello = true;
                            if !emit_state(
                                app,
                                inner,
                                generation,
                                LiveStateEvent::new("connected", *attempt, None, None),
                            ) {
                                return SessionEnd::Stale;
                            }
                            *attempt = 0;
                        }
                    }
                    "changed" => {
                        let Some(group) = frame.get("g").and_then(|value| value.as_str()) else {
                            continue;
                        };
                        if !valid_group(group) {
                            continue;
                        }
                        let seq = frame.get("s").and_then(|value| value.as_i64());
                        if is_current(inner, generation) {
                            let _ = app.emit(
                                HINT_EVENT,
                                LiveHintEvent {
                                    group: group.to_string(),
                                    seq,
                                },
                            );
                        }
                    }
                    "resync" => {
                        // Any resync reason is a full catch-up: unknown future
                        // reasons are treated the same rather than dropped.
                        let reason = resync_reason(&frame);
                        if is_current(inner, generation) {
                            let _ = app.emit(RESYNC_EVENT, LiveResyncEvent { reason });
                        }
                    }
                    "ping" => {
                        if let Err(error) = ws.send(Message::text("{\"t\":\"pong\"}")).await {
                            return SessionEnd::Retry(ws_error_message(&error));
                        }
                    }
                    _ => {}
                }
            }
            Message::Ping(payload) => {
                if let Err(error) = ws.send(Message::Pong(payload)).await {
                    return SessionEnd::Retry(ws_error_message(&error));
                }
            }
            Message::Close(frame) => {
                let code = frame.map(|close| u16::from(close.code));
                return match code {
                    Some(4001) => SessionEnd::Unauthorized(
                        "Akses sinkronisasi langsung dicabut server".to_string(),
                    ),
                    Some(1001) => {
                        SessionEnd::Retry("Server memulai ulang koneksi langsung".to_string())
                    }
                    Some(1013) => SessionEnd::Retry("Server sedang sibuk atau lambat".to_string()),
                    Some(code) => {
                        SessionEnd::Retry(format!("Koneksi langsung ditutup server ({code})"))
                    }
                    None => SessionEnd::Retry("Koneksi langsung ditutup server".to_string()),
                };
            }
            _ => {}
        }
    }
}

// ============================================================================
// URL, handshake, backoff
// ============================================================================

/// `{base}/v2/live`, with `http`→`ws` and `https`→`wss`.
fn live_url(base_url: &str) -> Result<reqwest::Url, String> {
    let base = trim_base(base_url);
    if base.is_empty() {
        return Err("Alamat server sinkronisasi kosong".to_string());
    }

    let base_parsed = reqwest::Url::parse(base)
        .map_err(|_| "Alamat server sinkronisasi tidak valid".to_string())?;
    if base_parsed.query().is_some() || base_parsed.fragment().is_some() {
        return Err("Alamat server sinkronisasi tidak valid".to_string());
    }

    let parsed = reqwest::Url::parse(&format!("{base}/v2/live"))
        .map_err(|_| "Alamat server sinkronisasi tidak valid".to_string())?;
    if parsed.host_str().is_none() {
        return Err("Alamat server sinkronisasi tidak memiliki host".to_string());
    }

    let ws_text = match parsed.scheme() {
        "http" => parsed.as_str().replacen("http://", "ws://", 1),
        "https" => parsed.as_str().replacen("https://", "wss://", 1),
        other => {
            return Err(format!(
                "Skema alamat server sinkronisasi tidak didukung: {other}"
            ));
        }
    };
    reqwest::Url::parse(&ws_text).map_err(|_| "Alamat server sinkronisasi tidak valid".to_string())
}

fn build_request(
    app: &AppHandle,
    url: &reqwest::Url,
    token: &str,
    client_id: &str,
    device_id: &str,
) -> Result<tokio_tungstenite::tungstenite::http::Request<()>, SessionEnd> {
    let mut request = url
        .as_str()
        .into_client_request()
        .map_err(|error| SessionEnd::Unsupported(format!("Alamat server tidak valid: {error}")))?;

    let safe_client = header_safe(client_id, 64);
    if safe_client.is_empty() {
        return Err(SessionEnd::Unsupported(
            "Identitas klien sinkronisasi langsung tidak valid".to_string(),
        ));
    }

    let headers = request.headers_mut();

    let auth = HeaderValue::from_bytes(format!("Bearer {token}").as_bytes())
        .map_err(|_| SessionEnd::Unauthorized("Token sinkronisasi tidak valid".to_string()))?;
    headers.insert(header::AUTHORIZATION, auth);

    let safe_device = header_safe(device_id, 64);
    let safe_version = header_safe(&app.package_info().version.to_string(), 40);

    for (name, value) in [
        (
            HeaderName::from_static("x-kassir-client-id"),
            safe_client.as_str(),
        ),
        (
            HeaderName::from_static("x-kassir-device-id"),
            safe_device.as_str(),
        ),
        (
            HeaderName::from_static("x-kassir-version"),
            safe_version.as_str(),
        ),
    ] {
        if !value.is_empty() {
            if let Ok(parsed) = HeaderValue::from_bytes(value.as_bytes()) {
                headers.insert(name, parsed);
            }
        }
    }

    if let Ok(parsed) = HeaderValue::from_bytes(user_agent(&safe_version).as_bytes()) {
        headers.insert(header::USER_AGENT, parsed);
    }

    Ok(request)
}

/// Exponential backoff from 1 s to 30 s, with bounded jitter. Attempt 1 is the
/// first reconnect after a failure; a successful hello resets the counter.
fn backoff_ms(attempt: u32) -> u64 {
    let exponent = attempt.saturating_sub(1).min(5);
    let base = BACKOFF_MIN_MS
        .saturating_mul(1u64 << exponent)
        .min(BACKOFF_MAX_MS);
    let extra_span = base / 4;
    let jitter = if extra_span == 0 {
        0
    } else {
        (now_nanos() % u128::from(extra_span)) as u64
    };
    (base + jitter).min(BACKOFF_MAX_MS)
}

fn now_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_nanos())
        .unwrap_or(0)
}

/// Reads the optional, opaque `reason` of a `resync` frame. Unknown values are
/// preserved for logs; the caller treats every reason as a full catch-up.
fn resync_reason(frame: &serde_json::Value) -> Option<String> {
    frame
        .get("reason")
        .and_then(|value| value.as_str())
        .map(str::to_string)
}

fn ws_error_message(error: &WsError) -> String {
    // Never log the token; the error only describes transport/protocol state.
    log::warn!("sync live websocket error: {error}");
    let detail: String = error.to_string().chars().take(200).collect();
    format!("Koneksi langsung gagal: {detail}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_url_derives_ws_and_wss_from_the_base_url() {
        assert_eq!(
            live_url("https://api.kassir.store/api").unwrap().as_str(),
            "wss://api.kassir.store/api/v2/live"
        );
        assert_eq!(
            live_url("https://api.kassir.store/api/").unwrap().as_str(),
            "wss://api.kassir.store/api/v2/live"
        );
        assert_eq!(
            live_url("http://127.0.0.1:8788").unwrap().as_str(),
            "ws://127.0.0.1:8788/v2/live"
        );
    }

    #[test]
    fn live_url_rejects_unusable_or_unsafe_base_urls() {
        assert!(live_url("").is_err());
        assert!(live_url("ftp://example.test/api").is_err());
        assert!(live_url("https://example.test/api?token=x").is_err());
        assert!(live_url("https://example.test/api#frag").is_err());
    }

    #[test]
    fn resync_reason_is_optional_and_preserved() {
        let known = serde_json::json!({ "t": "resync", "reason": "admin_data_reset" });
        assert_eq!(resync_reason(&known), Some("admin_data_reset".to_string()));
        let future = serde_json::json!({ "t": "resync", "reason": "future_reason" });
        assert_eq!(resync_reason(&future), Some("future_reason".to_string()));
        let missing = serde_json::json!({ "t": "resync" });
        assert_eq!(resync_reason(&missing), None);
    }

    #[test]
    fn backoff_grows_bounded_with_jitter() {
        let first = backoff_ms(1);
        assert!((BACKOFF_MIN_MS..=BACKOFF_MIN_MS + BACKOFF_MIN_MS / 4).contains(&first));

        let fifth = backoff_ms(5);
        assert!((16_000..=20_000).contains(&fifth));

        // Capped at 30 s from attempt 6 onward, never beyond it.
        let high = backoff_ms(10);
        assert_eq!(high, BACKOFF_MAX_MS);
        assert!(backoff_ms(6) <= BACKOFF_MAX_MS);
    }
}
