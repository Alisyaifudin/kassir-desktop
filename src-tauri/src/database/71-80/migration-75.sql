-- ============================================================================
-- migration-75   Tiered permissions for viewing record lines by category.
-- ============================================================================
-- `record.line.basic.view` can see lines classified into built-in report
-- categories; `record.line.full.view` can see every line (custom categories and
-- unclassified lines too). Existing accounts/policies that could already view
-- records keep the built-in-category view, while Admin gets the full view. The
-- catalog validates dependencies; this migration backfills stored grants.
-- ============================================================================

INSERT OR IGNORE INTO policy_permissions (policy_id, permission_code)
SELECT DISTINCT policy_id, 'record.line.basic.view'
FROM policy_permissions
WHERE permission_code = 'record.view';

INSERT OR IGNORE INTO policy_permissions (policy_id, permission_code)
SELECT policy_id, 'record.line.full.view'
FROM policies
WHERE policy_id = 'pol_admin' AND policy_deleted_at IS NULL;

INSERT OR IGNORE INTO cashier_permissions (cashier_id, permission_code)
SELECT DISTINCT cashier_id, 'record.line.basic.view'
FROM cashier_permissions
WHERE permission_code = 'record.view';

INSERT OR IGNORE INTO cashier_permissions (cashier_id, permission_code)
SELECT cashier_id, 'record.line.full.view'
FROM cashiers
WHERE cashier_policy_id = 'pol_admin';
