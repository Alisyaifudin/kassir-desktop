-- ============================================================================
-- migration-70   Policy-based accounts: `policies`, `policy_permissions`, and
--                cashiers pointing at a policy instead of a binary role.
-- ============================================================================
-- `cashier_role` only knew `admin` and `user`. A shop with more than two kinds
-- of operator needs named permission sets, so a policy is a reusable bundle of
-- permission codes and every cashier holds exactly one.
--
-- Two system policies are seeded:
--
--   * `pol_admin` — Admin, every code (the policy editor treats it as read-only)
--   * `pol_user`  — User, zero permissions (only their own profile)
--
-- Existing `admin` cashiers move to `pol_admin`, existing `user` cashiers move
-- to `pol_user`. Custom policies are soft-deleted; a policy with holders cannot
-- be deleted. The permission codes themselves are validated in TypeScript
-- (`src/lib/permissions.ts`), which is also the catalog the policy page renders.
-- ============================================================================

CREATE TABLE policies (
  policy_id          TEXT PRIMARY KEY,
  policy_name        TEXT NOT NULL COLLATE NOCASE,
  policy_description TEXT NOT NULL DEFAULT '',
  policy_system      INTEGER NOT NULL DEFAULT 0 CHECK (policy_system IN (0, 1)),
  policy_created_at  INTEGER NOT NULL,
  policy_updated_at  INTEGER NOT NULL,
  policy_deleted_at  INTEGER
) STRICT;

-- A deleted policy must not reserve its old name forever.
CREATE UNIQUE INDEX policies_name_live_idx
  ON policies (policy_name) WHERE policy_deleted_at IS NULL;

CREATE TABLE policy_permissions (
  policy_id       TEXT NOT NULL REFERENCES policies (policy_id) ON DELETE CASCADE,
  permission_code TEXT NOT NULL,
  PRIMARY KEY (policy_id, permission_code)
) STRICT;

INSERT INTO policies (
  policy_id, policy_name, policy_description, policy_system,
  policy_created_at, policy_updated_at, policy_deleted_at
) VALUES
  (
    'pol_admin', 'Admin', 'Akses penuh ke semua fitur.', 1,
    CAST(unixepoch('subsec') * 1000 AS INTEGER),
    CAST(unixepoch('subsec') * 1000 AS INTEGER),
    NULL
  ),
  (
    'pol_user', 'User', 'Tanpa izin; hanya dapat mengubah profil sendiri.', 1,
    CAST(unixepoch('subsec') * 1000 AS INTEGER),
    CAST(unixepoch('subsec') * 1000 AS INTEGER),
    NULL
  );

-- Every code from `src/lib/permissions.ts`. The Admin policy is also resolved
-- to all known codes at runtime, so a newer build stays allow-all; these rows
-- keep the policy page and SQL inspection honest for the shipped catalog.
INSERT INTO policy_permissions (policy_id, permission_code) VALUES
  ('pol_admin', 'analytics.view'),
  ('pol_admin', 'audit.view'),
  ('pol_admin', 'combo.manage'),
  ('pol_admin', 'customer.manage'),
  ('pol_admin', 'data.manage'),
  ('pol_admin', 'debt.view'),
  ('pol_admin', 'device.manage'),
  ('pol_admin', 'extra.manage'),
  ('pol_admin', 'extra.view'),
  ('pol_admin', 'image.manage'),
  ('pol_admin', 'method.manage'),
  ('pol_admin', 'money.manage'),
  ('pol_admin', 'money.view'),
  ('pol_admin', 'policy.manage'),
  ('pol_admin', 'pos.sell'),
  ('pol_admin', 'printer.manage'),
  ('pol_admin', 'product.category.manage'),
  ('pol_admin', 'product.cost.view'),
  ('pol_admin', 'product.create'),
  ('pol_admin', 'product.delete'),
  ('pol_admin', 'product.edit'),
  ('pol_admin', 'product.image.manage'),
  ('pol_admin', 'product.publish'),
  ('pol_admin', 'product.stock.adjust'),
  ('pol_admin', 'product.view'),
  ('pol_admin', 'record.cost.view'),
  ('pol_admin', 'record.delete'),
  ('pol_admin', 'record.edit'),
  ('pol_admin', 'record.settle'),
  ('pol_admin', 'record.view'),
  ('pol_admin', 'report.view'),
  ('pol_admin', 'restock.manage'),
  ('pol_admin', 'shop.profile.edit'),
  ('pol_admin', 'social.manage'),
  ('pol_admin', 'transaction.manage'),
  ('pol_admin', 'user.manage');

ALTER TABLE cashiers RENAME TO cashiers_old;

CREATE TABLE cashiers (
  cashier_id        TEXT PRIMARY KEY,
  cashier_name      TEXT UNIQUE NOT NULL,
  cashier_policy_id TEXT NOT NULL REFERENCES policies (policy_id) ON DELETE RESTRICT,
  cashier_hash      TEXT NOT NULL
) STRICT;

INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash)
SELECT
  cashier_id,
  cashier_name,
  CASE cashier_role WHEN 'admin' THEN 'pol_admin' ELSE 'pol_user' END,
  cashier_hash
FROM cashiers_old;

DROP TABLE cashiers_old;
DROP TABLE cashier_roles;
