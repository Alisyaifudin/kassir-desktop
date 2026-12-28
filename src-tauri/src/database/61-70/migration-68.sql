-- ============================================================================
-- migration-68   Activity audit trail: `activity` and `activity_archive`.
-- ============================================================================
-- The Activity page (Setting → Aktivitas, admin only) reads a semantic audit
-- trail: who did what to which thing, when, from which till. It is not the app
-- log (`src/lib/log.ts`, a developer text file) and not the stock journal
-- (`product_events`, which is synced) — it is a local-only, append-only record
-- of user-visible actions.
--
-- Local-only on purpose: no `_sync_at` columns, no sync group, so a sync reset
-- or re-pull leaves the audit untouched. Device provenance still rides in
-- `device_id`, because archive files can travel between installations.
--
-- Rows are never updated. The only delete is an explicit archive: the exported
-- rows leave this table once the archive file is written, and `activity_archive`
-- keeps the receipt (range, count, path, size, hash). That ledger is what makes
-- "keep forever" true without letting the live table grow without bound.
--
-- `detail` is a JSON document: before/after diffs for edits, payloads for
-- creates. Nothing secret ever lands here — no passwords, hashes or tokens.
--
-- `activity_id` is a ULID (same `generateId()` as the rest of the app), so it
-- sorts by creation time and survives a same-millisecond tie.
-- ============================================================================

CREATE TABLE activity (
  activity_id   TEXT PRIMARY KEY,
  activity_at   INTEGER NOT NULL,
  actor_id      TEXT,
  actor_name    TEXT,
  actor_role    TEXT,
  action        TEXT NOT NULL,
  entity        TEXT,
  entity_id     TEXT,
  entity_label  TEXT,
  outcome       TEXT NOT NULL DEFAULT 'ok' CHECK (outcome IN ('ok', 'failed')),
  detail        TEXT,
  device_id     TEXT,
  source        TEXT NOT NULL DEFAULT 'ui' CHECK (source IN ('ui', 'system', 'sync'))
);

-- The feed reads newest-first with a keyset cursor on (activity_at, activity_id);
-- the entity and actor indexes are the "everything about this product / person"
-- lookups the page's detail sheet and filters make.
CREATE INDEX activity_at_idx ON activity (activity_at DESC, activity_id DESC);
CREATE INDEX activity_entity_idx ON activity (entity, entity_id, activity_at DESC);
CREATE INDEX activity_actor_idx ON activity (actor_id, activity_at DESC);
CREATE INDEX activity_action_idx ON activity (action, activity_at DESC);

-- One row per archive file that was written. `from_at` / `to_at` are the range
-- the export covered (from the oldest archived row to the cutoff), not a claim
-- about every event in between — the range may have gaps.
CREATE TABLE activity_archive (
  archive_id  TEXT PRIMARY KEY,
  archived_at INTEGER NOT NULL,
  from_at     INTEGER,
  to_at       INTEGER,
  row_count   INTEGER NOT NULL,
  path        TEXT NOT NULL,
  bytes       INTEGER,
  sha256      TEXT
);

CREATE INDEX activity_archive_at_idx ON activity_archive (archived_at DESC);
