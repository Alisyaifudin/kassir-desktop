use log::LevelFilter;
#[cfg(desktop)]
use tauri::Manager;
mod archive;
mod auth;
mod backup;
mod database;
mod export;
mod graph;
mod image_opt;
// The two documents the app produces share one text pipeline: the embedded
// Roboto faces, their metrics, and the subsetter (`pdf_text`).
mod pdf_text;
mod printer;
mod receipt;
mod report;
mod sync;
mod sync_blob;
mod sync_live;
mod sync_merge;
mod sync_vault;

/// The browser's FIND shortcuts are `Ctrl+F`, `Ctrl+G`, `Ctrl+Shift+G` and
/// `F3`. The plugin's `FIND` flag blocks all four; the webview's native find bar
/// should open only on `Ctrl+F`, so exclude the flag and block the other three
/// individually. `F3` is also an app shortcut, and its browser find-next default
/// must stay out of the way.
fn allow_only_ctrl_f_find(
    builder: tauri_plugin_prevent_default::Builder,
) -> tauri_plugin_prevent_default::Builder {
    use tauri_plugin_prevent_default::KeyboardShortcut;

    builder
        .shortcut(KeyboardShortcut::new("F3"))
        .shortcut(KeyboardShortcut::with_ctrl("g"))
        .shortcut(KeyboardShortcut::with_ctrl_shift("g"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let database_migs = database::generate_migration();
    let builder = tauri::Builder::default()
        // The sync transport's state: cancellation flags plus one shared HTTP
        // client (so one connection pool serves every pull and chunk).
        .manage(sync::SyncState::default())
        // The sync bearer-token vault: OS keyring plus a process-memory copy.
        // Sync commands resolve the token from here; the webview only sees
        // presence/storage metadata.
        .manage(sync_vault::SyncTokenVaultState::default())
        // The persistent live-sync socket (`src/sync_live.rs`): generation and
        // task handle, so start restarts it and stop cancels it.
        .manage(sync_live::LiveState::default())
        // The optimizer's own state: the stop flag of the job, if one is running.
        .manage(image_opt::ImageOptState::default());

    // Desktop-only: the plugin crate is empty on Android/iOS (the OS already
    // keeps one app instance) and cannot be referenced there. Keep the desktop
    // behaviour unchanged: register it first, before any window/database plugin.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    // Android Keystore-backed secure storage for the sync token.
    #[cfg(target_os = "android")]
    let builder = builder.plugin(kassir_secure_store::init());

    let builder = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:data.db", database_migs)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            auth::hash_password,
            auth::verify_password,
            printer::get_printers,
            printer::print_receipt,
            export::export_file,
            // The same dialog and write, for bytes the webview already holds —
            // the report's PDF (`src/report/`). `kind` picks the filter.
            export::export_bytes,
            // Activity archives: a fresh SQLite file of the rows up to a cutoff
            // (`src/archive.rs`), written beside the target then renamed into place.
            archive::export_activity_archive,
            // The financial report's PDF (`src/report/`): layout is pure, and the
            // bytes go back as a raw IPC body so the frontend can blob them.
            report::report_pdf,
            backup::backup_data,
            graph::product_graph_build,
            graph::product_graph_status,
            graph::product_graph_load,
            graph::product_graph_saved,
            graph::product_graph_delete,
            graph::product_graph_open,
            sync::sync_pull,
            sync::sync_push,
            sync::sync_product_pull,
            sync::sync_product_push,
            sync::sync_health,
            sync::sync_cancel,
            sync_vault::sync_token_load,
            sync_vault::sync_token_store,
            sync_vault::sync_token_promote_memory,
            sync_vault::sync_token_adopt,
            sync_vault::sync_token_clear,
            sync_vault::sync_token_secure_store_file,
            sync_live::sync_live_start,
            sync_live::sync_live_stop,
            // The product group's image-byte side channel: the row travels in the
            // change log, its bytes do not (`SYNC-V2.md` §8.7.1).
            sync_blob::sync_blob_manifest,
            sync_blob::sync_blob_put,
            sync_blob::sync_blob_get,
            // The combo group's cover-byte side channel: the row travels in the
            // change log, its bytes do not (`SYNC-V2.md` §8.7.1).
            sync_blob::sync_combo_cover_manifest,
            sync_blob::sync_combo_cover_put,
            sync_merge::sync_merge,
            // The image optimizer (Pengaturan → Sistem → Gambar). The plan reads and
            // hashes, the run converts and dedupes, the cancel says stop between two
            // pictures (`src-tauri/src/image_opt.rs`).
            image_opt::image_optimize_plan,
            image_opt::image_optimize_run,
            image_opt::image_optimize_verify,
            image_opt::image_optimize_cancel,
            // The upload half: a picked file the webview wrote becomes the stored,
            // content-addressed picture (converted if that helps).
            image_opt::image_adopt,
        ]);

    // Debug-only MCP bridge for AI/e2e automation.
    // Bound to 127.0.0.1 so the automation socket is never reachable from the LAN,
    // and never registered in release builds. The plugin crate itself is an
    // optional dependency behind the `mcp-bridge` feature, so a release build
    // does not even link it; `bun run tauri:dev` passes the feature.
    // Requires `app.withGlobalTauri = true`, see src-tauri/tauri.dev.conf.json.
    #[cfg(all(debug_assertions, feature = "mcp-bridge"))]
    let builder = builder.plugin(
        tauri_plugin_mcp_bridge::Builder::new()
            .bind_address("127.0.0.1")
            .build(),
    );

    #[cfg(debug_assertions)]
    let prevent_default_plugin: tauri::plugin::TauriPlugin<tauri::Wry> = allow_only_ctrl_f_find(
        tauri_plugin_prevent_default::Builder::new()
            .with_flags(tauri_plugin_prevent_default::Flags::empty()),
    )
    .build();
    // Only enable the plugin in production
    #[cfg(not(debug_assertions))]
    let prevent_default_plugin: tauri::plugin::TauriPlugin<tauri::Wry> =
        allow_only_ctrl_f_find(tauri_plugin_prevent_default::Builder::new().with_flags(
            tauri_plugin_prevent_default::Flags::all().difference(
                tauri_plugin_prevent_default::Flags::CONTEXT_MENU
                    | tauri_plugin_prevent_default::Flags::RELOAD
                    | tauri_plugin_prevent_default::Flags::FOCUS_MOVE
                    | tauri_plugin_prevent_default::Flags::PRINT
                    | tauri_plugin_prevent_default::Flags::FIND,
            ),
        ))
        .build();

    builder
        .plugin(prevent_default_plugin)
        .run(tauri::generate_context!())
        .expect("error while running tauri application")
}
