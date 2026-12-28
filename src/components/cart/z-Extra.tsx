import { motion } from "motion/react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoveVertical, X } from "lucide-react";
import Decimal from "decimal.js";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { cn } from "~/lib/utils";
import { DUAL_FLAG, type ValueKind } from "~/lib/constants";
import type { Extra } from "~/components/cart/types";
import { rupiah } from "~/components/cart/util-rupiah";
import { Cell, SELECTED_RING } from "~/components/cart/z-Cell";
import type { ExtraField } from "~/components/cart/extra-grid";

const KIND_LABELS: Record<ValueKind, string> = { number: "Angka", percent: "Persen" };

/** Show an extra's rupiah effect with its sign in front, not inside. */
function signedRupiah(value: Decimal, fix = 0): string {
  return value.isNegative() ? `-${rupiah(value.abs(), fix)}` : rupiah(value, fix);
}

/**
 * One extra on the purchase, a twelve-column grid row: the number doubles as
 * the drag handle, then the same labelled cell the listing stage uses, with the
 * type as a select, the effective amount read out, a `dual` checkbox and the
 * delete button.
 *
 * `dual` is the extra's `DUAL_FLAG`: a preset arrives with it already set, and
 * the cashier can turn it off (or on) here — it is what makes the sale commit an
 * extras-only twin. That is a sale-side rule, so `showDual` is false on the
 * purchase screen and the column is not drawn at all; the effective readout
 * takes its place. The parent owns selection, editing and the open select, so
 * the whole grid can be driven by the arrow keys; the row only renders what it
 * is told.
 *
 * `Nilai` takes a negative: a manual row is how a deduction that is not a product
 * discount gets onto the record — a `-5.000` Ongkos, a rounding-off favour — and
 * the money layer already carries it (`recalcExtras` has no floor, the submit
 * service only refuses a grand total that ends up zero or negative). `Persen` is
 * signed too, clamped to ±100 by `InputPercent`.
 */
export function ExtraCard({
  extra,
  number,
  eff,
  selected,
  editing,
  kindOpen,
  showDual,
  locked = false,
  moving = false,
  onChange,
  onRemove,
  onSelect,
  onStartEdit,
  onEditingDone,
  onKindOpenChange,
  onLock,
  seed,
  fix = 0,
}: {
  extra: Extra;
  number: number;
  eff: Decimal;
  selected: ExtraField | null;
  editing: boolean;
  kindOpen: boolean;
  /** Only a sale has the `dual` column; see `ExtraLayout`. */
  showDual: boolean;
  /** This row is locked for keyboard reordering: the arrows move it. */
  locked?: boolean;
  /** Some row is locked, so the list animates a reorder instead of jumping. */
  moving?: boolean;
  /** The record's decimal places, so an extra with decimals is not rounded. */
  fix?: number;
  onChange: (patch: Partial<Extra>) => void;
  onRemove: () => void;
  onSelect: (field: ExtraField) => void;
  onStartEdit: (field: ExtraField) => void;
  onEditingDone: () => void;
  onKindOpenChange: (open: boolean) => void;
  /** Lock this row for keyboard reordering. */
  onLock: () => void;
  seed?: string | null;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: extra.id,
  });
  const dual = (extra.flag & DUAL_FLAG) !== 0;

  return (
    <motion.div
      ref={setNodeRef}
      id={`extra-${extra.id}-row`}
      role="row"
      aria-label={`Biaya ${extra.name === "" ? number : extra.name}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      layout={moving ? "position" : false}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.15, ease: "easeOut" }}
      className={cn(
        "overflow-hidden bg-card text-card-foreground",
        isDragging && "relative z-10 shadow-lg",
        locked && "relative z-10 ring-2 ring-primary ring-inset",
      )}
    >
      <div role="presentation" className="grid grid-cols-12 items-stretch">
        <div
          {...listeners}
          {...attributes}
          id={`extra-${extra.id}-no`}
          // After the spread: `useSortable` names this node a button, and the
          // grid's active descendant has to be a cell of the grid.
          role="gridcell"
          aria-selected={selected === "no"}
          onClick={() => onSelect("no")}
          onDoubleClick={() => {
            onSelect("no");
            onLock();
          }}
          className={cn(
            "col-span-1 flex touch-none cursor-grab items-center justify-center gap-0.5 text-base text-muted-foreground tabular-nums select-none active:cursor-grabbing",
            selected === "no" && SELECTED_RING,
            locked && "cursor-grabbing text-primary",
          )}
          title={
            locked
              ? "↑ ↓ memindahkan, Esc atau klik untuk selesai"
              : "Enter atau klik dua kali untuk mengunci, lalu ↑ ↓ memindahkan"
          }
        >
          {number}
          {locked ? <MoveVertical className="size-5" /> : <GripVertical className="size-5" />}
        </div>
        <Cell
          id={`extra-${extra.id}-name`}
          className="col-span-3 border-l"
          label="Nama"
          selected={selected === "name"}
          editing={editing && selected === "name"}
          value={extra.name}
          display={extra.name}
          empty={extra.name === ""}
          placeholder="Nama biaya"
          onSelect={() => onSelect("name")}
          onStartEdit={() => onStartEdit("name")}
          onEditingDone={onEditingDone}
          seed={seed}
          onCommit={(raw) => onChange({ name: raw })}
        />
        <Cell
          id={`extra-${extra.id}-value`}
          className="col-span-2 border-l"
          label="Nilai"
          align="right"
          currency={extra.kind === "number"}
          percent={extra.kind === "percent"}
          selected={selected === "value"}
          editing={editing && selected === "value"}
          seed={seed}
          allowNegative
          value={extra.value}
          display={
            extra.kind === "percent" ? `${extra.value}%` : signedRupiah(new Decimal(extra.value), fix)
          }
          empty={extra.value === 0}
          placeholder="0"
          onSelect={() => onSelect("value")}
          onStartEdit={() => onStartEdit("value")}
          onEditingDone={onEditingDone}
          onCommit={(raw) => onChange({ value: Number(raw) || 0 })}
        />
        <div
          id={`extra-${extra.id}-kind`}
          role="gridcell"
          aria-selected={selected === "kind"}
          onClick={() => onSelect("kind")}
          className={cn(
            "col-span-2 flex flex-col justify-center border-l px-1 pt-0.5",
            selected === "kind" && SELECTED_RING,
          )}
        >
          <span className="text-sm leading-none text-muted-foreground select-none">Tipe</span>
          <Select
            value={extra.kind}
            open={kindOpen}
            onOpenChange={onKindOpenChange}
            onValueChange={(kind) => onChange({ kind: kind as ValueKind })}
          >
            <SelectTrigger className="h-7 w-full border-0 bg-transparent p-0 text-base shadow-none focus-visible:ring-0">
              <SelectValue>{KIND_LABELS[extra.kind]}</SelectValue>
            </SelectTrigger>
            <SelectContent
              onCloseAutoFocus={(event) => {
                // Radix hands focus back to the trigger when the menu closes, which
                // leaves the arrows on the select: the next ArrowDown would reopen
                // it instead of moving the grid selection.
                event.preventDefault();
                document
                  .getElementById(`extra-${extra.id}-kind`)
                  ?.closest<HTMLElement>('[role="grid"]')
                  ?.focus();
              }}
            >
              <SelectGroup>
                <SelectItem value="number">Angka</SelectItem>
                <SelectItem value="percent">Persen</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div
          id={`extra-${extra.id}-eff`}
          role="gridcell"
          aria-selected={selected === "eff"}
          onClick={() => onSelect("eff")}
          className={cn(
            "flex flex-col justify-center gap-0.5 border-l px-2 py-1",
            showDual ? "col-span-2" : "col-span-3",
            selected === "eff" && SELECTED_RING,
          )}
        >
          <span className="text-sm leading-none text-muted-foreground select-none">Efektif</span>
          <span className="text-base font-bold tabular-nums text-primary">{signedRupiah(eff, fix)}</span>
        </div>
        {showDual ? (
          <div
            id={`extra-${extra.id}-dual`}
            role="gridcell"
            aria-selected={selected === "dual"}
            onClick={() => onSelect("dual")}
            className={cn(
              "col-span-1 flex flex-col items-center justify-center gap-0.5 border-l px-1 py-1",
              selected === "dual" && SELECTED_RING,
            )}
          >
            <label
              htmlFor={`extra-${extra.id}-dual-box`}
              className="text-sm leading-none text-muted-foreground select-none"
            >
              dual
            </label>
            <Checkbox
              id={`extra-${extra.id}-dual-box`}
              checked={dual}
              aria-label={`Tandai biaya ${extra.name === "" ? number : extra.name} sebagai dual`}
              className="size-5"
              onCheckedChange={(checked) =>
                onChange({
                  flag: checked === true ? extra.flag | DUAL_FLAG : extra.flag & ~DUAL_FLAG,
                })
              }
            />
          </div>
        ) : null}

        <Button
          id={`extra-${extra.id}-x`}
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
      </div>
    </motion.div>
  );
}
