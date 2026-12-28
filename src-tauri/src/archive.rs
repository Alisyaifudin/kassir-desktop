//! Activity archive: one `.sqlite` file the operator can keep outside the app.
//!
//! # Why this lives in Rust
//!
//! Same reason as `export.rs` and `backup.rs`: `capabilities/default.json` narrows
//! the fs plugin to `$APPDATA/images` and `$APPLOCALDATA/logs`, so a frontend write
//! to a path the cashier picked in a save dialog is `PathForbidden` in a packaged
//! build. The dialog and the file write stay on this side, and the frontend never
//! names a filesystem path.
//!
//! # Why the archive is a copy, not a move
//!
//! The frontend deletes the archived rows only after this command returns a saved
//! file (same transaction as the `activity_archive` receipt). If anything here
//! fails, nothing is deleted — the archive file is the proof the rows left.
//!
//! # Why an intermediate `.part`
//!
//! Same as `backup.rs`: the file is built beside the chosen target and renamed into
//! place only once complete, so an error halfway never leaves a truncated archive
//! under the name the cashier chose.
//!
//! # Why the archive has a `meta` table
//!
//! The rows alone say when things happened, not which export they belong to. The
//! metadata is what a later reader (or a support workflow) uses to identify the
//! file: its archive id, the app version that wrote it, its device, and the range
//! it covers. `schema_version` leaves room to change the format without guessing.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, Row, SqliteConnection, SqlitePool};
use tauri::{command, Runtime};
use tauri_plugin_dialog::DialogExt;

use crate::database::pool;

const FAILED: &str = "Gagal menyimpan arsip aktivitas. Coba pilih folder lain.";
const DIALOG_TITLE: &str = "Simpan Arsip Aktivitas";
const FILTER_LABEL: &str = "SQLite";
const FILTER_EXTENSION: &str = "sqlite";
const SCHEMA_VERSION: &str = "1";
const INSERT_BATCH: usize = 500;

/// Same columns and order the activity service reads and writes.
const SELECT_SQL: &str = "SELECT activity_id, activity_at, actor_id, actor_name, actor_role, \
     action, entity, entity_id, entity_label, outcome, detail, device_id, source \
     FROM activity WHERE activity_at <= ?1 ORDER BY activity_at ASC, activity_id ASC";

const INSERT_SQL: &str = "INSERT INTO activity \
     (activity_id, activity_at, actor_id, actor_name, actor_role, action, entity, \
      entity_id, entity_label, outcome, detail, device_id, source) \
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)";

/// The archive's own schema, mirroring migration 68 (without the CHECK constraints,
/// which only guard live writes). One statement per entry because sqlx prepares one
/// statement at a time.
const SCHEMA_STATEMENTS: [&str; 3] = [
    "CREATE TABLE activity (
        activity_id   TEXT PRIMARY KEY,
        activity_at   INTEGER NOT NULL,
        actor_id      TEXT,
        actor_name    TEXT,
        actor_role    TEXT,
        action        TEXT NOT NULL,
        entity        TEXT,
        entity_id     TEXT,
        entity_label  TEXT,
        outcome       TEXT NOT NULL DEFAULT 'ok',
        detail        TEXT,
        device_id     TEXT,
        source        TEXT NOT NULL DEFAULT 'ui'
    )",
    "CREATE INDEX activity_at_idx ON activity (activity_at DESC, activity_id DESC)",
    "CREATE TABLE meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )",
];

/// The saved archive as the frontend sees it. `camelCase` because `src/lib/archive.ts`
/// reads `fromAt` / `toAt` from this struct.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveSaved {
    pub path: String,
    pub count: i64,
    pub bytes: i64,
    pub sha256: String,
    pub from_at: Option<i64>,
    pub to_at: Option<i64>,
}

#[derive(Debug)]
struct ActivityRow {
    activity_id: String,
    activity_at: i64,
    actor_id: Option<String>,
    actor_name: Option<String>,
    actor_role: Option<String>,
    action: String,
    entity: Option<String>,
    entity_id: Option<String>,
    entity_label: Option<String>,
    outcome: String,
    detail: Option<String>,
    device_id: Option<String>,
    source: String,
}

/// What the archive's `meta` table records about this export.
struct ArchiveMeta {
    archive_id: String,
    app_version: String,
    exported_at: i64,
    device_id: Option<String>,
    cutoff_at: i64,
    from_at: Option<i64>,
    to_at: Option<i64>,
    row_count: i64,
}

/// Writes the rows matching `cutoff_at` to a user-picked SQLite file.
///
/// `Ok(None)` means either no rows matched (the dialog is never shown) or the
/// operator cancelled the dialog. Both are "nothing was written", not an error.
#[command]
pub async fn export_activity_archive<R: Runtime>(
    app: tauri::AppHandle<R>,
    archive_id: String,
    app_version: String,
    cutoff_at: i64,
    default_name: String,
    device_id: Option<String>,
) -> Result<Option<ArchiveSaved>, String> {
    let pool = pool(&app).await?;
    let rows = read_rows(&pool, cutoff_at).await?;
    if rows.is_empty() {
        return Ok(None);
    }

    let Some(target) = ask_where(&app, default_name).await? else {
        return Ok(None);
    };

    let row_count = rows.len() as i64;
    let (from_at, to_at) = range_of(&rows);
    let meta = ArchiveMeta {
        archive_id,
        app_version,
        exported_at: now_ms(),
        device_id,
        cutoff_at,
        from_at,
        to_at,
        row_count,
    };

    let part = part_path(&target);
    if let Err(error) = write_archive_file(&part, &rows, &meta).await {
        remove_part(&part);
        return Err(error);
    }

    let part_for_task = part.clone();
    let target_for_task = target.clone();
    let finished = tauri::async_runtime::spawn_blocking(move || {
        finalize_archive(&part_for_task, &target_for_task)
    })
    .await
    .map_err(|error| {
        log::error!("export_activity_archive finish task failed: {error}");
        FAILED.to_string()
    });

    let (bytes, sha256) = match finished {
        Ok(Ok(done)) => done,
        Ok(Err(error)) => {
            remove_part(&part);
            return Err(error);
        }
        Err(error) => {
            remove_part(&part);
            return Err(error);
        }
    };

    Ok(Some(ArchiveSaved {
        path: target.display().to_string(),
        count: row_count,
        bytes,
        sha256,
        from_at,
        to_at,
    }))
}

/// Reads the rows that belong in the archive, oldest first.
async fn read_rows(pool: &SqlitePool, cutoff_at: i64) -> Result<Vec<ActivityRow>, String> {
    let rows = sqlx::query(SELECT_SQL)
        .bind(cutoff_at)
        .fetch_all(pool)
        .await
        .map_err(|error| {
            log::error!("export_activity_archive could not read activity: {error}");
            FAILED.to_string()
        })?;

    rows.iter()
        .map(row_to_activity)
        .collect::<Result<Vec<_>, sqlx::Error>>()
        .map_err(|error| {
            log::error!("export_activity_archive could not decode an activity row: {error}");
            FAILED.to_string()
        })
}

fn row_to_activity(row: &sqlx::sqlite::SqliteRow) -> Result<ActivityRow, sqlx::Error> {
    Ok(ActivityRow {
        activity_id: row.try_get("activity_id")?,
        activity_at: row.try_get("activity_at")?,
        actor_id: row.try_get("actor_id")?,
        actor_name: row.try_get("actor_name")?,
        actor_role: row.try_get("actor_role")?,
        action: row.try_get("action")?,
        entity: row.try_get("entity")?,
        entity_id: row.try_get("entity_id")?,
        entity_label: row.try_get("entity_label")?,
        outcome: row.try_get("outcome")?,
        detail: row.try_get("detail")?,
        device_id: row.try_get("device_id")?,
        source: row.try_get("source")?,
    })
}

/// The oldest and newest `activity_at` in the rows. Both `None` only for an empty
/// slice, which the command refuses before writing anything.
fn range_of(rows: &[ActivityRow]) -> (Option<i64>, Option<i64>) {
    let mut from_at: Option<i64> = None;
    let mut to_at: Option<i64> = None;
    for row in rows {
        from_at = Some(match from_at {
            Some(current) => current.min(row.activity_at),
            None => row.activity_at,
        });
        to_at = Some(match to_at {
            Some(current) => current.max(row.activity_at),
            None => row.activity_at,
        });
    }
    (from_at, to_at)
}

/// The Save dialog, on a blocking thread (same reason as `backup.rs` / `export.rs`).
async fn ask_where<R: Runtime>(
    app: &tauri::AppHandle<R>,
    default_name: String,
) -> Result<Option<PathBuf>, String> {
    let app = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(DIALOG_TITLE)
            .set_file_name(default_name)
            .add_filter(FILTER_LABEL, &[FILTER_EXTENSION])
            .blocking_save_file()
    })
    .await
    .map_err(|error| {
        log::error!("export_activity_archive dialog task failed: {error}");
        FAILED.to_string()
    })?;

    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|error| {
        log::error!("export_activity_archive could not resolve the picked path: {error}");
        "Gagal membaca lokasi file.".to_string()
    })?;
    Ok(Some(path))
}

/// The scratch path beside the chosen target.
fn part_path(target: &Path) -> PathBuf {
    let mut name = target.as_os_str().to_owned();
    name.push(".part");
    PathBuf::from(name)
}

/// Best-effort removal of a half-written `.part`; the operator never asked for it.
fn remove_part(part: &Path) {
    if let Err(error) = fs::remove_file(part) {
        if error.kind() != std::io::ErrorKind::NotFound {
            log::error!(
                "export_activity_archive could not remove {}: {error}",
                part.display()
            );
        }
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// The `meta` rows in a stable order.
fn meta_entries(meta: &ArchiveMeta) -> Vec<(&'static str, String)> {
    vec![
        ("schema_version", SCHEMA_VERSION.to_string()),
        ("archive_id", meta.archive_id.clone()),
        ("app_version", meta.app_version.clone()),
        ("exported_at", meta.exported_at.to_string()),
        ("device_id", meta.device_id.clone().unwrap_or_default()),
        ("cutoff_at", meta.cutoff_at.to_string()),
        (
            "from_at",
            meta.from_at
                .map(|value| value.to_string())
                .unwrap_or_default(),
        ),
        (
            "to_at",
            meta.to_at
                .map(|value| value.to_string())
                .unwrap_or_default(),
        ),
        ("row_count", meta.row_count.to_string()),
    ]
}

/// Creates the fresh archive at `part` and closes the connection before returning.
///
/// The connection must be closed before the caller hashes or renames the file: on
/// Windows an open handle would keep the rename from succeeding.
async fn write_archive_file(
    part: &Path,
    rows: &[ActivityRow],
    meta: &ArchiveMeta,
) -> Result<(), String> {
    let mut conn = SqliteConnectOptions::new()
        .filename(part)
        .create_if_missing(true)
        .connect()
        .await
        .map_err(|error| {
            log::error!(
                "export_activity_archive could not open {}: {error}",
                part.display()
            );
            FAILED.to_string()
        })?;

    let result = build_archive(&mut conn, rows, meta).await;
    let _ = conn.close().await;
    result
}

async fn build_archive(
    conn: &mut SqliteConnection,
    rows: &[ActivityRow],
    meta: &ArchiveMeta,
) -> Result<(), String> {
    // A single file with no `-wal` / `-shm` sidecar: the archive is meant to be
    // copied or emailed as one file, so it uses a rollback journal, not WAL.
    // `fetch_all` because the pragma answers with a row.
    sqlx::query("PRAGMA journal_mode = DELETE")
        .fetch_all(&mut *conn)
        .await
        .map_err(|error| {
            log::error!("export_activity_archive could not set journal mode: {error}");
            FAILED.to_string()
        })?;

    let mut tx = conn.begin().await.map_err(|error| {
        log::error!("export_activity_archive could not start a transaction: {error}");
        FAILED.to_string()
    })?;

    for statement in SCHEMA_STATEMENTS {
        sqlx::query(statement)
            .execute(&mut *tx)
            .await
            .map_err(|error| {
                log::error!("export_activity_archive could not create its schema: {error}");
                FAILED.to_string()
            })?;
    }

    for (key, value) in meta_entries(meta) {
        sqlx::query("INSERT INTO meta (key, value) VALUES (?1, ?2)")
            .bind(key)
            .bind(value)
            .execute(&mut *tx)
            .await
            .map_err(|error| {
                log::error!("export_activity_archive could not write meta: {error}");
                FAILED.to_string()
            })?;
    }

    let expected = rows.len() as i64;
    let mut inserted = 0_i64;
    for batch in rows.chunks(INSERT_BATCH) {
        for row in batch {
            let result = sqlx::query(INSERT_SQL)
                .bind(&row.activity_id)
                .bind(row.activity_at)
                .bind(&row.actor_id)
                .bind(&row.actor_name)
                .bind(&row.actor_role)
                .bind(&row.action)
                .bind(&row.entity)
                .bind(&row.entity_id)
                .bind(&row.entity_label)
                .bind(&row.outcome)
                .bind(&row.detail)
                .bind(&row.device_id)
                .bind(&row.source)
                .execute(&mut *tx)
                .await
                .map_err(|error| {
                    log::error!("export_activity_archive could not write a row: {error}");
                    FAILED.to_string()
                })?;
            inserted += result.rows_affected() as i64;
        }
    }

    let stored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM activity")
        .fetch_one(&mut *tx)
        .await
        .map_err(|error| {
            log::error!("export_activity_archive could not verify the row count: {error}");
            FAILED.to_string()
        })?;

    if inserted != expected || stored != expected {
        log::error!(
            "export_activity_archive row count mismatch: read {expected}, inserted {inserted}, stored {stored}"
        );
        let _ = tx.rollback().await;
        return Err(FAILED.to_string());
    }

    tx.commit().await.map_err(|error| {
        log::error!("export_activity_archive could not commit the archive: {error}");
        FAILED.to_string()
    })
}

/// Hashes and sizes the finished `.part`, then moves it onto the chosen target.
fn finalize_archive(part: &Path, target: &Path) -> Result<(i64, String), String> {
    let bytes = fs::metadata(part)
        .map_err(|error| {
            log::error!(
                "export_activity_archive could not size {}: {error}",
                part.display()
            );
            FAILED.to_string()
        })?
        .len() as i64;
    let sha256 = sha256_hex(part)?;

    // The save dialog already asked about overwriting; on Windows the rename will
    // not replace an existing file for us. Remove it only once the archive is
    // complete, so a failure leaves the previous file untouched.
    if let Err(error) = fs::remove_file(target) {
        if error.kind() != std::io::ErrorKind::NotFound {
            log::error!(
                "export_activity_archive could not replace {}: {error}",
                target.display()
            );
            return Err(FAILED.to_string());
        }
    }
    fs::rename(part, target).map_err(|error| {
        log::error!(
            "export_activity_archive could not move {} into place: {error}",
            part.display()
        );
        FAILED.to_string()
    })?;

    Ok((bytes, sha256))
}

fn sha256_hex(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(|error| {
        log::error!(
            "export_activity_archive could not hash {}: {error}",
            path.display()
        );
        FAILED.to_string()
    })?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(|error| {
            log::error!(
                "export_activity_archive could not hash {}: {error}",
                path.display()
            );
            FAILED.to_string()
        })?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(at: i64) -> ActivityRow {
        ActivityRow {
            activity_id: format!("id-{at}"),
            activity_at: at,
            actor_id: None,
            actor_name: None,
            actor_role: None,
            action: "category.create".to_string(),
            entity: Some("category".to_string()),
            entity_id: Some("c1".to_string()),
            entity_label: Some("Kopi".to_string()),
            outcome: "ok".to_string(),
            detail: None,
            device_id: None,
            source: "ui".to_string(),
        }
    }

    #[test]
    fn part_path_sits_beside_the_chosen_target() {
        assert_eq!(
            part_path(Path::new("/tmp/aktivitas.sqlite")),
            PathBuf::from("/tmp/aktivitas.sqlite.part")
        );
    }

    #[test]
    fn range_reports_the_oldest_and_newest_rows() {
        assert_eq!(range_of(&[]), (None, None));
        assert_eq!(range_of(&[row(200)]), (Some(200), Some(200)));
        assert_eq!(
            range_of(&[row(300), row(100), row(250)]),
            (Some(100), Some(300))
        );
    }

    #[test]
    fn meta_carries_the_archive_contract() {
        let meta = ArchiveMeta {
            archive_id: "a1".to_string(),
            app_version: "8.18.60".to_string(),
            exported_at: 1_700_000_000_000,
            device_id: None,
            cutoff_at: 500,
            from_at: Some(100),
            to_at: Some(400),
            row_count: 3,
        };
        let entries = meta_entries(&meta);

        assert_eq!(
            entries,
            vec![
                ("schema_version", "1".to_string()),
                ("archive_id", "a1".to_string()),
                ("app_version", "8.18.60".to_string()),
                ("exported_at", "1700000000000".to_string()),
                ("device_id", "".to_string()),
                ("cutoff_at", "500".to_string()),
                ("from_at", "100".to_string()),
                ("to_at", "400".to_string()),
                ("row_count", "3".to_string()),
            ]
        );
    }

    #[test]
    fn meta_keeps_an_explicit_device_id() {
        let meta = ArchiveMeta {
            archive_id: "a1".to_string(),
            app_version: "8.18.60".to_string(),
            exported_at: 0,
            device_id: Some("device-7".to_string()),
            cutoff_at: 0,
            from_at: None,
            to_at: None,
            row_count: 0,
        };
        let entries = meta_entries(&meta);
        let device = entries
            .iter()
            .find(|(key, _)| *key == "device_id")
            .map(|(_, value)| value.as_str());
        assert_eq!(device, Some("device-7"));
    }
}
