import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ExpandedState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useDelayedFlag } from "~/components/Loader";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import {
  Table,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  activityPhrase,
  activityRoleLabel,
  activitySourceLabel,
  renderActivity,
} from "~/lib/activity";
import { formatTime } from "~/lib/date";
import { cn } from "~/lib/utils";
import type { ActivityTableResult } from "./use-activity-table";
import {
  DESKTOP_PAGE_SIZES,
  pageCountOf,
  pageRangeOf,
} from "./util-table";
import { activityDayLabel, coalesceRows, type ActivityCard } from "./util-feed";
import { ActivityAvatar } from "./z-ActivityAvatar";
import { ActivityExpanded } from "./z-ActivityExpanded";
import { EmptyFeed, FeedError } from "./z-Feed";

/** First guess at one collapsed row's height; measured once it paints. */
const ROW_ESTIMATE = 62;
/** Rows drawn beyond the viewport on each side. */
const OVERSCAN = 8;
/** Fixed scroller height, so the header and the pagination foot stay put. */
const TABLE_HEIGHT = "h-[min(60vh,560px)] min-h-[320px]";

/**
 * The desktop activity table: one row per statement (coalesced bursts stay one
 * row with a count, like the phone cards), expandable in place, virtualized
 * inside a fixed-height scroller and paged server-side.
 *
 * The data is one page at a time (`useActivityTable`); TanStack Table owns the
 * row model and the expanded/pagination state, TanStack Virtual owns the window
 * of rendered rows. Expanding changes a `tbody`'s height, which the virtualizer
 * measures back so later rows move down instead of overlapping.
 */
export function ActivityTable({
  feed,
  now,
  filtered,
  pageIndex,
  pageSize,
  onPageIndexChange,
  onPageSizeChange,
}: {
  feed: ActivityTableResult;
  now: number;
  filtered: boolean;
  pageIndex: number;
  pageSize: number;
  onPageIndexChange: (index: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const showSkeleton = useDelayedFlag(feed.initialLoading);
  const cards = useMemo(() => coalesceRows(feed.rows), [feed.rows]);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const pageCount = pageCountOf(feed.total, pageSize);

  const columns = useMemo<ColumnDef<ActivityCard>[]>(
    () => [
      {
        id: "waktu",
        header: "Waktu",
        cell: ({ row }) => {
          const at = row.original.first.at;
          return (
            <div className="flex flex-col">
              <time
                dateTime={new Date(at).toISOString()}
                className="text-sm font-medium tabular-nums"
              >
                {formatTime(at, "short")}
              </time>
              <span className="text-xs text-muted-foreground">{activityDayLabel(at, now)}</span>
            </div>
          );
        },
      },
      {
        id: "pelaku",
        header: "Pelaku",
        cell: ({ row }) => {
          const first = row.original.first;
          const rendered = renderActivity(first);
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <ActivityAvatar row={first} className="size-8" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{rendered.actor}</span>
                {first.actorRole !== null ? (
                  <span className="text-xs text-muted-foreground">
                    {activityRoleLabel(first.actorRole)}
                  </span>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: "aktivitas",
        header: "Aktivitas",
        cell: ({ row }) => {
          const card = row.original;
          const first = card.first;
          const rendered = renderActivity(first);
          const showSource = first.source !== "ui";
          const hasBadges = card.count > 1 || first.outcome === "failed" || showSource;
          return (
            <div className="flex min-w-0 flex-col gap-1">
              <span className="min-w-0 text-base leading-snug break-words">
                {activityPhrase(rendered)}
              </span>
              {hasBadges ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  {card.count > 1 ? (
                    <Badge variant="secondary">{card.count} perubahan</Badge>
                  ) : null}
                  {first.outcome === "failed" ? (
                    <Badge className="border-transparent bg-destructive/10 text-destructive">
                      Gagal
                    </Badge>
                  ) : null}
                  {showSource ? (
                    <Badge variant="outline" className="text-muted-foreground">
                      {activitySourceLabel(first.source)}
                    </Badge>
                  ) : null}
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "entitas",
        header: "Entitas",
        cell: ({ row }) => {
          const first = row.original.first;
          const label = first.entityLabel ?? first.entity;
          if (label === null || label.trim() === "") {
            return <span className="text-sm text-muted-foreground">—</span>;
          }
          return (
            <span className="block truncate text-sm text-muted-foreground" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        id: "expander",
        header: () => <span className="sr-only">Detail</span>,
        cell: ({ row }) => {
          const isExpanded = row.getIsExpanded();
          const panelId = `activity-detail-${row.original.first.id}`;
          return (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-controls={isExpanded ? panelId : undefined}
              aria-label={isExpanded ? "Tutup detail aktivitas" : "Buka detail aktivitas"}
              onClick={(event) => {
                event.stopPropagation();
                row.toggleExpanded();
              }}
              className="ml-auto flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-5 transition-transform",
                  isExpanded && "rotate-180",
                )}
              />
            </button>
          );
        },
      },
    ],
    [now],
  );

  const table = useReactTable({
    data: cards,
    columns,
    getRowId: (card) => card.key,
    state: { expanded, pagination: { pageIndex, pageSize } },
    onExpandedChange: setExpanded,
    getRowCanExpand: () => true,
    manualPagination: true,
    pageCount,
    onPaginationChange: (updater) => {
      const current = { pageIndex, pageSize };
      const next = typeof updater === "function" ? updater(current) : updater;
      if (next.pageSize !== pageSize) {
        onPageSizeChange(next.pageSize);
        if (next.pageIndex !== 0) onPageIndexChange(0);
        return;
      }
      if (next.pageIndex !== pageIndex) onPageIndexChange(next.pageIndex);
    },
    getCoreRowModel: getCoreRowModel(),
  });
  const tableRows = table.getRowModel().rows;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLTableSectionElement | null>(null);
  const [headHeight, setHeadHeight] = useState(0);
  const showTable =
    !feed.initialLoading && feed.error === null && cards.length > 0;

  // The sticky header sits in the flow above the virtual rows, so its height is
  // the offset the virtualizer's coordinates need. Re-measure when the table
  // swaps in (and if the viewport narrows enough to wrap a heading).
  useLayoutEffect(() => {
    const head = headRef.current;
    if (head === null) return;
    const measure = () => setHeadHeight(head.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    return () => observer.disconnect();
  }, [showTable]);

  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    getItemKey: (index) => tableRows[index]?.id ?? index,
    overscan: OVERSCAN,
    scrollMargin: headHeight,
    scrollPaddingStart: headHeight,
  });

  if (feed.initialLoading) {
    return (
      <div className={cn("overflow-hidden", TABLE_HEIGHT)}>
        {showSkeleton ? <TableSkeleton /> : null}
      </div>
    );
  }
  if (feed.error !== null) {
    return (
      <div className="flex min-h-[320px] items-center justify-center p-4">
        <FeedError message={feed.error.message} onRetry={feed.retry} />
      </div>
    );
  }
  if (cards.length === 0) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <EmptyFeed filtered={filtered} />
      </div>
    );
  }

  const virtualItems = virtualizer.getVirtualItems();
  const windowed = virtualItems.length > 0;
  const visibleIndexes = windowed
    ? virtualItems.map((item) => item.index)
    : tableRows.map((_, index) => index);
  const firstItem = virtualItems[0];
  const lastItem = virtualItems[virtualItems.length - 1];
  const padTop =
    windowed && firstItem !== undefined ? Math.max(0, firstItem.start - headHeight) : 0;
  const padBottom =
    windowed && lastItem !== undefined
      ? Math.max(0, virtualizer.getTotalSize() - (lastItem.end - headHeight))
      : 0;
  const colCount = table.getAllLeafColumns().length;
  const range = pageRangeOf(feed.total, pageIndex, pageSize);
  const currentPage = Math.min(pageIndex, pageCount - 1);

  return (
    <div className="flex flex-col">
      <Table
        className="table-fixed text-base"
        parentClass={TABLE_HEIGHT}
        parentRef={scrollRef}
        aria-label="Riwayat aktivitas"
      >
        <TableHeader ref={headRef}>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn("h-10 px-3 text-sm font-medium", COLUMN[header.column.id]?.head)}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        {padTop > 0 ? <Spacer height={padTop} colSpan={colCount} /> : null}
        {visibleIndexes.map((index) => {
          const row = tableRows[index];
          if (row === undefined) return null;
          const card = row.original;
          const isExpanded = row.getIsExpanded();
          const detailId = `activity-detail-${card.first.id}`;
          return (
            <tbody
              key={row.id}
              ref={virtualizer.measureElement}
              data-index={index}
              className="[&>tr]:border-b-0 [&>tr:last-child]:border-b"
            >
              <TableRow
                onClick={() => row.toggleExpanded()}
                className="cursor-pointer hover:bg-muted/40"
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn("px-3 py-3 align-top", COLUMN[cell.column.id]?.cell)}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
              {isExpanded ? (
                <TableRow className="bg-muted/20 hover:bg-muted/20">
                  <TableCell
                    id={detailId}
                    colSpan={row.getVisibleCells().length}
                    className="px-4 py-3"
                  >
                    <ActivityExpanded card={card} />
                  </TableCell>
                </TableRow>
              ) : null}
            </tbody>
          );
        })}
        {padBottom > 0 ? <Spacer height={padBottom} colSpan={colCount} /> : null}
      </Table>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2">
        <span className="text-sm text-muted-foreground tabular-nums">
          {`Halaman ${currentPage + 1} / ${pageCount} · ${range.from.toLocaleString("id-ID")}–${range.to.toLocaleString("id-ID")} dari ${feed.total.toLocaleString("id-ID")}`}
        </span>
        <div className="flex items-center gap-2">
          <Select
            value={String(pageSize)}
            onValueChange={(value) => table.setPageSize(Number(value))}
          >
            <SelectTrigger aria-label="Baris per halaman" className="h-9 w-[120px] text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DESKTOP_PAGE_SIZES.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option} / hal
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Sebelumnya
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            Berikutnya
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Fixed column widths: the table is `table-fixed`, so the header decides them. */
const COLUMN: Record<string, { head?: string; cell?: string }> = {
  waktu: { head: "w-[128px]", cell: "whitespace-nowrap" },
  pelaku: { head: "w-[188px]" },
  aktivitas: {},
  entitas: { head: "w-[200px]" },
  expander: { head: "w-[52px]", cell: "text-right" },
};

function Spacer({ height, colSpan }: { height: number; colSpan: number }) {
  return (
    <tbody aria-hidden="true">
      <tr>
        <td colSpan={colSpan} style={{ height, padding: 0, border: 0 }} />
      </tr>
    </tbody>
  );
}

function TableSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 p-4">
      {Array.from({ length: 7 }, (_, index) => (
        <div key={index} className="flex items-center gap-3 border-b pb-3 last:border-b-0">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <Skeleton className="h-3 w-24 shrink-0" />
          <Skeleton className="h-4 min-w-0 flex-1" />
          <Skeleton className="h-3 w-28 shrink-0" />
        </div>
      ))}
    </div>
  );
}
