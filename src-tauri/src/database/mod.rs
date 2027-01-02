use sqlx::SqlitePool;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_sql::{Migration, MigrationKind};

/// The database the app preloads (`lib.rs`), and the only one any Rust side opens.
pub(crate) const DB_URL: &str = "sqlite:data.db";

/// Said to the cashier when the plugin's pool is not registered yet.
///
/// Every Rust reader of the database shows this one sentence, so the four modules
/// that reach for the pool cannot each word it slightly differently.
pub(crate) const NOT_READY: &str = "Database belum siap. Jalankan ulang aplikasi.";

/// The plugin's pool for `sqlite:data.db`, already connected and migrated.
///
/// `try_state` rather than `state`: the plugin registers `DbInstances` from its
/// setup hook, which runs after the app is built. A command can only be asked for
/// from the UI, so the state is there in practice — but `state()` panics where
/// this returns a sentence.
pub(crate) async fn pool<R: Runtime>(app: &AppHandle<R>) -> Result<SqlitePool, String> {
    let Some(instances) = app.try_state::<tauri_plugin_sql::DbInstances>() else {
        return Err(NOT_READY.to_string());
    };
    let guard = instances.0.read().await;
    match guard.get(DB_URL) {
        Some(tauri_plugin_sql::DbPool::Sqlite(pool)) => Ok(pool.clone()),
        _ => Err(NOT_READY.to_string()),
    }
}

pub fn generate_migration() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create_initial_tables",
            sql: include_str!("../../src/database/01-10/migration-01.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "fix_products_table",
            sql: include_str!("../../src/database/01-10/migration-02.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "rename_variant_to_mode",
            sql: include_str!("../../src/database/01-10/migration-03.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "add_grand_total",
            sql: include_str!("../../src/database/01-10/migration-04.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "add_capital",
            sql: include_str!("../../src/database/01-10/migration-05.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "change_disc_val_to_real",
            sql: include_str!("../../src/database/01-10/migration-06.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "change_disc_val_to_real_2",
            sql: include_str!("../../src/database/01-10/migration-07.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "add_rounding_table",
            sql: include_str!("../../src/database/01-10/migration-08.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "fix_taxes?",
            sql: include_str!("../../src/database/01-10/migration-09.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "add_credit",
            sql: include_str!("../../src/database/01-10/migration-10.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "change_barcode_to_text",
            sql: include_str!("../../src/database/11-20/migration-11.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "change_barcode_to_text_2",
            sql: include_str!("../../src/database/11-20/migration-12.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "fix_capital",
            sql: include_str!("../../src/database/11-20/migration-13.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 14,
            description: "add_cashier",
            sql: include_str!("../../src/database/11-20/migration-14.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 15,
            description: "fix_taxes_table",
            sql: include_str!("../../src/database/11-20/migration-15.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 16,
            description: "redo_records_and_record_items",
            sql: include_str!("../../src/database/11-20/migration-16.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 17,
            description: "add_note_to_products",
            sql: include_str!("../../src/database/11-20/migration-17.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 18,
            description: "change_taxes_to_others",
            sql: include_str!("../../src/database/11-20/migration-18.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 19,
            description: "add_discounts",
            sql: include_str!("../../src/database/11-20/migration-19.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 20,
            description: "add_password_field_to_cashiers",
            sql: include_str!("../../src/database/11-20/migration-20.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 21,
            description: "remove_cashier_reference",
            sql: include_str!("../../src/database/21-30/migration-21.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 22,
            description: "convert_price_to_real",
            sql: include_str!("../../src/database/21-30/migration-22.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 23,
            description: "update_products",
            sql: include_str!("../../src/database/21-30/migration-23.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 24,
            description: "ON_UPDATE_CASCADE",
            sql: include_str!("../../src/database/21-30/migration-24.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 25,
            description: "add_images",
            sql: include_str!("../../src/database/21-30/migration-25.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 26,
            description: "add_socials",
            sql: include_str!("../../src/database/21-30/migration-26.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 27,
            description: "add_money",
            sql: include_str!("../../src/database/21-30/migration-27.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 28,
            description: "update_money_table",
            sql: include_str!("../../src/database/21-30/migration-28.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 29,
            description: "add_payment_method",
            sql: include_str!("../../src/database/21-30/migration-29.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 30,
            description: "update_money_table",
            sql: include_str!("../../src/database/21-30/migration-30.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 31,
            description: "refactor_product_table",
            sql: include_str!("../../src/database/31-40/migration-31.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 32,
            description: "create_new_cashiers_table",
            sql: include_str!("../../src/database/31-40/migration-32.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 33,
            description: "add_fix",
            sql: include_str!("../../src/database/31-40/migration-33.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 34,
            description: "add_customers",
            sql: include_str!("../../src/database/31-40/migration-34.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 35,
            description: "modify_additionals",
            sql: include_str!("../../src/database/31-40/migration-35.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 36,
            description: "refactor_tables",
            sql: include_str!("../../src/database/31-40/migration-36.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 37,
            description: "add_note_to_money",
            sql: include_str!("../../src/database/31-40/migration-37.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 38,
            description: "update_money_table",
            sql: include_str!("../../src/database/31-40/migration-38.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 39,
            description: "refactor_table_to_use_text_primary_key",
            sql: include_str!("../../src/database/31-40/migration-39.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 40,
            description: "add_product_events",
            sql: include_str!("../../src/database/31-40/migration-40.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 41,
            description: "add_ordering_to_money_kind",
            sql: include_str!("../../src/database/41-50/migration-41.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 42,
            description: "add_flag_to_extras",
            sql: include_str!("../../src/database/41-50/migration-42.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 43,
            description: "decompose_products_and_soft_delete",
            sql: include_str!("../../src/database/41-50/migration-43.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 44,
            description: "backfill_new_schema",
            sql: include_str!("../../src/database/41-50/migration-44.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 45,
            description: "reserved_bridge",
            sql: include_str!("../../src/database/41-50/migration-45.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 46,
            description: "allow_webp_images",
            sql: include_str!("../../src/database/41-50/migration-46.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 47,
            description: "queue_rows_for_first_sync",
            sql: include_str!("../../src/database/41-50/migration-47.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 48,
            description: "drop_parked_old_tables",
            sql: include_str!("../../src/database/41-50/migration-48.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 49,
            description: "sync_client_contract",
            sql: include_str!("../../src/database/41-50/migration-49.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 50,
            description: "image_blob_columns",
            sql: include_str!("../../src/database/41-50/migration-50.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 51,
            description: "stock_fold_index",
            sql: include_str!("../../src/database/51-60/migration-51.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 52,
            description: "record_dirty_index",
            sql: include_str!("../../src/database/51-60/migration-52.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 53,
            description: "product_categories",
            sql: include_str!("../../src/database/51-60/migration-53.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 54,
            description: "repair_record_listing_capital",
            sql: include_str!("../../src/database/51-60/migration-54.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 55,
            description: "merge_safe_category_links",
            sql: include_str!("../../src/database/51-60/migration-55.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 56,
            description: "merge_safe_catalog_keys",
            sql: include_str!("../../src/database/51-60/migration-56.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 57,
            description: "combo_templates",
            sql: include_str!("../../src/database/51-60/migration-57.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 58,
            description: "combo_sync_contract",
            sql: include_str!("../../src/database/51-60/migration-58.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 59,
            description: "combo_discounts",
            sql: include_str!("../../src/database/51-60/migration-59.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 60,
            description: "combo_cover_blob_columns",
            sql: include_str!("../../src/database/51-60/migration-60.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 61,
            description: "repair_mode_flip_children",
            sql: include_str!("../../src/database/61-70/migration-61.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 62,
            description: "index_image_names",
            sql: include_str!("../../src/database/61-70/migration-62.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 63,
            description: "create_report_tables",
            sql: include_str!("../../src/database/61-70/migration-63.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 64,
            description: "report_category_abaikan",
            sql: include_str!("../../src/database/61-70/migration-64.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 65,
            description: "report_group_sync",
            sql: include_str!("../../src/database/61-70/migration-65.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 66,
            description: "soft_delete_product_events",
            sql: include_str!("../../src/database/61-70/migration-66.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 67,
            description: "soft_delete_stocks",
            sql: include_str!("../../src/database/61-70/migration-67.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 68,
            description: "create_activity_tables",
            sql: include_str!("../../src/database/61-70/migration-68.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 69,
            description: "split_method_names",
            sql: include_str!("../../src/database/61-70/migration-69.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 70,
            description: "policy_based_accounts",
            sql: include_str!("../../src/database/61-70/migration-70.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 71,
            description: "account_permissions_custom_policy",
            sql: include_str!("../../src/database/71-80/migration-71.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 72,
            description: "seed_user_policy_permissions",
            sql: include_str!("../../src/database/71-80/migration-72.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 73,
            description: "describe_user_policy_permissions",
            sql: include_str!("../../src/database/71-80/migration-73.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 74,
            description: "classification_view_permission",
            sql: include_str!("../../src/database/71-80/migration-74.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 75,
            description: "record_line_category_permissions",
            sql: include_str!("../../src/database/71-80/migration-75.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 76,
            description: "user_policy_basic_line_view",
            sql: include_str!("../../src/database/71-80/migration-76.sql"),
            kind: MigrationKind::Up,
        },
    ]
}
