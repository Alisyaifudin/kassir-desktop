/**
 * Rich, deterministic-ish seed for the UI screenshot documentation.
 *
 * Timestamps are relative to the moment this module is imported so Beranda,
 * Riwayat, Laporan and Analisis always have "today" data when the capture runs.
 * Every row is inserted through the real migration schema; no app code is bypassed.
 */
export function seedData() {
  const now = Date.now();
  const hour = 3_600_000;
  const day = 86_400_000;
  const q = (value) => `'${String(value).replaceAll("'", "''")}'`;
  const sql = [];

  // ── Accounts ───────────────────────────────────────────────────────────────
  sql.push(`INSERT INTO cashiers (cashier_id, cashier_name, cashier_role, cashier_hash) VALUES
    ('Raisya', 'Raisya', 'admin', 'plain:123456'),
    ('Budi', 'Budi', 'user', 'plain:123456')`);

  // ── Master data ────────────────────────────────────────────────────────────
  sql.push(`INSERT INTO methods (method_id, method_name, method_kind, method_updated_at) VALUES
    ('m-cash', 'Tunai', 'cash', 1),
    ('m-qris', 'QRIS', 'qris', 1),
    ('m-transfer', 'Transfer Bank', 'transfer', 1),
    ('m-debit', 'Debit', 'debit', 1)`);

  const customers = [
    ["cust-budi", "Budi Santoso", "081234567890"],
    ["cust-siti", "Siti Rahma", "081298765432"],
    ["cust-ani", "Ani Lestari", "085712345678"],
    ["cust-dedi", "Dedi Kurniawan", "087811223344"],
  ];
  sql.push(
    `INSERT INTO customers (customer_id, customer_name, customer_phone, customer_updated_at) VALUES ` +
      customers
        .map(([id, name, phone]) => `(${q(id)}, ${q(name)}, ${q(phone)}, ${now - 15 * day})`)
        .join(", "),
  );

  sql.push(`INSERT INTO suppliers (supplier_id, supplier_name, supplier_note, supplier_updated_at) VALUES
    ('sup-sumber', 'CV Sumber Makmur', 'Pemasok kopi dan kebutuhan harian', ${now - 20 * day}),
    ('sup-maju', 'PT Maju Jaya', 'Distributor minuman dan snack', ${now - 20 * day})`);

  sql.push(`INSERT INTO socials (social_id, social_name, social_value, social_updated_at) VALUES
    ('soc-wa', 'WhatsApp', '0812-3456-7890', ${now - 10 * day}),
    ('soc-ig', 'Instagram', '@warungsumberrejeki', ${now - 10 * day}),
    ('soc-shop', 'Toko Online', 'tokopedia.com/warungsumberrejeki', ${now - 10 * day})`);

  const categories = [
    ["c-minuman", "Minuman"],
    ["c-makanan", "Makanan"],
    ["c-sembako", "Sembako"],
    ["c-kebersihan", "Kebersihan"],
  ];
  sql.push(
    `INSERT INTO categories (category_id, category_name, category_updated_at) VALUES ` +
      categories.map(([id, name]) => `(${q(id)}, ${q(name)}, ${now - 30 * day})`).join(", "),
  );

  // ── Catalogue ──────────────────────────────────────────────────────────────
  const products = [
    {
      id: "p-kopi",
      name: "Kopi Susu Gula Aren",
      note: "Arabika pilihan, diseduh segar setiap pagi",
      flag: 0,
      categories: ["c-minuman"],
      listings: [
        { id: "l-kopi", name: "Kopi Susu Botol", price: 18000, unit: 1, kind: "retail", code: "8991002101234" },
        { id: "l-kopi-grosir", name: "Kopi Susu 6 Botol", price: 96000, unit: 6, kind: "grosir", code: null },
      ],
      stocks: [
        { id: "s-kopi-1", value: 24, capital: 8000, created: now - 12 * day },
        { id: "s-kopi-2", value: 12, capital: 8500, created: now - 2 * day },
      ],
      properties: [["Merek", "Nusantara"], ["Kemasan", "Botol 250 ml"]],
      names: ["Kopi Gula Aren", "Es Kopi Susu"],
    },
    {
      id: "p-teh",
      name: "Teh Melati",
      note: "Teh wangi melati, cocok untuk sarapan",
      flag: 0,
      categories: ["c-minuman"],
      listings: [{ id: "l-teh", name: "Teh Melati", price: 8000, unit: 1, kind: "retail", code: "1112223334445" }],
      stocks: [{ id: "s-teh-1", value: 20, capital: 3000, created: now - 9 * day }],
      properties: [["Merek", "Melati"]],
      names: ["Teh Wangi"],
    },
    {
      id: "p-roti",
      name: "Roti Bakar Cokelat",
      note: "Roti sobek dengan olesan cokelat",
      flag: 0,
      categories: ["c-makanan"],
      listings: [{ id: "l-roti", name: "Roti Bakar Cokelat", price: 15000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-roti-1", value: 8, capital: 7000, created: now - 5 * day }],
      properties: [["Kadaluarsa", "2027-01-01"]],
      names: [],
    },
    {
      id: "p-air",
      name: "Air Mineral Botol",
      note: "Air mineral dingin 600 ml",
      flag: 0,
      categories: ["c-minuman", "c-sembako"],
      listings: [{ id: "l-air", name: "Air Mineral Botol", price: 5000, unit: 1, kind: "retail", code: "2223334445556" }],
      stocks: [{ id: "s-air-1", value: 48, capital: 2500, created: now - 8 * day }],
      properties: [],
      names: ["Air Mineral"],
    },
    {
      id: "p-sabun",
      name: "Sabun Cuci Piring",
      note: "Sabun cair 450 ml",
      flag: 0,
      categories: ["c-kebersihan"],
      listings: [{ id: "l-sabun", name: "Sabun Cuci Piring", price: 12000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-sabun-1", value: 6, capital: 7000, created: now - 6 * day }],
      properties: [],
      names: [],
    },
    {
      id: "p-gula",
      name: "Gula Pasir 1kg",
      note: "Gula tebu putih",
      flag: 0,
      categories: ["c-sembako"],
      listings: [{ id: "l-gula", name: "Gula Pasir 1kg", price: 17000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-gula-1", value: 15, capital: 12000, created: now - 7 * day }],
      properties: [],
      names: ["Gula Pasir"],
    },
    {
      id: "p-susu",
      name: "Susu UHT Full Cream",
      note: "Susu kotak 1 liter",
      flag: 0,
      categories: ["c-minuman"],
      listings: [{ id: "l-susu", name: "Susu UHT Full Cream", price: 19000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-susu-1", value: 18, capital: 9000, created: now - 3 * day }],
      properties: [],
      names: [],
    },
    {
      id: "p-mie",
      name: "Mie Goreng Instan",
      note: "Mie instan rasa goreng",
      flag: 0,
      categories: ["c-makanan", "c-sembako"],
      listings: [{ id: "l-mie", name: "Mie Goreng Instan", price: 3500, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-mie-1", value: 40, capital: 2800, created: now - 4 * day }],
      properties: [],
      names: [],
    },
    {
      id: "p-kopi-hitam",
      name: "Kopi Hitam Tubruk",
      note: "Produk ditarik dari kasir untuk sementara",
      flag: 1,
      categories: ["c-minuman"],
      listings: [{ id: "l-kopi-hitam", name: "Kopi Hitam Tubruk", price: 10000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-kopi-hitam-1", value: 5, capital: 5000, created: now - 14 * day }],
      properties: [],
      names: [],
    },
    {
      id: "p-kerupuk",
      name: "Kerupuk Udang",
      note: "Kerupuk udang mentah 250 gram",
      flag: 0,
      categories: ["c-makanan"],
      listings: [{ id: "l-kerupuk", name: "Kerupuk Udang", price: 9000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-kerupuk-1", value: 12, capital: 6000, created: now - 5 * day }],
      properties: [],
      names: [],
    },
    {
      id: "p-telur",
      name: "Telur Ayam Negeri",
      note: "Telur ayam negeri per butir",
      flag: 0,
      categories: ["c-sembako"],
      listings: [{ id: "l-telur", name: "Telur Ayam Negeri", price: 3000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-telur-1", value: 30, capital: 2200, created: now - 2 * day }],
      properties: [],
      names: [],
    },
    {
      id: "p-beras",
      name: "Beras Pandan Wangi 5kg",
      note: "Beras pulen 5 kg",
      flag: 0,
      categories: ["c-sembako"],
      listings: [{ id: "l-beras", name: "Beras Pandan Wangi 5kg", price: 75000, unit: 1, kind: "retail", code: null }],
      stocks: [{ id: "s-beras-1", value: 9, capital: 62000, created: now - 6 * day }],
      properties: [],
      names: [],
    },
  ];

  for (const p of products) {
    sql.push(`INSERT INTO products (product_id, product_name, product_note, product_flag, product_updated_at)
      VALUES (${q(p.id)}, ${q(p.name)}, ${q(p.note)}, ${p.flag}, ${now - day})`);
    for (const l of p.listings) {
      sql.push(`INSERT INTO listings (listing_id, product_id, listing_name, listing_price, listing_unit, listing_kind, listing_code, listing_updated_at)
        VALUES (${q(l.id)}, ${q(p.id)}, ${q(l.name)}, ${l.price}, ${l.unit}, ${q(l.kind)}, ${l.code === null ? "NULL" : q(l.code)}, ${now - day})`);
    }
    for (const s of p.stocks) {
      sql.push(`INSERT INTO stocks (stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at)
        VALUES (${q(s.id)}, ${q(p.id)}, ${s.value}, ${s.capital}, ${s.created}, ${s.created})`);
    }
    for (const [key, value] of p.properties) {
      sql.push(`INSERT INTO properties (property_id, product_id, property_key, property_value, property_updated_at)
        VALUES (${q(`prop-${p.id}-${key}`)}, ${q(p.id)}, ${q(key)}, ${q(value)}, ${now - day})`);
    }
    for (const [index, value] of p.names.entries()) {
      sql.push(`INSERT INTO product_names (product_name_id, product_id, product_name_value, product_name_updated_at)
        VALUES (${q(`pn-${p.id}-${index}`)}, ${q(p.id)}, ${q(value)}, ${now - day})`);
    }
    for (const [index, category] of p.categories.entries()) {
      sql.push(`INSERT INTO product_category (product_category_id, product_id, category_id, product_category_updated_at)
        VALUES (${q(`pc-${p.id}-${index}`)}, ${q(p.id)}, ${q(category)}, ${now - day})`);
    }
  }

  // Extras / preset charges and discounts.
  sql.push(`INSERT INTO extras (extra_id, extra_name, extra_value, extra_kind, extra_flag, extra_updated_at) VALUES
    ('e-ongkir', 'Ongkir', 5000, 'number', 0, ${now - 8 * day}),
    ('e-kemasan', 'Kemasan', 2000, 'number', 0, ${now - 8 * day}),
    ('e-diskon', 'Diskon Member', 5, 'percent', 0, ${now - 8 * day}),
    ('e-titipan', 'Titipan', 3000, 'number', 1, ${now - 8 * day})`);

  // Combos.
  sql.push(`INSERT INTO combos (combo_id, combo_name, combo_active, combo_updated_at) VALUES
    ('combo-hemat', 'Paket Kopi Hemat', 1, ${now - 3 * day}),
    ('combo-lama', 'Paket Lama', 0, ${now - 20 * day})`);
  sql.push(`INSERT INTO combo_listings (combo_listing_id, combo_id, listing_id, combo_listing_qty, combo_listing_order) VALUES
    ('cl-hemat-1', 'combo-hemat', 'l-kopi', 1, 0),
    ('cl-hemat-2', 'combo-hemat', 'l-roti', 1, 1),
    ('cl-lama-1', 'combo-lama', 'l-teh', 2, 0)`);
  sql.push(`INSERT INTO combo_discounts (combo_discount_id, combo_listing_id, combo_discount_value, combo_discount_kind, combo_discount_order) VALUES
    ('cd-hemat-1', 'cl-hemat-1', 10, 'percent', 0)`);
  sql.push(`INSERT INTO combo_extras (combo_extra_id, combo_id, extra_id, combo_extra_order) VALUES
    ('ce-hemat-1', 'combo-hemat', 'e-kemasan', 0)`);

  // ── Stock journal (product_events) ─────────────────────────────────────────
  sql.push(`INSERT INTO product_events (product_event_id, product_event_created_at, product_event_value, product_event_capital, product_event_note, product_id, stock_id, record_id) VALUES
    ('ev-kopi-init', ${now - 12 * day}, 24, 8000, 'Stok awal', 'p-kopi', 's-kopi-1', NULL),
    ('ev-kopi-buy', ${now - 4 * hour}, 12, 8500, 'Pembelian', 'p-kopi', 's-kopi-2', 'r-purchase-1'),
    ('ev-kopi-sale', ${now - hour}, -2, 8000, 'Penjualan', 'p-kopi', 's-kopi-1', 'r-sale-1'),
    ('ev-teh-init', ${now - 9 * day}, 20, 3000, 'Stok awal', 'p-teh', 's-teh-1', NULL),
    ('ev-teh-sale', ${now - 3 * hour}, -3, 3000, 'Penjualan', 'p-teh', 's-teh-1', 'r-sale-2'),
    ('ev-roti-init', ${now - 5 * day}, 8, 7000, 'Stok awal', 'p-roti', 's-roti-1', NULL),
    ('ev-roti-sale', ${now - hour}, -1, 7000, 'Penjualan', 'p-roti', 's-roti-1', 'r-sale-1'),
    ('ev-gula-init', ${now - 7 * day}, 15, 12000, 'Stok awal', 'p-gula', 's-gula-1', NULL),
    ('ev-gula-sale', ${now - day - 2 * hour}, -2, 12000, 'Penjualan kredit', 'p-gula', 's-gula-1', 'r-credit-1'),
    ('ev-sabun-init', ${now - 6 * day}, 6, 7000, 'Stok awal', 'p-sabun', 's-sabun-1', NULL),
    ('ev-sabun-sale', ${now - day - 2 * hour}, -1, 7000, 'Penjualan kredit', 'p-sabun', 's-sabun-1', 'r-credit-1'),
    ('ev-beras-init', ${now - 6 * day}, 9, 62000, 'Stok awal', 'p-beras', 's-beras-1', NULL),
    ('ev-beras-sale', ${now - day - 5 * hour}, -1, 62000, 'Penjualan kredit', 'p-beras', 's-beras-1', 'r-credit-2')`);

  // ── Records ────────────────────────────────────────────────────────────────
  let listingCounter = 0;
  let methodCounter = 0;
  let extraCounter = 0;

  function addRecord(r) {
    const paidAt = r.paidAt === undefined ? r.at : r.paidAt;
    const creditAt = r.creditAt ?? null;
    const factor = r.fix ?? 0;
    sql.push(`INSERT INTO records (
      record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
      record_cashier, record_mode, record_pay, record_note, record_fix,
      record_customer_name, record_customer_phone, record_supplier_id, record_supplier_name,
      record_sub_total, record_total, record_updated_at, record_sync_at, record_deleted_at, record_flag
    ) VALUES (
      ${q(r.id)}, ${r.at}, ${paidAt === null ? "NULL" : paidAt}, ${r.rounding ?? 0}, ${creditAt === null ? "NULL" : creditAt},
      ${q(r.cashier)}, ${q(r.mode)}, ${r.pay ?? r.total}, ${q(r.note ?? "")}, ${factor},
      ${q(r.customerName ?? "")}, ${q(r.customerPhone ?? "")}, ${r.supplierId === null || r.supplierId === undefined ? "NULL" : q(r.supplierId)}, ${q(r.supplierName ?? "")},
      ${r.subTotal ?? r.total}, ${r.total}, ${r.at}, NULL, NULL, ${r.flag ?? 0}
    )`);
    for (const l of r.listings ?? []) {
      listingCounter += 1;
      const total = l.total ?? l.price * l.qty;
      const capital = l.capital ?? Math.round(l.price * 0.6);
      const id = l.id ?? `rl-${r.id}-${listingCounter}`;
      const group = l.group ?? `grp-${r.id}-${listingCounter}`;
      sql.push(`INSERT INTO record_listings (
        record_listing_id, record_listing_group_id, record_id, product_event_id,
        product_id, record_listing_name, record_listing_kind, record_listing_unit,
        record_listing_price, record_listing_qty, record_listing_capital, record_listing_total
      ) VALUES (
        ${q(id)}, ${q(group)}, ${q(r.id)}, ${l.eventId === null || l.eventId === undefined ? "NULL" : q(l.eventId)},
        ${l.productId === null || l.productId === undefined ? "NULL" : q(l.productId)}, ${q(l.name)}, ${q(l.kind ?? "retail")}, ${l.unit ?? 1},
        ${l.price}, ${l.qty}, ${capital}, ${total}
      )`);
    }
    for (const x of r.extras ?? []) {
      extraCounter += 1;
      sql.push(`INSERT INTO record_extras (record_extra_id, record_extra_name, record_id, record_extra_value, record_extra_eff, record_extra_kind, record_extra_flag) VALUES (
        ${q(x.id ?? `re-${r.id}-${extraCounter}`)}, ${q(x.name)}, ${q(r.id)}, ${x.value}, ${x.eff ?? x.value}, ${q(x.kind ?? "number")}, ${x.flag ?? 0}
      )`);
    }
    for (const m of r.methods ?? []) {
      methodCounter += 1;
      sql.push(`INSERT INTO record_methods (record_method_id, record_id, method_id, record_method_pay) VALUES (
        ${q(`rm-${r.id}-${methodCounter}`)}, ${q(r.id)}, ${q(m.methodId)}, ${m.pay}
      )`);
    }
  }

  // Today's rich sale: two lines, two charges, split payment.
  addRecord({
    id: "r-sale-1",
    at: now - hour,
    cashier: "Raisya",
    mode: "incoming",
    customerName: "Budi Santoso",
    customerPhone: "081234567890",
    note: "Pesanan pagi",
    total: 58000,
    subTotal: 51000,
    listings: [
      { id: "rl-sale1-kopi", group: "grp-sale1-kopi", eventId: "ev-kopi-sale", productId: "p-kopi", name: "Kopi Susu Botol", kind: "retail", unit: 1, price: 18000, qty: 2, capital: 8000, total: 36000 },
      { id: "rl-sale1-roti", group: "grp-sale1-roti", eventId: "ev-roti-sale", productId: "p-roti", name: "Roti Bakar Cokelat", kind: "retail", unit: 1, price: 15000, qty: 1, capital: 7000, total: 15000 },
    ],
    extras: [
      { id: "re-sale1-ongkir", name: "Ongkir", value: 5000, eff: 5000, kind: "number" },
      { id: "re-sale1-kemasan", name: "Kemasan", value: 2000, eff: 2000, kind: "number" },
    ],
    methods: [
      { methodId: "m-cash", pay: 30000 },
      { methodId: "m-qris", pay: 28000 },
    ],
  });

  // Another paid sale today, by the cashier account, single QRIS payment.
  addRecord({
    id: "r-sale-2",
    at: now - 3 * hour,
    cashier: "Budi",
    mode: "incoming",
    customerName: "Siti Rahma",
    customerPhone: "081298765432",
    note: "",
    total: 24000,
    subTotal: 24000,
    listings: [
      { id: "rl-sale2-teh", group: "grp-sale2-teh", eventId: "ev-teh-sale", productId: "p-teh", name: "Teh Melati", kind: "retail", unit: 1, price: 8000, qty: 3, capital: 3000, total: 24000 },
    ],
    methods: [{ methodId: "m-qris", pay: 24000 }],
  });

  // A paid purchase today (supplier, transfer).
  addRecord({
    id: "r-purchase-1",
    at: now - 4 * hour,
    cashier: "Raisya",
    mode: "outcoming",
    supplierId: "sup-sumber",
    supplierName: "CV Sumber Makmur",
    note: "Restok kopi",
    total: 102000,
    subTotal: 102000,
    listings: [
      { id: "rl-purchase1-kopi", group: "grp-purchase1-kopi", eventId: "ev-kopi-buy", productId: "p-kopi", name: "Kopi Susu 6 Botol", kind: "grosir", unit: 6, price: 8500, qty: 12, capital: 8500, total: 102000 },
    ],
    methods: [{ methodId: "m-transfer", pay: 102000 }],
  });

  // Yesterday's credit sales, still open on /debt.
  addRecord({
    id: "r-credit-1",
    at: now - day - 2 * hour,
    paidAt: null,
    creditAt: now - day - 2 * hour,
    cashier: "Raisya",
    mode: "incoming",
    customerName: "Siti Rahma",
    customerPhone: "081298765432",
    note: "Belum dibayar",
    pay: 0,
    total: 46000,
    subTotal: 46000,
    listings: [
      { id: "rl-credit1-gula", group: "grp-credit1-gula", eventId: "ev-gula-sale", productId: "p-gula", name: "Gula Pasir 1kg", kind: "retail", unit: 1, price: 17000, qty: 2, capital: 12000, total: 34000 },
      { id: "rl-credit1-sabun", group: "grp-credit1-sabun", eventId: "ev-sabun-sale", productId: "p-sabun", name: "Sabun Cuci Piring", kind: "retail", unit: 1, price: 12000, qty: 1, capital: 7000, total: 12000 },
    ],
  });

  addRecord({
    id: "r-credit-2",
    at: now - day - 5 * hour,
    paidAt: null,
    creditAt: now - day - 5 * hour,
    cashier: "Budi",
    mode: "incoming",
    customerName: "Ani Lestari",
    customerPhone: "085712345678",
    note: "Utang warung",
    pay: 0,
    total: 75000,
    subTotal: 75000,
    listings: [
      { id: "rl-credit2-beras", group: "grp-credit2-beras", eventId: "ev-beras-sale", productId: "p-beras", name: "Beras Pandan Wangi 5kg", kind: "retail", unit: 1, price: 75000, qty: 1, capital: 62000, total: 75000 },
    ],
  });

  // A hand-typed adjustment (flag bit 0) with extras and no listings.
  addRecord({
    id: "r-adjustment-1",
    at: now - day - 8 * hour,
    cashier: "Raisya",
    mode: "incoming",
    note: "Sewa lapak",
    pay: 15000,
    total: 15000,
    subTotal: 15000,
    flag: 1,
    extras: [{ id: "re-adj-sewa", name: "Biaya sewa", value: 15000, eff: 15000, kind: "number" }],
    methods: [{ methodId: "m-cash", pay: 15000 }],
  });

  // Historical sales and purchases for Analytics' 30-day presets.
  const historyProducts = [
    { productId: "p-kopi", name: "Kopi Susu Botol", price: 18000, capital: 8000, id: "l-kopi" },
    { productId: "p-teh", name: "Teh Melati", price: 8000, capital: 3000, id: "l-teh" },
    { productId: "p-roti", name: "Roti Bakar Cokelat", price: 15000, capital: 7000, id: "l-roti" },
    { productId: "p-air", name: "Air Mineral Botol", price: 5000, capital: 2500, id: "l-air" },
    { productId: "p-susu", name: "Susu UHT Full Cream", price: 19000, capital: 9000, id: "l-susu" },
    { productId: "p-gula", name: "Gula Pasir 1kg", price: 17000, capital: 12000, id: "l-gula" },
    { productId: "p-mie", name: "Mie Goreng Instan", price: 3500, capital: 2800, id: "l-mie" },
    { productId: "p-telur", name: "Telur Ayam Negeri", price: 3000, capital: 2200, id: "l-telur" },
  ];
  const customerNames = ["Budi Santoso", "Siti Rahma", "Ani Lestari", "Dedi Kurniawan"];
  for (let d = 1; d <= 27; d += 1) {
    for (const [slot, methodId] of [["a", "m-cash"], ["b", "m-qris"]]) {
      const product = historyProducts[(d + (slot === "a" ? 0 : 3)) % historyProducts.length];
      const qty = slot === "a" ? 1 + (d % 2) : 2;
      const total = product.price * qty;
      const at = now - d * day + (slot === "a" ? -6 * hour : -9 * hour);
      const recordId = `r-hist-${d}-${slot}`;
      addRecord({
        id: recordId,
        at,
        cashier: slot === "a" ? "Raisya" : "Budi",
        mode: "incoming",
        customerName: customerNames[(d + (slot === "a" ? 0 : 1)) % customerNames.length],
        note: "",
        total,
        subTotal: total,
        listings: [
          {
            id: `rl-hist-${d}-${slot}`,
            group: `grp-hist-${d}-${slot}`,
            productId: product.productId,
            name: product.name,
            kind: "retail",
            unit: 1,
            price: product.price,
            qty,
            capital: product.capital,
            total,
          },
        ],
        methods: [{ methodId, pay: total }],
      });
    }
    if (d % 3 === 0) {
      const at = now - d * day + 2 * hour;
      addRecord({
        id: `r-hist-${d}-p`,
        at,
        cashier: "Raisya",
        mode: "outcoming",
        supplierId: d % 2 === 0 ? "sup-sumber" : "sup-maju",
        supplierName: d % 2 === 0 ? "CV Sumber Makmur" : "PT Maju Jaya",
        note: "Pembelian stok",
        total: 110000,
        subTotal: 110000,
        listings: [
          {
            id: `rl-hist-${d}-p`,
            group: `grp-hist-${d}-p`,
            productId: "p-gula",
            name: "Gula Pasir 1kg",
            kind: "grosir",
            unit: 1,
            price: 11000,
            qty: 10,
            capital: 11000,
            total: 110000,
          },
        ],
        methods: [{ methodId: "m-transfer", pay: 110000 }],
      });
    }
  }

  // ── Money pockets ──────────────────────────────────────────────────────────
  sql.push(`INSERT INTO pockets (pocket_id, pocket_name, pocket_type, pocket_ordering, pocket_updated_at) VALUES
    ('p-cash', 'Kas Toko', 'absolute', 0, 1),
    ('p-bank', 'Rekening BRI', 'absolute', 1, 1),
    ('p-change', 'Kas Kecil', 'change', 2, 1)`);
  sql.push(`INSERT INTO money (money_id, timestamp, money_value, pocket_id, money_note, money_updated_at) VALUES
    ('m-cash-1', ${now - 3 * day}, 250000, 'p-cash', 'Setoran awal', ${now - 3 * day}),
    ('m-cash-2', ${now - 2 * hour}, 125000, 'p-cash', 'Penjualan tunai', ${now - 2 * hour}),
    ('m-cash-3', ${now - day}, -50000, 'p-cash', 'Beli kantong plastik', ${now - day}),
    ('m-bank-1', ${now - 5 * day}, 1500000, 'p-bank', 'Saldo rekening', ${now - 5 * day}),
    ('m-bank-2', ${now - day}, 45000, 'p-bank', 'Transfer QRIS', ${now - day}),
    ('m-bank-3', ${now - 2 * day}, -300000, 'p-bank', 'Bayar supplier', ${now - 2 * day}),
    ('m-change-1', ${now - 4 * day}, 100000, 'p-change', 'Modal kecil', ${now - 4 * day}),
    ('m-change-2', ${now - day}, -20000, 'p-change', 'Kembalian pelanggan', ${now - day})`);

  // ── Activity audit trail (migration-68) ───────────────────────────────────
  const minute = 60_000;
  const activities = [
    {
      id: "act-01",
      at: now - 12 * minute,
      actor: ["Raisya", "Raisya", "admin"],
      action: "record.sale",
      entity: "record",
      entityId: "r-sale-1",
      entityLabel: "Transaksi pagi",
      detail: {
        total: 58000,
        rounding: 0,
        method: "cash",
        lines: 2,
        items: [
          { name: "Kopi Susu Botol", qty: 2, price: 18000 },
          { name: "Roti Bakar Cokelat", qty: 1, price: 15000 },
        ],
      },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-02",
      at: now - 38 * minute,
      actor: ["Raisya", "Raisya", "admin"],
      action: "record.purchase",
      entity: "record",
      entityId: "r-purchase-1",
      entityLabel: "Restok kopi",
      detail: {
        total: 102000,
        lines: 1,
        items: [{ name: "Kopi Susu 6 Botol", qty: 12, price: 8500 }],
      },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-03",
      at: now - 2 * hour,
      actor: ["Raisya", "Raisya", "admin"],
      action: "product.stock_receive",
      entity: "product",
      entityId: "p-kopi",
      entityLabel: "Kopi Susu Gula Aren",
      detail: { value: 12, capital: 8500 },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-04",
      at: now - 3 * hour,
      actor: ["Budi", "Budi", "user"],
      action: "auth.login",
      entity: null,
      entityId: null,
      entityLabel: null,
      detail: { role: "user" },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-05",
      at: now - 4 * hour,
      actor: [null, "Dedi", null],
      action: "auth.login_failed",
      entity: null,
      entityId: null,
      entityLabel: null,
      detail: { reason: "Kata sandi salah" },
      source: "ui",
      outcome: "failed",
    },
    {
      id: "act-06",
      at: now - 5 * hour,
      actor: ["Raisya", "Raisya", "admin"],
      action: "product.update",
      entity: "product",
      entityId: "p-kopi",
      entityLabel: "Kopi Susu Gula Aren",
      detail: { changes: { name: { from: "Kopi Susu", to: "Kopi Susu Gula Aren" } } },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-07",
      at: now - day + 2 * hour,
      actor: ["Raisya", "Raisya", "admin"],
      action: "money_entry.create",
      entity: "money",
      entityId: "m-cash-2",
      entityLabel: "Penjualan tunai",
      detail: { value: 125000, delta: 125000, pocket: "Kas Toko", note: "Penjualan tunai" },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-08",
      at: now - day - hour,
      actor: ["Raisya", "Raisya", "admin"],
      action: "record.credit_settle",
      entity: "record",
      entityId: "r-credit-1",
      entityLabel: "Siti Rahma",
      detail: { pay: 46000, method: "cash", rounding: 0 },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-09",
      at: now - 2 * day,
      actor: ["Raisya", "Raisya", "admin"],
      action: "extra.update",
      entity: "extra",
      entityId: "e-ongkir",
      entityLabel: "Ongkir",
      detail: { changes: { value: { from: 4000, to: 5000 } } },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-10",
      at: now - 3 * day,
      actor: ["Raisya", "Raisya", "admin"],
      action: "cashier.create",
      entity: "cashier",
      entityId: "Budi",
      entityLabel: "Budi",
      detail: { name: "Budi", role: "user" },
      source: "ui",
      outcome: "ok",
    },
    {
      id: "act-11",
      at: now - 4 * day,
      actor: [null, null, null],
      action: "sync.run",
      entity: null,
      entityId: null,
      entityLabel: null,
      detail: { pulled: 24, pushed: 6, rejected: 0 },
      source: "sync",
      outcome: "ok",
    },
  ];
  for (const a of activities) {
    sql.push(`INSERT INTO activity (
      activity_id, activity_at, actor_id, actor_name, actor_role, action,
      entity, entity_id, entity_label, outcome, detail, device_id, source
    ) VALUES (
      ${q(a.id)}, ${a.at}, ${a.actor[0] === null ? "NULL" : q(a.actor[0])},
      ${a.actor[1] === null ? "NULL" : q(a.actor[1])},
      ${a.actor[2] === null ? "NULL" : q(a.actor[2])},
      ${q(a.action)}, ${a.entity === null ? "NULL" : q(a.entity)},
      ${a.entityId === null ? "NULL" : q(a.entityId)},
      ${a.entityLabel === null ? "NULL" : q(a.entityLabel)},
      ${q(a.outcome)}, ${q(JSON.stringify(a.detail))}, 'dev-ui-docs-001', ${q(a.source)}
    )`);
  }

  // ── Store preferences (used by the e2e browser StoreService) ───────────────
  const storage = {
    "kassir:store:owner": "Warung Sumber Rejeki",
    "kassir:store:name": "Warung Sumber Rejeki",
    "kassir:store:address": "Jl. Melati No. 12, Bandung",
    "kassir:store:footer": "Terima kasih sudah berbelanja!",
    "kassir:store:header": "Warung Sumber Rejeki\nJl. Melati No. 12",
    "kassir:store:show-cashier": true,
    "kassir:store:theme": "light",
    "kassir:store:analytics.hour-window": [0, 23],
    "kassir:store:printer_name": "Thermal 58mm",
    "kassir:store:printer_width": 58,
    "kassir:store:sync.device_id": "dev-ui-docs-001",
  };

  return { sql, storage, now };
}

/** Storage for a fresh shop (empty login) as the e2e StoreService expects. */
export function emptyStorage() {
  return {};
}
