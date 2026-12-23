import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "~/lib/utils";

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  startTime: number;
  velocity: number;
  offset: number;
  active: boolean;
  source: "header" | "body";
  captureEl: Element | null;
};

function nowMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Phone bottom sheet. New phone-only component: the desktop Dialog stays
 * untouched in `~/components/ui/dialog`.
 *
 * Anatomy: dim scrim, rounded top, drag handle, title + 44px close, scrollable
 * body, sticky footer with safe-area padding, max 90dvh.
 */
export function PhoneSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  bodyClassName,
  showCloseButton = true,
  onBack,
  backLabel,
  swipeToClose = false,
  leading,
  initialFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  bodyClassName?: string;
  showCloseButton?: boolean;
  onBack?: () => void;
  backLabel?: string;
  swipeToClose?: boolean;
  leading?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const clearClickTimer = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (!open) {
      dragRef.current = null;
      setDragging(false);
      setOffset(0);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (clearClickTimer.current !== null) window.clearTimeout(clearClickTimer.current);
    };
  }, []);

  function startDrag(event: ReactPointerEvent<HTMLElement>, source: "header" | "body") {
    if (!swipeToClose) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest("button, a")) return;
    if (source === "body") {
      if ((bodyRef.current?.scrollTop ?? 0) > 0) return;
      if (
        target?.closest(
          "input, textarea, select, button, a, [role='combobox'], [contenteditable='true']",
        )
      ) {
        return;
      }
    }
    const time = nowMs();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: time,
      startTime: time,
      velocity: 0,
      offset: 0,
      active: false,
      source,
      captureEl: event.currentTarget,
    };
  }

  function suppressNextClick() {
    suppressClickRef.current = true;
    if (clearClickTimer.current !== null) window.clearTimeout(clearClickTimer.current);
    clearClickTimer.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      clearClickTimer.current = null;
    }, 0);
  }

  function cancelDrag() {
    dragRef.current = null;
    setDragging(false);
    setOffset(0);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!swipeToClose || drag === null || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const time = nowMs();
    if (!drag.active) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        cancelDrag();
        return;
      }
      if (dy < -4) {
        cancelDrag();
        return;
      }
      if (dy <= 4) return;
      if (drag.source === "body" && (bodyRef.current?.scrollTop ?? 0) > 0) {
        cancelDrag();
        return;
      }
      drag.active = true;
      suppressNextClick();
      try {
        drag.captureEl?.setPointerCapture?.(drag.pointerId);
      } catch {
        // Pointer capture is best-effort; bubbling pointer events still work.
      }
      setDragging(true);
    }
    event.preventDefault();
    const dt = time - drag.lastTime;
    if (dt > 0) drag.velocity = (event.clientY - drag.lastY) / dt;
    drag.lastY = event.clientY;
    drag.lastTime = time;
    drag.offset = Math.max(0, dy);
    setOffset(drag.offset);
  }

  function finishDrag(event: ReactPointerEvent<HTMLElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!swipeToClose || drag === null || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.active) return;
    const time = nowMs();
    const velocity = time - drag.lastTime > 120 ? 0 : drag.velocity;
    if (!cancelled && (drag.offset >= 80 || velocity >= 0.5)) {
      setDragging(false);
      setOffset(0);
      onOpenChange(false);
      return;
    }
    setDragging(false);
    setOffset(0);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
          className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        />
        <DialogPrimitive.Content
          onOpenAutoFocus={
            initialFocusRef === undefined
              ? undefined
              : (event) => {
                  if (initialFocusRef.current === null) return;
                  event.preventDefault();
                  initialFocusRef.current.focus();
                }
          }
          onPointerMove={swipeToClose ? handlePointerMove : undefined}
          onPointerUp={swipeToClose ? (event) => finishDrag(event, false) : undefined}
          onPointerCancel={swipeToClose ? (event) => finishDrag(event, true) : undefined}
          onClickCapture={
            swipeToClose
              ? (event) => {
                  if (!suppressClickRef.current) return;
                  suppressClickRef.current = false;
                  event.preventDefault();
                  event.stopPropagation();
                }
              : undefined
          }
          style={
            swipeToClose
              ? {
                  transform: `translateY(${offset}px)`,
                  transition: dragging ? "none" : "transform 180ms ease-out",
                }
              : undefined
          }
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] w-full flex-col rounded-t-[20px] border-t bg-background text-foreground shadow-xl outline-none",
            "data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom",
            className,
          )}
        >
          <div
            onPointerDown={
              swipeToClose ? (event) => startDrag(event, "header") : undefined
            }
            className={cn(
              "flex shrink-0 flex-col gap-1 px-4 pt-2",
              swipeToClose && "touch-none",
            )}
          >
            <span
              aria-hidden="true"
              className="mx-auto mb-1 h-1 w-10 rounded-full bg-muted-foreground/30"
            />
            <div className="flex min-h-11 items-center justify-between gap-2">
              {leading !== undefined ? leading : null}
              {onBack !== undefined ? (
                <button
                  type="button"
                  aria-label={backLabel ?? "Kembali"}
                  onClick={onBack}
                  className="flex size-10 shrink-0 items-center justify-center rounded-none border border-border bg-background text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ChevronLeft className="size-5" />
                </button>
              ) : null}
              <div
                className={cn(
                  "flex min-w-0 flex-col",
                  (onBack !== undefined || leading !== undefined) && "flex-1",
                )}
              >
                <DialogPrimitive.Title className="truncate text-base font-semibold">
                  {title}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description
                  className={description ? "text-sm text-muted-foreground" : "sr-only"}
                >
                  {description ?? title}
                </DialogPrimitive.Description>
              </div>
              {showCloseButton ? (
                <DialogPrimitive.Close
                  aria-label="Tutup"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X className="size-5" />
                </DialogPrimitive.Close>
              ) : null}
            </div>
          </div>
          <div
            ref={bodyRef}
            onPointerDown={
              swipeToClose ? (event) => startDrag(event, "body") : undefined
            }
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3", bodyClassName)}
          >
            {children}
          </div>
          {footer === undefined ? null : (
            <div className="shrink-0 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
