-- ============================================================================
-- migration-74   Add the `classification.view` permission.
-- ============================================================================
-- Classification used to be guarded by `report.view`. It now owns a separate
-- permission in the records group (`classification.view`, depending on
-- `record.view`). Built-in Admin gets it on its preset and on every account that
-- still points at the Admin preset; other policies/accounts can opt in from the
-- policy editor.
-- ============================================================================

INSERT OR IGNORE INTO policy_permissions (policy_id, permission_code)
VALUES ('pol_admin', 'classification.view');

INSERT OR IGNORE INTO cashier_permissions (cashier_id, permission_code)
SELECT c.cashier_id, 'classification.view'
FROM cashiers c
WHERE c.cashier_policy_id = 'pol_admin';
