import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import {
  ComboError,
  ComboService,
  type Combo,
  type ComboComponent,
  type ComboCover,
  type ComboDiscount,
  type ComboDiscountKind,
  type ComboExtra,
  type ComboInput,
} from ".";
import Decimal from "decimal.js";
import { ActivityService, type ActivityInput } from "../activity";
import { DatabaseService, type DbError, type Statement } from "../db";
import { generateId } from "~/lib/random";
import { releaseWith } from "../image/live";
import { discountsEatLine, lineGrandTotal, purchaseTotal, recalcDiscounts } from "~/lib/purchase";
import { log } from "~/lib/log";
import { captureSyncTrigger } from "../sync/trigger";

type ComboRow = {
  combo_id: string;
  combo_name: string;
  combo_active: number;
  combo_cover_name: string | null;
  combo_cover_mime: ComboCover["mime"] | null;
  combo_updated_at: number;
  combo_sync_at: number | null;
};

type ComponentRow = {
  combo_listing_id: string;
  combo_id: string;
  listing_id: string;
  combo_listing_qty: number;
  combo_listing_order: number;
};

type ExtraRow = {
  combo_extra_id: string;
  combo_id: string;
  extra_id: string;
  combo_extra_order: number;
};

type DiscountRow = {
  combo_discount_id: string;
  combo_listing_id: string;
  combo_discount_value: number;
  combo_discount_kind: ComboDiscountKind;
  combo_discount_order: number;
};

const DISCOUNT_KINDS: readonly ComboDiscountKind[] = ["number", "percent", "pcs"];

const SELECT_COMBOS = `
  SELECT combo_id, combo_name, combo_active, combo_cover_name, combo_cover_mime,
         combo_updated_at, combo_sync_at
  FROM combos
  WHERE combo_deleted_at IS NULL
  ORDER BY combo_name COLLATE NOCASE ASC, combo_id ASC`;

function dbError(error: DbError): ComboError {
  return new ComboError({ message: error.message });
}

function rowToCombo(row: ComboRow, components: ComboComponent[], extras: ComboExtra[]): Combo {
  return {
    id: row.combo_id,
    name: row.combo_name,
    active: row.combo_active === 1,
    cover:
      row.combo_cover_name === null || row.combo_cover_mime === null
        ? null
        : { name: row.combo_cover_name, mime: row.combo_cover_mime },
    components,
    extras,
    updatedAt: row.combo_updated_at,
    syncAt: row.combo_sync_at,
  };
}

function componentStatement(comboId: string, input: ComboInput["components"]): Statement[] {
  const statements: Statement[] = [];
  input.forEach((component, order) => {
    const comboListingId = generateId();
    statements.push({
      sql: `INSERT INTO combo_listings (
          combo_listing_id, combo_id, listing_id, combo_listing_qty, combo_listing_order
        ) VALUES ($1, $2, $3, $4, $5)`,
      bindings: [comboListingId, comboId, component.listingId, component.quantity, order],
    });
    component.discounts.forEach((discount, discountOrder) => {
      // A zero row is the editor's blank line, not a rule the template carries.
      if (discount.value === 0) return;
      statements.push({
        sql: `INSERT INTO combo_discounts (
            combo_discount_id, combo_listing_id, combo_discount_value,
            combo_discount_kind, combo_discount_order
          ) VALUES ($1, $2, $3, $4, $5)`,
        bindings: [generateId(), comboListingId, discount.value, discount.kind, discountOrder],
      });
    });
  });
  return statements;
}

function extraStatement(comboId: string, ids: string[]): Statement[] {
  return ids.map((extraId, order) => ({
    sql: `INSERT INTO combo_extras (combo_extra_id, combo_id, extra_id, combo_extra_order)
          VALUES ($1, $2, $3, $4)`,
    bindings: [generateId(), comboId, extraId, order],
  }));
}

export const ComboLive = Layer.effect(
  ComboService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;
    const notify = yield* captureSyncTrigger();
    // A combo's cover is a file like any other; this service holds the database,
    // so it takes the gate directly rather than the tag.
    const images = releaseWith(db);
    const combosRef = yield* SubscriptionRef.make<Combo[]>([]);
    let loaded = false;

    function load(): Effect.Effect<Combo[], ComboError> {
      return Effect.gen(function* () {
        const rows = yield* db.selectMany<ComboRow>(SELECT_COMBOS).pipe(Effect.mapError(dbError));
        const ids = rows.map((row) => row.combo_id);
        if (ids.length === 0) return [];
        const marks = ids.map(() => "?").join(", ");
        const components = yield* db
          .selectMany<ComponentRow>(
            `SELECT combo_listing_id, combo_id, listing_id, combo_listing_qty, combo_listing_order
             FROM combo_listings WHERE combo_id IN (${marks})
             ORDER BY combo_listing_order, combo_listing_id`,
            ids,
          )
          .pipe(Effect.mapError(dbError));
        const extras = yield* db
          .selectMany<ExtraRow>(
            `SELECT combo_extra_id, combo_id, extra_id, combo_extra_order
             FROM combo_extras WHERE combo_id IN (${marks})
             ORDER BY combo_extra_order, combo_extra_id`,
            ids,
          )
          .pipe(Effect.mapError(dbError));
        const componentIds = components.map((row) => row.combo_listing_id);
        const discounts =
          componentIds.length === 0
            ? []
            : yield* db
                .selectMany<DiscountRow>(
                  `SELECT combo_discount_id, combo_listing_id, combo_discount_value,
                        combo_discount_kind, combo_discount_order
                 FROM combo_discounts
                 WHERE combo_listing_id IN (${componentIds.map(() => "?").join(", ")})
                 ORDER BY combo_discount_order, combo_discount_id`,
                  componentIds,
                )
                .pipe(Effect.mapError(dbError));
        const discountsByComponent = new Map<string, ComboDiscount[]>();
        for (const row of discounts) {
          const list = discountsByComponent.get(row.combo_listing_id) ?? [];
          list.push({
            id: row.combo_discount_id,
            value: row.combo_discount_value,
            kind: row.combo_discount_kind,
            order: row.combo_discount_order,
          });
          discountsByComponent.set(row.combo_listing_id, list);
        }
        const componentsByCombo = new Map<string, ComboComponent[]>();
        for (const row of components) {
          const list = componentsByCombo.get(row.combo_id) ?? [];
          list.push({
            id: row.combo_listing_id,
            listingId: row.listing_id,
            quantity: row.combo_listing_qty,
            order: row.combo_listing_order,
            discounts: discountsByComponent.get(row.combo_listing_id) ?? [],
          });
          componentsByCombo.set(row.combo_id, list);
        }
        const extrasByCombo = new Map<string, ComboExtra[]>();
        for (const row of extras) {
          const list = extrasByCombo.get(row.combo_id) ?? [];
          list.push({
            id: row.combo_extra_id,
            extraId: row.extra_id,
            order: row.combo_extra_order,
          });
          extrasByCombo.set(row.combo_id, list);
        }
        return rows.map((row) =>
          rowToCombo(
            row,
            componentsByCombo.get(row.combo_id) ?? [],
            extrasByCombo.get(row.combo_id) ?? [],
          ),
        );
      });
    }

    function hydrate(): Effect.Effect<void, ComboError> {
      return load().pipe(
        Effect.tap((combos) => SubscriptionRef.set(combosRef, combos)),
        Effect.tap(() => Effect.sync(() => (loaded = true))),
        Effect.asVoid,
      );
    }

    function ensureLoaded(): Effect.Effect<void, ComboError> {
      return loaded ? Effect.void : hydrate();
    }

    type ListingInfo = { name: string; price: number };
    type ExtraInfo = { name: string; value: number; kind: "number" | "percent" };

    function readListings(ids: readonly string[]): Effect.Effect<Map<string, ListingInfo>, ComboError> {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return Effect.succeed(new Map());
      const marks = unique.map((_, index) => `$${index + 1}`).join(", ");
      return db
        .selectMany<{ listing_id: string; listing_name: string; listing_price: number }>(
          `SELECT listing_id, listing_name, listing_price FROM listings WHERE listing_id IN (${marks})`,
          unique,
        )
        .pipe(
          Effect.mapError(dbError),
          Effect.map(
            (rows) =>
              new Map(rows.map((row) => [row.listing_id, { name: row.listing_name, price: row.listing_price }])),
          ),
        );
    }

    function readExtras(ids: readonly string[]): Effect.Effect<Map<string, ExtraInfo>, ComboError> {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return Effect.succeed(new Map());
      const marks = unique.map((_, index) => `$${index + 1}`).join(", ");
      return db
        .selectMany<{ extra_id: string; extra_name: string; extra_value: number; extra_kind: "number" | "percent" }>(
          `SELECT extra_id, extra_name, extra_value, extra_kind FROM extras WHERE extra_id IN (${marks})`,
          unique,
        )
        .pipe(
          Effect.mapError(dbError),
          Effect.map(
            (rows) =>
              new Map(
                rows.map((row) => [
                  row.extra_id,
                  { name: row.extra_name, value: row.extra_value, kind: row.extra_kind },
                ]),
              ),
          ),
        );
    }

    function componentSnapshots(
      components: readonly { listingId: string; quantity: number }[],
      listings: ReadonlyMap<string, ListingInfo>,
    ): { name: string; quantity: number }[] {
      return components.map((component) => ({
        name: listings.get(component.listingId)?.name ?? component.listingId,
        quantity: component.quantity,
      }));
    }

    function extraNames(
      ids: readonly string[],
      extras: ReadonlyMap<string, ExtraInfo>,
    ): string[] {
      return ids.map((id) => extras.get(id)?.name ?? id);
    }

    function comboPrice(
      components: readonly ComboInput["components"][number][],
      extraIds: readonly string[],
      listings: ReadonlyMap<string, ListingInfo>,
      extras: ReadonlyMap<string, ExtraInfo>,
    ): number {
      let subtotal = new Decimal(0);
      for (const component of components) {
        const listing = listings.get(component.listingId);
        if (listing === undefined) continue;
        const discounts = recalcDiscounts(
          listing.price,
          component.quantity,
          component.discounts.map((discount) => ({ ...discount, eff: 0, total: 0 })),
        );
        subtotal = subtotal.plus(
          lineGrandTotal({ price: listing.price, qty: component.quantity, discounts }),
        );
      }
      const selected = extraIds.flatMap((id) => {
        const extra = extras.get(id);
        return extra === undefined ? [] : [extra];
      });
      return purchaseTotal(selected, subtotal).toNumber();
    }

    function diffValue(
      before: unknown,
      after: unknown,
    ): { from: unknown; to: unknown } | null {
      return JSON.stringify(before) === JSON.stringify(after)
        ? null
        : { from: before, to: after };
    }

    function commit(statements: Statement[], event: ActivityInput) {
      return activity
        .tx(statements, event)
        .pipe(Effect.mapError(dbError), Effect.zipRight(notify("combo")));
    }

    function validate(
      input: ComboInput,
      exceptId: string | null,
    ): Effect.Effect<string, ComboError> {
      return Effect.gen(function* () {
        const name = input.name.trim();
        if (name === "")
          return yield* Effect.fail(new ComboError({ message: "Nama combo harus diisi." }));
        if (input.components.length === 0) {
          return yield* Effect.fail(new ComboError({ message: "Tambahkan minimal satu listing." }));
        }
        if (
          input.components.some(
            (component) => !Number.isInteger(component.quantity) || component.quantity < 1,
          )
        ) {
          return yield* Effect.fail(
            new ComboError({ message: "Jumlah listing harus bilangan bulat minimal 1." }),
          );
        }
        if (
          new Set(input.components.map((component) => component.listingId)).size !==
          input.components.length
        ) {
          return yield* Effect.fail(
            new ComboError({ message: "Listing yang sama tidak boleh ditambahkan dua kali." }),
          );
        }
        for (const component of input.components) {
          for (const discount of component.discounts) {
            if (!DISCOUNT_KINDS.includes(discount.kind)) {
              return yield* Effect.fail(
                new ComboError({ message: "Jenis diskon combo tidak dikenal." }),
              );
            }
            if (!Number.isFinite(discount.value) || discount.value < 0) {
              return yield* Effect.fail(
                new ComboError({ message: "Nilai diskon combo tidak valid." }),
              );
            }
            if (discount.kind === "percent" && discount.value > 100) {
              return yield* Effect.fail(
                new ComboError({ message: "Diskon persen maksimal 100%." }),
              );
            }
          }
        }
        if (new Set(input.extraIds).size !== input.extraIds.length) {
          return yield* Effect.fail(
            new ComboError({ message: "Tambahan yang sama tidak boleh dipilih dua kali." }),
          );
        }
        const duplicate = yield* db
          .selectMany<{ combo_id: string }>(
            `SELECT combo_id FROM combos
             WHERE combo_deleted_at IS NULL AND combo_name = $1 COLLATE NOCASE
               AND ($2 IS NULL OR combo_id <> $2) LIMIT 1`,
            [name, exceptId],
          )
          .pipe(Effect.mapError(dbError));
        if (duplicate.length > 0) {
          return yield* Effect.fail(new ComboError({ message: "Nama combo sudah digunakan." }));
        }

        const listingIds = input.components.map((component) => component.listingId);
        const listingMarks = listingIds.map(() => "?").join(", ");
        const liveListings = yield* db
          .selectMany<{ listing_id: string; listing_price: number }>(
            `SELECT l.listing_id, l.listing_price
             FROM listings l JOIN products p ON p.product_id = l.product_id
             WHERE l.listing_deleted_at IS NULL AND p.product_deleted_at IS NULL
               AND (p.product_flag & 1) = 0 AND l.listing_id IN (${listingMarks})`,
            listingIds,
          )
          .pipe(Effect.mapError(dbError));
        if (liveListings.length !== listingIds.length) {
          return yield* Effect.fail(
            new ComboError({ message: "Satu atau lebih listing combo sudah tidak tersedia." }),
          );
        }
        const priceById = new Map(liveListings.map((row) => [row.listing_id, row.listing_price]));
        for (const component of input.components) {
          const price = priceById.get(component.listingId) ?? 0;
          const discounts = recalcDiscounts(
            price,
            component.quantity,
            component.discounts.map((discount) => ({ ...discount, eff: 0, total: 0 })),
          );
          if (discountsEatLine({ price, qty: component.quantity, discounts })) {
            return yield* Effect.fail(
              new ComboError({ message: "Diskon melebihi harga listing combo." }),
            );
          }
        }
        if (input.extraIds.length > 0) {
          const marks = input.extraIds.map(() => "?").join(", ");
          const liveExtras = yield* db
            .selectMany<{ extra_id: string }>(
              `SELECT extra_id FROM extras WHERE extra_deleted_at IS NULL AND extra_id IN (${marks})`,
              input.extraIds,
            )
            .pipe(Effect.mapError(dbError));
          if (liveExtras.length !== input.extraIds.length) {
            return yield* Effect.fail(
              new ComboError({
                message: "Satu atau lebih biaya atau potongan sudah tidak tersedia.",
              }),
            );
          }
        }
        return name;
      });
    }

    return {
      get: {
        all: () => ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(combosRef))),
        changes: Stream.unwrap(ensureLoaded().pipe(Effect.as(combosRef.changes))),
      },
      add(input) {
        return Effect.gen(function* () {
          const name = yield* validate(input, null);
          const id = generateId();
          const now = Date.now();
          const listings = yield* readListings(input.components.map((component) => component.listingId));
          const extras = yield* readExtras(input.extraIds);
          const statements: Statement[] = [
            {
              sql: `INSERT INTO combos (
                  combo_id, combo_name, combo_active, combo_cover_name, combo_cover_mime,
                  combo_updated_at, combo_sync_at, combo_deleted_at,
                  combo_cover_blob_version, combo_cover_blob_sha256, combo_cover_blob_sync_at
                ) VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, $7, NULL, NULL)`,
              bindings: [
                id,
                name,
                input.active ? 1 : 0,
                input.cover?.name ?? null,
                input.cover?.mime ?? null,
                now,
                // A new cover file was just written under this clock, so it owes
                // an upload (`sync_at` NULL). No cover means nothing to move.
                input.cover === null ? null : now,
              ],
            },
            ...componentStatement(id, input.components),
            ...extraStatement(id, input.extraIds),
          ];
          yield* commit(statements, {
            action: "combo.create",
            entity: "combo",
            entityId: id,
            entityLabel: name,
            detail: {
              name,
              active: input.active,
              components: componentSnapshots(input.components, listings),
              extras: extraNames(input.extraIds, extras),
              price: comboPrice(input.components, input.extraIds, listings, extras),
            },
          });
          yield* hydrate();
          return id;
        });
      },
      set: {
        info(id, input) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const name = yield* validate(input, id);
            const previous = (yield* SubscriptionRef.get(combosRef)).find(
              (combo) => combo.id === id,
            );
            if (previous === undefined) {
              return yield* Effect.fail(new ComboError({ message: "Combo tidak ditemukan." }));
            }
            const now = Date.now();
            const nextClock = Math.max(now, previous.updatedAt + 1);
            // The cover file is identified by its name, so an unchanged name is
            // unchanged bytes: the byte claim follows the new header clock and
            // nothing is re-uploaded. A new name (or a cleared cover) resets the
            // trio — the new file owes an upload, a cleared one owes nothing.
            const coverUnchanged =
              previous.cover !== null && previous.cover.name === input.cover?.name;
            // `$6` is always referenced so the binding count matches the SQL: a
            // cleared cover sets the version to NULL, a kept or new one to the
            // clock the file now belongs to. The id is `$7` (it appears last, in
            // the WHERE) because the driver binds `$n` in first-appearance order,
            // not by number.
            const coverColumns =
              input.cover === null
                ? `combo_cover_blob_version = $6, combo_cover_blob_sha256 = NULL,
                   combo_cover_blob_sync_at = NULL`
                : coverUnchanged
                  ? `combo_cover_blob_version = $6`
                  : `combo_cover_blob_version = $6, combo_cover_blob_sha256 = NULL,
                     combo_cover_blob_sync_at = NULL`;
            const previousComponents = previous.components.map((component) => ({
              listingId: component.listingId,
              quantity: component.quantity,
            }));
            const previousExtraIds = previous.extras.map((extra) => extra.extraId);
            const listings = yield* readListings([
              ...previousComponents.map((component) => component.listingId),
              ...input.components.map((component) => component.listingId),
            ]);
            const extras = yield* readExtras([...previousExtraIds, ...input.extraIds]);
            const beforeComponents = componentSnapshots(previousComponents, listings);
            const afterComponents = componentSnapshots(input.components, listings);
            const beforeExtras = extraNames(previousExtraIds, extras);
            const afterExtras = extraNames(input.extraIds, extras);
            const changes: Record<string, { from: unknown; to: unknown }> = {};
            const nameChange = diffValue(previous.name, name);
            if (nameChange !== null) changes.name = nameChange;
            const activeChange = diffValue(previous.active, input.active);
            if (activeChange !== null) changes.active = activeChange;
            const componentChange = diffValue(beforeComponents, afterComponents);
            if (componentChange !== null) changes.components = componentChange;
            const extraChange = diffValue(beforeExtras, afterExtras);
            if (extraChange !== null) changes.extras = extraChange;
            const coverChanged =
              previous.cover?.name !== input.cover?.name ||
              previous.cover?.mime !== input.cover?.mime;
            const statements: Statement[] = [
              {
                sql: `UPDATE combos SET
                    combo_name = $1, combo_active = $2, combo_cover_name = $3, combo_cover_mime = $4,
                    combo_updated_at = max($5, combo_updated_at + 1), combo_sync_at = NULL,
                    ${coverColumns}
                  WHERE combo_id = $7 AND combo_deleted_at IS NULL`,
                bindings: [
                  name,
                  input.active ? 1 : 0,
                  input.cover?.name ?? null,
                  input.cover?.mime ?? null,
                  now,
                  input.cover === null ? null : nextClock,
                  id,
                ],
              },
              { sql: `DELETE FROM combo_listings WHERE combo_id = $1`, bindings: [id] },
              ...componentStatement(id, input.components),
              { sql: `DELETE FROM combo_extras WHERE combo_id = $1`, bindings: [id] },
              ...extraStatement(id, input.extraIds),
            ];
            if (Object.keys(changes).length === 0 && !coverChanged) return;
            yield* commit(statements, {
              action: "combo.update",
              entity: "combo",
              entityId: id,
              entityLabel: name,
              detail: { name, changes },
            });
            yield* hydrate();
            if (previous.cover !== null && previous.cover.name !== input.cover?.name) {
              // A *release*, never an unlink. This combo has just stopped naming the
              // file (the commit above cleared or replaced the column), so a count
              // of what is left is the only thing that knows whether any row still
              // shows it: the same picture can sit in a product gallery, a cart or
              // a record, and the name is a hash of the bytes, so a second combo
              // cover lands on it too.
              yield* images
                .release(previous.cover.name)
                .pipe(
                  Effect.catchAll((error) =>
                    Effect.sync(() => log.error(`combo cover delete failed: ${error.message}`)),
                  ),
                );
            }
          });
        },
      },
      delete: {
        byId(id) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const previous = (yield* SubscriptionRef.get(combosRef)).find(
              (combo) => combo.id === id,
            );
            if (previous === undefined) {
              return yield* Effect.fail(new ComboError({ message: "Combo tidak ditemukan." }));
            }
            const now = Date.now();
            yield* commit(
              [
                {
                  sql: `UPDATE combos SET
                    combo_cover_name = NULL, combo_cover_mime = NULL,
                    combo_cover_blob_version = NULL, combo_cover_blob_sha256 = NULL,
                    combo_cover_blob_sync_at = NULL,
                    combo_deleted_at = max($1, combo_updated_at + 1),
                    combo_updated_at = max($1, combo_updated_at + 1), combo_sync_at = NULL
                  WHERE combo_id = $2 AND combo_deleted_at IS NULL`,
                  bindings: [now, id],
                },
              ],
              {
                action: "combo.delete",
                entity: "combo",
                entityId: id,
                entityLabel: previous.name,
                detail: { name: previous.name },
              },
            );
            yield* hydrate();
            if (previous.cover !== null) {
              // The combo is a tombstone now, so it no longer owns the file — but
              // `refs.sql` is what answers whether anything else does.
              yield* images
                .release(previous.cover.name)
                .pipe(
                  Effect.catchAll((error) =>
                    Effect.sync(() => log.error(`combo cover delete failed: ${error.message}`)),
                  ),
                );
            }
          });
        },
      },
      refresh: hydrate,
    };
  }),
);
