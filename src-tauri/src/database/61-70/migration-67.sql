-- Soft delete for cached stock lots.
--
-- `stocks` is a local projection of the product_events journal, but the operator
-- still needs to retire a sold-out lot they no longer want to see. A tombstone
-- keeps the row (and its history) while hiding it from the live projection; the
-- fold preserves it so a recalculation or a sync pull cannot resurrect it.
ALTER TABLE stocks ADD COLUMN stock_deleted_at INTEGER;
