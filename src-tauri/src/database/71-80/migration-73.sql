-- ============================================================================
-- migration-73   Describe the built-in User policy's new starter permissions.
-- ============================================================================
-- Migration 72 granted the User preset its starter codes; its description still
-- said the account had no permissions. Keep that wording fix in its own
-- migration so 72 stays byte-identical to what installs already applied.
-- ============================================================================

UPDATE policies
   SET policy_description = 'Jual di Toko, lihat produk, lihat riwayat, dan transaksi manual.',
       policy_updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
 WHERE policy_id = 'pol_user';
