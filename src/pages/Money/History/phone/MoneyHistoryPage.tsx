import { useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  SlidersHorizontal,
  Trash2,
  Upload as UploadIcon,
  Wallet,
} from "lucide-react";
import { NumberField } from "~/components/NumberField";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Textarea } from "~/components/ui/textarea";
import { useCan } from "~/hooks/use-user";
import { formatDate, formatTime, getDayName } from "~/lib/date";
import { cn } from "~/lib/utils";
import { PhoneDateRange } from "~/phone/ui/PhoneDateRange";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneFabButton } from "~/phone/ui/PhoneFab";
import { PhoneScrollBox } from "~/phone/ui/PhoneScrollBox";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { useSetPhoneTitle } from "~/phone/ui/PhoneTitle";
import { service } from "~/services";
import type { Pocket } from "~/services/money";
import { entriesSource, pageData } from "../data";
import { useDeletePocket } from "../use-delete-pocket";
import { useDeleteRecord } from "../use-delete-record";
import { useNew } from "../use-new";
import { useUpdateName } from "../use-update-name";
import type { MoneyRow } from "../with-diff";
import { Download } from "../z-Download";
import { Content as UploadContent } from "../z-UploadDialog/z-Content";
import { useRange } from "../../use-range";

function formatSigned(value: number, plus = false): string {
  const amount = Math.abs(value).toLocaleString("id-ID");
  if (value < 0) return `-Rp${amount}`;
  return `${plus && value > 0 ? "+" : ""}Rp${amount}`;
}

type SortKey = "newest" | "oldest" | "highest" | "lowest";

const SORT_LABEL: Record<SortKey, string> = {
  newest: "Terbaru",
  oldest: "Terlama",
  highest: "Nilai terbesar",
  lowest: "Nilai terkecil",
};

export function PhoneMoneyHistoryPage({ pocketId }: { pocketId: string }) {
  const { start, endExclusive, range, setRange } = useRange();

  const sources = useMemo(
    () => ({
      pockets: service.money.pockets.get.changes,
      entries: entriesSource(pocketId, start, endExclusive),
    }),
    [pocketId, start, endExclusive],
  );

  return (
    <pageData.Provider sources={sources} deps={[pocketId, start, endExclusive]}>
      <Screen pocketId={pocketId} range={range} setRange={setRange} />
    </pageData.Provider>
  );
}

function Screen({
  pocketId,
  range,
  setRange,
}: {
  pocketId: string;
  range: [number, number];
  setRange: (start: number, end: number) => void;
}) {
  const refresh = pageData.useRefresh();

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <pageData.Gate
        keys={["pockets"]}
        pulse={<HistoryHeaderLoading />}
        error={(error) => (
          <PhoneErrorState
            title="Kantong bermasalah"
            description="Data kantong gagal dimuat."
            detail={error.message}
            onRetry={() => refresh("pockets")}
          />
        )}
      >
        {({ pockets }) => {
          const pocket = pockets.find((summary) => summary.pocket.id === pocketId)?.pocket;
          if (pocket === undefined) {
            return (
              <PhoneEmptyState
                icon={<Wallet className="size-6" />}
                title="Kantong tidak ditemukan"
                description="Kantong ini mungkin sudah dihapus atau tautannya tidak lagi berlaku."
              />
            );
          }
          return <PocketHistory pocket={pocket} range={range} setRange={setRange} />;
        }}
      </pageData.Gate>
    </main>
  );
}

function PocketHistory({
  pocket,
  range,
  setRange,
}: {
  pocket: Pocket;
  range: [number, number];
  setRange: (start: number, end: number) => void;
}) {
  const refresh = pageData.useRefresh();
  const can = useCan();
  const canManage = can("money.manage");
  const [sort, setSort] = useState<SortKey>("newest");
  const [sortOpen, setSortOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteRow, setDeleteRow] = useState<MoneyRow | null>(null);
  useSetPhoneTitle(pocket.name);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhoneScrollBox suffix="money-history" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pt-3 pb-20">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {pocket.type === "change" ? "Kantong berjalan" : "Kantong mutlak"}
          </span>
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Pengaturan kantong"
              title="Pengaturan kantong"
              className="size-11 shrink-0"
              onClick={() => setSettingsOpen(true)}
            >
              <SlidersHorizontal className="size-5" />
            </Button>
          ) : null}
        </div>

        <PhoneDateRange range={range} setRange={setRange} />

        <div className="flex items-center justify-end">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-2 rounded-xl"
            onClick={() => setSortOpen(true)}
          >
            <ArrowDownWideNarrow className="size-4" />
            Urutkan: {SORT_LABEL[sort]}
            <ChevronDown className="size-4" />
          </Button>
        </div>

        <pageData.Gate
          keys={["entries"]}
          delay={0}
          pulse={<EntriesLoading />}
          error={(error) => (
            <PhoneErrorState
              title="Catatan bermasalah"
              description="Riwayat catatan kantong gagal dimuat."
              detail={error.message}
              onRetry={() => refresh("entries")}
            />
          )}
        >
          {({ entries }) => (
            <PocketEntries
              entries={entries}
              type={pocket.type}
              sort={sort}
              onDelete={canManage ? setDeleteRow : undefined}
            />
          )}
        </pageData.Gate>
      </PhoneScrollBox>

      {canManage ? (
        <PhoneFabButton label="Tambah catatan" onClick={() => setAddOpen(true)} />
      ) : null}

      <PhoneSheet
        open={sortOpen}
        onOpenChange={setSortOpen}
        title="Urutkan catatan"
        description="Pilih urutan daftar catatan pada rentang tanggal ini."
      >
        <div className="flex flex-col gap-1">
          {(Object.keys(SORT_LABEL) as SortKey[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={sort === key}
              onClick={() => {
                setSort(key);
                setSortOpen(false);
              }}
              className={cn(
                "flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm",
                sort === key
                  ? "border-primary/40 bg-primary/5 font-medium text-primary"
                  : "border-transparent hover:bg-muted/40",
              )}
            >
              {SORT_LABEL[key]}
              {sort === key ? <Check aria-hidden="true" className="size-4" /> : null}
            </button>
          ))}
        </div>
      </PhoneSheet>

      {canManage && settingsOpen ? (
        <PocketSettingsSheet
          pocket={pocket}
          onClose={() => setSettingsOpen(false)}
          onUpload={() => {
            setSettingsOpen(false);
            setUploadOpen(true);
          }}
        />
      ) : null}

      {canManage && uploadOpen ? (
        <PhoneSheet
          open
          onOpenChange={(open) => {
            if (!open) setUploadOpen(false);
          }}
          title="Unggah data keuangan"
          description={`Impor catatan dari file JSON ke kantong “${pocket.name}”.`}
          footer={
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              onClick={() => setUploadOpen(false)}
            >
              Tutup
            </Button>
          }
        >
          <div className="flex flex-col gap-4">
            <details className="rounded-xl border bg-muted/20 px-3 py-1 text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">
                Format file JSON
              </summary>
              <pre className="mb-2 overflow-x-auto rounded-md border bg-background p-2 text-xs">
{`[
  { "value": number, "note": string, "timestamp": number }
]`}
              </pre>
            </details>
            <UploadContent pocketId={pocket.id} />
          </div>
        </PhoneSheet>
      ) : null}

      {canManage && addOpen ? (
        <AddEntrySheet pocket={pocket} onClose={() => setAddOpen(false)} />
      ) : null}

      {canManage && deleteRow !== null ? (
        <DeleteEntrySheet row={deleteRow} onClose={() => setDeleteRow(null)} />
      ) : null}
    </div>
  );
}

function PocketEntries({
  entries,
  type,
  sort,
  onDelete,
}: {
  entries: MoneyRow[];
  type: Pocket["type"];
  sort: SortKey;
  onDelete?: (row: MoneyRow) => void;
}) {
  const sorted = useMemo(() => {
    const list = [...entries];
    switch (sort) {
      case "newest":
        return list.sort((a, b) => b.timestamp - a.timestamp);
      case "oldest":
        return list.sort((a, b) => a.timestamp - b.timestamp);
      case "highest":
        return list.sort((a, b) => b.value - a.value);
      case "lowest":
        return list.sort((a, b) => a.value - b.value);
    }
  }, [entries, sort]);

  const totals = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const row of entries) {
      if (row.diff > 0) masuk += row.diff;
      else keluar += Math.abs(row.diff);
    }
    return {
      saldo: entries[0]?.value ?? 0,
      masuk,
      keluar,
    };
  }, [entries]);

  const newestId = entries[0]?.id;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        <MiniStat label="Saldo" value={formatSigned(totals.saldo)} />
        <MiniStat label="Masuk" value={formatSigned(totals.masuk, true)} tone="up" />
        <MiniStat label="Keluar" value={formatSigned(-totals.keluar)} tone="down" />
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span role="status">{sorted.length} catatan</span>
        <span>{SORT_LABEL[sort]}</span>
      </div>

      {sorted.length === 0 ? (
        <PhoneEmptyState
          icon={<Wallet className="size-6" />}
          title="Belum ada catatan"
          description="Tidak ada catatan keuangan pada rentang tanggal ini."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {sorted.map((row) => {
            const note = row.note.trim();
            return (
              <li
                key={row.id}
                className="flex min-w-0 flex-col gap-2 rounded-2xl border bg-card p-3 shadow-sm"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p className="min-w-0 break-words font-medium">
                      {note === "" ? (
                        <span className="font-normal text-muted-foreground">Tanpa catatan</span>
                      ) : (
                        note
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {getDayName(row.timestamp).slice(0, 3)},{" "}
                      {formatDate(row.timestamp, "long")} · {formatTime(row.timestamp, "short")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span
                      className={cn(
                        "text-right font-semibold tabular-nums",
                        row.value < 0 && "text-destructive",
                      )}
                    >
                      {formatSigned(row.value)}
                    </span>
                    {type === "change" ? (
                      <span
                        className={cn(
                          "text-xs tabular-nums",
                          row.diff > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : row.diff < 0
                              ? "text-destructive"
                              : "text-muted-foreground",
                        )}
                      >
                        Selisih {formatSigned(row.diff, true)}
                      </span>
                    ) : null}
                  </div>
                </div>
                {row.id === newestId && onDelete !== undefined ? (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 border-destructive/40 text-destructive"
                      onClick={() => onDelete(row)}
                    >
                      <Trash2 className="size-4" />
                      Hapus
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl border bg-card p-2.5 shadow-sm">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "truncate text-sm font-semibold tabular-nums",
          tone === "up" && "text-emerald-600 dark:text-emerald-400",
          tone === "down" && "text-destructive",
        )}
      >
        {value}
      </span>
    </div>
  );
}

function PocketSettingsSheet({
  pocket,
  onClose,
  onUpload,
}: {
  pocket: Pocket;
  onClose: () => void;
  onUpload: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameForm = useUpdateName(pocket.id, pocket.name);
  const { loading: deleting, error: deleteError, handleDelete } = useDeletePocket(
    pocket.id,
    onClose,
  );

  return (
    <PhoneSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={confirmDelete ? "Hapus kantong?" : "Pengaturan kantong"}
      description={
        confirmDelete
          ? `Semua catatan keuangan pada kantong “${pocket.name}” akan terhapus selamanya.`
          : `Unggah, unduh, atau hapus kantong “${pocket.name}”.`
      }
      footer={
        confirmDelete ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              disabled={deleting}
              onClick={() => setConfirmDelete(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              Hapus <Spinner when={deleting} />
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            onClick={onClose}
          >
            Tutup
          </Button>
        )
      }
    >
      {confirmDelete ? (
        <div className="flex flex-col gap-2">
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            Kantong dan seluruh catatan di dalamnya akan dihapus. Tindakan ini tidak bisa
            dibatalkan.
          </div>
          <TextError>{deleteError}</TextError>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <form onSubmit={nameForm.handleSubmit} className="flex flex-col gap-2">
            <label
              htmlFor="phone-pocket-edit-name"
              className="flex min-w-0 flex-col gap-1.5 text-sm font-medium"
            >
              <span>Nama kantong</span>
              <Input
                id="phone-pocket-edit-name"
                value={nameForm.name}
                onChange={(event) => nameForm.setName(event.currentTarget.value)}
                className="min-h-11 w-full rounded-xl"
              />
            </label>
            <Button
              type="submit"
              variant="outline"
              className="min-h-11 w-full"
              disabled={nameForm.loading}
            >
              Simpan nama <Spinner when={nameForm.loading} />
            </Button>
          </form>

          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full justify-center"
              onClick={onUpload}
            >
              <UploadIcon className="size-5" />
              Unggah
            </Button>
            <div className="[&_button]:min-h-11 [&_button]:w-full [&_button]:justify-center">
              <Download pocket={pocket} />
            </div>
            <div className="my-1 border-t" />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full border-destructive/50 text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="size-5" />
              Hapus kantong
            </Button>
            <p className="text-xs text-destructive">
              Menghapus kantong juga menghapus seluruh catatan di dalamnya. Tindakan ini tidak
              bisa dibatalkan.
            </p>
          </div>
        </div>
      )}
    </PhoneSheet>
  );
}

function AddEntrySheet({ pocket, onClose }: { pocket: Pocket; onClose: () => void }) {
  const { form, error } = useNew(pocket, onClose);

  return (
    <PhoneSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Tambah catatan"
      description={`Catatan pemasukan atau pengeluaran pada kantong “${pocket.name}”.`}
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            onClick={onClose}
          >
            Batal
          </Button>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                form="phone-add-entry-form"
                className="min-h-11 flex-1"
                disabled={isSubmitting}
              >
                Tambah <Spinner when={isSubmitting} />
              </Button>
            )}
          </form.Subscribe>
        </div>
      }
    >
      <form
        id="phone-add-entry-form"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <form.Field name="value">
          {(field) => (
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              <span>Nilai</span>
              <NumberField
                value={field.state.value}
                onValueChange={field.handleChange}
                name="value"
                placeholder="0"
                aria-autocomplete="list"
                className="min-h-11 w-full rounded-xl"
              />
              <span className="text-xs font-normal text-muted-foreground">
                Tanda - untuk pengeluaran, mis. -50000
              </span>
            </label>
          )}
        </form.Field>

        <form.Field name="type">
          {(field) => (
            <div className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              <span>Jenis catatan</span>
              <div className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/40 p-1">
                {(
                  [
                    { value: "absolute", label: "Mutlak" },
                    { value: "change", label: "Perubahan" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={field.state.value === item.value}
                    onClick={() => field.handleChange(item.value)}
                    className={cn(
                      "min-h-11 rounded-lg text-sm font-semibold transition-colors",
                      field.state.value === item.value
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-background",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form.Field>

        <form.Field name="note">
          {(field) => (
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              <span>Catatan</span>
              <Textarea
                rows={3}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                name="note"
                placeholder="Misal: penjualan tunai"
                className="rounded-xl"
              />
            </label>
          )}
        </form.Field>

        <TextError>{error}</TextError>
      </form>
    </PhoneSheet>
  );
}

function DeleteEntrySheet({ row, onClose }: { row: MoneyRow; onClose: () => void }) {
  const { loading, error, handleDelete } = useDeleteRecord(row.id, onClose);

  return (
    <PhoneSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Hapus Catatan"
      description="Catatan ini dihapus dan saldo kantong dihitung ulang."
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={loading}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 flex-1"
            disabled={loading}
            onClick={() => void handleDelete()}
          >
            Hapus <Spinner when={loading} />
          </Button>
        </div>
      }
    >
      <dl className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Tanggal</dt>
          <dd className="text-right">
            {getDayName(row.timestamp)}, {formatDate(row.timestamp, "long")}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Waktu</dt>
          <dd className="tabular-nums">{formatTime(row.timestamp, "long")}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Nilai</dt>
          <dd className="font-semibold tabular-nums">{formatSigned(row.value)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">Catatan</dt>
          <dd className="min-w-0 break-words text-right">
            {row.note.trim() === "" ? "—" : row.note}
          </dd>
        </div>
      </dl>
      <TextError className="mt-2">{error}</TextError>
    </PhoneSheet>
  );
}

function HistoryHeaderLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat kantong" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 px-4 py-3">
        <div className="flex justify-between">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="size-11 rounded-full" />
        </div>
        <Skeleton className="h-11 w-full rounded-xl" />
        <div className="flex justify-end">
          <Skeleton className="h-11 w-40 rounded-xl" />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
        <EntriesLoading />
      </div>
      <div className="shrink-0 border-t px-4 py-3">
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
    </div>
  );
}

function EntriesLoading() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat catatan">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="rounded-2xl border bg-card p-3 shadow-sm">
          <div className="flex justify-between gap-3">
            <div className="flex flex-1 flex-col gap-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
