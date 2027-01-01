/**
 * The v2 wire dictionaries (`SYNC-V2.md` §8, §9.1, §16.3).
 *
 * Every group the desktop syncs is described here and nowhere else: the entity's
 * wire name, its table, its primary key, the canonical column order, which
 * columns may be `null`, its merge clock, its soft-delete column, its dirty flag
 * and its merge kind. The encoders, the merge and the SQL all walk these
 * dictionaries, so a column cannot drift between the two directions and the wire
 * order the server freezes is the order our SQL selects.
 *
 * `*_sync_at` is deliberately **not** a wire column: it is this device's own
 * bookkeeping (`NULL` = still owes the server a push) and never crosses the wire
 * (§3.2, §9.4).
 *
 * The record and combo groups are aggregates: one header row plus its child sets,
 * pushed and pulled as one frame (§5.5, §8.8). Their child rows carry no clock
 * and no dirty flag — the header owns the whole aggregate.
 */

/** One independently synced unit: one log, one bookmark, one endpoint pair. */
export type SyncGroup =
  | "money"
  | "customer"
  | "supplier"
  | "method"
  | "social"
  | "extra"
  | "product"
  | "combo"
  | "record"
  | "report";

/** Every group this build syncs, in the order the cycle visits them. */
export const SYNC_GROUPS: readonly SyncGroup[] = [
  "money",
  "customer",
  "supplier",
  "method",
  "social",
  "extra",
  "product",
  // A combo names listings and extras, so it is visited after both catalogues
  // have had their turn. A dangling reference is still tolerated (§7.2), and a
  // page carrying only a combo still merges.
  "combo",
  "record",
  // The report classifies record lines, so it is visited after `record`: by the
  // time a classification is merged, the record (and its extras) it names is
  // already on the device. Categories and periods travel in the same group and
  // are written before their lines (see `GROUPS.report`).
  "report",
];

/**
 * How one entity decides who wins (§4.3, §5).
 *
 * - `lww` — plain last-writer-wins on the entity's clock.
 * - `money` — the ledger rule: immutable financial fields, editable note and
 *   tombstone.
 * - `append` — insert if absent, `noop` if present; never update.
 * - `journal` — append-only **plus one edit**: a delete always wins (§5.3). The
 *   row is otherwise immutable, so the tombstone is the only thing a later push
 *   may add, and no clock is involved.
 * - `aggregate` — the record: header plus five child sets, replaced wholesale.
 */
export type MergeKind = "lww" | "money" | "append" | "journal" | "aggregate";

/** One entity's contract: where it lives, how it is keyed, what travels. */
export type EntityDef = {
  /** Wire name (`"customer"`, `"product_event"`, …). */
  entity: string;
  group: SyncGroup;
  table: string;
  /** Primary-key column, and the object key the server frames use for it. */
  pk: string;
  /** Canonical column order (§8). Never shared between tables. */
  columns: readonly string[];
  /** Columns that may be `null`; every other column is NOT NULL. */
  nullable: readonly string[];
  /** The merge clock column, or `null` for append-only entities. */
  updatedAt: string | null;
  /** Soft-delete column, or `null` when the entity has no tombstone. */
  deletedAt: string | null;
  /** Push bookkeeping; never crosses the wire (§3.2). */
  syncAt: string;
  kind: MergeKind;
  /**
   * Optional precedence column: a **lower** value outranks a higher one when two
   * copies disagree, before the clock is consulted.
   *
   * It exists for one entity: `report_line`, whose `report_line_auto` is `0` for
   * a category a human chose and `1` for one the app filled in. Without it, a
   * "Buat laporan" seed on a till that had not synced yet (clock: now) would
   * overwrite a partner's deliberate classification (clock: earlier) and push
   * the guess back over it. With it, the human decision wins whichever side of
   * the wire it comes from; the clock only breaks ties at the same rank.
   */
  authority?: string;
  /** `ORDER BY` for the push selector, so a batch is deterministic. */
  order: string;
};

/** One child set of the record aggregate (§8.8). */
export type ChildDef = {
  /** Key in the frame's `ch`, and the child table's name. */
  key: string;
  table: string;
  pk: string;
  columns: readonly string[];
  nullable: readonly string[];
  /**
   * How the child reaches its aggregate header: directly through `parent`, or
   * (for a record's `discounts`) through the `record_listing_id` it belongs to.
   * The child rows never carry the parent column on the wire either way.
   */
  via: "parent" | "listing";
  /**
   * The child column naming the aggregate root (`record_id`, `combo_id`), or, for
   * a `via: "listing"` child, the link row it hangs off (`record_listing_id`).
   */
  parent: string;
  /**
   * How a `via: "listing"` child finds its aggregate: the link table and the
   * column on it that names the aggregate root. A combo discount hangs off
   * `combo_listings.combo_listing_id`, whose own parent is `combo_id`; a record
   * discount does the same through `record_listings`.
   */
  link?: { table: string; parent: string };
};

/** One group's contract: its entities, its limits, its aggregate children. */
export type GroupDef = {
  group: SyncGroup;
  /** Push order: parents before children, catalog before the journal. */
  entities: readonly EntityDef[];
  /** Default and maximum entries per pull request (§1.4, §16.1). */
  pullLimit: number;
  pullMax: number;
  /** Push batch bounds (§4.1, §16.1): frames and uncompressed bytes. */
  pushFrames: number;
  pushBytes: number;
  /** The aggregate group's child sets; absent for every row-only group. */
  children?: readonly ChildDef[];
};

/** The record header's 20 columns, in the order §8.8 freezes. */
const RECORD_COLUMNS = [
  "record_id",
  "record_created_at",
  "record_paid_at",
  "record_rounding",
  "record_credit_at",
  "record_cashier",
  "record_mode",
  "record_pay",
  "record_note",
  "record_fix",
  "record_customer_name",
  "record_customer_phone",
  "record_sub_total",
  "record_total",
  "record_updated_at",
  "record_deleted_at",
  "record_supplier_id",
  "record_supplier_name",
  "record_flag",
  "record_pair_id",
] as const;

/** The record's five child sets, in the order §8.8 lists them. */
const RECORD_CHILDREN: readonly ChildDef[] = [
  {
    key: "record_listings",
    table: "record_listings",
    pk: "record_listing_id",
    columns: [
      "record_listing_id",
      "record_listing_group_id",
      "product_event_id",
      "product_id",
      "record_listing_name",
      "record_listing_kind",
      "record_listing_unit",
      "record_listing_price",
      "record_listing_qty",
      "record_listing_capital",
      "record_listing_total",
    ],
    nullable: ["product_event_id", "product_id"],
    via: "parent",
    parent: "record_id",
  },
  {
    key: "record_methods",
    table: "record_methods",
    pk: "record_method_id",
    columns: ["record_method_id", "method_id", "record_method_pay"],
    nullable: [],
    via: "parent",
    parent: "record_id",
  },
  {
    key: "record_extras",
    table: "record_extras",
    pk: "record_extra_id",
    columns: [
      "record_extra_id",
      "record_extra_name",
      "record_extra_value",
      "record_extra_eff",
      "record_extra_kind",
      "record_extra_flag",
    ],
    nullable: [],
    via: "parent",
    parent: "record_id",
  },
  {
    key: "record_images",
    table: "record_images",
    pk: "record_image_id",
    columns: [
      "record_image_id",
      "record_image_order",
      "record_image_name",
      "record_image_mime",
    ],
    nullable: [],
    via: "parent",
    parent: "record_id",
  },
  {
    key: "discounts",
    table: "discounts",
    pk: "discount_id",
    columns: [
      "discount_id",
      "discount_group_id",
      "record_listing_id",
      "discount_kind",
      "discount_value",
      "discount_eff",
    ],
    nullable: [],
    // A discount hangs off a listing, and the listing hangs off the record.
    via: "listing",
    parent: "record_listing_id",
    link: { table: "record_listings", parent: "record_id" },
  },
];

/** The combo aggregate: one header plus its ordered child sets. */
const COMBO_CHILDREN: readonly ChildDef[] = [
  {
    key: "combo_listings",
    table: "combo_listings",
    pk: "combo_listing_id",
    columns: ["combo_listing_id", "listing_id", "combo_listing_qty", "combo_listing_order"],
    nullable: [],
    via: "parent",
    parent: "combo_id",
  },
  {
    key: "combo_extras",
    table: "combo_extras",
    pk: "combo_extra_id",
    columns: ["combo_extra_id", "extra_id", "combo_extra_order"],
    nullable: [],
    via: "parent",
    parent: "combo_id",
  },
  {
    key: "combo_discounts",
    table: "combo_discounts",
    pk: "combo_discount_id",
    columns: [
      "combo_discount_id",
      "combo_listing_id",
      "combo_discount_value",
      "combo_discount_kind",
      "combo_discount_order",
    ],
    nullable: [],
    // A discount hangs off a component listing, which hangs off the combo.
    via: "listing",
    parent: "combo_listing_id",
    link: { table: "combo_listings", parent: "combo_id" },
  },
];

function row(
  group: SyncGroup,
  entity: string,
  table: string,
  pk: string,
  columns: readonly string[],
  nullable: readonly string[],
  updatedAt: string | null,
  deletedAt: string | null,
  syncAt: string,
  kind: MergeKind,
  order: string,
  authority?: string,
): EntityDef {
  return {
    entity,
    group,
    table,
    pk,
    columns,
    nullable,
    updatedAt,
    deletedAt,
    syncAt,
    kind,
    order,
    ...(authority === undefined ? {} : { authority }),
  };
}

/** Every entity, keyed by wire name. */
export const TABLES: Record<string, EntityDef> = {
  pocket: row(
    "money",
    "pocket",
    "pockets",
    "pocket_id",
    [
      "pocket_id",
      "pocket_name",
      "pocket_type",
      "pocket_ordering",
      "pocket_updated_at",
      "pocket_deleted_at",
    ],
    ["pocket_deleted_at"],
    "pocket_updated_at",
    "pocket_deleted_at",
    "pocket_sync_at",
    "lww",
    "pocket_ordering, pocket_id",
  ),
  money: row(
    "money",
    "money",
    "money",
    "money_id",
    [
      "money_id",
      "timestamp",
      "money_value",
      "pocket_id",
      "money_note",
      "money_updated_at",
      "money_deleted_at",
    ],
    ["money_deleted_at"],
    "money_updated_at",
    "money_deleted_at",
    "money_sync_at",
    "money",
    "timestamp, money_id",
  ),
  customer: row(
    "customer",
    "customer",
    "customers",
    "customer_id",
    [
      "customer_id",
      "customer_name",
      "customer_phone",
      "customer_updated_at",
      "customer_deleted_at",
    ],
    ["customer_deleted_at"],
    "customer_updated_at",
    "customer_deleted_at",
    "customer_sync_at",
    "lww",
    "customer_name COLLATE NOCASE, customer_id",
  ),
  supplier: row(
    "supplier",
    "supplier",
    "suppliers",
    "supplier_id",
    [
      "supplier_id",
      "supplier_name",
      "supplier_note",
      "supplier_updated_at",
      "supplier_deleted_at",
    ],
    ["supplier_deleted_at"],
    "supplier_updated_at",
    "supplier_deleted_at",
    "supplier_sync_at",
    "lww",
    "supplier_name COLLATE NOCASE, supplier_id",
  ),
  method: row(
    "method",
    "method",
    "methods",
    "method_id",
    [
      "method_id",
      "method_internal_name",
      "method_public_name",
      "method_kind",
      "method_updated_at",
      "method_deleted_at",
    ],
    ["method_internal_name", "method_public_name", "method_deleted_at"],
    "method_updated_at",
    "method_deleted_at",
    "method_sync_at",
    "lww",
    "method_kind, method_internal_name COLLATE NOCASE, method_id",
  ),
  social: row(
    "social",
    "social",
    "socials",
    "social_id",
    ["social_id", "social_name", "social_value", "social_updated_at", "social_deleted_at"],
    ["social_deleted_at"],
    "social_updated_at",
    "social_deleted_at",
    "social_sync_at",
    "lww",
    "social_name COLLATE NOCASE, social_id",
  ),
  extra: row(
    "extra",
    "extra",
    "extras",
    "extra_id",
    [
      "extra_id",
      "extra_name",
      "extra_value",
      "extra_kind",
      "extra_flag",
      "extra_updated_at",
      "extra_deleted_at",
    ],
    ["extra_deleted_at"],
    "extra_updated_at",
    "extra_deleted_at",
    "extra_sync_at",
    "lww",
    "extra_name COLLATE NOCASE, extra_id",
  ),
  product: row(
    "product",
    "product",
    "products",
    "product_id",
    [
      "product_id",
      "product_name",
      "product_note",
      "product_flag",
      "product_updated_at",
      "product_deleted_at",
    ],
    ["product_deleted_at"],
    "product_updated_at",
    "product_deleted_at",
    "product_sync_at",
    "lww",
    "product_name COLLATE NOCASE, product_id",
  ),
  category: row(
    "product",
    "category",
    "categories",
    "category_id",
    ["category_id", "category_name", "category_updated_at", "category_deleted_at"],
    ["category_deleted_at"],
    "category_updated_at",
    "category_deleted_at",
    "category_sync_at",
    "lww",
    "category_name COLLATE NOCASE, category_id",
  ),
  product_category: row(
    "product",
    "product_category",
    "product_category",
    "product_category_id",
    [
      "product_category_id",
      "product_id",
      "category_id",
      "product_category_updated_at",
      "product_category_deleted_at",
    ],
    ["product_category_deleted_at"],
    "product_category_updated_at",
    "product_category_deleted_at",
    "product_category_sync_at",
    "lww",
    "product_id, category_id, product_category_id",
  ),
  product_name: row(
    "product",
    "product_name",
    "product_names",
    "product_name_id",
    [
      "product_name_id",
      "product_id",
      "product_name_value",
      "product_name_updated_at",
      "product_name_deleted_at",
    ],
    ["product_name_deleted_at"],
    "product_name_updated_at",
    "product_name_deleted_at",
    "product_name_sync_at",
    "lww",
    "product_id, product_name_value COLLATE NOCASE, product_name_id",
  ),
  property: row(
    "product",
    "property",
    "properties",
    "property_id",
    [
      "property_id",
      "product_id",
      "property_key",
      "property_value",
      "property_updated_at",
      "property_deleted_at",
    ],
    ["property_deleted_at"],
    "property_updated_at",
    "property_deleted_at",
    "property_sync_at",
    "lww",
    "product_id, property_key, property_id",
  ),
  listing: row(
    "product",
    "listing",
    "listings",
    "listing_id",
    [
      "listing_id",
      "product_id",
      "listing_name",
      "listing_price",
      "listing_unit",
      "listing_kind",
      "listing_code",
      "listing_updated_at",
      "listing_deleted_at",
    ],
    ["listing_code", "listing_deleted_at"],
    "listing_updated_at",
    "listing_deleted_at",
    "listing_sync_at",
    "lww",
    "product_id, listing_name COLLATE NOCASE, listing_id",
  ),
  image: row(
    "product",
    "image",
    "images",
    "image_id",
    [
      "image_id",
      "image_order",
      "image_name",
      "image_mime",
      "product_id",
      "image_updated_at",
      "image_deleted_at",
    ],
    ["image_deleted_at"],
    "image_updated_at",
    "image_deleted_at",
    "image_sync_at",
    "lww",
    "product_id, image_order, image_id",
  ),
  product_event: row(
    "product",
    "product_event",
    "product_events",
    "product_event_id",
    [
      "product_event_id",
      "product_event_created_at",
      "product_event_value",
      "product_event_capital",
      "product_event_note",
      "product_id",
      "stock_id",
      "record_id",
      "product_event_deleted_at",
    ],
    ["stock_id", "record_id", "product_event_deleted_at"],
    // Append-only: `product_event_created_at` is the event time, not a clock.
    // The one edit a row has is its tombstone (`product_event_deleted_at`), which
    // wins over a live copy and needs no clock to do it.
    null,
    "product_event_deleted_at",
    "product_event_sync_at",
    "journal",
    "product_event_created_at, product_event_id",
  ),
  combo: row(
    "combo",
    "combo",
    "combos",
    "combo_id",
    [
      "combo_id",
      "combo_name",
      "combo_active",
      "combo_cover_name",
      "combo_cover_mime",
      "combo_updated_at",
      "combo_deleted_at",
    ],
    ["combo_cover_name", "combo_cover_mime", "combo_deleted_at"],
    "combo_updated_at",
    "combo_deleted_at",
    "combo_sync_at",
    "aggregate",
    "combo_name COLLATE NOCASE, combo_id",
  ),
  // ------------------------------------------------------------------------
  // The report group (migration-65): categories, period closure, and the
  // classification of a record line. All three are ordinary LWW rows, but their
  // ids are *derived* from a cross-device identity (slug, (kind,start), line id),
  // so two tills writing the same thing write the same primary key and no
  // merge-by-something-else rule is needed. See migration-65.
  // ------------------------------------------------------------------------
  report_category: row(
    "report",
    "report_category",
    "report_categories",
    "report_category_id",
    [
      "report_category_id",
      "report_category_name",
      "report_category_slug",
      "report_category_builtin",
      "report_category_order",
      "report_category_updated_at",
      "report_category_deleted_at",
    ],
    ["report_category_deleted_at"],
    "report_category_updated_at",
    "report_category_deleted_at",
    "report_category_sync_at",
    "lww",
    "report_category_order, report_category_id",
  ),
  report_period: row(
    "report",
    "report_period",
    "report_periods",
    "report_period_id",
    [
      "report_period_id",
      "report_period_kind",
      "report_period_start",
      "report_period_end",
      "report_period_final",
      "report_period_final_at",
      "report_period_created_at",
      "report_period_updated_at",
    ],
    ["report_period_final_at"],
    "report_period_updated_at",
    null,
    "report_period_sync_at",
    "lww",
    "report_period_kind, report_period_start, report_period_id",
  ),
  report_line: row(
    "report",
    "report_line",
    "report_lines",
    "report_line_id",
    [
      "report_line_id",
      "record_id",
      "record_listing_group_id",
      "record_extra_id",
      "report_category_id",
      "report_line_source_rev",
      "report_line_auto",
      "report_line_at",
      "report_line_deleted_at",
    ],
    ["record_listing_group_id", "record_extra_id", "report_line_deleted_at"],
    // `report_line_at` is when a human decided, and that is the only clock a
    // classification has (migration-63's note against a second timestamp).
    "report_line_at",
    "report_line_deleted_at",
    "report_line_sync_at",
    "lww",
    "report_line_at, report_line_id",
    "report_line_auto",
  ),
  record: row(
    "record",
    "record",
    "records",
    "record_id",
    RECORD_COLUMNS,
    [
      "record_paid_at",
      "record_credit_at",
      "record_deleted_at",
      "record_supplier_id",
      "record_pair_id",
    ],
    "record_updated_at",
    "record_deleted_at",
    "record_sync_at",
    "aggregate",
    "record_updated_at, record_id",
  ),
};

function group(
  name: SyncGroup,
  entities: readonly string[],
  limits: { pullLimit: number; pullMax: number; pushFrames: number; pushBytes: number },
  children?: readonly ChildDef[],
): GroupDef {
  return {
    group: name,
    entities: entities.map((entity) => {
      const def = TABLES[entity];
      if (def === undefined) throw new Error(`entitas sinkronisasi tidak dikenal: ${entity}`);
      return def;
    }),
    ...limits,
    ...(children === undefined ? {} : { children }),
  };
}

/** The simple groups' limits: 5000/20000 pull, 1000 frames / 1 MB push. */
const SIMPLE_LIMITS = {
  pullLimit: 5000,
  pullMax: 20_000,
  pushFrames: 1000,
  pushBytes: 1_000_000,
} as const;

/** Every group, keyed by name. */
export const GROUPS: Record<SyncGroup, GroupDef> = {
  money: group("money", ["pocket", "money"], SIMPLE_LIMITS),
  customer: group("customer", ["customer"], SIMPLE_LIMITS),
  supplier: group("supplier", ["supplier"], SIMPLE_LIMITS),
  method: group("method", ["method"], SIMPLE_LIMITS),
  social: group("social", ["social"], SIMPLE_LIMITS),
  extra: group("extra", ["extra"], SIMPLE_LIMITS),
  product: group(
    "product",
    [
      // Parents before children (§7.1): a link row names both a product and a
      // category, so both land first when one page carries the three of them.
      "product",
      "category",
      "product_category",
      "product_name",
      "property",
      "listing",
      "image",
      "product_event",
    ],
    SIMPLE_LIMITS,
  ),
  combo: group(
    "combo",
    ["combo"],
    {
      pullLimit: 1000,
      pullMax: 5000,
      pushFrames: 1000,
      // An aggregate can be larger than a row; the budget is on the body, so
      // leave a little room for the line terminator.
      pushBytes: 8 * 1024 * 1024,
    },
    COMBO_CHILDREN,
  ),
  record: group(
    "record",
    ["record"],
    {
      pullLimit: 1000,
      pullMax: 5000,
      pushFrames: 1000,
      // §16.1: 8 MB uncompressed. The budget is on the body, so leave a little
      // room for the line terminator of a record that is exactly at the bound.
      pushBytes: 8 * 1024 * 1024,
    },
    RECORD_CHILDREN,
  ),
  report: group(
    "report",
    // Categories and periods first: a line names a category, and a push sends its
    // rows in this order, so the category's seq is lower than the line's. The
    // pull is seq-ordered anyway — a line cannot reference a category created
    // after it.
    ["report_category", "report_period", "report_line"],
    SIMPLE_LIMITS,
  ),
};

/** True when `group` is one of the synced groups. */
export function isGroup(value: unknown): value is SyncGroup {
  return typeof value === "string" && (SYNC_GROUPS as readonly string[]).includes(value);
}

/** Every entity name, as a set — for tolerant frame parsing (§2.9). */
const ENTITY_NAMES = new Set(Object.keys(TABLES));

/** True when `value` names an entity this build knows. */
export function isEntity(value: unknown): value is string {
  return typeof value === "string" && ENTITY_NAMES.has(value);
}

/** The group an entity belongs to, or `null` when it is not ours. */
export function groupOf(entity: string): SyncGroup | null {
  return TABLES[entity]?.group ?? null;
}

/** The child def for a `ch` key, or `undefined` when no aggregate owns it. */
export function childOf(key: string): ChildDef | undefined {
  for (const group of SYNC_GROUPS) {
    const child = GROUPS[group]?.children?.find((entry) => entry.key === key);
    if (child !== undefined) return child;
  }
  return undefined;
}

/** The aggregate entity of a group, or `undefined` for a row-only group. */
export function aggregateOf(group: SyncGroup): EntityDef | undefined {
  return GROUPS[group]?.entities.find((entity) => entity.kind === "aggregate");
}

/** A group's child sets, in dependency order (parents before dependants). */
export function childrenOf(group: SyncGroup): readonly ChildDef[] {
  return GROUPS[group]?.children ?? [];
}

/** Every child table in the group, parents before dependants. */
export function childTablesOf(group: SyncGroup): readonly string[] {
  return childrenOf(group).map((child) => child.table);
}

/** The record child tables, kept for the record-specific callers. */
export const RECORD_CHILD_TABLES: readonly ChildDef[] = RECORD_CHILDREN;

/**
 * A wire value. The protocol carries strings, finite numbers and explicit
 * `null` — nothing else (§2.2).
 */
export type WireValue = string | number | null;

/** A canonical row, keyed in `columns` order. */
export type WireRow = Record<string, WireValue>;

/** The child arrays of an aggregate, keyed by table name. */
export type WireChildren = Record<string, WireRow[]>;

/** Coerces one driver/JSON value to a wire value. */
export function normalize(value: unknown, nullable: boolean): WireValue {
  if (value === undefined || value === null) {
    if (nullable) return null;
    throw new Error("Kolom wajib tidak boleh kosong saat menyusun data sinkronisasi");
  }
  if (typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Nilai angka tidak valid saat menyusun data sinkronisasi");
    }
    return value;
  }
  if (typeof value === "boolean") return value ? 1 : 0;
  throw new Error("Tipe data tidak dikenal saat menyusun data sinkronisasi");
}

/**
 * Builds a canonical row from an arbitrary record, in the table's column order,
 * with explicit `null` for an absent nullable column.
 *
 * Used on both sides of the wire: for a row read out of SQLite (push) and for a
 * row parsed out of a server frame (pull).
 */
export function toCanonicalRow(def: EntityDef, source: Record<string, unknown>): WireRow {
  const out: WireRow = {};
  for (const column of def.columns) {
    out[column] = normalize(source[column], def.nullable.includes(column));
  }
  return out;
}

/** The same, for one child set of the record aggregate. */
export function toCanonicalChild(child: ChildDef, source: Record<string, unknown>): WireRow {
  const out: WireRow = {};
  for (const column of child.columns) {
    out[column] = normalize(source[column], child.nullable.includes(column));
  }
  return out;
}

/**
 * An empty `ch` map with every key of the group present — an aggregate frame
 * always sends all of its child sets.
 *
 * `group` defaults to `record` only for the record-specific test helpers and
 * legacy call sites; new callers pass their group explicitly.
 */
export function emptyChildren(group: SyncGroup = "record"): WireChildren {
  const out: WireChildren = {};
  for (const child of childrenOf(group)) out[child.key] = [];
  return out;
}

/** `SELECT` list for a table, in canonical order. */
export function selectColumns(def: EntityDef): string {
  return def.columns.join(", ");
}

/** The primary-key value of a row, as a string. */
export function idOf(def: EntityDef, row: WireRow): string {
  return String(row[def.pk]);
}

/** The merge clock of a row, as a number; `0` for append-only entities. */
export function clockOf(def: EntityDef, row: WireRow): number {
  if (def.updatedAt === null) return 0;
  return Number(row[def.updatedAt]);
}
