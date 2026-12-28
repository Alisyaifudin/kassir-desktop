import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import {
  isPublished,
  PRODUCT_FLAG_UNPUBLISHED,
  ProductDuplicateCode,
  ProductError,
  ProductService,
  type ImageInput,
  type Listing,
  type ListingInput,
  type Mime,
  type Product,
  type ProductEvent,
  type ProductFull,
  type ProductImage,
  type ProductName,
  type ProductNameInput,
  type Property,
  type PropertyInput,
  type ProductSale,
  type Stock,
} from ".";
import { type DbError, type Statement, DatabaseService } from "../db";
import { releaseWith } from "../image/live";
import { NotFound } from "~/lib/effect-error";
import { log } from "~/lib/log";
import { generateId } from "~/lib/random";
import { validateProductInput } from "./validate-input";
import { captureSyncTrigger } from "../sync/trigger";
import { journalCapitalSql, rebuildStockStatements } from "../sync/sql";
import { ActivityService, type ActivityInput } from "../activity";
import {
  adjustStatements,
  consumeStatements,
  receivePortion,
  receiveStatements,
  type StockLot,
} from "./stock-sql";

type ProductRow = {
  product_id: string;
  product_name: string;
  product_note: string;
  product_flag: number;
  product_updated_at: number;
  product_sync_at: number | null;
};

type ProductHeaderRow = {
  product_name: string;
  product_note: string;
  product_flag: number;
};

type ImageNameRow = {
  image_id: string;
  image_name: string;
  image_order: number;
};

type ListingRow = {
  listing_id: string;
  product_id: string;
  listing_name: string;
  listing_price: number;
  listing_unit: number;
  listing_kind: string;
  listing_code: string | null;
  listing_updated_at: number;
  listing_sync_at: number | null;
};

type PropertyRow = {
  property_id: string;
  product_id: string;
  property_key: string;
  property_value: string;
  property_updated_at: number;
  property_sync_at: number | null;
};

type ProductNameRow = {
  product_name_id: string;
  product_id: string;
  product_name_value: string;
  product_name_updated_at: number;
  product_name_sync_at: number | null;
};

type ImageRow = {
  image_id: string;
  product_id: string;
  image_order: number;
  image_name: string;
  image_mime: Mime;
  image_updated_at: number;
  image_sync_at: number | null;
};

type ProductCategoryRow = {
  product_category_id: string;
  product_id: string;
  category_id: string;
  product_category_updated_at: number;
  product_category_sync_at: number | null;
};

type StockRow = {
  stock_id: string;
  product_id: string;
  stock_value: number;
  stock_capital: number;
  stock_created_at: number;
  stock_updated_at: number;
};

type EventRow = {
  product_event_id: string;
  product_event_created_at: number;
  product_event_value: number;
  product_event_capital: number;
  product_event_note: string;
  product_id: string;
  stock_id: string | null;
  record_id: string | null;
  /** The sold price, through the record line this event moved; NULL for a manual correction. */
  record_listing_price: number | null;
};

type SaleRow = {
  record_id: string;
  listing_id: string | null;
  record_listing_name: string;
  record_listing_kind: string;
  record_listing_price: number;
  record_listing_qty: number;
  record_listing_capital: number;
  record_listing_total: number;
  record_paid_at: number;
};

type ProductState = {
  id: string;
  name: string;
  note: string;
  flag: number;
  updatedAt: number;
  syncAt: number | null;
  listings: Listing[];
  stocks: Stock[];
  properties: Property[];
  productNames: ProductName[];
  images: ProductImage[];
  /**
   * The live `product_category` rows for this product.
   *
   * The link row is kept, not just its `category_id`: a save has to soft-delete
   * the row it drops, and a row has an id of its own (the pair is not the key —
   * see migration-53).
   */
  links: ProductCategoryLink[];
};

/** One live `product_category` row: which category, and the row that says so. */
type ProductCategoryLink = {
  id: string;
  categoryId: string;
  updatedAt: number;
  syncAt: number | null;
};

function rowToListing(row: ListingRow): Listing {
  return {
    id: row.listing_id,
    productId: row.product_id,
    name: row.listing_name,
    price: row.listing_price,
    unit: row.listing_unit,
    kind: row.listing_kind,
    code: row.listing_code,
    updatedAt: row.listing_updated_at,
    syncAt: row.listing_sync_at,
  };
}

function rowToProperty(row: PropertyRow): Property {
  return {
    id: row.property_id,
    productId: row.product_id,
    key: row.property_key,
    value: row.property_value,
    updatedAt: row.property_updated_at,
    syncAt: row.property_sync_at,
  };
}

function rowToProductName(row: ProductNameRow): ProductName {
  return {
    id: row.product_name_id,
    productId: row.product_id,
    value: row.product_name_value,
    updatedAt: row.product_name_updated_at,
    syncAt: row.product_name_sync_at,
  };
}

function rowToImage(row: ImageRow): ProductImage {
  return {
    id: row.image_id,
    productId: row.product_id,
    order: row.image_order,
    name: row.image_name,
    mime: row.image_mime,
    updatedAt: row.image_updated_at,
    syncAt: row.image_sync_at,
  };
}

function rowToLink(row: ProductCategoryRow): ProductCategoryLink {
  return {
    id: row.product_category_id,
    categoryId: row.category_id,
    updatedAt: row.product_category_updated_at,
    syncAt: row.product_category_sync_at,
  };
}

function rowToStock(row: StockRow): Stock {
  return {
    id: row.stock_id,
    productId: row.product_id,
    value: row.stock_value,
    capital: row.stock_capital,
    createdAt: row.stock_created_at,
    updatedAt: row.stock_updated_at,
  };
}

function rowToEvent(row: EventRow): ProductEvent {
  return {
    id: row.product_event_id,
    createdAt: row.product_event_created_at,
    value: row.product_event_value,
    capital: row.product_event_capital,
    note: row.product_event_note,
    productId: row.product_id,
    stockId: row.stock_id,
    recordId: row.record_id,
    price: row.record_listing_price,
  };
}

function rowToSale(row: SaleRow): ProductSale {
  return {
    recordId: row.record_id,
    listingId: row.listing_id,
    name: row.record_listing_name,
    kind: row.record_listing_kind,
    price: row.record_listing_price,
    qty: row.record_listing_qty,
    capital: row.record_listing_capital,
    total: row.record_listing_total,
    paidAt: row.record_paid_at,
  };
}

function toProduct(state: ProductState): Product {
  let stock = 0;
  let capitalValue = 0;
  // The dearest lot that still holds stock, and the dearest of all of them. A lot
  // that is sold out says nothing about what a piece costs *now* — its capital is
  // a past purchase — so it only speaks when nothing else can: every lot empty.
  let stocked: number | null = null;
  let anyLot = 0;
  for (const lot of state.stocks) {
    stock += lot.value;
    capitalValue += lot.value * lot.capital;
    if (lot.value > 0) {
      stocked = stocked === null ? lot.capital : Math.max(stocked, lot.capital);
    } else {
      anyLot = Math.max(anyLot, lot.capital);
    }
  }
  const cover = state.images.reduce<ProductImage | null>(
    (best, image) => (best === null || image.order < best.order ? image : best),
    null,
  );
  return {
    id: state.id,
    name: state.name,
    note: state.note,
    flag: state.flag,
    altNames: state.productNames.map((name) => name.value),
    listings: state.listings,
    categoryIds: state.links.map((link) => link.categoryId),
    stock,
    capital: stock > 0 ? capitalValue / stock : 0,
    maxCapital: stocked ?? anyLot,
    cover,
    updatedAt: state.updatedAt,
    syncAt: state.syncAt,
  };
}

function toProductFull(state: ProductState): ProductFull {
  return {
    ...toProduct(state),
    stocks: state.stocks,
    properties: state.properties,
    productNames: state.productNames,
    images: [...state.images].sort((a, b) => a.order - b.order),
  };
}

function dbErrorToProductError(error: DbError): ProductError {
  return new ProductError({ message: error.message });
}

/**
 * `null` for "no code": an empty string is stored as NULL, which is what
 * "this listing has no code" means. The value itself is stored as given;
 * uniqueness is case-insensitive, the same comparison a scan makes.
 *
 * The rule is asked by the service (see `codeTaken`) rather than held by an
 * index: a code another till assigned is a legal row that a pull page must
 * store (migration-56), and a unique index would fail the whole page instead.
 */
function normalizeCode(input: ListingInput): string | null {
  const code = input.code?.trim() ?? "";
  return code === "" ? null : code;
}

function listingInsert(
  productId: string,
  listingId: string,
  input: ListingInput,
  now: number,
): Statement {
  const code = normalizeCode(input);
  return {
    sql: `INSERT INTO listings (
        listing_id, product_id, listing_name, listing_price, listing_unit, listing_kind,
        listing_code, listing_updated_at, listing_sync_at, listing_deleted_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL, NULL)`,
    bindings: [listingId, productId, input.name, input.price, input.unit, input.kind, code, now],
  };
}

function listingUpdate(input: ListingInput, listingId: string, now: number): Statement {
  const code = normalizeCode(input);
  return {
    sql: `UPDATE listings SET
        listing_name = $1, listing_price = $2, listing_unit = $3, listing_kind = $4,
        listing_code = $5, listing_updated_at = max($6, listing_updated_at + 1), listing_sync_at = NULL
      WHERE listing_id = $7`,
    bindings: [input.name, input.price, input.unit, input.kind, code, now, listingId],
  };
}

function propertyInsert(
  productId: string,
  propertyId: string,
  input: PropertyInput,
  now: number,
): Statement {
  return {
    sql: `INSERT INTO properties (
        property_id, product_id, property_key, property_value,
        property_updated_at, property_sync_at, property_deleted_at
      ) VALUES ($1, $2, $3, $4, $5, NULL, NULL)`,
    bindings: [propertyId, productId, input.key, input.value, now],
  };
}

/**
 * The child tombstones a product delete sends (§6.2).
 *
 * The server has no cascade: the deleting device soft-deletes every live child
 * in the same push batch. Events are audit and stock history and are left alone.
 */
function childTombstones(productId: string, now: number): Statement[] {
  const children = [
    { table: "product_names", prefix: "product_name" },
    { table: "properties", prefix: "property" },
    { table: "listings", prefix: "listing" },
    { table: "images", prefix: "image" },
    // The category links are children of the product too: a product that is gone
    // must not keep showing up in a category's list.
    { table: "product_category", prefix: "product_category" },
  ] as const;
  return children.map(({ table, prefix }) => ({
    sql: `UPDATE ${table} SET
        ${prefix}_deleted_at = max($1, ${prefix}_updated_at + 1),
        ${prefix}_updated_at = max($1, ${prefix}_updated_at + 1),
        ${prefix}_sync_at = NULL
      WHERE product_id = $2 AND ${prefix}_deleted_at IS NULL`,
    bindings: [now, productId],
  }));
}

function productNameInsert(
  productId: string,
  productNameId: string,
  input: ProductNameInput,
  now: number,
): Statement {
  return {
    sql: `INSERT INTO product_names (
        product_name_id, product_id, product_name_value,
        product_name_updated_at, product_name_sync_at, product_name_deleted_at
      ) VALUES ($1, $2, $3, $4, NULL, NULL)`,
    bindings: [productNameId, productId, input.value, now],
  };
}

/** One live link row. The pair is not the key — the row has an id of its own. */
function categoryLinkInsert(productId: string, categoryId: string, now: number): Statement {
  return {
    sql: `INSERT INTO product_category (
        product_category_id, product_id, category_id,
        product_category_updated_at, product_category_sync_at, product_category_deleted_at
      ) VALUES ($1, $2, $3, $4, NULL, NULL)`,
    bindings: [generateId(), productId, categoryId, now],
  };
}

const SELECT_PRODUCTS =
  "SELECT product_id, product_name, product_note, product_flag, product_updated_at, product_sync_at FROM products WHERE product_deleted_at IS NULL";
const SELECT_LISTINGS =
  "SELECT listing_id, product_id, listing_name, listing_price, listing_unit, listing_kind, listing_code, listing_updated_at, listing_sync_at FROM listings WHERE listing_deleted_at IS NULL";
const SELECT_PROPERTIES =
  "SELECT property_id, product_id, property_key, property_value, property_updated_at, property_sync_at FROM properties WHERE property_deleted_at IS NULL";
const SELECT_PRODUCT_NAMES =
  "SELECT product_name_id, product_id, product_name_value, product_name_updated_at, product_name_sync_at FROM product_names WHERE product_name_deleted_at IS NULL";
const SELECT_IMAGES =
  "SELECT image_id, product_id, image_order, image_name, image_mime, image_updated_at, image_sync_at FROM images WHERE image_deleted_at IS NULL";
// Live links only: a soft-deleted link is a tombstone for the sync, not a
// category the product is filed under.
const SELECT_PRODUCT_CATEGORIES =
  "SELECT product_category_id, product_id, category_id, product_category_updated_at, product_category_sync_at FROM product_category WHERE product_category_deleted_at IS NULL";
const SELECT_STOCKS =
  "SELECT stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at FROM stocks WHERE stock_deleted_at IS NULL";

// The three "is this value taken?" questions the writers ask before an insert.
//
// They live here, not in the schema, because none of them is a rule of the wire:
// two devices may assign the same code, property key or alias while offline, and
// the row the second one wrote is a legal row the merge must store rather than
// fail the page on (migration-56). The comparison each one makes is the one the
// old unique index made: NOCASE for a code a scan may type in either case, exact
// for a key and an alias, which the app normalises before it writes.
const SELECT_LISTING_BY_CODE = `
  SELECT listing_id AS id FROM listings
  WHERE listing_deleted_at IS NULL
    AND listing_code = $1 COLLATE NOCASE
    AND ($2 IS NULL OR listing_id <> $2)
  LIMIT 1`;
const SELECT_PROPERTY_BY_KEY = `
  SELECT property_id AS id FROM properties
  WHERE property_deleted_at IS NULL
    AND product_id = $1 AND property_key = $2
    AND ($3 IS NULL OR property_id <> $3)
  LIMIT 1`;
const SELECT_PRODUCT_NAME_BY_VALUE = `
  SELECT product_name_id AS id FROM product_names
  WHERE product_name_deleted_at IS NULL
    AND product_id = $1 AND product_name_value = $2
    AND ($3 IS NULL OR product_name_id <> $3)
  LIMIT 1`;

// `record_listings` no longer carries `listing_id` (the product snapshot is the
// link now), so the sale is selected by its `product_id`; the listing id is not
// part of the sale row.
const SELECT_SALES = `
  SELECT
    NULL AS listing_id, rl.record_listing_name, rl.record_listing_kind,
    rl.record_listing_price, rl.record_listing_qty, rl.record_listing_capital,
    rl.record_listing_total, r.record_paid_at, r.record_id
  FROM record_listings rl
  JOIN records r ON r.record_id = rl.record_id
  WHERE r.record_deleted_at IS NULL
    -- A sale is 'incoming': the enum follows the money, not the goods.
    AND r.record_mode = 'incoming'
    AND rl.product_id = $1
    AND r.record_paid_at >= $2 AND r.record_paid_at < $3
  ORDER BY r.record_paid_at ASC`;
const SELECT_STOCK_OPENING =
  "SELECT COALESCE(SUM(product_event_value), 0) AS delta FROM product_events WHERE product_id = $1 AND product_event_deleted_at IS NULL AND product_event_created_at < $2";
/**
 * A voided event is history, not a movement (§5.3, §6.3): deleting a record
 * tombstones the journal rows it wrote, and the fold already leaves them out. The
 * page has to agree with the fold, or the ledger would explain a stock figure with
 * a movement that no longer counts.
 */
const LIVE_EVENT = "product_event_deleted_at IS NULL";
/**
 * The price the line was sold at, for the movement this event is.
 *
 * A `record_listings` row points at the exact event its portion caused (a line
 * split across lots has one row per portion, all at the same price), so the
 * lookup is 1:1; `MIN` only keeps it from multiplying rows if that ever stops
 * being true. NULL when nothing points at the event: a manual correction sold
 * nothing, so it has no price to name.
 */
const EVENT_PRICE_SQL = `(
  SELECT MIN(rl.record_listing_price)
  FROM record_listings rl
  WHERE rl.product_event_id = product_events.product_event_id
) AS record_listing_price`;

const SELECT_STOCK_EVENTS =
  "SELECT product_event_id, product_event_created_at, product_event_value, product_event_capital, product_event_note, product_id, stock_id, record_id, " +
  EVENT_PRICE_SQL +
  ` FROM product_events WHERE product_id = $1 AND ${LIVE_EVENT} AND product_event_created_at >= $2 AND product_event_created_at < $3 ORDER BY product_event_created_at ASC`;

export const ProductLive = Layer.effect(
  ProductService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const notify = yield* captureSyncTrigger();
    // The same gate `ImageService` exposes, taken directly: this service already
    // holds the database, and a gallery row going away has to free its file.
    const images = releaseWith(db);
    const activity = yield* ActivityService;

    const productsRef = yield* SubscriptionRef.make<ProductState[]>([]);
    let loaded = false;

    function productHeader(id: string): Effect.Effect<ProductHeaderRow | null, ProductError> {
      return db
        .selectMany<ProductHeaderRow>(
          `SELECT product_name, product_note, product_flag FROM products
           WHERE product_id = $1 AND product_deleted_at IS NULL`,
          [id],
        )
        .pipe(
          Effect.mapError(dbErrorToProductError),
          Effect.map((rows) => rows[0] ?? null),
        );
    }

    function productLabel(id: string): Effect.Effect<string, ProductError> {
      return productHeader(id).pipe(Effect.map((header) => header?.product_name ?? id));
    }

    /** Resolve ids to category names; unknown ids fall back to the id itself. */
    function categoryNames(ids: readonly string[]): Effect.Effect<string[], ProductError> {
      return Effect.gen(function* () {
        const wanted = [...new Set(ids)];
        if (wanted.length === 0) return [];
        const placeholders = wanted.map((_, index) => `$${index + 1}`).join(", ");
        const rows = yield* db
          .selectMany<{ category_id: string; category_name: string }>(
            `SELECT category_id, category_name FROM categories WHERE category_id IN (${placeholders})`,
            wanted,
          )
          .pipe(Effect.mapError(dbErrorToProductError));
        const names = new Map(rows.map((row) => [row.category_id, row.category_name]));
        return wanted.map((id) => names.get(id) ?? id);
      });
    }

    function liveImages(productId: string): Effect.Effect<ImageNameRow[], ProductError> {
      return db
        .selectMany<ImageNameRow>(
          `SELECT image_id, image_name, image_order FROM images
           WHERE product_id = $1 AND image_deleted_at IS NULL
           ORDER BY image_order ASC, rowid ASC`,
          [productId],
        )
        .pipe(Effect.mapError(dbErrorToProductError));
    }

    function latestStockNote(stockId: string): Effect.Effect<string, ProductError> {
      return db
        .selectMany<{ product_event_note: string }>(
          `SELECT product_event_note FROM product_events
           WHERE stock_id = $1 AND product_event_deleted_at IS NULL
           ORDER BY product_event_created_at DESC, rowid DESC LIMIT 1`,
          [stockId],
        )
        .pipe(
          Effect.mapError(dbErrorToProductError),
          Effect.map((rows) => rows[0]?.product_event_note ?? ""),
        );
    }

    function readListingRow(
      productId: string,
      listingId: string,
    ): Effect.Effect<ListingRow | null, ProductError> {
      return db
        .selectMany<ListingRow>(
          `SELECT listing_id, product_id, listing_name, listing_price, listing_unit,
                  listing_kind, listing_code, listing_updated_at, listing_sync_at
             FROM listings
            WHERE product_id = $1 AND listing_id = $2 AND listing_deleted_at IS NULL`,
          [productId, listingId],
        )
        .pipe(
          Effect.mapError(dbErrorToProductError),
          Effect.map((rows) => rows[0] ?? null),
        );
    }

    function readPropertyRow(
      productId: string,
      propertyId: string,
    ): Effect.Effect<PropertyRow | null, ProductError> {
      return db
        .selectMany<PropertyRow>(
          `SELECT property_id, product_id, property_key, property_value,
                  property_updated_at, property_sync_at
             FROM properties
            WHERE product_id = $1 AND property_id = $2 AND property_deleted_at IS NULL`,
          [productId, propertyId],
        )
        .pipe(
          Effect.mapError(dbErrorToProductError),
          Effect.map((rows) => rows[0] ?? null),
        );
    }

    function readProductNameRow(
      productId: string,
      productNameId: string,
    ): Effect.Effect<ProductNameRow | null, ProductError> {
      return db
        .selectMany<ProductNameRow>(
          `SELECT product_name_id, product_id, product_name_value,
                  product_name_updated_at, product_name_sync_at
             FROM product_names
            WHERE product_id = $1 AND product_name_id = $2 AND product_name_deleted_at IS NULL`,
          [productId, productNameId],
        )
        .pipe(
          Effect.mapError(dbErrorToProductError),
          Effect.map((rows) => rows[0] ?? null),
        );
    }

    /** The journal fold's projection for one product, read without writing it. */
    function projectedStocks(productId: string): Effect.Effect<Stock[], ProductError> {
      return db
        .selectMany<StockRow>(
          `SELECT
              e.stock_id, e.product_id,
              (SELECT SUM(v.product_event_value) FROM product_events v
                WHERE v.stock_id = e.stock_id AND v.product_event_deleted_at IS NULL) AS stock_value,
              ${journalCapitalSql("e.stock_id", "e.product_event_capital")} AS stock_capital,
              (SELECT MIN(m.product_event_created_at) FROM product_events m WHERE m.stock_id = e.stock_id) AS stock_created_at,
              (SELECT MAX(m.product_event_created_at) FROM product_events m WHERE m.stock_id = e.stock_id) AS stock_updated_at
            FROM product_events e
            WHERE e.stock_id IS NOT NULL
              AND e.product_id = $1
              AND e.product_event_deleted_at IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM stocks retired
                WHERE retired.stock_id = e.stock_id AND retired.stock_deleted_at IS NOT NULL
              )
              AND EXISTS (SELECT 1 FROM products p WHERE p.product_id = e.product_id)
              AND NOT EXISTS (
                SELECT 1 FROM product_events n
                WHERE n.stock_id = e.stock_id
                  AND n.product_event_deleted_at IS NULL
                  AND (
                    n.product_event_created_at > e.product_event_created_at
                    OR (n.product_event_created_at = e.product_event_created_at
                        AND n.product_event_id > e.product_event_id)
                  )
              )`,
          [productId],
        )
        .pipe(
          Effect.mapError(dbErrorToProductError),
          Effect.map((rows) => rows.map(rowToStock)),
        );
    }

    function loadAll(): Effect.Effect<ProductState[], ProductError> {
      return Effect.gen(function* () {
        const [
          productRows,
          listingRows,
          propertyRows,
          productNameRows,
          imageRows,
          stockRows,
          categoryRows,
        ] = yield* Effect.all([
          db.selectMany<ProductRow>(SELECT_PRODUCTS),
          db.selectMany<ListingRow>(SELECT_LISTINGS),
          db.selectMany<PropertyRow>(SELECT_PROPERTIES),
          db.selectMany<ProductNameRow>(SELECT_PRODUCT_NAMES),
          db.selectMany<ImageRow>(SELECT_IMAGES),
          db.selectMany<StockRow>(SELECT_STOCKS),
          db.selectMany<ProductCategoryRow>(SELECT_PRODUCT_CATEGORIES),
        ]).pipe(Effect.mapError(dbErrorToProductError));

        return toStates({
          productRows,
          listingRows,
          propertyRows,
          productNameRows,
          imageRows,
          stockRows,
          categoryRows,
        });
      });
    }

    /**
     * The same aggregate for a handful of products. Committing a record only
     * moves the stock of the products on its lines, so a sale must not pay for
     * reading the whole catalogue: this is the bounded counterpart of `loadAll`
     * (six SELECTs, each narrowed by `product_id IN (...)`).
     */
    function loadMany(ids: string[]): Effect.Effect<ProductState[], ProductError> {
      const inList = ids.map((_, index) => `$${index + 1}`).join(", ");
      return Effect.gen(function* () {
        const [
          productRows,
          listingRows,
          propertyRows,
          productNameRows,
          imageRows,
          stockRows,
          categoryRows,
        ] = yield* Effect.all([
          db.selectMany<ProductRow>(`${SELECT_PRODUCTS} AND product_id IN (${inList})`, ids),
          db.selectMany<ListingRow>(`${SELECT_LISTINGS} AND product_id IN (${inList})`, ids),
          db.selectMany<PropertyRow>(`${SELECT_PROPERTIES} AND product_id IN (${inList})`, ids),
          db.selectMany<ProductNameRow>(
            `${SELECT_PRODUCT_NAMES} AND product_id IN (${inList})`,
            ids,
          ),
          db.selectMany<ImageRow>(`${SELECT_IMAGES} AND product_id IN (${inList})`, ids),
          db.selectMany<StockRow>(`${SELECT_STOCKS} AND product_id IN (${inList})`, ids),
          db.selectMany<ProductCategoryRow>(
            `${SELECT_PRODUCT_CATEGORIES} AND product_id IN (${inList})`,
            ids,
          ),
        ]).pipe(Effect.mapError(dbErrorToProductError));

        return toStates({
          productRows,
          listingRows,
          propertyRows,
          productNameRows,
          imageRows,
          stockRows,
          categoryRows,
        });
      });
    }

    function toStates(rows: {
      productRows: ProductRow[];
      listingRows: ListingRow[];
      propertyRows: PropertyRow[];
      productNameRows: ProductNameRow[];
      imageRows: ImageRow[];
      stockRows: StockRow[];
      categoryRows: ProductCategoryRow[];
    }): ProductState[] {
      const {
        productRows,
        listingRows,
        propertyRows,
        productNameRows,
        imageRows,
        stockRows,
        categoryRows,
      } = rows;
      const byId = new Map<string, ProductState>();
      for (const row of productRows) {
        byId.set(row.product_id, {
          id: row.product_id,
          name: row.product_name,
          note: row.product_note,
          flag: row.product_flag,
          updatedAt: row.product_updated_at,
          syncAt: row.product_sync_at,
          listings: [],
          stocks: [],
          properties: [],
          productNames: [],
          images: [],
          links: [],
        });
      }
      for (const row of listingRows) byId.get(row.product_id)?.listings.push(rowToListing(row));
      for (const row of propertyRows) byId.get(row.product_id)?.properties.push(rowToProperty(row));
      for (const row of productNameRows)
        byId.get(row.product_id)?.productNames.push(rowToProductName(row));
      for (const row of imageRows) byId.get(row.product_id)?.images.push(rowToImage(row));
      for (const row of stockRows) byId.get(row.product_id)?.stocks.push(rowToStock(row));
      for (const row of categoryRows) byId.get(row.product_id)?.links.push(rowToLink(row));

      const states = [...byId.values()];
      for (const state of states) {
        state.listings.sort((a, b) => a.name.localeCompare(b.name));
        state.properties.sort((a, b) => a.key.localeCompare(b.key));
        state.productNames.sort((a, b) => a.value.localeCompare(b.value));
        state.images.sort((a, b) => a.order - b.order);
        state.stocks.sort((a, b) => a.createdAt - b.createdAt);
      }
      states.sort((a, b) => a.name.localeCompare(b.name));
      return states;
    }

    /**
     * True when a freshly read state describes the same rows as the one in the
     * ref, compared value by value.
     *
     * The `*_updated_at` timestamps are part of the comparison, but they are
     * deliberately **not** the only signal: writers stamp them with `Date.now()`,
     * which has 1 ms granularity (coarser under load), and multi-write flows touch
     * the same rows back to back. Deciding identity from the clock alone lets two
     * writes inside one millisecond read back as "unchanged", so the ref keeps the
     * old object, emits nothing, and the POS sells the old price and old stock.
     * Comparing the handful of primitives each row actually carries cannot be
     * fooled that way.
     */
    function sameChildren<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): boolean {
      return a.length === b.length && a.every((item, index) => same(item, b[index]));
    }

    function sameListing(a: Listing, b: Listing): boolean {
      return (
        a.id === b.id &&
        a.name === b.name &&
        a.price === b.price &&
        a.unit === b.unit &&
        a.kind === b.kind &&
        a.code === b.code &&
        a.updatedAt === b.updatedAt &&
        a.syncAt === b.syncAt
      );
    }

    function sameStock(a: Stock, b: Stock): boolean {
      return (
        a.id === b.id &&
        a.value === b.value &&
        a.capital === b.capital &&
        a.createdAt === b.createdAt &&
        a.updatedAt === b.updatedAt
      );
    }

    function sameProperty(a: Property, b: Property): boolean {
      return (
        a.id === b.id &&
        a.key === b.key &&
        a.value === b.value &&
        a.updatedAt === b.updatedAt &&
        a.syncAt === b.syncAt
      );
    }

    function sameProductName(a: ProductName, b: ProductName): boolean {
      return (
        a.id === b.id && a.value === b.value && a.updatedAt === b.updatedAt && a.syncAt === b.syncAt
      );
    }

    function sameImage(a: ProductImage, b: ProductImage): boolean {
      return (
        a.id === b.id &&
        a.order === b.order &&
        a.name === b.name &&
        a.mime === b.mime &&
        a.updatedAt === b.updatedAt &&
        a.syncAt === b.syncAt
      );
    }

    /** Number of lots whose cached row disagrees between the two snapshots. */
    function countStockDrift(before: readonly Stock[], after: readonly Stock[]): number {
      const left = new Map(before.map((stock) => [stock.id, stock]));
      const right = new Map(after.map((stock) => [stock.id, stock]));
      const ids = new Set([...left.keys(), ...right.keys()]);
      let changed = 0;
      for (const id of ids) {
        const a = left.get(id);
        const b = right.get(id);
        if (a === undefined || b === undefined || !sameStock(a, b)) changed += 1;
      }
      return changed;
    }

    function sameLink(a: ProductCategoryLink, b: ProductCategoryLink): boolean {
      return (
        a.id === b.id &&
        a.categoryId === b.categoryId &&
        a.updatedAt === b.updatedAt &&
        a.syncAt === b.syncAt
      );
    }

    function sameState(a: ProductState, b: ProductState): boolean {
      return (
        a.name === b.name &&
        a.note === b.note &&
        a.flag === b.flag &&
        a.updatedAt === b.updatedAt &&
        a.syncAt === b.syncAt &&
        sameChildren(a.listings, b.listings, sameListing) &&
        sameChildren(a.stocks, b.stocks, sameStock) &&
        sameChildren(a.properties, b.properties, sameProperty) &&
        sameChildren(a.productNames, b.productNames, sameProductName) &&
        sameChildren(a.images, b.images, sameImage) &&
        sameChildren(a.links, b.links, sameLink)
      );
    }

    /**
     * Re-reads the catalogue. Unchanged products keep their identity, so a write
     * that touches one row does not invalidate every memoised list downstream.
     */
    function hydrate(): Effect.Effect<void, ProductError> {
      return Effect.gen(function* () {
        const states = yield* loadAll();
        const previous = yield* SubscriptionRef.get(productsRef);
        const byId = new Map(previous.map((state) => [state.id, state]));
        const merged = states.map((state) => {
          const before = byId.get(state.id);
          return before !== undefined && sameState(before, state) ? before : state;
        });
        loaded = true;
        // Nothing actually changed: do not emit, so no page re-renders.
        const unchanged =
          merged.length === previous.length && merged.every((state, i) => state === previous[i]);
        if (unchanged) return;
        yield* SubscriptionRef.set(productsRef, merged);
      });
    }

    /**
     * Re-reads only the given products and folds them into the aggregate, so a
     * committed record costs O(its lines) instead of O(catalogue). Products the
     * commit created are added, ones it removed drop out, and untouched states
     * keep their identity.
     */
    function hydrateMany(ids: string[]): Effect.Effect<void, ProductError> {
      if (ids.length === 0) return Effect.void;
      return Effect.gen(function* () {
        // Nothing to fold into yet: the first read has to be the whole catalogue.
        if (!loaded) return yield* hydrate();
        const states = yield* loadMany(ids);
        const previous = yield* SubscriptionRef.get(productsRef);
        const touched = new Set(ids);
        const fresh = new Map(states.map((state) => [state.id, state]));
        const seen = new Set<string>();
        const merged: ProductState[] = [];
        for (const state of previous) {
          if (!touched.has(state.id)) {
            merged.push(state);
            continue;
          }
          seen.add(state.id);
          const next = fresh.get(state.id);
          // Deleted by the commit: drop it rather than serving a ghost product.
          if (next === undefined) continue;
          merged.push(sameState(state, next) ? state : next);
        }
        // Products the commit created are not in the ref yet.
        for (const state of states) {
          if (!seen.has(state.id)) merged.push(state);
        }
        merged.sort((a, b) => a.name.localeCompare(b.name));
        const unchanged =
          merged.length === previous.length && merged.every((state, i) => state === previous[i]);
        if (unchanged) return;
        yield* SubscriptionRef.set(productsRef, merged);
      });
    }

    // `get.all` / `changes` hand out `Product`, not the internal `ProductState`.
    // Re-mapping them on every emission would throw away the identity
    // preservation above, so the views (and the array) are memoised.
    const productViews = new WeakMap<ProductState, Product>();
    let viewedStates: ProductState[] | null = null;
    let viewedProducts: Product[] = [];

    function toProducts(states: ProductState[]): Product[] {
      if (states === viewedStates) return viewedProducts;
      viewedStates = states;
      viewedProducts = states.map((state) => {
        const cached = productViews.get(state);
        if (cached !== undefined) return cached;
        const view = toProduct(state);
        productViews.set(state, view);
        return view;
      });
      return viewedProducts;
    }

    function ensureLoaded(): Effect.Effect<void, ProductError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    function commit(
      statements: Statement[],
      activityInput?: ActivityInput,
    ): Effect.Effect<void, ProductError> {
      // Every mutation of this service goes through here, so this is also the one
      // place the live sync triggers can hear about it (`notifySync`) — a screen
      // added later cannot forget to announce its write. The announcement waits
      // for the commit: a failed write must not start a cycle about itself.
      return Effect.gen(function* () {
        if (activityInput === undefined) {
          yield* db.transaction(statements).pipe(Effect.mapError(dbErrorToProductError));
        } else {
          yield* activity
            .tx(statements, activityInput)
            .pipe(Effect.mapError(dbErrorToProductError));
        }
        yield* notify("product");
      });
    }

    /**
     * The "one live row per value" rules, asked before a write.
     *
     * `migration-56` dropped the three unique indexes that used to hold them:
     * a value another device chose while offline is a legal row that a pull page
     * must store, and an index turned that page into a failed commit — a group
     * that could never move again. So the rule is the service's, asked here for
     * the rows the operator creates, and deliberately not asked for a row that
     * arrives through the merge (which goes straight to SQL).
     */
    function taken(
      query: string,
      bindings: (string | number | null)[],
    ): Effect.Effect<boolean, ProductError> {
      return db.selectMany<{ id: string }>(query, bindings).pipe(
        Effect.mapError(dbErrorToProductError),
        Effect.map((rows) => rows.length > 0),
      );
    }

    /** Is `code` on another live listing? `exceptId` is the row being edited. */
    function codeTaken(
      code: string,
      exceptId: string | null,
    ): Effect.Effect<boolean, ProductError> {
      return taken(SELECT_LISTING_BY_CODE, [code, exceptId]);
    }

    /** Is `key` already a live property of this product? */
    function propertyKeyTaken(
      productId: string,
      key: string,
      exceptId: string | null,
    ): Effect.Effect<boolean, ProductError> {
      return taken(SELECT_PROPERTY_BY_KEY, [productId, key, exceptId]);
    }

    /** Is `value` already a live alias of this product? */
    function productNameTaken(
      productId: string,
      value: string,
      exceptId: string | null,
    ): Effect.Effect<boolean, ProductError> {
      return taken(SELECT_PRODUCT_NAME_BY_VALUE, [productId, value, exceptId]);
    }

    function byId(id: string): Effect.Effect<ProductFull, ProductError | NotFound> {
      return ensureLoaded().pipe(
        Effect.zipRight(SubscriptionRef.get(productsRef)),
        Effect.flatMap((states) => {
          const state = states.find((s) => s.id === id);
          if (state === undefined) {
            return Effect.fail(new NotFound({ message: "Produk tidak ditemukan" }));
          }
          return Effect.succeed(toProductFull(state));
        }),
      );
    }

    /**
     * The product a listing belongs to. A cart line names the listing it sells
     * from and nothing more, so the detail sheet asks by listing — one in-memory
     * lookup over the states `byId` already reads, with no second query.
     */
    function byListing(listingId: string): Effect.Effect<ProductFull, ProductError | NotFound> {
      return ensureLoaded().pipe(
        Effect.zipRight(SubscriptionRef.get(productsRef)),
        Effect.flatMap((states) => {
          const state = states.find((candidate) =>
            candidate.listings.some((listing) => listing.id === listingId),
          );
          if (state === undefined) {
            return Effect.fail(new NotFound({ message: "Produk tidak ditemukan" }));
          }
          return Effect.succeed(toProductFull(state));
        }),
      );
    }

    return {
      get: {
        all() {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(productsRef)),
            Effect.map(toProducts),
          );
        },
        byId,
        byListing,
        byCode(value) {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(productsRef)),
            Effect.map((states) =>
              states
                .filter((state) =>
                  state.listings.some(
                    (listing) =>
                      listing.code !== null && listing.code.toLowerCase() === value.toLowerCase(),
                  ),
                )
                .map(toProduct),
            ),
          );
        },
        unsync() {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(productsRef)),
            Effect.map((states) => states.filter((s) => s.syncAt === null).map(toProduct)),
          );
        },
        performance(id, range) {
          return Effect.gen(function* () {
            const [sales, opening, events] = yield* Effect.all([
              db.selectMany<SaleRow>(SELECT_SALES, [id, range.from, range.to]),
              db.selectMany<{ delta: number }>(SELECT_STOCK_OPENING, [id, range.from]),
              db.selectMany<EventRow>(SELECT_STOCK_EVENTS, [id, range.from, range.to]),
            ]).pipe(Effect.mapError(dbErrorToProductError));
            return {
              sales: sales.map(rowToSale),
              stockOpening: opening[0]?.delta ?? 0,
              stockEvents: events.map(rowToEvent),
            };
          });
        },
        changes: Stream.unwrap(
          ensureLoaded().pipe(Effect.as(productsRef.changes.pipe(Stream.map(toProducts)))),
        ),
        changesFull: Stream.unwrap(
          ensureLoaded().pipe(
            Effect.as(productsRef.changes.pipe(Stream.map((states) => states.map(toProductFull)))),
          ),
        ),
      },
      add(input) {
        return Effect.gen(function* () {
          // The one place the *values* are checked: a negative price or a
          // negative cost basis must never reach `listings`/`stocks`, whichever
          // writer asked for the insert (form or JSON import).
          const invalid = validateProductInput(input);
          if (invalid !== null) {
            return yield* Effect.fail(new ProductError({ message: invalid }));
          }

          const productId = generateId();
          const now = Date.now();
          const categories = yield* categoryNames(input.categoryIds ?? []);

          // A code this device already uses on another product is refused here,
          // before the write: `migration-56` dropped the unique index so a pull
          // page can store a code another till assigned, which means the service
          // is the only place that keeps the shop's "one code" rule.
          for (const listing of input.listings) {
            const code = normalizeCode(listing);
            if (code === null) continue;
            if (yield* codeTaken(code, null)) {
              return yield* Effect.fail(new ProductDuplicateCode({ value: code }));
            }
          }

          const statements: Statement[] = [
            {
              sql: `INSERT INTO products (
                  product_id, product_name, product_note,
                  product_updated_at, product_sync_at, product_deleted_at
                ) VALUES ($1, $2, $3, $4, NULL, NULL)`,
              bindings: [productId, input.name, input.note, now],
            },
          ];
          for (const listing of input.listings) {
            statements.push(listingInsert(productId, generateId(), listing, now));
          }
          for (const stock of input.stocks) {
            statements.push(...receiveStatements(productId, stock, now));
          }
          for (const property of input.properties) {
            statements.push(propertyInsert(productId, generateId(), property, now));
          }
          // `Set` because the form hands over ticks: one category can never mean
          // two rows, so dedupe here (the old pair index is gone, migration-55).
          for (const categoryId of new Set(input.categoryIds ?? [])) {
            statements.push(categoryLinkInsert(productId, categoryId, now));
          }

          const totalStock = input.stocks.reduce((sum, stock) => sum + stock.value, 0);
          const capitalValue = input.stocks.reduce(
            (sum, stock) => sum + stock.value * stock.capital,
            0,
          );
          const stock =
            totalStock > 0
              ? { value: totalStock, capital: capitalValue / totalStock }
              : { value: 0, capital: input.stocks[0]?.capital ?? 0 };
          yield* commit(statements, {
            action: "product.create",
            entity: "product",
            entityId: productId,
            entityLabel: input.name,
            detail: {
              name: input.name,
              note: input.note,
              listings: input.listings.map((listing) => ({
                name: listing.name,
                price: listing.price,
                unit: listing.unit,
              })),
              stock,
              categories,
            },
          });
          yield* hydrateMany([productId]);
          return productId;
        });
      },
      set: {
        info(id, info) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const before = states.find((state) => state.id === id);
            const changes: Record<string, { from: string; to: string }> = {};
            if (before !== undefined && before.name !== info.name) {
              changes.name = { from: before.name, to: info.name };
            }
            if (before !== undefined && before.note !== info.note) {
              changes.note = { from: before.note, to: info.note };
            }
            const now = Date.now();
            yield* commit(
              [
                {
                  sql: `UPDATE products SET
                      product_name = $1, product_note = $2,
                      product_updated_at = max($3, product_updated_at + 1), product_sync_at = NULL
                    WHERE product_id = $4`,
                  bindings: [info.name, info.note, now, id],
                },
              ],
              before !== undefined && Object.keys(changes).length > 0
                ? {
                    action: "product.update",
                    entity: "product",
                    entityId: id,
                    entityLabel: before.name,
                    detail: { changes },
                  }
                : undefined,
            );
            yield* hydrateMany([id]);
          });
        },
        publish(id, published) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const before = states.find((state) => state.id === id);
            const now = Date.now();
            // Masked, not assigned: another meaning may share `product_flag`
            // later, and publishing must not clear its bits.
            const next = published
              ? `product_flag & ~${PRODUCT_FLAG_UNPUBLISHED}`
              : `product_flag | ${PRODUCT_FLAG_UNPUBLISHED}`;
            const changed =
              before !== undefined && isPublished({ flag: before.flag }) !== published;
            yield* commit(
              [
                {
                  sql: `UPDATE products SET
                      product_flag = ${next},
                      product_updated_at = max($1, product_updated_at + 1), product_sync_at = NULL
                    WHERE product_id = $2`,
                  bindings: [now, id],
                },
              ],
              changed && before !== undefined
                ? {
                    action: "product.publish",
                    entity: "product",
                    entityId: id,
                    entityLabel: before.name,
                    detail: { published },
                  }
                : undefined,
            );
            yield* hydrateMany([id]);
          });
        },
        categories(id, categoryIds) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const state = states.find((entry) => entry.id === id);
            if (state === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Produk tidak ditemukan" }));
            }

            const desired = new Set(categoryIds);
            const live = new Set(state.links.map((link) => link.categoryId));
            const now = Date.now();
            const statements: Statement[] = [];

            // Only the links that are actually gone: a save that changed nothing
            // about categories must not touch a single row (and must not bump a
            // clock, which would put the product back in the push queue).
            for (const link of state.links) {
              if (desired.has(link.categoryId)) continue;
              statements.push({
                sql: `UPDATE product_category SET
                    product_category_deleted_at = max($1, product_category_updated_at + 1),
                    product_category_updated_at = max($1, product_category_updated_at + 1),
                    product_category_sync_at = NULL
                  WHERE product_category_id = $2`,
                bindings: [now, link.id],
              });
            }
            for (const categoryId of desired) {
              if (!live.has(categoryId)) {
                statements.push(categoryLinkInsert(id, categoryId, now));
              }
            }
            if (statements.length === 0) return;

            const fromNames = yield* categoryNames(state.links.map((link) => link.categoryId));
            const toNames = yield* categoryNames([...desired]);
            yield* commit(statements, {
              action: "product.categories_update",
              entity: "product",
              entityId: id,
              entityLabel: state.name,
              detail: { from: fromNames, to: toNames },
            });
            yield* hydrateMany([id]);
          });
        },
        listing: {
          add(productId, input) {
            return Effect.gen(function* () {
              const code = normalizeCode(input);
              if (code !== null && (yield* codeTaken(code, null))) {
                return yield* Effect.fail(new ProductDuplicateCode({ value: code }));
              }

              const label = yield* productLabel(productId);
              const listingId = generateId();
              const now = Date.now();
              yield* commit([listingInsert(productId, listingId, input, now)], {
                action: "product.listing_add",
                entity: "product",
                entityId: productId,
                entityLabel: label,
                detail: {
                  listingId,
                  name: input.name,
                  price: input.price,
                  unit: input.unit,
                  kind: input.kind,
                  code,
                },
              });
              yield* hydrateMany([productId]);
              return listingId;
            });
          },
          update(productId, listingId, input) {
            return Effect.gen(function* () {
              const code = normalizeCode(input);
              if (code !== null && (yield* codeTaken(code, listingId))) {
                return yield* Effect.fail(new ProductDuplicateCode({ value: code }));
              }

              const before = yield* readListingRow(productId, listingId);
              const changes: Record<string, { from: unknown; to: unknown }> = {};
              if (before !== null) {
                if (before.listing_name !== input.name) {
                  changes.name = { from: before.listing_name, to: input.name };
                }
                if (before.listing_price !== input.price) {
                  changes.price = { from: before.listing_price, to: input.price };
                }
                if (before.listing_unit !== input.unit) {
                  changes.unit = { from: before.listing_unit, to: input.unit };
                }
                if (before.listing_kind !== input.kind) {
                  changes.kind = { from: before.listing_kind, to: input.kind };
                }
                if (before.listing_code !== code) {
                  changes.code = { from: before.listing_code, to: code };
                }
              }
              const label = yield* productLabel(productId);
              const now = Date.now();
              yield* commit(
                [listingUpdate(input, listingId, now)],
                before !== null && Object.keys(changes).length > 0
                  ? {
                      action: "product.listing_update",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: { listingId, name: input.name, changes },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
          remove(productId, listingId) {
            return Effect.gen(function* () {
              const before = yield* readListingRow(productId, listingId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              yield* commit(
                [
                  {
                    sql: `UPDATE listings SET
                        listing_deleted_at = max($1, listing_updated_at + 1),
                        listing_updated_at = max($1, listing_updated_at + 1), listing_sync_at = NULL
                      WHERE listing_id = $2`,
                    bindings: [now, listingId],
                  },
                ],
                before !== null
                  ? {
                      action: "product.listing_remove",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: {
                        listingId,
                        name: before.listing_name,
                        price: before.listing_price,
                      },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
        },
        property: {
          add(productId, input) {
            return Effect.gen(function* () {
              if (yield* propertyKeyTaken(productId, input.key, null)) {
                return yield* Effect.fail(
                  new ProductError({ message: `Properti "${input.key}" sudah ada.` }),
                );
              }

              const label = yield* productLabel(productId);
              const propertyId = generateId();
              const now = Date.now();
              yield* commit([propertyInsert(productId, propertyId, input, now)], {
                action: "product.property_add",
                entity: "product",
                entityId: productId,
                entityLabel: label,
                detail: { propertyId, key: input.key, value: input.value },
              });
              yield* hydrateMany([productId]);
              return propertyId;
            });
          },
          update(productId, propertyId, input) {
            return Effect.gen(function* () {
              if (yield* propertyKeyTaken(productId, input.key, propertyId)) {
                return yield* Effect.fail(
                  new ProductError({ message: `Properti "${input.key}" sudah ada.` }),
                );
              }

              const before = yield* readPropertyRow(productId, propertyId);
              const changes: Record<string, { from: unknown; to: unknown }> = {};
              if (before !== null) {
                if (before.property_key !== input.key) {
                  changes.key = { from: before.property_key, to: input.key };
                }
                if (before.property_value !== input.value) {
                  changes.value = { from: before.property_value, to: input.value };
                }
              }
              const label = yield* productLabel(productId);
              const now = Date.now();
              yield* commit(
                [
                  {
                    sql: `UPDATE properties SET
                        property_key = $1, property_value = $2,
                        property_updated_at = max($3, property_updated_at + 1), property_sync_at = NULL
                      WHERE property_id = $4`,
                    bindings: [input.key, input.value, now, propertyId],
                  },
                ],
                before !== null && Object.keys(changes).length > 0
                  ? {
                      action: "product.property_update",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: { propertyId, changes },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
          remove(productId, propertyId) {
            return Effect.gen(function* () {
              const before = yield* readPropertyRow(productId, propertyId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              yield* commit(
                [
                  {
                    sql: `UPDATE properties SET
                        property_deleted_at = max($1, property_updated_at + 1),
                        property_updated_at = max($1, property_updated_at + 1), property_sync_at = NULL
                      WHERE property_id = $2`,
                    bindings: [now, propertyId],
                  },
                ],
                before !== null
                  ? {
                      action: "product.property_remove",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: {
                        propertyId,
                        key: before.property_key,
                        value: before.property_value,
                      },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
        },
        productName: {
          add(productId, input) {
            return Effect.gen(function* () {
              if (yield* productNameTaken(productId, input.value, null)) {
                return yield* Effect.fail(
                  new ProductError({ message: `Nama lain "${input.value}" sudah ada.` }),
                );
              }

              const label = yield* productLabel(productId);
              const productNameId = generateId();
              const now = Date.now();
              yield* commit([productNameInsert(productId, productNameId, input, now)], {
                action: "product.alias_add",
                entity: "product",
                entityId: productId,
                entityLabel: label,
                detail: { productNameId, value: input.value },
              });
              yield* hydrateMany([productId]);
              return productNameId;
            });
          },
          update(productId, productNameId, input) {
            return Effect.gen(function* () {
              if (yield* productNameTaken(productId, input.value, productNameId)) {
                return yield* Effect.fail(
                  new ProductError({ message: `Nama lain "${input.value}" sudah ada.` }),
                );
              }

              const before = yield* readProductNameRow(productId, productNameId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              yield* commit(
                [
                  {
                    sql: `UPDATE product_names SET
                        product_name_value = $1,
                        product_name_updated_at = max($2, product_name_updated_at + 1), product_name_sync_at = NULL
                      WHERE product_name_id = $3`,
                    bindings: [input.value, now, productNameId],
                  },
                ],
                before !== null && before.product_name_value !== input.value
                  ? {
                      action: "product.alias_update",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: {
                        productNameId,
                        changes: {
                          value: { from: before.product_name_value, to: input.value },
                        },
                      },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
          remove(productId, productNameId) {
            return Effect.gen(function* () {
              const before = yield* readProductNameRow(productId, productNameId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              yield* commit(
                [
                  {
                    sql: `UPDATE product_names SET
                        product_name_deleted_at = max($1, product_name_updated_at + 1),
                        product_name_updated_at = max($1, product_name_updated_at + 1), product_name_sync_at = NULL
                      WHERE product_name_id = $2`,
                    bindings: [now, productNameId],
                  },
                ],
                before !== null
                  ? {
                      action: "product.alias_remove",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: { productNameId, value: before.product_name_value },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
        },
        image: {
          add(productId, input: ImageInput) {
            return Effect.gen(function* () {
              const before = yield* liveImages(productId);
              const label = yield* productLabel(productId);
              const imageId = generateId();
              const now = Date.now();
              yield* commit(
                [
                  {
                    // The row's clock and `image_blob_version` are the same `now`:
                    // this write is what produces the bytes, so the file the caller
                    // saves next belongs to this version (§8.7.1). `image_blob_sha256`
                    // stays NULL until the server answers an upload with the digest it
                    // computed, and `image_blob_sync_at` stays NULL until then too.
                    sql: `INSERT INTO images (
                        image_id, image_order, image_name, image_mime, product_id,
                        image_updated_at, image_sync_at, image_deleted_at,
                        image_blob_version, image_blob_sha256, image_blob_sync_at
                      ) VALUES (
                        $1,
                        (SELECT COALESCE(MAX(image_order), -1) + 1 FROM images
                          WHERE product_id = $2 AND image_deleted_at IS NULL),
                        $3, $4, $2, $5, NULL, NULL, $5, NULL, NULL
                      )`,
                    bindings: [imageId, productId, input.name, input.mime, now],
                  },
                ],
                {
                  action: "product.image_update",
                  entity: "product",
                  entityId: productId,
                  entityLabel: label,
                  detail: {
                    added: [input.name],
                    removed: [],
                    count: before.length + 1,
                  },
                },
              );
              yield* hydrateMany([productId]);
              return imageId;
            });
          },
          commit(productId, order, drafts) {
            return Effect.gen(function* () {
              const before = yield* liveImages(productId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              const pending = new Map(drafts.map((draft) => [draft.id, draft]));
              const statements: Statement[] = order.map((imageId, index) => {
                const draft = pending.get(imageId);
                if (draft !== undefined) {
                  return {
                    sql: `INSERT INTO images (
                        image_id, image_order, image_name, image_mime, product_id,
                        image_updated_at, image_sync_at, image_deleted_at,
                        image_blob_version, image_blob_sha256, image_blob_sync_at
                      ) VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, $6, NULL, NULL)`,
                    bindings: [imageId, index, draft.name, draft.mime, productId, now],
                  };
                }
                return {
                  // A reorder is a metadata-only edit: the file is still the right
                  // picture, but it is the right picture for the **new** clock now,
                  // so the version moves with the clock and the bytes have to be
                  // claimed for it again (`image_blob_sync_at = NULL`). The digest
                  // is kept — the bytes did not change. Without this an image would
                  // stop being servable the moment it was reordered, because the
                  // manifest joins on `version = image_updated_at` (§8.7.1).
                  sql: `UPDATE images SET
                      image_order = $1,
                      image_updated_at = max($2, image_updated_at + 1),
                      image_blob_version = max($2, image_updated_at + 1),
                      image_blob_sync_at = NULL,
                      image_sync_at = NULL
                    WHERE image_id = $3 AND product_id = $4`,
                  bindings: [index, now, imageId, productId],
                };
              });
              const added = order
                .map((imageId) => pending.get(imageId))
                .filter((draft): draft is NonNullable<typeof draft> => draft !== undefined)
                .map((draft) => draft.name);
              const beforeIds = before.map((row) => row.image_id);
              const orderChanged =
                beforeIds.length !== order.length ||
                beforeIds.some((id, index) => id !== order[index]);
              yield* commit(
                statements,
                added.length > 0 || orderChanged
                  ? {
                      action: "product.image_update",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: {
                        added,
                        removed: [],
                        order,
                        count: before.length + added.length,
                      },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
          remove(productId, imageId) {
            return Effect.gen(function* () {
              const before = yield* liveImages(productId);
              const target = before.find((row) => row.image_id === imageId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              // The blob columns are left alone: a deleted row is neither uploaded
              // nor downloaded (§8.7.1), and the file stays on disk so a restored
              // row brings its picture back with it.
              yield* commit(
                [
                  {
                    sql: `UPDATE images SET
                        image_deleted_at = max($1, image_updated_at + 1),
                        image_updated_at = max($1, image_updated_at + 1), image_sync_at = NULL
                      WHERE image_id = $2`,
                    bindings: [now, imageId],
                  },
                ],
                target !== undefined
                  ? {
                      action: "product.image_update",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: {
                        added: [],
                        removed: [target.image_name],
                        count: Math.max(0, before.length - 1),
                      },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
          reorder(productId, imageIds) {
            return Effect.gen(function* () {
              const before = yield* liveImages(productId);
              const label = yield* productLabel(productId);
              const now = Date.now();
              const statements: Statement[] = imageIds.map((imageId, index) => ({
                // Same rule as `commit`'s renumbering above: the picture did not
                // change, so its bytes move to the new version instead of being
                // forgotten.
                sql: `UPDATE images SET
                    image_order = $1,
                    image_updated_at = max($2, image_updated_at + 1),
                    image_blob_version = max($2, image_updated_at + 1),
                    image_blob_sync_at = NULL,
                    image_sync_at = NULL
                  WHERE image_id = $3`,
                bindings: [index, now, imageId],
              }));
              const beforeIds = before.map((row) => row.image_id);
              const orderChanged =
                beforeIds.length !== imageIds.length ||
                beforeIds.some((id, index) => id !== imageIds[index]);
              yield* commit(
                statements,
                orderChanged
                  ? {
                      action: "product.image_update",
                      entity: "product",
                      entityId: productId,
                      entityLabel: label,
                      detail: {
                        added: [],
                        removed: [],
                        order: imageIds,
                        count: before.length,
                      },
                    }
                  : undefined,
              );
              yield* hydrateMany([productId]);
            });
          },
        },
      },
      stock: {
        receive(productId, input) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const label = states.find((state) => state.id === productId)?.name ?? productId;
            const now = Date.now();
            const received = receivePortion(productId, input, now);
            yield* commit(received.statements, {
              action: "product.stock_receive",
              entity: "product",
              entityId: productId,
              entityLabel: label,
              detail: {
                stockId: received.stockId,
                value: input.value,
                capital: input.capital,
              },
            });
            yield* hydrateMany([productId]);
          });
        },
        consume(productId, input) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const state = states.find((s) => s.id === productId);
            if (state === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Produk tidak ditemukan" }));
            }
            const lots: StockLot[] = state.stocks.map((lot) => ({
              id: lot.id,
              value: lot.value,
              capital: lot.capital,
            }));
            const note = input.note ?? "";
            const consumed = consumeStatements(productId, lots, input.value, Date.now(), note);
            if (consumed.shortage > 0) {
              return yield* Effect.fail(new ProductError({ message: "Stok tidak mencukupi" }));
            }
            yield* commit(
              consumed.statements,
              consumed.statements.length > 0
                ? {
                    action: "product.stock_consume",
                    entity: "product",
                    entityId: productId,
                    entityLabel: state.name,
                    detail: {
                      stockId: consumed.portions[0]?.stockId ?? null,
                      value: input.value,
                      note,
                    },
                  }
                : undefined,
            );
            yield* hydrateMany([productId]);
          });
        },
        adjust(productId, stockId, input) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const state = states.find((s) => s.id === productId);
            if (state === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Produk tidak ditemukan" }));
            }
            const lot = state.stocks.find((s) => s.id === stockId);
            if (lot === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Lot tidak ditemukan" }));
            }
            const changes: Record<string, unknown> = {};
            if (lot.value !== input.value) {
              changes.value = { from: lot.value, to: input.value };
            }
            if (lot.capital !== input.capital) {
              changes.capital = { from: lot.capital, to: input.capital };
            }
            const note = input.note ?? "";
            if (note !== "") {
              const previousNote = yield* latestStockNote(stockId);
              if (previousNote !== note) {
                changes.note = { from: previousNote, to: note };
              }
            }
            yield* commit(
              adjustStatements(
                productId,
                { id: lot.id, value: lot.value, capital: lot.capital },
                input,
                Date.now(),
                note,
              ),
              Object.keys(changes).length > 0
                ? {
                    action: "product.stock_adjust",
                    entity: "product",
                    entityId: productId,
                    entityLabel: state.name,
                    detail: { stockId, changes },
                  }
                : undefined,
            );
            yield* hydrateMany([productId]);
          });
        },
        remove(productId, stockId) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const state = states.find((s) => s.id === productId);
            if (state === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Produk tidak ditemukan" }));
            }
            const lot = state.stocks.find((s) => s.id === stockId);
            if (lot === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Lot tidak ditemukan" }));
            }
            if (lot.value !== 0) {
              return yield* Effect.fail(
                new ProductError({ message: "Hanya lot dengan stok 0 yang dapat dihapus." }),
              );
            }
            if (state.stocks.length <= 1) {
              return yield* Effect.fail(
                new ProductError({ message: "Minimal harus tersisa satu lot stok." }),
              );
            }
            const now = Date.now();
            yield* activity
              .execute(
                `UPDATE stocks SET
                    stock_deleted_at = $1,
                    stock_updated_at = max($1, stock_updated_at + 1)
                  WHERE stock_id = $2 AND product_id = $3
                    AND stock_deleted_at IS NULL AND stock_value = 0`,
                [now, stockId, productId],
                {
                  action: "product.stock_remove",
                  entity: "product",
                  entityId: productId,
                  entityLabel: state.name,
                  detail: { stockId, value: lot.value, capital: lot.capital },
                },
              )
              .pipe(Effect.mapError(dbErrorToProductError), Effect.zipRight(notify("product")));
            yield* hydrateMany([productId]);
          });
        },
        recalculate(productId) {
          return Effect.gen(function* () {
            yield* ensureLoaded();
            const states = yield* SubscriptionRef.get(productsRef);
            const current = states.find((s) => s.id === productId);
            if (current === undefined) {
              return yield* Effect.fail(new ProductError({ message: "Produk tidak ditemukan" }));
            }

            // Compare the rows actually on disk before and after the fold, not
            // the in-memory state: a cache corrupted while the app is running
            // must still be reported as repaired.
            const beforeRows = yield* db
              .selectMany<StockRow>(`${SELECT_STOCKS} AND product_id = $1`, [productId])
              .pipe(Effect.mapError(dbErrorToProductError));
            const before = beforeRows.map(rowToStock);

            const statements = rebuildStockStatements([productId]);
            const projected = yield* projectedStocks(productId);
            const changedBefore = countStockDrift(before, projected);
            const journalLots = yield* db
              .selectMany<{ stock_id: string }>(
                `SELECT DISTINCT stock_id FROM product_events
                 WHERE product_id = $1 AND stock_id IS NOT NULL`,
                [productId],
              )
              .pipe(Effect.mapError(dbErrorToProductError));
            const journalIds = new Set(journalLots.map((row) => row.stock_id));
            const untouched = before.filter((lot) => !journalIds.has(lot.id)).length;
            if (statements.length > 0) {
              yield* commit(
                statements,
                changedBefore > 0
                  ? {
                      action: "product.stock_recalc",
                      entity: "product",
                      entityId: productId,
                      entityLabel: current.name,
                      detail: { changed: changedBefore, total: projected.length + untouched },
                    }
                  : undefined,
              );
            }
            yield* hydrateMany([productId]);

            const afterRows = yield* db
              .selectMany<StockRow>(`${SELECT_STOCKS} AND product_id = $1`, [productId])
              .pipe(Effect.mapError(dbErrorToProductError));
            const after = afterRows.map(rowToStock);
            const afterStates = yield* SubscriptionRef.get(productsRef);
            const stocks = afterStates.find((s) => s.id === productId)?.stocks ?? after;

            return { changed: countStockDrift(before, after), stocks };
          });
        },
        history(productId, input) {
          // Row-value keyset on the full sort key, and the Masuk/Keluar filter in
          // SQL. The previous version used `created_at < cursor` alone, so a page
          // boundary inside a group of same-instant events (one record commit
          // writes one event per lot at one `now`) silently dropped the rest of
          // the group, and it filtered by direction only after paging.
          return db
            .selectMany<EventRow>(
              `SELECT
                  product_event_id, product_event_created_at, product_event_value,
                  product_event_capital, product_event_note, product_id, stock_id, record_id,
                  ${EVENT_PRICE_SQL}
                FROM product_events
                WHERE product_id = $1
                  AND ${LIVE_EVENT}
                  AND (
                    $2 IS NULL
                    OR product_event_created_at < $2
                    OR (product_event_created_at = $2 AND product_event_id < $3)
                  )
                  AND (
                    $4 IS NULL
                    OR ($4 = 'in' AND product_event_value > 0)
                    OR ($4 = 'out' AND product_event_value < 0)
                  )
                ORDER BY product_event_created_at DESC, product_event_id DESC
                LIMIT $5`,
              [
                productId,
                input.before?.createdAt ?? null,
                input.before?.id ?? null,
                input.mode ?? null,
                input.limit,
              ],
            )
            .pipe(
              Effect.mapError(dbErrorToProductError),
              Effect.map((rows) => rows.map(rowToEvent)),
            );
        },
      },
      delete(id) {
        return Effect.gen(function* () {
          const now = Date.now();
          // The gallery rows are about to become tombstones, and a tombstone stops
          // owning its file (`refs.sql` skips them on purpose: they stay forever).
          // So the names have to be read *before* the commit — after it, the only
          // rows naming those files are gone and the count answers zero for files
          // that were never freed. Reading first and releasing after is the order
          // that keeps the count true at the moment it is asked.
          const gallery = yield* db
            .selectMany<{ image_name: string }>(
              "SELECT image_name FROM images WHERE product_id = $1 AND image_deleted_at IS NULL",
              [id],
            )
            .pipe(Effect.mapError(dbErrorToProductError));
          yield* ensureLoaded();
          const currentStates = yield* SubscriptionRef.get(productsRef);
          const header = currentStates.find((state) => state.id === id);
          yield* commit(
            [
              {
                sql: `UPDATE products SET
                    product_deleted_at = max($1, product_updated_at + 1),
                    product_updated_at = max($1, product_updated_at + 1), product_sync_at = NULL
                  WHERE product_id = $2`,
                bindings: [now, id],
              },
              // §6.2: the server has no cascade, so the deleting device sends the
              // child tombstones in the same push batch.
              ...childTombstones(id, now),
            ],
            header !== undefined
              ? {
                  action: "product.delete",
                  entity: "product",
                  entityId: id,
                  entityLabel: header.name,
                  detail: {
                    name: header.name,
                    listings: header.listings.length,
                    lots: header.stocks.length,
                  },
                }
              : undefined,
          );
          // A name another row still shows — a picture copied into a cart or kept
          // by a record — survives: `release` is a count, not an unlink.
          yield* Effect.forEach(
            gallery.map((row) => row.image_name),
            (name) =>
              images.release(name).pipe(
                // The tombstones are in; a file that will not unlink is litter for
                // the optimizer's sweep, not a failed delete.
                Effect.catchAll((error) =>
                  Effect.sync(() =>
                    log.error(`product: gagal menghapus berkas gambar ${name}: ${error.message}`),
                  ),
                ),
              ),
            { concurrency: 1, discard: true },
          );
          yield* hydrateMany([id]);
        });
      },
      refresh: () => hydrate(),
      refreshMany: (ids) => hydrateMany(ids),
    };
  }),
);
