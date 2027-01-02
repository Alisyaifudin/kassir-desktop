import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { boot, brand, cashierSql, loginAndSettle, navTab } from "./harness";

/**
 * `/report` and the classification screen it links to.
 *
 * The report is now two faces of one period — the Sankey and the printable
 * document — while classification lives at `/records?view=classify`. What is
 * worth asserting here is the part unit tests cannot reach: that both screens
 * boot against the real schema, that the move kept the shared day and selection,
 * and that `report.view` / `classification.view` gate the screens.
 */

/** Open the report the way a person does: from its tile on Beranda. */
async function openReport(page: Page) {
  await page.locator('main a[href="#/report"]').click();
  await expect(page).toHaveURL(/#\/report$/);
}

/** Open classification from the Records list's header toggle. */
async function openClassification(page: Page) {
  await navTab(page, "/records").click();
  await expect(page).toHaveURL(/#\/records/);
  await page.getByRole("button", { name: "Klasifikasi", exact: true }).click();
  await expect(page).toHaveURL(/view=classify/);
  await expect(page.getByRole("button", { name: "Klasifikasi otomatis" })).toBeVisible();
}

const now = Date.now();
const dayStart = new Date(now);
dayStart.setHours(0, 0, 0, 0);
// Keep both records inside today even when the suite runs just after midnight.
const elapsed = Math.max(0, now - dayStart.getTime());
const saleAt = dayStart.getTime() + Math.floor(elapsed / 3);
const purchaseAt = dayStart.getTime() + Math.floor((elapsed * 2) / 3);

/** One sale (two goods lines and an Ongkir) and one purchase. */
const DAY = [
  `INSERT INTO records (record_id, record_created_at, record_paid_at, record_rounding, record_credit_at, record_cashier, record_mode, record_pay, record_note, record_fix, record_customer_name, record_customer_phone, record_sub_total, record_total, record_updated_at, record_sync_at, record_deleted_at, record_flag)
   VALUES ('r1', ${saleAt}, ${saleAt}, 0, NULL, 'Raisya', 'incoming', 45000, '', 0, 'Budi', '', 40000, 45000, ${saleAt}, NULL, NULL, 0)`,
  `INSERT INTO record_listings (record_listing_id, record_listing_group_id, record_id, product_event_id, product_id, record_listing_name, record_listing_kind, record_listing_unit, record_listing_price, record_listing_qty, record_listing_capital, record_listing_total)
   VALUES ('l1', 'g1', 'r1', NULL, NULL, 'Hanasui', 'retail', 1, 20000, 1, 12000, 20000)`,
  `INSERT INTO record_listings (record_listing_id, record_listing_group_id, record_id, product_event_id, product_id, record_listing_name, record_listing_kind, record_listing_unit, record_listing_price, record_listing_qty, record_listing_capital, record_listing_total)
   VALUES ('l2', 'g2', 'r1', NULL, NULL, 'Roti Bakar', 'retail', 1, 20000, 1, 9000, 20000)`,
  `INSERT INTO record_extras (record_extra_id, record_extra_name, record_id, record_extra_value, record_extra_eff, record_extra_kind, record_extra_flag)
   VALUES ('e1', 'Ongkir', 'r1', 5000, 5000, 'number', 0)`,
  `INSERT INTO records (record_id, record_created_at, record_paid_at, record_rounding, record_credit_at, record_cashier, record_mode, record_pay, record_note, record_fix, record_customer_name, record_customer_phone, record_sub_total, record_total, record_updated_at, record_sync_at, record_deleted_at, record_flag)
   VALUES ('r2', ${purchaseAt}, ${purchaseAt}, 0, NULL, 'Raisya', 'outcoming', 30000, '', 0, '', '', 30000, 30000, ${purchaseAt}, NULL, NULL, 0)`,
  `INSERT INTO record_listings (record_listing_id, record_listing_group_id, record_id, product_event_id, product_id, record_listing_name, record_listing_kind, record_listing_unit, record_listing_price, record_listing_qty, record_listing_capital, record_listing_total)
   VALUES ('l3', 'g3', 'r2', NULL, NULL, 'Kardus', 'retail', 1, 30000, 1, 30000, 30000)`,
];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("the day's Sankey and the unclassified prompt come from the real schema", async ({
  page,
}) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456"), ...DAY] });
  await loginAndSettle(page, "Raisya", "123456");
  await openReport(page);

  for (const tab of ["Hari", "Minggu", "Bulan", "Kuartal", "Tahun"]) {
    await expect(page.getByRole("button", { name: tab, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Sankey", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("link", { name: "Klasifikasi", exact: true })).toHaveAttribute(
    "href",
    /#\/records\?view=classify&time=/,
  );
  // Both directions are unclassified, so the screen says so and points at the
  // classifier that now owns the day's rail.
  await expect(page.getByText("4 baris belum diklasifikasi.")).toBeVisible();
  await expect(page.getByText("Belum ada alur")).toBeVisible();
});

test("Dokumen shows the printable report and blocks a day with unanswered lines", async ({
  page,
}) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456"), ...DAY] });
  await loginAndSettle(page, "Raisya", "123456");
  await openReport(page);

  await page.getByRole("button", { name: "Dokumen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dokumen laporan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Buat laporan", exact: true })).toBeDisabled();
  await expect(page.getByText("4 baris belum diklasifikasi.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Buka klasifikasi" })).toBeVisible();

  await page.getByRole("button", { name: "Sankey", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Alur kategori" })).toBeVisible();
});

test("an empty day has no flow to draw and no report yet", async ({ page }) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456")] });
  await loginAndSettle(page, "Raisya", "123456");
  await openReport(page);

  await expect(page.getByText("Belum ada alur")).toBeVisible();
  await page.getByRole("button", { name: "Dokumen", exact: true }).click();
  await expect(page.getByText("Laporan belum dibuat")).toBeVisible();
  await expect(page.getByRole("button", { name: "Buat laporan", exact: true })).toBeEnabled();
});

test("a cashier is sent back — the report is the owner's screen", async ({ page }) => {
  await boot(page, { sql: [cashierSql("Budi", "123456", "user"), ...DAY] });
  await loginAndSettle(page, "Budi", "123456");

  await expect(page.locator('main a[href="#/report"]')).toHaveCount(0);
  await page.goto("/e2e.html#/report");
  await expect(page).toHaveURL(/#\/$/);

  // The User preset also lacks `classification.view`, so the Records toggle
  // never appears for them.
  await page.goto("/e2e.html#/records");
  await expect(page.getByRole("button", { name: "Klasifikasi", exact: true })).toHaveCount(0);
});

test("Buat laporan seeds every line and the whole screen re-reads", async ({ page }) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456"), ...DAY] });
  await loginAndSettle(page, "Raisya", "123456");
  await openClassification(page);

  await page.getByRole("button", { name: /buat laporan/i }).click();

  // The three goods lines are filled in; the Ongkir is left as the operator's
  // question — which is the whole point of the screen.
  await expect(page.getByText("1 dari 4 baris belum jelas")).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("button", { name: /buat laporan/i })).toHaveCount(0);
  await expect(page.getByText("Pilih rekaman di sebelah kiri")).toBeVisible();

  // Leaving and returning re-mounts the screens and re-reads from the database
  // rather than trusting anything the click left in memory.
  await brand(page).click();
  await openReport(page);
  await page.getByRole("link", { name: "Klasifikasi", exact: true }).click();
  await expect(page).toHaveURL(/view=classify/);
  await expect(page.getByText("1 dari 4 baris belum jelas")).toBeVisible({ timeout: 5000 });
});

test("picking a record opens it, and the Lihat | Klasifikasi toggle swaps the right pane", async ({
  page,
}) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456"), ...DAY] });
  await loginAndSettle(page, "Raisya", "123456");
  await openClassification(page);
  await page.getByRole("button", { name: /buat laporan/i }).click();
  await expect(page.getByText("1 dari 4 baris belum jelas")).toBeVisible({ timeout: 5000 });

  await page.locator("[data-record]").first().click();
  await expect(page).toHaveURL(/#\/records\?.*selected=/);
  await expect(page.locator("[data-record]").first()).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("columnheader", { name: "Kategori" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Lihat", exact: true }).click();
  await expect(page).not.toHaveURL(/view=classify/);
  await expect(page.getByRole("columnheader", { name: "Kategori" })).toHaveCount(0);
  await expect(page.locator("[data-record]")).toHaveCount(1);

  await page.getByRole("button", { name: "Klasifikasi", exact: true }).click();
  await expect(page).toHaveURL(/view=classify/);
  await expect(page.getByRole("columnheader", { name: "Kategori" }).first()).toBeVisible();
});

test("the classifier shows every line, and one pick writes without a save button", async ({
  page,
}) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456"), ...DAY] });
  await loginAndSettle(page, "Raisya", "123456");
  await openClassification(page);
  await page.getByRole("button", { name: /buat laporan/i }).click();
  await expect(page.getByText("1 dari 4 baris belum jelas")).toBeVisible({ timeout: 5000 });

  await page.locator("[data-record]").first().click();

  // Two goods lines and the Ongkir, each with its own cell. The goods were filled
  // in by direction (a guess); the charge was not touched, because a free-text
  // name says nothing the app may assume.
  await expect(page.getByLabel("Kategori")).toHaveCount(3);
  await expect(page.locator('[data-classification="guess"]')).toHaveCount(2);
  await expect(page.locator('[data-classification="missing"]')).toHaveCount(1);
  await expect(page.getByText("Rek. 1/1")).toBeVisible();

  // Answer the Ongkir: no save button, the pick *is* the write.
  const ongkir = page.getByLabel("Kategori").nth(2);
  await ongkir.click();
  await page.getByRole("option", { name: "Ongkir" }).click();

  await expect(page.locator('[data-classification="chosen"]')).toHaveCount(1, {
    timeout: 5000,
  });
  await expect(page.locator('[data-classification="missing"]')).toHaveCount(0);
  // Answering the day's only outstanding line makes the header say so.
  await expect(page.getByText("Semua baris sudah jelas")).toBeVisible({ timeout: 5000 });
});

test("‹ › jumps between records that still need classification", async ({ page }) => {
  const r3At = Math.min(now, purchaseAt + 1);
  await boot(page, {
    sql: [
      cashierSql("Raisya", "123456"),
      ...DAY,
      // A third record after the finished purchase, also with an unanswered charge,
      // so the jump has to skip r2 to reach it and skip back to reach r1.
      `INSERT INTO records (record_id, record_created_at, record_paid_at, record_rounding, record_credit_at, record_cashier, record_mode, record_pay, record_note, record_fix, record_customer_name, record_customer_phone, record_sub_total, record_total, record_updated_at, record_sync_at, record_deleted_at, record_flag)
       VALUES ('r3', ${r3At}, ${r3At}, 0, NULL, 'Raisya', 'incoming', 17000, '', 0, '', '', 17000, 17000, ${r3At}, NULL, NULL, 0)`,
      `INSERT INTO record_listings (record_listing_id, record_listing_group_id, record_id, product_event_id, product_id, record_listing_name, record_listing_kind, record_listing_unit, record_listing_price, record_listing_qty, record_listing_capital, record_listing_total)
       VALUES ('l4', 'g4', 'r3', NULL, NULL, 'Kopi', 'retail', 1, 12000, 1, 8000, 12000)`,
      `INSERT INTO record_extras (record_extra_id, record_extra_name, record_id, record_extra_value, record_extra_eff, record_extra_kind, record_extra_flag)
       VALUES ('e2', 'Ongkir', 'r3', 5000, 5000, 'number', 0)`,
    ],
  });
  await loginAndSettle(page, "Raisya", "123456");
  await openClassification(page);
  await page.getByRole("button", { name: /buat laporan/i }).click();
  await expect(page.getByText("2 dari 6 baris belum jelas")).toBeVisible({ timeout: 5000 });

  // The visible list is the incoming mode; r2 (purchase) is not in it. r3 is
  // newest, so it is first.
  await page.locator("[data-record]").first().click();
  await expect(page.getByText("Rek. 1/2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rekaman sebelumnya" })).toBeDisabled();

  await page.getByRole("button", { name: "Rekaman berikutnya" }).click();
  await expect(page.getByText("Rek. 2/2")).toBeVisible();
  await expect(page.getByLabel("Kategori")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Rekaman berikutnya" })).toBeDisabled();

  await page.getByRole("button", { name: "Rekaman sebelumnya" }).click();
  await expect(page.getByText("Rek. 1/2")).toBeVisible();
});

test("a category the list does not hold is typed straight into the cell", async ({ page }) => {
  // The classifier must not send the operator to another screen to mint a
  // category: typing a name that is not in the list and pressing Enter *is*
  // adding it, and the line takes it.
  await boot(page, { sql: [cashierSql("Raisya", "123456"), ...DAY] });
  await loginAndSettle(page, "Raisya", "123456");
  await openClassification(page);
  await page.getByRole("button", { name: /buat laporan/i }).click();
  await expect(page.getByText("1 dari 4 baris belum jelas")).toBeVisible({ timeout: 5000 });

  await page.locator("[data-record]").first().click();
  const ongkir = page.getByLabel("Kategori").nth(2);
  await ongkir.click();
  await ongkir.fill("Penyesuaian");

  // Typing must not have filed anything yet — the field's text is not a category.
  await expect(page.getByText("1 dari 4 baris belum jelas")).toBeVisible();

  // The create row offers the words, and Enter takes it.
  await expect(page.getByText("Tambahkan kategori: Penyesuaian")).toBeVisible();
  await ongkir.press("Enter");

  // The cell now reads the new name, and the day is done.
  await expect(page.getByLabel("Kategori").nth(2)).toHaveValue("Penyesuaian", { timeout: 5000 });
  await expect(page.locator('[data-classification="missing"]')).toHaveCount(0);
  await expect(page.getByText("Semua baris sudah jelas")).toBeVisible({ timeout: 5000 });
});

test("categories: the built-ins are protected, the shop's own are fully its own", async ({
  page,
}) => {
  await boot(page, { sql: [cashierSql("Raisya", "123456")] });
  await loginAndSettle(page, "Raisya", "123456");
  await openClassification(page);

  // Reached from the classification toolbar's own button.
  await page.getByRole("link", { name: "Kategori" }).click();
  await expect(page).toHaveURL(/#\/report\/categories/);
  // `main`, because the topbar's route title is the same words as a heading.
  await expect(
    page.locator("main").getByRole("heading", { name: "Kategori Laporan" }),
  ).toBeVisible();

  // Six built-ins plus `abaikan`, every one badged, none deletable.
  await expect(page.getByText("bawaan")).toHaveCount(7);
  await expect(page.getByRole("button", { name: /^Hapus/ })).toHaveCount(0);

  // Add one of the shop's own.
  await page.getByRole("button", { name: "Tambah" }).click();
  await page.getByPlaceholder("Nama").fill("Penyesuaian");
  await page.getByRole("button", { name: "Tambah", exact: true }).last().click();
  await expect(page.getByLabel("Nama kategori Penyesuaian")).toBeVisible({ timeout: 5000 });
  // The built-ins cannot be deleted; this one can.
  await expect(page.getByRole("button", { name: "Hapus Penyesuaian" })).toBeVisible();

  // Rename it in place.
  await page.getByLabel("Nama kategori Penyesuaian").fill("Penyesuaian Bulanan");
  await page.getByLabel("Nama kategori Penyesuaian").press("Enter");
  await expect(page.getByLabel("Nama kategori Penyesuaian Bulanan")).toBeVisible({
    timeout: 5000,
  });

  // And soft-delete it.
  await page.getByRole("button", { name: "Hapus Penyesuaian Bulanan" }).click();
  await page.getByRole("button", { name: "Hapus", exact: true }).click();
  await expect(page.getByLabel("Nama kategori Penyesuaian Bulanan")).toHaveCount(0, {
    timeout: 5000,
  });
});
