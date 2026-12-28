import { Effect, type Context } from "effect";
import { image } from "~/lib/image";
import { log } from "~/lib/log";
import type { DatabaseService, DbError, Statement } from "../db";

type DatabaseImpl = Context.Tag.Service<typeof DatabaseService>;

const LIVE_PRODUCT_IMAGES = `SELECT image_id, image_name, image_updated_at
  FROM images
  WHERE product_id = $1
    AND image_deleted_at IS NULL
    AND (
      image_blob_version IS NOT NULL
      OR image_blob_sha256 IS NOT NULL
      OR image_blob_sync_at IS NOT NULL
    )
  ORDER BY image_order, image_id`;

export type ImageRepairReport = {
  inspected: number;
  broken: number;
};

/**
 * Checks the local files of one product's images and forgets any copy that is
 * missing or damaged, so the byte channel fetches it again from the server.
 *
 * The three blob columns are this device's claim about the file on disk; a file
 * that disappeared behind the app's back leaves that claim stale, and neither
 * upload (`blob_sync_at IS NULL`) nor fetch (`blob_version IS NOT version`) would
 * ever select the row. Clearing the claim — keeping the row's clock untouched —
 * makes the next fetch ask the manifest for the row's current version and, when
 * the server still has it, download the picture again.
 */
export function repairProductImages(
  db: DatabaseImpl,
  productId: string,
): Effect.Effect<ImageRepairReport, DbError> {
  return Effect.gen(function* () {
    const rows = yield* db.selectMany<{
      image_id: string;
      image_name: string;
      image_updated_at: number;
    }>(LIVE_PRODUCT_IMAGES, [productId]);

    const broken: typeof rows = [];
    for (const row of rows) {
      const health = yield* image.inspect(row.image_name);
      if (health === "ok") continue;
      broken.push(row);
      log.info(
        `sync: gambar ${row.image_id} (${row.image_name}) ${
          health === "missing" ? "tidak ada" : "rusak"
        } — mengambil ulang dari server`,
      );
    }

    if (broken.length > 0) {
      const statements: Statement[] = broken.map((row) => ({
        sql: `UPDATE images SET
            image_blob_version = NULL, image_blob_sha256 = NULL, image_blob_sync_at = NULL
          WHERE image_id = $1 AND image_updated_at = $2`,
        bindings: [row.image_id, row.image_updated_at],
      }));
      yield* db.transaction(statements);
    }

    return { inspected: rows.length, broken: broken.length };
  });
}
