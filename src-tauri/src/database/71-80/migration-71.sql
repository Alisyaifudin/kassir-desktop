-- ============================================================================
-- migration-71   Per-account permissions and the `custom` account policy.
-- ============================================================================
-- Migration 70 gave each cashier exactly one policy preset. An account now also
-- stores its own effective permission codes, so the Cashier page can edit them
-- directly. `cashiers.cashier_policy_id` becomes nullable: NULL is the `custom`
-- policy, meaning the permissions were edited manually and no longer correspond
-- to any saved preset. Selecting a preset copies its codes into
-- `cashier_permissions`; editing a preset refreshes every account that holds it.
--
-- Existing accounts get the codes of the preset they already point at: admin
-- (pol_admin) gets every code, user (pol_user) gets none.
-- ============================================================================

ALTER TABLE cashiers RENAME TO cashiers_v70;

CREATE TABLE cashiers (
  cashier_id        TEXT PRIMARY KEY,
  cashier_name      TEXT UNIQUE NOT NULL,
  -- NULL means manually edited permissions: the `custom` account policy.
  cashier_policy_id TEXT REFERENCES policies (policy_id) ON DELETE RESTRICT,
  cashier_hash      TEXT NOT NULL
) STRICT;

INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash)
SELECT cashier_id, cashier_name, cashier_policy_id, cashier_hash
FROM cashiers_v70;

DROP TABLE cashiers_v70;

CREATE TABLE cashier_permissions (
  cashier_id      TEXT NOT NULL REFERENCES cashiers (cashier_id) ON DELETE CASCADE,
  permission_code TEXT NOT NULL,
  PRIMARY KEY (cashier_id, permission_code)
) STRICT;

INSERT INTO cashier_permissions (cashier_id, permission_code)
SELECT c.cashier_id, pp.permission_code
FROM cashiers c
JOIN policy_permissions pp ON pp.policy_id = c.cashier_policy_id;
