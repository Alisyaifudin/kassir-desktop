#!/usr/bin/env bun
/**
 * Offline conversion of kassir-server's production SQLite snapshot into the
 * desktop kassir `data.db`.
 *
 * A straight file copy cannot work: the server's `kassir.sqlite` and the
 * desktop's `data.db` do not share a schema. The desktop has `*_sync_at`
 * bookkeeping, local-only tables (`cashiers`, `tx_*`, `stocks`,
 * `sync_bookmark`, `activity`, …) and foreign keys; the server has `sync_seq`
 * columns, auth tokens, change logs and blob tables. This script keeps the
 * desktop schema and every local-only table, replaces the synced domain tables
 * with the server's rows, rebuilds `stocks` from the imported product journal,
 * and copies image/cover bytes into the desktop images directory.
 *
 * Usage:
 *   bun scripts/convert-server-data.ts [options]
 *
 * Options:
 *   --server <path>   kassir-server SQLite file
 *                     (default: ../kassir-server/data/kassir.sqlite)
 *   --desktop <path>  existing desktop data.db (schema + local tables to keep)
 *                     (default: ~/.config/com.kassir.app/data.db)
 *   --images <dir>    desktop AppData images directory
 *                     (default: ~/.local/share/com.kassir.app/images)
 *   --out <path>      output database path
 *                     (default: <desktop>.converted.db)
 *   --apply           back up --desktop, then replace it with the converted DB
 *                     (requires the app to be closed: no -wal/-shm sidecars)
 *   --help            show this help
 *
 * Both inputs are snapshotted with SQLite's `VACUUM INTO`, so a live server
 * (WAL) can be read without stopping it. The conversion runs in one transaction
 * with foreign keys disabled and is verified before it is written:
 *   - row counts match the server for every synced table;
 *   - every local-only table (cashiers, cart drafts, activity, enum/settings
 *     tables, sync bookmarks) keeps its rows untouched;
 *   - no synced row is left with a NULL `*_sync_at` (the push dirty flag);
 *   - PRAGMA foreign_key_check and PRAGMA quick_check are clean.
 * Image/cover bytes are copied from `<server dir>/blobs/<sha[0:2]>/<sha>` to
 * `<images>/<image_name or combo_cover_name>`, and the blob bookkeeping columns
 * are set as already synced.
 */
import { Database } from "bun:sqlite";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { GROUPS } from "../src/services/sync/schema";
import { rebuildStockStatements } from "../src/services/sync/sql";

const APP_IDENTIFIER = "com.kassir.app";

type Options = {
  server: string;
  desktop: string;
  images: string;
  out: string;
  apply: boolean;
  help: boolean;
};

/** One desktop table that travels over sync, plus how its rows are marked synced. */
type SharedTable = {
  table: string;
  group: string;
  syncAt: string | null;
};

type CopyStats = {
  images: number;
  combos: number;
  missing: string[];
};

const USAGE = `Usage: bun scripts/convert-server-data.ts [options]

Options:
  --server <path>   kassir-server SQLite file
                    (default: ../kassir-server/data/kassir.sqlite)
  --desktop <path>  existing desktop data.db (schema + local tables to keep)
                    (default: ~/.config/com.kassir.app/data.db)
  --images <dir>    desktop AppData images directory
                    (default: ~/.local/share/com.kassir.app/images)
  --out <path>      output database path
                    (default: <desktop>.converted.db)
  --apply           back up --desktop, then replace it with the converted DB
                    (requires the app to be closed: no -wal/-shm sidecars)
  --help            show this help
`;

function defaults(): Options {
  const repoRoot = resolve(import.meta.dir, "..");
  const configHome = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  const dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
  const desktop = join(configHome, APP_IDENTIFIER, "data.db");
  return {
    server: resolve(repoRoot, "..", "kassir-server", "data", "kassir.sqlite"),
    desktop,
    images: join(dataHome, APP_IDENTIFIER, "images"),
    out: `${desktop}.converted.db`,
    apply: false,
    help: false,
  };
}

function takeValue(argv: string[], index: number, arg: string): { value: string; next: number } {
  const eq = arg.indexOf("=");
  if (eq !== -1) {
    const value = arg.slice(eq + 1);
    if (value === "") throw new Error(`missing value for ${arg.slice(0, eq)}`);
    return { value, next: index };
  }
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`missing value for ${arg}`);
  }
  return { value, next: index + 1 };
}

function parseArgs(argv: string[]): Options {
  const opts = defaults();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--apply") {
      opts.apply = true;
    } else if (arg === "--server" || arg.startsWith("--server=")) {
      const { value, next } = takeValue(argv, i, arg);
      opts.server = value;
      i = next;
    } else if (arg === "--desktop" || arg.startsWith("--desktop=")) {
      const { value, next } = takeValue(argv, i, arg);
      opts.desktop = value;
      i = next;
    } else if (arg === "--images" || arg.startsWith("--images=")) {
      const { value, next } = takeValue(argv, i, arg);
      opts.images = value;
      i = next;
    } else if (arg === "--out" || arg.startsWith("--out=")) {
      const { value, next } = takeValue(argv, i, arg);
      opts.out = value;
      i = next;
    } else {
      throw new Error(`unknown option: ${arg}\n\n${USAGE}`);
    }
  }
  return opts;
}

/** SQL string literal, single-quote escaped. */
function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** SQL identifier, double-quote escaped. */
function quoteId(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/** Consistent snapshot of a live (possibly WAL) SQLite file. */
function snapshot(source: string, target: string): void {
  const db = new Database(source, { readonly: true });
  try {
    db.exec(`VACUUM INTO ${sqlString(target)}`);
  } finally {
    db.close();
  }
}

function sharedTables(): SharedTable[] {
  const out: SharedTable[] = [];
  for (const group of Object.values(GROUPS)) {
    for (const entity of group.entities) {
      out.push({ table: entity.table, group: group.group, syncAt: entity.syncAt });
    }
  }
  for (const group of Object.values(GROUPS)) {
    for (const child of group.children ?? []) {
      out.push({ table: child.table, group: group.group, syncAt: null });
    }
  }
  return out;
}

function listTables(db: Database, schema: string): string[] {
  const rows = db
    .query(
      `SELECT name FROM ${schema}.sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name`,
    )
    .all() as { name: string }[];
  return rows.map((row) => row.name);
}

function tableColumns(db: Database, schema: string, table: string): string[] {
  const rows = db
    .query(`PRAGMA ${schema}.table_info(${quoteId(table)})`)
    .all() as { name: string }[];
  return rows.map((row) => row.name);
}

function countRows(db: Database, schema: string, table: string): number {
  const row = db.query(`SELECT count(*) AS n FROM ${schema}.${quoteId(table)}`).get() as {
    n: number;
  } | null;
  return row?.n ?? 0;
}

function captureLocalCounts(db: Database, skip: Set<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const table of listTables(db, "main")) {
    if (skip.has(table) || table === "stocks") continue;
    counts.set(table, countRows(db, "main", table));
  }
  return counts;
}

/** Copies one content-addressed blob to the desktop images directory. */
function copyBlobFile(
  blobDir: string,
  imagesDir: string,
  name: string,
  sha256: string,
  copied: Map<string, string>,
  missing: string[],
): boolean {
  if (name === "" || name.includes("/") || name.includes("\\")) {
    missing.push(`${name || "<empty name>"} (invalid file name)`);
    return false;
  }
  const previous = copied.get(name);
  if (previous !== undefined) {
    if (previous === sha256) return true;
    missing.push(`${name} (name maps to both ${previous.slice(0, 8)} and ${sha256.slice(0, 8)})`);
    return false;
  }
  const source = join(blobDir, sha256.slice(0, 2), sha256);
  const dest = join(imagesDir, name);
  if (!existsSync(source) && !existsSync(dest)) {
    missing.push(`${name} (${sha256})`);
    return false;
  }
  if (existsSync(source)) copyFileSync(source, dest);
  copied.set(name, sha256);
  return true;
}

function copyBlobs(db: Database, imagesDir: string, blobDir: string): CopyStats {
  mkdirSync(imagesDir, { recursive: true });
  const copied = new Map<string, string>();
  const missing: string[] = [];
  let images = 0;
  let combos = 0;

  const imageRows = db
    .query(
      `SELECT i.image_id AS image_id, i.image_name AS name,
              i.image_updated_at AS version, b.sha256 AS sha256, b.uploaded_at AS uploaded_at
       FROM src.images i
       JOIN src.image_blob b
         ON b.image_id = i.image_id AND b.version = i.image_updated_at
       WHERE i.image_deleted_at IS NULL`,
    )
    .all() as { image_id: string; name: string; version: number; sha256: string; uploaded_at: number }[];
  const markImage = db.query(
    `UPDATE main.images
     SET image_blob_version = ?, image_blob_sha256 = ?, image_blob_sync_at = ?
     WHERE image_id = ? AND image_updated_at = ?`,
  );
  for (const row of imageRows) {
    if (!copyBlobFile(blobDir, imagesDir, row.name, row.sha256, copied, missing)) continue;
    markImage.run(row.version, row.sha256, row.uploaded_at, row.image_id, row.version);
    images += 1;
  }

  const comboRows = db
    .query(
      `SELECT c.combo_id AS combo_id, c.combo_cover_name AS name,
              c.combo_updated_at AS version, b.sha256 AS sha256, b.uploaded_at AS uploaded_at
       FROM src.combos c
       JOIN src.combo_cover_blob b
         ON b.combo_id = c.combo_id AND b.version = c.combo_updated_at
       WHERE c.combo_deleted_at IS NULL
         AND c.combo_cover_name IS NOT NULL AND c.combo_cover_name <> ''`,
    )
    .all() as { combo_id: string; name: string; version: number; sha256: string; uploaded_at: number }[];
  const markCombo = db.query(
    `UPDATE main.combos
     SET combo_cover_blob_version = ?, combo_cover_blob_sha256 = ?, combo_cover_blob_sync_at = ?
     WHERE combo_id = ? AND combo_updated_at = ?`,
  );
  for (const row of comboRows) {
    if (!copyBlobFile(blobDir, imagesDir, row.name, row.sha256, copied, missing)) continue;
    markCombo.run(row.version, row.sha256, row.uploaded_at, row.combo_id, row.version);
    combos += 1;
  }

  return { images, combos, missing };
}

/** Rebuilds the journal-derived `stocks` projection, as sync's fold does. */
function rebuildStocks(db: Database): number {
  const products = db.query("SELECT product_id FROM main.products").all() as {
    product_id: string;
  }[];
  for (const statement of rebuildStockStatements(products.map((row) => row.product_id))) {
    db.query(statement.sql).run(...(statement.bindings ?? []));
  }
  return countRows(db, "main", "stocks");
}

function validate(
  db: Database,
  shared: readonly SharedTable[],
  localBefore: Map<string, number>,
): void {
  const mismatch: string[] = [];
  for (const entry of shared) {
    const source = countRows(db, "src", entry.table);
    const dest = countRows(db, "main", entry.table);
    if (source !== dest) mismatch.push(`${entry.table}: ${dest} != ${source}`);
  }
  if (mismatch.length > 0) {
    throw new Error(`row counts differ from server: ${mismatch.join(", ")}`);
  }

  const changedLocal: string[] = [];
  for (const [table, before] of localBefore) {
    const after = countRows(db, "main", table);
    if (after !== before) changedLocal.push(`${table}: ${before} -> ${after}`);
  }
  if (changedLocal.length > 0) {
    throw new Error(`local tables changed during conversion: ${changedLocal.join(", ")}`);
  }

  const dirty: string[] = [];
  for (const entry of shared) {
    if (entry.syncAt === null) continue;
    const row = db
      .query(
        `SELECT count(*) AS n FROM main.${quoteId(entry.table)}
         WHERE ${quoteId(entry.syncAt)} IS NULL`,
      )
      .get() as { n: number } | null;
    if ((row?.n ?? 0) > 0) dirty.push(`${entry.table}: ${row?.n ?? 0}`);
  }
  if (dirty.length > 0) {
    throw new Error(`rows left with no sync marker: ${dirty.join(", ")}`);
  }

  const fk = db.query("PRAGMA main.foreign_key_check").all() as {
    table: string;
    rowid: number;
    parent: string;
  }[];
  if (fk.length > 0) {
    const sample = fk
      .slice(0, 5)
      .map((row) => `${row.table}#${row.rowid} -> ${row.parent}`)
      .join(", ");
    throw new Error(`foreign_key_check found ${fk.length} violation(s): ${sample}`);
  }
}

function convert(input: {
  serverSnapshot: string;
  tempOut: string;
  imagesDir: string;
  blobDir: string;
}): { shared: SharedTable[]; copy: CopyStats; stocks: number } {
  const db = new Database(input.tempOut);
  let attached = false;
  try {
    db.exec(`ATTACH DATABASE ${sqlString(input.serverSnapshot)} AS src`);
    attached = true;
    const shared = sharedTables();
    const replaced = new Set(shared.map((entry) => entry.table));
    const localBefore = captureLocalCounts(db, replaced);

    const groupSeq = new Map<string, number>();
    for (const group of new Set(shared.map((entry) => entry.group))) {
      const row = db
        .query(`SELECT coalesce(max(seq), 0) AS seq FROM src.${quoteId(`${group}_group_change_log`)}`)
        .get() as { seq: number } | null;
      groupSeq.set(group, Math.max(1, row?.seq ?? 0));
    }

    const clientOnly = new Set<string>([
      "image_blob_version",
      "image_blob_sha256",
      "image_blob_sync_at",
      "combo_cover_blob_version",
      "combo_cover_blob_sha256",
      "combo_cover_blob_sync_at",
    ]);
    for (const entry of shared) if (entry.syncAt !== null) clientOnly.add(entry.syncAt);

    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("BEGIN IMMEDIATE");
    let committed = false;
    try {
      for (const entry of shared) {
        const desktopCols = tableColumns(db, "main", entry.table);
        const sourceCols = tableColumns(db, "src", entry.table);
        if (sourceCols.length === 0) {
          throw new Error(`server database has no table ${entry.table}`);
        }
        const sourceSet = new Set(sourceCols);
        const missing = desktopCols.filter(
          (column) => !sourceSet.has(column) && !clientOnly.has(column),
        );
        if (missing.length > 0) {
          throw new Error(
            `desktop column(s) missing on server for ${entry.table}: ${missing.join(", ")}`,
          );
        }
        const cols = desktopCols.filter((column) => sourceSet.has(column));
        const colList = cols.map(quoteId).join(", ");
        db.exec(`DELETE FROM main.${quoteId(entry.table)}`);
        db.query(
          `INSERT INTO main.${quoteId(entry.table)} (${colList})
           SELECT ${colList} FROM src.${quoteId(entry.table)}`,
        ).run();
        if (entry.syncAt !== null) {
          db.query(
            `UPDATE main.${quoteId(entry.table)} SET ${quoteId(entry.syncAt)} = ?`,
          ).run(groupSeq.get(entry.group) ?? 1);
        }
      }

      const copy = copyBlobs(db, input.imagesDir, input.blobDir);
      const stocks = rebuildStocks(db);
      validate(db, shared, localBefore);
      db.exec("COMMIT");
      committed = true;

      const check = db.query("PRAGMA main.quick_check").all() as { quick_check: string }[];
      if (check.length !== 1 || check[0]!.quick_check !== "ok") {
        throw new Error(`quick_check failed: ${JSON.stringify(check)}`);
      }
      // Fold the WAL into the main file and drop the journal mode: the file is
      // then renamed into place as one self-contained database. Leaving WAL
      // behind would orphan a <temp>-wal next to the renamed data.db.
      db.exec("PRAGMA journal_mode = DELETE");
      return { shared, copy, stocks };
    } catch (error) {
      if (!committed) db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    if (attached) db.exec("DETACH DATABASE src");
    db.close();
  }
}

function stamp(): string {
  return new Date().toISOString().replaceAll("-", "").replaceAll(":", "").replace(/\.\d+Z$/, "Z");
}

function assertNoSidecars(desktopPath: string): void {
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = `${desktopPath}${suffix}`;
    if (existsSync(sidecar)) {
      throw new Error(
        `close the kassir app before using --apply (found ${sidecar}); or run without --apply`,
      );
    }
  }
}

function run(opts: Options): void {
  const serverPath = resolve(opts.server);
  const desktopPath = resolve(opts.desktop);
  const imagesDir = resolve(opts.images);
  if (!existsSync(serverPath)) throw new Error(`server database not found: ${serverPath}`);
  if (!existsSync(desktopPath)) throw new Error(`desktop database not found: ${desktopPath}`);

  const target = opts.apply ? desktopPath : resolve(opts.out);
  if (target === desktopPath && !opts.apply) {
    throw new Error("--out points at the desktop database; use --apply to replace it");
  }
  if (opts.apply) assertNoSidecars(desktopPath);

  const blobDir = join(dirname(serverPath), "blobs");
  const work = mkdtempSync(join(tmpdir(), "kassir-convert-"));
  const serverSnapshot = join(work, "server.sqlite");
  const desktopSnapshot = join(work, "desktop.sqlite");
  const tempOut = `${target}.tmp-${process.pid}`;
  const removeTemp = (): void => {
    for (const path of [tempOut, `${tempOut}-wal`, `${tempOut}-shm`]) {
      rmSync(path, { force: true });
    }
  };

  try {
    console.log(`snapshot ${serverPath}`);
    snapshot(serverPath, serverSnapshot);
    console.log(`snapshot ${desktopPath}`);
    if (opts.apply) {
      // --apply already proved the app is closed (no WAL/SHM sidecars), so the
      // file itself is a complete snapshot and must not be opened through
      // VACUUM INTO: opening a WAL database read-only recreates its -wal/-shm.
      copyFileSync(desktopPath, desktopSnapshot);
    } else {
      snapshot(desktopPath, desktopSnapshot);
    }

    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(desktopSnapshot, tempOut);

    const { shared, copy, stocks } = convert({
      serverSnapshot,
      tempOut,
      imagesDir,
      blobDir,
    });
    for (const suffix of ["-wal", "-shm"]) rmSync(`${tempOut}${suffix}`, { force: true });

    if (opts.apply) {
      assertNoSidecars(desktopPath);
      const backup = `${desktopPath}.bak-${stamp()}`;
      copyFileSync(desktopPath, backup);
      renameSync(tempOut, desktopPath);
      console.log(`replaced ${desktopPath}`);
      console.log(`backup   ${backup}`);
    } else {
      renameSync(tempOut, target);
      console.log(`wrote    ${target}`);
    }

    console.log(
      `synced tables: ${shared.length}, stocks lots: ${stocks}, ` +
        `image rows with bytes: ${copy.images}, combo covers: ${copy.combos}`,
    );
    if (copy.missing.length > 0) {
      const sample = copy.missing.slice(0, 5).join("; ");
      console.log(
        `warning: ${copy.missing.length} blob(s) not copied (${sample}` +
          `${copy.missing.length > 5 ? "; …" : ""}); their bookkeeping stays NULL`,
      );
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
    removeTemp();
  }
}

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) console.log(USAGE);
  else run(opts);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
