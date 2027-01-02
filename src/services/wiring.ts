import { Effect, Layer } from "effect";
import { ActivityService } from "./activity";
import { ActivityLive } from "./activity/live";
import { AnalyticsService } from "./analytics";
import { AnalyticsLive } from "./analytics/live";
import { AuthService } from "./auth";
import { AuthLive } from "./auth/live";
import { CashierService } from "./cashier";
import { CashierLive } from "./cashier/live";
import { CategoryService } from "./category";
import { CategoryLive } from "./category/live";
import { ComboService } from "./combo";
import { ComboLive } from "./combo/live";
import { ConfigService } from "./config";
import { ConfigLive } from "./config/live";
import { CustomerService } from "./customer";
import { CustomerLive } from "./customer/live";
import { DatabaseLive } from "./db/live";
import { ExtraService } from "./extra";
import { ExtraLive } from "./extra/live";
import { ImageService } from "./image";
import { ImageLive } from "./image/live";
import { InfoService } from "./info";
import { InfoLive } from "./info/live";
import { LocalStorageLive } from "./local-storage/live";
import { MethodService } from "./method";
import { MethodLive } from "./method/live";
import { ListingService } from "./listing";
import { ListingLive } from "./listing/live";
import { MoneyService } from "./money";
import { MoneyLive } from "./money/live";
import { ProductService } from "./product";
import { ProductLive } from "./product/live";
import { PolicyService } from "./policy";
import { PolicyLive } from "./policy/live";
import { PrinterService } from "./printer";
import { PrinterLive } from "./printer/live";
import { RecordService } from "./record";
import { RecordLive } from "./record/live";
import { ReportService } from "./report";
import { ReportLive } from "./report/live";
import { ScrollService } from "./scroll";
import { ScrollLive } from "./scroll/live";
import { SocialService } from "./social";
import { SocialLive } from "./social/live";
import { SyncService } from "./sync";
import { SyncLive } from "./sync/live";
import { SyncLiveTransportLive } from "./sync/live-transport";
import { SyncTokenVaultLive } from "./sync/vault";
import { SyncTriggerLive } from "./sync/trigger";
import { SyncTransportLive } from "./sync/transport";
import { StoreService } from "./store";
import { StoreLive } from "./store/live";
import { SupplierService } from "./supplier";
import { SupplierLive } from "./supplier/live";
import { ThemeService } from "./theme";
import { ThemeLive } from "./theme/live";
import { TransactionService } from "./transaction";
import { TransactionLive } from "./transaction/live";
import { ZoomService } from "./zoom";
import { ZoomLive } from "./zoom/live";

/**
 * Layers that back the public services but are not exposed on `service`.
 *
 * This is the only place the Tauri plugins are reached, so it is also the seam
 * used by the end-to-end harness (`src/e2e/`) to swap the SQLite backend for an
 * in-browser one. See `buildAppLive`.
 */
export const hiddenLive = Layer.mergeAll(
  DatabaseLive,
  LocalStorageLive,
  StoreLive,
  SyncTokenVaultLive,
);

export type HiddenLive = typeof hiddenLive;

/** Wires every domain service on top of a given hidden backend layer. */
export function buildAppLive(hidden: HiddenLive) {
  // One local-write bus for every service that announces changes, and the same
  // bus `SyncLive` listens on. `notifySync` looks the service up with
  // `serviceOption`, so a domain layer built without it silently publishes
  // nothing — build every service on the same base layer to keep the bus shared.
  const base = Layer.mergeAll(hidden, SyncTriggerLive);
  // Activity needs only the hidden backend (database + store). Every domain
  // service takes it from the same shared layer, so the session actor, device
  // id and revision stream are one instance across the app.
  const activityLive = ActivityLive.pipe(Layer.provide(base));
  const servicesBase = Layer.mergeAll(base, activityLive);
  const analyticsLive = AnalyticsLive.pipe(Layer.provide(servicesBase));
  const policyLive = PolicyLive.pipe(Layer.provide(servicesBase));
  const cashierLive = CashierLive.pipe(
    Layer.provide(servicesBase),
    Layer.provide(policyLive),
  );
  const categoryLive = CategoryLive.pipe(Layer.provide(servicesBase));
  const comboLive = ComboLive.pipe(Layer.provide(servicesBase));
  const extraLive = ExtraLive.pipe(Layer.provide(servicesBase));
  const configLive = ConfigLive.pipe(Layer.provide(servicesBase));
  const customerLive = CustomerLive.pipe(Layer.provide(servicesBase));
  const imageLive = ImageLive.pipe(Layer.provide(servicesBase));
  const infoLive = InfoLive.pipe(Layer.provide(servicesBase));
  const methodLive = MethodLive.pipe(Layer.provide(servicesBase));
  const moneyLive = MoneyLive.pipe(Layer.provide(servicesBase));
  const productLive = ProductLive.pipe(Layer.provide(servicesBase));
  // The POS catalogue is derived from `product`, so it has no state of its own.
  const listingLive = ListingLive.pipe(Layer.provide(servicesBase), Layer.provide(productLive));
  const printerLive = PrinterLive.pipe(Layer.provide(servicesBase));
  // Where each list was scrolled to. A per-machine preference like `config`, so
  // it takes nothing but localStorage.
  const scrollLive = ScrollLive.pipe(Layer.provide(servicesBase));
  const socialLive = SocialLive.pipe(Layer.provide(servicesBase));
  const supplierLive = SupplierLive.pipe(Layer.provide(servicesBase));
  const themeLive = ThemeLive.pipe(Layer.provide(servicesBase));
  const zoomLive = ZoomLive.pipe(Layer.provide(servicesBase));
  // `record` reverses a deleted record's stock movement, so it needs `product`.
  const recordLive = RecordLive.pipe(Layer.provide(servicesBase), Layer.provide(productLive));
  // The report reads records and its own two tables; it writes neither stock nor
  // the record aggregate, so it needs only the database.
  const reportLive = ReportLive.pipe(Layer.provide(servicesBase));
  // `transaction` commits a cart through `record` and restores one from it. It
  // also opens and drops the pictures attached to a cart, which is an unlink
  // that has to clear the `image` refcount first.
  const transactionLive = TransactionLive.pipe(
    Layer.provide(servicesBase),
    Layer.provide(recordLive),
    Layer.provide(imageLive),
  );

  // Auth verifies the session id and reads the account's own permissions.
  const authLive = AuthLive.pipe(
    Layer.provide(servicesBase),
    Layer.provide(cashierLive),
  );

  // Sync writes rows straight into SQLite, so it depends on every service whose
  // ref caches those rows — it refreshes each of them after a merge. The layers
  // are already built above; providing them again is how the dependency is
  // declared without re-instantiating the services (and their refs).
  const syncLive = SyncLive.pipe(
    Layer.provide(servicesBase),
    Layer.provide(SyncTransportLive),
    Layer.provide(SyncLiveTransportLive),
    Layer.provide(
      Layer.mergeAll(
        productLive,
        categoryLive,
        customerLive,
        supplierLive,
        extraLive,
        methodLive,
        moneyLive,
        socialLive,
        // Combos are pulled as whole aggregates too; the service re-reads its ref
        // after the merge so the POS/catalog screens see the new template.
        comboLive,
        // Records are pulled as whole aggregates; the service holds no row cache,
        // so a merge only bumps its revision counter — but it has to be told.
        recordLive,
        // The report group is categories + period closure + line classifications.
        // Its reads are SQL over those tables, so a merge only has to bump the
        // revision an open report page watches.
        reportLive,
      ),
    ),
  );

  return Layer.mergeAll(
    activityLive,
    analyticsLive,
    configLive,
    cashierLive,
    categoryLive,
    comboLive,
    customerLive,
    extraLive,
    imageLive,
    infoLive,
    listingLive,
    methodLive,
    moneyLive,
    policyLive,
    printerLive,
    productLive,
    recordLive,
    reportLive,
    scrollLive,
    socialLive,
    supplierLive,
    themeLive,
    transactionLive,
    zoomLive,
    authLive,
    syncLive,
    hidden,
  );
}

export const appLive = buildAppLive(hiddenLive);

/**
 * Builds the `service` object from a fully wired layer.
 *
 * Layer construction must stay synchronous — the app bootstraps with
 * `Effect.runSync` — so every service seeds its `SubscriptionRef` with an empty
 * value and hydrates on first use.
 */
export function makeService(live: typeof appLive) {
  return Effect.runSync(
    Effect.gen(function* () {
      return {
        activity: yield* ActivityService,
        analytics: yield* AnalyticsService,
        config: yield* ConfigService,
        cashier: yield* CashierService,
        category: yield* CategoryService,
        combo: yield* ComboService,
        customer: yield* CustomerService,
        extra: yield* ExtraService,
        image: yield* ImageService,
        info: yield* InfoService,
        listing: yield* ListingService,
        method: yield* MethodService,
        money: yield* MoneyService,
        policy: yield* PolicyService,
        printer: yield* PrinterService,
        product: yield* ProductService,
        record: yield* RecordService,
        report: yield* ReportService,
        scroll: yield* ScrollService,
        social: yield* SocialService,
        store: yield* StoreService,
        supplier: yield* SupplierService,
        theme: yield* ThemeService,
        transaction: yield* TransactionService,
        zoom: yield* ZoomService,
        auth: yield* AuthService,
        sync: yield* SyncService,
      };
    }).pipe(Effect.provide(live)),
  );
}

export type AppService = ReturnType<typeof makeService>;
