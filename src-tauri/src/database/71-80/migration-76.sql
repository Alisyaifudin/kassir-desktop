-- ============================================================================
-- migration-76   Ensure the built-in User policy can view basic record lines.
-- ============================================================================
-- Built-in User already gets `record.line.basic.view` through migration 75's
-- backfill when that migration runs; this migration makes the requirement
-- explicit and repairs any database where the User preset or its holders were
-- left without it. Idempotent: existing grants are untouched.
-- ============================================================================

UPDATE policies
   SET policy_description = 'Jual di Toko, lihat produk, lihat transaksi & baris kategori bawaan, dan transaksi manual.',
       policy_updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
 WHERE policy_id = 'pol_user';

INSERT OR IGNORE INTO policy_permissions (policy_id, permission_code)
VALUES ('pol_user', 'record.line.basic.view');

INSERT OR IGNORE INTO cashier_permissions (cashier_id, permission_code)
SELECT cashier_id, 'record.line.basic.view'
FROM cashiers
WHERE cashier_policy_id = 'pol_user';
