-- ============================================================================
-- migration-69   Split the method name into internal and public names.
-- ============================================================================
-- `methods` kept one `method_name` shared by every screen. The internal name
-- and the public-facing name can diverge, so each gets its own column and the
-- old value seeds both: a base row (NULL name) stays unnamed in both.
--
-- `method_name` is left in place as the legacy column; every query in the app
-- now reads and writes `method_internal_name`.
-- ============================================================================

ALTER TABLE methods ADD COLUMN method_internal_name TEXT;
ALTER TABLE methods ADD COLUMN method_public_name TEXT;

UPDATE methods
   SET method_internal_name = method_name,
       method_public_name = method_name;
