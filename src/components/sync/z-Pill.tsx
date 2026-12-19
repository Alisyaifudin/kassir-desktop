import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useRef, useState } from "react";
import { isRunning } from "~/services/sync";
import { useSyncRun } from "./use-sync";
import { SyncDialog } from "./z-Dialog";

type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

const CORNER_KEY = "sync-pill-corner";
const DEFAULT_CORNER: Corner = "bottom-left";
const DRAG_THRESHOLD = 5;

function parseCorner(raw: string | null): Corner {
  return raw === "top-left" ||
    raw === "top-right" ||
    raw === "bottom-left" ||
    raw === "bottom-right"
    ? raw
    : DEFAULT_CORNER;
}

function readCorner(): Corner {
  try {
    return parseCorner(localStorage.getItem(CORNER_KEY));
  } catch {
    return DEFAULT_CORNER;
  }
}

function writeCorner(corner: Corner): void {
  try {
    localStorage.setItem(CORNER_KEY, corner);
  } catch {
    // A refused write only means the next launch starts from the default corner.
  }
}

/**
 * The pill is 2rem square (`size-8`) and sits one rem from the edges. Using
 * viewport-relative `calc` keeps it pinned to its corner when the window
 * resizes, without measuring anything in JavaScript.
 */
function cornerStyle(corner: Corner): CSSProperties {
  return {
    left: corner.endsWith("left") ? "1rem" : "calc(100vw - 3rem)",
    top: corner.startsWith("top") ? "1rem" : "calc(100dvh - 3rem)",
  };
}

/**
 * The status pill: a small green pulse while a sync runs, a red one when it
 * failed.
 *
 * The run is a background task, so without this the only way to know one is
 * happening would be to open Pengaturan → Sinkronisasi — and a failure there
 * would be silent, because nothing brings a cashier to that screen.
 *
 * The failure pill stays until it is seen: dismissed by closing its dialog, or
 * replaced by the next run. Keyed on `finishedAt` so a *new* failure re-appears
 * after an old one was dismissed.
 *
 * It shows only a dot — no label, no counters, no entity names — and announces
 * one stable phrase to assistive tech instead. The operator can drag it out of
 * the way; on release it snaps to the closest corner and that landing corner is
 * remembered in localStorage. The dialog is where the numbers live.
 */
export function SyncPill() {
  const { state } = useSyncRun();
  const [open, setOpen] = useState(false);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [corner, setCorner] = useState<Corner>(readCorner);
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const running = isRunning(state);
  const dismissed = dismissedAt !== null && dismissedAt === state.finishedAt;
  const failed = state.status === "failed" && !dismissed;
  const visible = running || failed;
  const label = failed ? "Sinkronisasi gagal" : "Menyinkronkan";

  function changeDialog(next: boolean): void {
    setOpen(next);
    // Closing the dialog is how the operator says "I have seen this". Closing it
    // while the run is going says nothing about the run: it keeps going.
    if (!next && state.status === "failed") setDismissedAt(state.finishedAt);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>): void {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      left: rect.left,
      top: rect.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;

    if (!drag.moved) {
      const distance = Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY,
      );
      if (distance < DRAG_THRESHOLD) return;
      drag.moved = true;
    }

    const maxLeft = Math.max(0, window.innerWidth - drag.width);
    const maxTop = Math.max(0, window.innerHeight - drag.height);
    const left = Math.min(Math.max(event.clientX - drag.offsetX, 0), maxLeft);
    const top = Math.min(Math.max(event.clientY - drag.offsetY, 0), maxTop);
    drag.left = left;
    drag.top = top;
    setDragPos({ left, top });
    event.preventDefault();
  }

  function finishDrag(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;

    if (!drag.moved) return;

    const centerX = drag.left + drag.width / 2;
    const centerY = drag.top + drag.height / 2;
    const next: Corner = `${centerY < window.innerHeight / 2 ? "top" : "bottom"}-${
      centerX < window.innerWidth / 2 ? "left" : "right"
    }`;
    setCorner(next);
    writeCorner(next);
    setDragPos(null);

    // A drag ends with a click on the button; that click must not open the dialog.
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  }

  function handleClick(): void {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setOpen(true);
  }

  return (
    <>
      {visible ? (
        <div role="status" aria-live="polite" className="pointer-events-none">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={label}
            onClick={handleClick}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            style={dragPos ?? cornerStyle(corner)}
            className={`pointer-events-auto fixed z-50 flex size-8 touch-none select-none items-center justify-center rounded-full text-xs font-medium text-primary-foreground shadow-lg ${
              failed ? "bg-destructive" : "bg-emerald-500"
            } ${
              dragPos !== null
                ? "cursor-grabbing"
                : "cursor-grab transition-[left,top,transform] duration-200 ease-out hover:scale-105 active:scale-95"
            }`}
          >
            <span className="relative flex size-2 shrink-0" aria-hidden>
              {failed ? (
                <span className="relative size-2 rounded-full bg-white" />
              ) : (
                <>
                  {/* The pulse is the halo, not the pill: fading the dot to 50%
                      opacity is the one thing a status badge must not do. */}
                  <span className="absolute inset-0 animate-ping rounded-full bg-white/80 motion-reduce:animate-none" />
                  <span className="relative size-2 rounded-full bg-white" />
                </>
              )}
            </span>
            <span className="sr-only">{label}</span>
          </button>
        </div>
      ) : null}

      {/* Mounted even when the pill is gone: a run that finishes while the dialog
          is open has to be able to say so, and by then there is no pill to click. */}
      <SyncDialog open={open} onOpenChange={changeDialog} />
    </>
  );
}
