-- ============================================================================
-- migration-72   Give the built-in User policy a starter permission set.
-- ============================================================================
-- Migration 70 seeded `pol_user` with no permissions (profile only). The shop
-- wants new/regular users to be able to sell, browse products, read records and
-- record manual transactions out of the box. Existing accounts that still point
-- at the User preset are refreshed to the new preset codes; custom accounts are
-- untouched.
-- ============================================================================

DELETE FROM policy_permissions WHERE policy_id = 'pol_user';

INSERT INTO policy_permissions (policy_id, permission_code) VALUES
  ('pol_user', 'pos.sell'),
  ('pol_user', 'product.view'),
  ('pol_user', 'record.view'),
  ('pol_user', 'transaction.manage');

DELETE FROM cashier_permissions
 WHERE cashier_id IN (SELECT cashier_id FROM cashiers WHERE cashier_policy_id = 'pol_user');

INSERT INTO cashier_permissions (cashier_id, permission_code)
SELECT c.cashier_id, pp.permission_code
FROM cashiers c
JOIN policy_permissions pp ON pp.policy_id = c.cashier_policy_id
WHERE c.cashier_policy_id = 'pol_user';
