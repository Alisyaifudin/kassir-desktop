import { useCallback, useMemo, useState } from "react";
import { Effect, Stream } from "effect";
import {
  AlertCircle,
  Layers,
  Network as NetworkIcon,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useQuery } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { Slider } from "~/components/ui/slider";
import { MODE_NAMES } from "~/lib/constants";
import { formatDate, formatTime } from "~/lib/date";
import { formatError } from "~/lib/utils";
import {
  deleteProductGraph,
  listProductGraphs,
  neighbors,
  openProductGraph,
  ProductGraphError,
  type ProductGraph,
  type ProductGraphMetric,
  type ProductGraphMode,
  type ProductGraphProgress,
  type ProductGraphSaved,
  type ProductGraphStatus,
} from "~/lib/product-graph";
import { Link } from "~/services/route/react";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { buildSnapshot, pageData, readSnapshot } from "./data";
import { DAY_MS, useRange } from "../use-range";
import { phoneDate } from "../PhoneRangeControls";

type OpenedSnapshot = { file: string; graph: ProductGraph };

const DEFAULT_NODE_LIMIT = 300;
const MIN_NODE_LIMIT = 100;
const MAX_NODE_LIMIT = 600;

/** Phone Jaringan: readable pair cards, controls and saved snapshots in sheets. */
export default function PhoneNetworkPage() {
  const { from, to } = useRange();
  const [mode, setMode] = useState<ProductGraphMode>("incoming");
  const [nodeLimit, setNodeLimit] = useState(DEFAULT_NODE_LIMIT);
  const sources = useMemo(
    () => ({ snapshot: readSnapshot(from, to, mode, nodeLimit) }),
    [from, to, mode, nodeLimit],
  );

  return (
    <pageData.Provider sources={sources} deps={[from, to, mode, nodeLimit]}>
      <Workspace
        from={from}
        to={to}
        mode={mode}
        onMode={setMode}
        nodeLimit={nodeLimit}
        onNodeLimit={setNodeLimit}
      />
    </pageData.Provider>
  );
}

function Workspace({
  from,
  to,
  mode,
  onMode,
  nodeLimit,
  onNodeLimit,
}: {
  from: number;
  to: number;
  mode: ProductGraphMode;
  onMode: (mode: ProductGraphMode) => void;
  nodeLimit: number;
  onNodeLimit: (limit: number) => void;
}) {
  const [metric, setMetric] = useState<ProductGraphMetric>("count");
  const [neighborLimit, setNeighborLimit] = useState(4);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProductGraphProgress | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [opened, setOpened] = useState<OpenedSnapshot | null>(null);
  const frame = pageData.useFrame(["snapshot"]);
  const refresh = pageData.useRefresh();
  const build = pageData.useMutation<void, ProductGraphStatus, ProductGraphError>(
    () => buildSnapshot(from, to, mode, nodeLimit, setProgress),
    { refetch: ["snapshot"] },
  );
  const snapshotState = pageData.use("snapshot");
  const snapshot = snapshotState.type === "success" ? snapshotState.data : null;
  const shown = opened?.graph ?? snapshot?.graph ?? null;
  const selectedIndex = shown?.nodes.findIndex((node) => node.id === selectedId) ?? -1;
  const selected = selectedIndex >= 0 ? selectedIndex : null;
  const onSelect = (index: number | null) => {
    setSelectedId(index === null ? null : (shown?.nodes[index]?.id ?? null));
  };

  const buildAgain = async () => {
    setControlsOpen(false);
    setOpened(null);
    setProgress({ stage: "prepare", percent: 0, done: 0, total: 1 });
    await build.mutate(undefined);
    setProgress(null);
  };

  const summary = [
    MODE_NAMES[mode],
    metric === "count" ? "Jumlah bersama" : "Di atas peluang",
    `${neighborLimit} pasangan`,
    `${nodeLimit} produk`,
  ].join(" · ");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold">Jaringan produk</h2>
        <p className="text-xs text-muted-foreground">{summary}</p>
      </div>

      {progress ? (
        <div
          className="rounded-2xl border bg-card p-3"
          role="status"
          aria-live="polite"
        >
          <BuildProgress progress={progress} />
        </div>
      ) : null}

      {build.error ? (
        <PhoneErrorState
          title="Gagal membuat jaringan"
          description="Jaringan produk belum bisa dibuat. Coba lagi setelah masalahnya hilang."
          detail={build.error.message}
          onRetry={() => void buildAgain()}
          className="mx-0 my-0"
        />
      ) : null}

      {frame.error ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
            <div className="flex flex-col items-center gap-2 text-center">
              <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertCircle aria-hidden="true" className="size-5" />
              </span>
              <p className="text-base font-semibold">Gagal memuat jaringan</p>
              <p className="text-sm text-muted-foreground">Coba lagi beberapa saat lagi.</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Data pasangan produk belum bisa dibaca. Tidak ada data yang hilang; grafik akan
                dimuat ulang setelah Anda mencoba lagi.
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-background/70 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Periode</span>
              <span className="text-right tabular-nums">
                {phoneDate(from)} - {phoneDate(to - DAY_MS)}
              </span>
            </div>
            <Button
              type="button"
              className="mt-3 min-h-12 w-full"
              onClick={() => refresh("snapshot")}
            >
              Coba lagi
            </Button>
            <details className="mt-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer py-1">Detail teknis</summary>
              <p className="mt-1 break-words rounded-md bg-background/70 p-2 font-mono">
                {frame.error.message}
              </p>
            </details>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
            <h3 className="text-sm font-semibold">Apa yang ditampilkan</h3>
            <p className="text-xs text-muted-foreground">
              Pasangan produk yang paling sering dibeli bersama dalam periode ini, diurutkan dari
              jumlah transaksi bersama.
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.split(" · ").map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] text-primary"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {opened ? (
            <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                  Tersimpan
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {formatDate(opened.graph.from)} – {formatDate(opened.graph.to - DAY_MS)} ·{" "}
                  {MODE_NAMES[opened.graph.mode]} · {opened.graph.nodeLimit.toLocaleString("id-ID")}{" "}
                  produk teratas
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full"
                onClick={() => setOpened(null)}
              >
                Kembali ke periode ini
              </Button>
            </div>
          ) : null}

          {opened ? (
            <GraphView
              graph={opened.graph}
              stale={false}
              building={build.pending}
              onBuild={() => void buildAgain()}
              metric={metric}
              neighborLimit={neighborLimit}
              selected={selected}
              onSelect={onSelect}
              onControls={() => setControlsOpen(true)}
              onOpenSaved={() => setSavedOpen(true)}
            />
          ) : (
            <pageData.Gate
              keys={["snapshot"]}
              pulse={<GraphLoading />}
              error={(error) => (
                <PhoneErrorState
                  title="Gagal memuat jaringan"
                  description="Data pasangan produk belum bisa dibaca. Coba lagi setelah masalahnya hilang."
                  detail={error.message}
                  onRetry={() => refresh("snapshot")}
                  className="mx-0 my-0"
                />
              )}
            >
              {({ snapshot: data }) => {
                const matchesRequest =
                  data.status.from === from &&
                  data.status.to === to &&
                  data.status.mode === mode &&
                  data.status.nodeLimit === nodeLimit;
                if (!matchesRequest) return <GraphLoading />;
                if (!data.graph) {
                  return (
                    <UnbuiltGraph
                      records={data.status.records}
                      building={build.pending}
                      onBuild={() => void buildAgain()}
                    />
                  );
                }
                return (
                  <GraphView
                    graph={data.graph}
                    stale={data.status.stale}
                    building={build.pending}
                    onBuild={() => void buildAgain()}
                    metric={metric}
                    neighborLimit={neighborLimit}
                    selected={selected}
                    onSelect={onSelect}
                    onControls={() => setControlsOpen(true)}
                    onOpenSaved={() => setSavedOpen(true)}
                  />
                );
              }}
            </pageData.Gate>
          )}
        </>
      )}

      <PhoneSheet
        open={controlsOpen}
        onOpenChange={setControlsOpen}
        title="Kendali jaringan"
        description="Jenis transaksi, ketebalan garis, dan berapa banyak produk yang dibaca."
        footer={
          <Button
            type="button"
            className="min-h-12 w-full"
            onClick={() => void buildAgain()}
            disabled={build.pending}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Buat ulang
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <PhoneSegmented
            label="Jenis transaksi"
            value={mode}
            options={[
              { key: "incoming", label: MODE_NAMES.incoming },
              { key: "outcoming", label: MODE_NAMES.outcoming },
            ]}
            onChange={onMode}
          />
          <PhoneSegmented
            label="Ketebalan garis"
            value={metric}
            options={[
              { key: "count", label: "Jumlah bersama" },
              { key: "lift", label: "Di atas peluang" },
            ]}
            onChange={setMetric}
          />
          <SliderControl
            label="Pasangan per produk"
            value={neighborLimit}
            min={2}
            max={10}
            step={1}
            onChange={setNeighborLimit}
          />
          <SliderControl
            label="Batas produk teratas"
            value={nodeLimit}
            min={MIN_NODE_LIMIT}
            max={MAX_NODE_LIMIT}
            step={50}
            onChange={onNodeLimit}
          />
        </div>
      </PhoneSheet>

      <PhoneSheet
        open={savedOpen}
        onOpenChange={setSavedOpen}
        title="Jaringan tersimpan"
        description="Setiap jaringan yang dibuat disimpan di perangkat ini."
      >
        <PhoneSavedList
          currentBuiltAt={opened?.graph.builtAt ?? snapshot?.graph?.builtAt ?? null}
          onOpen={(saved) => {
            setOpened(saved);
            setSavedOpen(false);
          }}
        />
      </PhoneSheet>
    </div>
  );
}

function GraphView({
  graph,
  stale,
  building,
  onBuild,
  metric,
  neighborLimit,
  selected,
  onSelect,
  onControls,
  onOpenSaved,
}: {
  graph: ProductGraph;
  stale: boolean;
  building: boolean;
  onBuild: () => void;
  metric: ProductGraphMetric;
  neighborLimit: number;
  selected: number | null;
  onSelect: (index: number | null) => void;
  onControls: () => void;
  onOpenSaved: () => void;
}) {
  const edges = graph.directedEdges / 2;
  const selectedNode = selected === null ? null : (graph.nodes[selected] ?? null);
  const partners = useMemo(() => {
    if (selected === null) return [];
    const rows = neighbors(graph, selected);
    rows.sort((a, b) => {
      const diff = metric === "count" ? b.count - a.count : b.lift - a.lift;
      return diff || b.count - a.count || a.other - b.other;
    });
    return rows.slice(0, neighborLimit);
  }, [graph, selected, metric, neighborLimit]);

  const pairs = useMemo(() => {
    const found = new Map<string, { a: number; b: number; count: number; lift: number }>();
    graph.nodes.forEach((_, index) => {
      for (const edge of neighbors(graph, index)) {
        if (edge.other <= index) continue;
        found.set(`${index}:${edge.other}`, {
          a: index,
          b: edge.other,
          count: edge.count,
          lift: edge.lift,
        });
      }
    });
    return [...found.values()]
      .sort((x, y) => {
        const diff = metric === "count" ? y.count - x.count : y.lift - x.lift;
        return diff || y.count - x.count;
      })
      .slice(0, 12);
  }, [graph, metric]);

  const topProducts = useMemo(
    () =>
      graph.nodes
        .map((node, index) => ({ node, index }))
        .sort((a, b) => b.node.revenue - a.node.revenue)
        .slice(0, 10),
    [graph],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          {graph.records.toLocaleString("id-ID")} transaksi · {graph.nodes.length.toLocaleString("id-ID")}{" "}
          produk · {edges.toLocaleString("id-ID")} hubungan{" "}
          <span aria-hidden="true">·</span> Dibuat {formatDate(graph.builtAt)}{" "}
          {formatTime(graph.builtAt)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {stale ? (
            <>
              <p className="text-xs font-medium text-destructive" role="status">
                Ada transaksi baru di periode ini.
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={onBuild}
                disabled={building}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={building ? "size-4 animate-spin" : "size-4"}
                />
                Buat ulang
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onControls}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          Kendali
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onOpenSaved}
        >
          <Layers aria-hidden="true" className="size-4" />
          Tersimpan
        </Button>
      </div>

      {graph.nodes.length === 0 ? (
        <div className="rounded-2xl border bg-card">
          <PhoneEmptyState
            icon={<NetworkIcon aria-hidden="true" className="size-6" />}
            title="Belum ada produk pada periode ini"
            description="Jaringan akan muncul setelah ada transaksi dengan produk yang tercatat."
          />
        </div>
      ) : selectedNode ? (
        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold">{selectedNode.name}</h3>
              <p className="text-xs text-muted-foreground">
                {graph.mode === "incoming" ? "Omzet" : "Pembelian"}{" "}
                Rp{selectedNode.revenue.toLocaleString("id-ID")} ·{" "}
                {selectedNode.baskets.toLocaleString("id-ID")} transaksi · kelompok{" "}
                {selectedNode.community + 1}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 shrink-0"
              onClick={() => onSelect(null)}
            >
              Lepas
            </Button>
          </div>
          <Link
            to={`/products/${selectedNode.id}`}
            behavior="push"
            className="flex min-h-11 items-center text-sm text-primary underline underline-offset-4"
          >
            Buka produk {selectedNode.name}
          </Link>
          <div className="flex flex-col gap-2 border-t pt-3">
            <h4 className="text-sm font-semibold">Pasangan terkuat</h4>
            {partners.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada pasangan yang berulang.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {partners.map((neighbor) => {
                  const node = graph.nodes[neighbor.other];
                  if (!node) return null;
                  return (
                    <li key={node.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(neighbor.other)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left"
                      >
                        <span className="min-w-0 truncate text-sm">{node.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {metric === "count"
                            ? `${neighbor.count.toLocaleString("id-ID")}×`
                            : `${neighbor.lift.toLocaleString("id-ID", { maximumFractionDigits: 2 })}×`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      ) : (
        <>
          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Pasangan terkuat</h3>
              <span className="text-xs text-muted-foreground">{pairs.length} pasangan</span>
            </div>
            {pairs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Belum ada pasangan produk yang berulang pada periode ini.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {pairs.map((pair) => {
                  const a = graph.nodes[pair.a];
                  const b = graph.nodes[pair.b];
                  if (!a || !b) return null;
                  return (
                    <li key={`${pair.a}:${pair.b}`}>
                      <button
                        type="button"
                        onClick={() => onSelect(pair.a)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left"
                      >
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate">{a.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            + {b.name}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                          <span className="block font-medium text-foreground">
                            {pair.count.toLocaleString("id-ID")}×
                          </span>
                          lift {pair.lift.toLocaleString("id-ID", { maximumFractionDigits: 2 })}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Produk teratas</h3>
              <span className="text-xs text-muted-foreground">{graph.nodes.length} produk</span>
            </div>
            <ul className="flex flex-col gap-1">
              {topProducts.map(({ node, index }) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(index)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left"
                  >
                    <span className="min-w-0 truncate text-sm">{node.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {node.baskets.toLocaleString("id-ID")} transaksi
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {graph.nodes.length > topProducts.length ? (
              <p className="text-xs text-muted-foreground">
                Menampilkan {topProducts.length} produk teratas berdasarkan omzet.
              </p>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}

function PhoneSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { key: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            aria-pressed={value === option.key}
            onClick={() => onChange(option.key)}
            className={
              value === option.key
                ? "min-h-11 rounded-lg bg-foreground text-sm font-medium text-background"
                : "min-h-11 rounded-lg text-sm text-muted-foreground"
            }
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex w-full flex-col gap-1">
      <span className="flex justify-between gap-2 text-xs font-medium">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">{value}</span>
      </span>
      <Slider
        className="h-11"
        value={[value]}
        min={min}
        max={max}
        step={step}
        thumbLabels={[label]}
        onValueChange={([next]) => {
          if (next !== undefined) onChange(next);
        }}
      />
    </label>
  );
}

function BuildProgress({ progress }: { progress: ProductGraphProgress }) {
  const captions: Record<ProductGraphProgress["stage"], string> = {
    prepare: "Menyiapkan data",
    aggregate: "Mengumpulkan produk per minggu",
    select: "Memilih produk",
    read: "Menghitung transaksi bersama",
    layout: "Menyusun posisi produk",
    write: "Menyimpan jaringan",
    complete: "Jaringan siap",
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{captions[progress.stage]}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{progress.percent}%</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Kemajuan pembuatan jaringan"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div className="h-full bg-primary transition-[width]" style={{ width: `${progress.percent}%` }} />
      </div>
    </div>
  );
}

function GraphLoading() {
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border bg-card p-3"
      aria-busy="true"
      aria-label="Memuat jaringan"
    >
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-3 w-56" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

function UnbuiltGraph({
  records,
  building,
  onBuild,
}: {
  records: number;
  building: boolean;
  onBuild: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-5 py-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <NetworkIcon aria-hidden="true" className="size-6" />
      </span>
      <h3 className="text-base font-semibold">Jaringan belum dibuat</h3>
      <p className="text-sm text-muted-foreground">
        Buat jaringan untuk melihat produk yang berulang kali muncul dalam transaksi yang sama.
        {records > 0
          ? ` Ada ${records.toLocaleString("id-ID")} transaksi berisi produk pada periode ini.`
          : " Belum ada transaksi berisi produk pada periode ini."}
      </p>
      <Button type="button" className="min-h-11 w-full" onClick={onBuild} disabled={building}>
        <RefreshCw aria-hidden="true" className={building ? "size-4 animate-spin" : "size-4"} />
        Buat jaringan
      </Button>
    </div>
  );
}

function PhoneSavedList({
  currentBuiltAt,
  onOpen,
}: {
  currentBuiltAt: number | null;
  onOpen: (saved: OpenedSnapshot) => void;
}) {
  const [version, setVersion] = useState(0);
  const [armed, setArmed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const res = useQuery(
    () =>
      Stream.fromEffect(
        Effect.tryPromise({
          try: () => listProductGraphs(),
          catch: (cause) => new ProductGraphError(formatError(cause)),
        }),
      ),
    [version],
  );
  const rows = res.type === "success" ? res.data : null;

  const remove = useCallback(
    async (file: string) => {
      setBusy(file);
      setFailure(null);
      try {
        await deleteProductGraph(file);
        setArmed(null);
        setVersion((current) => current + 1);
      } catch (cause) {
        setFailure(formatError(cause));
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const open = useCallback(
    async (file: string) => {
      setBusy(file);
      setFailure(null);
      try {
        const graph = await openProductGraph(file);
        onOpen({ file, graph });
      } catch (cause) {
        setFailure(formatError(cause));
        setBusy(null);
      }
    },
    [onOpen],
  );

  if (res.type === "error") {
    return (
      <PhoneErrorState
        title="Gagal memuat daftar"
        description="Daftar jaringan tersimpan belum bisa dibaca."
        detail={res.error.message}
        className="mx-0 my-0"
      />
    );
  }

  if (rows === null) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <PhoneEmptyState
        icon={<Layers aria-hidden="true" className="size-6" />}
        title="Belum ada jaringan tersimpan"
        description="Buat jaringan dari tombol Kendali; berkasnya akan muncul di sini."
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {failure ? (
        <p className="text-sm text-destructive" role="alert">
          {failure}
        </p>
      ) : null}
      {rows.map((row) => (
        <SavedCard
          key={row.file}
          row={row}
          current={currentBuiltAt !== null && row.builtAt === currentBuiltAt}
          armed={armed === row.file}
          busy={busy === row.file}
          onOpen={() => void open(row.file)}
          onArm={() => setArmed(row.file)}
          onCancel={() => setArmed(null)}
          onDelete={() => void remove(row.file)}
        />
      ))}
    </div>
  );
}

function SavedCard({
  row,
  current,
  armed,
  busy,
  onOpen,
  onArm,
  onCancel,
  onDelete,
}: {
  row: ProductGraphSaved;
  current: boolean;
  armed: boolean;
  busy: boolean;
  onOpen: () => void;
  onArm: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const range = `${formatDate(row.from)} – ${formatDate(row.to - DAY_MS)}`;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onOpen}
          disabled={busy}
          className="min-h-11 min-w-0 flex-1 text-left disabled:opacity-60"
        >
          <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
            <span className="tabular-nums">{range}</span>
            <span>{MODE_NAMES[row.mode]}</span>
            {current ? (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                Di layar
              </span>
            ) : null}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
            {row.nodeLimit.toLocaleString("id-ID")} produk · {row.nodes.toLocaleString("id-ID")} titik ·{" "}
            {row.edges.toLocaleString("id-ID")} hubungan
          </span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            Dibuat {formatDate(row.builtAt)} {formatTime(row.builtAt)} · {formatBytes(row.bytes)}
          </span>
        </button>
        {armed ? null : (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Hapus jaringan ${range}`}
            className="size-11 shrink-0"
            disabled={busy}
            onClick={onArm}
          >
            <Trash2 aria-hidden="true" className="size-5" />
          </Button>
        )}
      </div>
      {armed ? (
        <div className="flex flex-col gap-2 border-t pt-2">
          <p className="text-sm text-destructive">Hapus permanen?</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={onCancel}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={busy}
              onClick={onDelete}
            >
              Hapus
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024).toLocaleString("id-ID")} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
}
