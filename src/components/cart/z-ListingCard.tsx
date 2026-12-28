import { memo, useRef } from "react";
import { motion } from "motion/react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  MoveVertical,
  Package,
  Plus,
  X,
  ZoomIn,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useImageUrl } from "~/hooks/use-image";
import type { Mime } from "~/services/listing";
import { cn } from "~/lib/utils";
import { lineDiscountTotal, lineGrandTotal } from "~/lib/purchase";
import { rupiah } from "~/components/cart/util-rupiah";
import { listingInitials } from "~/components/cart/listing-initials";
import type { Line } from "~/components/cart/types";
import {
  Cell,
  EDITING_RING,
  SELECTED_RING,
  useCommitSeedOnEdit,
  useEditorDraft,
  useSelectAllOnEdit,
} from "~/components/cart/z-Cell";
import type { Field } from "~/components/cart/listing-grid";
import type { LineIssue } from "~/components/cart/code-issues";
import { CodeIssueView, FieldIssue } from "~/components/cart/z-Issue";

/**
 * One line of a cart, shared by the sale (Pos) and the purchase (Restock)
 * screens, laid out as a twelve-column block: who and how much on top, where
 * and what it costs underneath. Each cell stacks a small label over its value;
 * the grid supplies the lines, so the value itself is borderless and only
 * becomes a field when the cell is put into edit mode.
 *
 * The parent owns selection and editing, so the whole grid can be driven by the
 * arrow keys; a cell only renders what it is told.
 *
 * The two screens differ only in wording — a purchase reads the line's cost as
 * `Harga Beli` — so the label is a prop rather than a second copy of the file.
 *
 * `Field` is the grid's own list of cells, imported rather than copied: the two
 * cannot drift. The first column is a cell too — `no` opens the product's sheet,
 * `grip` locks the card for keyboard reordering — and neither is editable.
 */

/** The three sub-cells inside `Kuantitas`: `-`, the value, `+`. */
type QtySub = "left" | "value" | "right";
export const ListingCard = memo(function ListingCard({
  line,
  cover,
  number,
  issue,
  selected,
  editing,
  priceLabel,
  onChange,
  onRemove,
  onDiscount,
  onSelect,
  onStartEdit,
  onEditingDone,
  onDetail,
  onViewImages,
  onLock,
  locked = false,
  moving = false,
  selectedSub,
  bumped = false,
  seed,
  fix = 0,
}: {
  line: Line;
  /**
   * The catalog photo of the listing this line came from, when it has one. A
   * hand-typed line and a photo-less listing pass `null`, and the card then
   * spends the width on the cells instead of leaving an empty frame.
   */
  cover?: { name: string; mime: Mime } | null;
  number: number;
  issue?: LineIssue;
  selected: Field | null;
  selectedSub?: QtySub;
  editing: boolean;
  /**
   * The line was just taken again from the search and moved to the top of the
   * list: it slides into place, so the eye finds it rather than having to trust
   * that the qty went up somewhere down there.
   */
  bumped?: boolean;
  /** A digit or character typed while a cell was selected: that cell's editor opens with it. */
  seed?: string | null;
  /** The record's decimal places, so a decimal price is not rounded on screen. */
  fix?: number;
  /** `Harga Jual` on the sale screen, `Harga Beli` on the purchase screen. */
  priceLabel: string;
  onChange: (patch: Partial<Line>) => void;
  onRemove: () => void;
  onDiscount: () => void;
  onSelect: (field: Field, sub?: QtySub) => void;
  onStartEdit: (field: Field) => void;
  onEditingDone: () => void;
  /** The number cell's click: the product's detail sheet, when there is one. */
  onDetail: () => void;
  /** The photo's click: the product's gallery, opened on the photo the card shows. */
  onViewImages: () => void;
  /** The handle's double click: lock this card for keyboard reordering. */
  onLock: () => void;
  /** This card is locked: the arrows move it, Esc or a click lets it go. */
  locked?: boolean;
  /**
   * Some card in the list is locked. The list turns its layout animation on
   * while that is true — a move has to be seen, and the other cards have to
   * slide out of the way rather than teleport.
   */
  moving?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: line.id,
  });
  const grandTotal = lineGrandTotal(line);
  const discountTotal = lineDiscountTotal(line);
  // A line has a sheet when the catalogue still knows it — by the product it was
  // taken from, or, on a cart copied out of a saved record, by its listing alone.
  // Only `+manual` has neither, and that is the one case with nothing to show.
  const hasDetail = line.productId != null || line.listingId != null;

  return (
    <motion.div
      ref={setNodeRef}
      data-testid="cart-line"
      // One line is a row group: its cells are the two grid rows of the block below
      // (goods on top, cost below), so the active descendant points at a real
      // gridcell of the grid.
      role="rowgroup"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      // Position only: the card's own height is owned by the enter/exit
      // animation, and a reorder must not fight it.
      layout={moving ? "position" : false}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.15, ease: "easeOut" }}
      className={cn(
        "overflow-hidden bg-card text-card-foreground ",
        isDragging && "relative z-10 shadow-lg",
        // Locked for reordering: the card the arrows are about to move says so.
        locked && "relative z-10 ring-2 ring-primary ring-inset",
        // A redraw of this card with the flag means "this is the one you scanned"
        // — a translate, not a fade: `animate-in` also animates opacity, and the
        // card's own opacity is owned by motion.
        bumped && "animate-in slide-in-from-top-4 duration-300 ease-out",
      )}
    >
      {/* One grid of thirteen tracks: the photo's column, then the twelve the two
          rows share. The photo is a cell of this grid, `row-span-2` — a box beside
          both rows still, but now one the layout knows about, which is what lets the
          header's first track be the same width as it. */}
      <div className="grid grid-cols-[4rem_repeat(12,minmax(0,1fr))] items-stretch">
        {cover != null ? (
          <LineThumb
            id={`cell-${line.id}-image`}
            selected={selected === "image"}
            cover={cover}
            onView={onViewImages}
          />
        ) : (
          // No photo: the box is still drawn, with the goods' own initial in it,
          // so every line's number column starts at the same place whether the
          // catalogue had a picture or not.
          <LineThumbEmpty
            id={`cell-${line.id}-image`}
            name={line.name}
            selected={selected === "image"}
            onSelect={() => onSelect("image")}
          />
        )}
        <div
          id={`cell-${line.id}-no`}
          role="gridcell"
          aria-selected={selected === "no"}
          onClick={() => {
            onSelect("no");
            // A hand-typed line has no catalogue row to open.
            if (hasDetail) onDetail();
          }}
          title={
            hasDetail ? "Klik untuk melihat detail produk" : "Baris manual: tidak ada detail produk"
          }
          className={cn(
            "col-span-1 flex items-center justify-center border-r text-base text-muted-foreground tabular-nums select-none",
            hasDetail && "cursor-pointer hover:bg-accent",
            selected === "no" && SELECTED_RING,
          )}
        >
          {number}
        </div>
        <Cell
          id={`cell-${line.id}-name`}
          className="col-span-8 border-r"
          label="Nama"
          selected={selected === "name"}
          editing={editing && selected === "name"}
          value={line.name}
          display={line.name}
          empty={line.name === ""}
          placeholder="Nama barang"
          base={line.base?.name}
          footer={
            issue?.name === true ? <FieldIssue>Nama barang harus diisi</FieldIssue> : undefined
          }
          onSelect={() => onSelect("name")}
          onStartEdit={() => onStartEdit("name")}
          onEditingDone={onEditingDone}
          seed={seed}
          onCommit={(raw) => onChange({ name: raw })}
        />
        <div
          id={`cell-${line.id}-grandTotal`}
          role="gridcell"
          aria-selected={selected === "grandTotal"}
          onClick={() => onSelect("grandTotal")}
          className={cn(
            "col-span-2 flex items-center justify-end border-r px-2 text-2xl font-bold tabular-nums select-none",
            selected === "grandTotal" && SELECTED_RING,
          )}
        >
          {rupiah(grandTotal, fix)}
        </div>
        <Button
          id={`cell-${line.id}-x`}

          variant="ghost"
          role="gridcell"
          aria-selected={selected === "x"}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className={cn(
            "col-span-1 flex items-center justify-center rounded-none hover:bg-destructive group h-full",
            selected === "x" && SELECTED_RING + " bg-destructive",
          )}
        >
          <X className={cn("size-5 group-hover:text-white", selected === "x" && "text-white")} />
        </Button>

        {/* Row two. `row-start-2` is explicit because the photo above spans
                both rows: left to the auto-placement cursor, the first bottom cell
                would step past the photo and land on a third row. The divider that
                used to be the row's `border-t` is on each cell now — there is no
                row element to carry it. */}
        <div
          {...listeners}
          {...attributes}
          id={`cell-${line.id}-grip`}
          // After the spread: `useSortable` names this node a button, and the
          // grid's active descendant has to be a cell of the grid.
          role="gridcell"
          aria-selected={selected === "grip"}
          onClick={() => onSelect("grip")}
          onDoubleClick={() => {
            onSelect("grip");
            onLock();
          }}
          className={cn(
            "col-span-1 row-start-2 flex touch-none cursor-grab items-center justify-center border-r border-t text-muted-foreground select-none active:cursor-grabbing",
            selected === "grip" && SELECTED_RING,
            locked && "cursor-grabbing text-primary",
          )}
          title={
            locked
              ? "↑ ↓ memindahkan, Esc atau klik untuk selesai"
              : "Klik dua kali untuk mengunci, lalu ↑ ↓ memindahkan"
          }
        >
          {locked ? <MoveVertical className="size-5" /> : <GripVertical className="size-5" />}
        </div>
        <Cell
          id={`cell-${line.id}-code`}
          className="col-span-4 row-start-2 border-r border-t"
          label="Kode"
          selected={selected === "code"}
          editing={editing && selected === "code"}
          value={line.code}
          display={line.code}
          empty={line.code === ""}
          placeholder="Kode barang"
          base={line.base?.code}
          footer={issue?.code === undefined ? undefined : <CodeIssueView issue={issue.code} />}
          onSelect={() => onSelect("code")}
          onStartEdit={() => onStartEdit("code")}
          onEditingDone={onEditingDone}
          seed={seed}
          onCommit={(raw) => onChange({ code: raw })}
        />
        <QtyCell
          line={line}
          seed={seed}
          selected={selected === "qty"}
          selectedSub={selectedSub ?? "value"}
          editing={editing && selected === "qty"}
          onChange={onChange}
          onSelect={(sub) => onSelect("qty", sub)}
          onStartEdit={() => onStartEdit("qty")}
          onEditingDone={onEditingDone}
        />
        <Cell
          id={`cell-${line.id}-unit`}
          className="col-span-1 row-start-2 border-r border-t"
          label="Satuan"
          align="center"
          numeric="integer"
          selected={selected === "unit"}
          editing={editing && selected === "unit"}
          value={line.unit}
          display={`×${line.unit}`}
          empty={line.unit === 0}
          placeholder="0"
          base={line.base?.unit}
          footer={issue?.unit === true ? <FieldIssue>Satuan minimal 1</FieldIssue> : undefined}
          onSelect={() => onSelect("unit")}
          onStartEdit={() => onStartEdit("unit")}
          onEditingDone={onEditingDone}
          seed={seed}
          onCommit={(raw) => onChange({ unit: Number(raw) || 0 })}
        />
        <Cell
          id={`cell-${line.id}-price`}
          className="col-span-2 row-start-2 border-r border-t"
          label={priceLabel}
          align="right"
          currency
          selected={selected === "price"}
          editing={editing && selected === "price"}
          value={line.price}
          display={rupiah(line.price, fix)}
          empty={line.price === 0}
          placeholder="0"
          base={line.base?.price}
          onSelect={() => onSelect("price")}
          onStartEdit={() => onStartEdit("price")}
          onEditingDone={onEditingDone}
          seed={seed}
          onCommit={(raw) => onChange({ price: Number(raw) || 0 })}
        />
        <Button
          variant="ghost"
          id={`cell-${line.id}-diskon`}
          onClick={() => onSelect("diskon")}
          className={cn(
            "col-span-3 row-start-2 flex flex-col items-start justify-center gap-0.5 rounded-none border-t px-2 py-1 h-fit",
            selected === "diskon" && SELECTED_RING,
          )}
        >
          <span className="text-sm leading-none text-muted-foreground select-none">Diskon</span>
          <div
            className="h-auto flex w-full items-center justify-start p-0 text-base"
            onClick={(event) => {
              event.stopPropagation();
              onSelect("diskon");
              onDiscount();
            }}
          >
            {discountTotal.gt(0) ? (
              `-${rupiah(discountTotal, fix)}`
            ) : (
              <>
                <Plus className="size-5" />
                Tambah
              </>
            )}
          </div>
          {issue?.discount === true ? (
            <FieldIssue>Diskon melebihi harga barang</FieldIssue>
          ) : undefined}
        </Button>
      </div>
    </motion.div>
  );
});

/**
 * The listing's photo, one column wide and as tall as the card: the card's height
 * is set by two rows of cells, so a square thumbnail would size itself off that
 * height and grow to fill the row. `object-cover` crops instead of stretching, and
 * the fixed first track of the card's grid keeps it a thumbnail. The bytes live on
 * disk, not in the row, so the URL is resolved per card — and only for the cards
 * that have a photo.
 *
 * Its click opens the product's gallery. It is a clickable frame rather than a
 * `<button>` on purpose: the grid's keyboard model is one focus target (the grid
 * itself) with the cursor moved through cells, and a second Tab stop in the mid-
 * dle of it would be a hole in that model — the keyboard's way to a product is
 * the number cell, which opens the sheet. `cursor-zoom-in`, the title and the
 * icon on hover are what tell a mouse that this photo is one you can open.
 *
 * The cursor can reach it too (`image`, the card's first column): the photo is a
 * real cell — of both rows, so `down` on it stays on it and `right` leaves into
 * the half the cursor is standing in — and Enter on it opens the same gallery. The
 * ring is drawn on the frame itself, which is the whole of that cell.
 */
function LineThumb({
  id,
  cover,
  selected,
  onView,
}: {
  id: string;
  cover: { name: string; mime: Mime };
  selected: boolean;
  onView: () => void;
}) {
  const url = useImageUrl(cover.name, cover.mime);

  return (
    <div
      id={id}
      role="gridcell"
      aria-selected={selected}
      onClick={onView}
      title="Lihat gambar produk (Enter)"
      className={cn(
        "group relative col-start-1 row-span-2 row-start-1 flex cursor-zoom-in items-center justify-center overflow-hidden border-r bg-muted/40",
        selected && SELECTED_RING,
      )}
    >
      {url !== null ? (
        // Positioned, so a tall packshot cannot contribute its intrinsic height
        // to the two row tracks: the frame fills the card's rows and crops.
        <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <Package className="size-5 text-muted-foreground/40" />
      )}
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center bg-foreground/40 opacity-0 transition-opacity group-hover:opacity-100"
      >
        <ZoomIn className="size-5 text-background" />
      </span>
    </div>
  );
}

/**
 * The same box as `LineThumb`, for a line whose product has no photo: a letter
 * or two from the goods' name where the picture would be (`listingInitials`).
 *
 * It is a cell all the same — the same column, the same id, the same place in the
 * arrows' walk, and a click puts the cursor on it. Skating over it would make the
 * photo a cell only some cards have, and every step out of `no#` or the handle
 * would have to ask which kind of card it was in. What it does not have is anything
 * behind it: no gallery, so no `Enter`, and no zoom cursor, title or hover icon to
 * promise one.
 */
function LineThumbEmpty({
  id,
  name,
  selected,
  onSelect,
}: {
  id: string;
  name: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      id={id}
      role="gridcell"
      aria-selected={selected}
      data-testid="cart-line-thumb-empty"
      onClick={onSelect}
      className={cn(
        "col-start-1 row-span-2 row-start-1 flex items-center justify-center overflow-hidden border-r bg-muted/40",
        selected && SELECTED_RING,
      )}
    >
      <span className="text-base font-semibold tracking-wide text-muted-foreground select-none">
        {listingInitials(name)}
      </span>
    </div>
  );
}

/**
 * The quantity cell, laid out as its own little sub-grid: `‹`, the value, `›`.
 * The empty arrows bump the line by one and never enter edit mode; the value
 * (or its label) is what opens the editor, on a double click.
 */
function QtyCell({
  line,
  seed,
  selected,
  selectedSub,
  editing,
  onChange,
  onSelect,
  onStartEdit,
  onEditingDone,
}: {
  line: Line;
  seed?: string | null;
  selected: boolean;
  selectedSub: QtySub;
  editing: boolean;
  onChange: (patch: Partial<Line>) => void;
  onSelect: (sub: QtySub) => void;
  onStartEdit: () => void;
  onEditingDone: () => void;
}) {
  const [draft, setDraft] = useEditorDraft(editing, String(line.qty), seed);
  const cellRef = useRef<HTMLDivElement>(null);
  useSelectAllOnEdit(editing, cellRef, seed);
  useCommitSeedOnEdit(editing, seed, (raw) => setQty(Number(raw) || 0));

  function setQty(qty: number) {
    // The grid re-derives the line's discount stack from the new qty (see
    // `patchLine` in z-Listing), so a quantity edit cannot leave a `pcs`
    // discount at the old count.
    onChange({ qty: Math.max(0, qty) });
  }

  function commit() {
    setQty(Number(draft) || 0);
    onEditingDone();
  }

  return (
    <div
      ref={cellRef}
      id={`cell-${line.id}-qty`}
      role="gridcell"
      aria-selected={selected}
      className={cn(
        "relative row-start-2 flex flex-col justify-between gap-0.5 border-r border-t pt-1 ",
        editing && EDITING_RING,
      )}
    >
      <span
        onClick={() => onSelect("value")}
        onDoubleClick={onStartEdit}
        className="text-sm leading-none text-muted-foreground select-none text-center"
      >
        Kuantitas
      </span>
      {editing ? (
        <Input
          autoFocus
          value={draft}
          inputMode="numeric"
          onChange={(event) => setDraft(event.currentTarget.value.replace(/\D/g, ""))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              onEditingDone();
            }
          }}
          className="h-6 rounded-none border-0 bg-transparent p-0 text-center text-base shadow-none focus-visible:ring-0"
        />
      ) : (
        <div className="flex items-center justify-between gap-0.5">
          <button
            type="button"
            tabIndex={-1}
            title="Kurangi"
            onClick={(event) => {
              event.stopPropagation();
              onSelect("left");
              setQty(line.qty - 1);
            }}
            className={cn(
              "flex h-7 w-5 rounded-none shrink-0 items-center justify-center text-muted-foreground hover:bg-accent",
              selected && selectedSub === "left" && SELECTED_RING,
            )}
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onSelect("value")}
            onDoubleClick={onStartEdit}
            className={cn(
              "min-w-0 flex-1 h-7  truncate rounded-none text-center text-base tabular-nums",
              selected && selectedSub === "value" && SELECTED_RING,
            )}
          >
            {line.qty}
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Tambah"
            onClick={(event) => {
              event.stopPropagation();
              onSelect("right");
              setQty(line.qty + 1);
            }}
            className={cn(
              "flex h-7 w-5 shrink-0 items-center justify-center rounded-none text-muted-foreground hover:bg-accent",
              selected && selectedSub === "right" && SELECTED_RING,
            )}
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}
