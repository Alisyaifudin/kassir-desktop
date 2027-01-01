import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  LocateFixed,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

type Transform = { x: number; y: number; scale: number };
type Drag = {
  pointerId: number;
  x: number;
  y: number;
  moved: boolean;
  captured: boolean;
};

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The infinite canvas around the Sankey: drag to pan, wheel/toolbar to zoom, fit
 * to frame the whole diagram, and a fullscreen mode that covers the app window.
 *
 * Modelled on `/analytics/network`'s canvas controls, but the diagram here is an
 * SVG tree rather than a 2D graph, so the transform is a CSS transform on the
 * content wrapper instead of a redraw loop.
 */
export function SankeyCanvas({
  children,
  fitKey,
  label,
}: {
  children: ReactNode;
  /** Changes whenever the drawn diagram changes shape, to re-frame it. */
  fitKey: string;
  label: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<Transform>({ x: 0, y: 0, scale: 1 });
  const fitted = useRef(false);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [view, setView] = useState<Transform>({ x: 0, y: 0, scale: 1 });
  const [zoomPercent, setZoomPercent] = useState(100);
  const [expanded, setExpanded] = useState(false);

  const commit = useCallback((next: Transform) => {
    viewRef.current = next;
    setView(next);
    setZoomPercent(Math.round(next.scale * 100));
  }, []);

  const fit = useCallback(() => {
    const host = hostRef.current;
    const content = contentRef.current;
    if (!host || !content) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const width = content.offsetWidth;
    const height = content.offsetHeight;
    if (width <= 0 || height <= 0) return;
    const pad = 28;
    const scale = clamp(
      Math.min((rect.width - pad * 2) / width, (rect.height - pad * 2) / height, 1),
      MIN_ZOOM,
      MAX_ZOOM,
    );
    commit({
      scale,
      x: (rect.width - width * scale) / 2,
      y: (rect.height - height * scale) / 2,
    });
    fitted.current = true;
  }, [commit]);

  // Re-frame whenever the diagram's shape or the canvas's size changes.
  useEffect(() => {
    fitted.current = false;
    const frame = requestAnimationFrame(() => fit());
    return () => cancelAnimationFrame(frame);
  }, [fitKey, expanded, fit]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      if (!fitted.current) fit();
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [fit]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const zoomAt = useCallback(
    (x: number, y: number, factor: number) => {
      const previous = viewRef.current;
      const worldX = (x - previous.x) / previous.scale;
      const worldY = (y - previous.y) / previous.scale;
      const scale = clamp(previous.scale * factor, MIN_ZOOM, MAX_ZOOM);
      commit({
        scale,
        x: x - worldX * scale,
        y: y - worldY * scale,
      });
    },
    [commit],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = host.getBoundingClientRect();
      zoomAt(
        event.clientX - rect.left,
        event.clientY - rect.top,
        Math.exp(-event.deltaY * 0.001),
      );
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  function zoomBy(factor: number) {
    const host = hostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    zoomAt(rect.width / 2, rect.height / 2, factor);
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      captured: false,
    };
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (!active.moved && Math.abs(dx) + Math.abs(dy) > 3) {
      active.moved = true;
      active.captured = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!active.moved) return;
    const current = viewRef.current;
    commit({ ...current, x: current.x + dx, y: current.y + dy });
    active.x = event.clientX;
    active.y = event.clientY;
    suppressClick.current = true;
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    if (active.captured && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (active.moved) {
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
  }

  function onClickCapture(event: React.MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick.current = false;
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [40, 0],
      ArrowRight: [-40, 0],
      ArrowUp: [0, 40],
      ArrowDown: [0, -40],
    };
    const direction = pan[event.key];
    if (direction !== undefined) {
      event.preventDefault();
      const current = viewRef.current;
      commit({ ...current, x: current.x + direction[0], y: current.y + direction[1] });
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(1.25);
    } else if (event.key === "-") {
      event.preventDefault();
      zoomBy(1 / 1.25);
    } else if (event.key === "0") {
      event.preventDefault();
      fit();
    }
  }

  return (
    <div
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1",
        expanded && "fixed inset-0 z-[60] bg-background p-2",
      )}
    >
      <div
        ref={hostRef}
        role="application"
        aria-label={`${label}. Seret untuk menggeser, gulir untuk memperbesar.`}
        aria-roledescription="kanvas diagram interaktif"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
        onKeyDown={onKeyDown}
        className={cn(
          "relative min-h-0 min-w-0 flex-1 touch-none overflow-hidden rounded-lg border bg-muted/10",
          "cursor-grab focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
          expanded && "rounded-none border-0",
        )}
        style={{
          backgroundImage:
            "radial-gradient(circle, rgba(120,120,120,0.25) 1px, transparent 1px)",
          backgroundSize: `${24 * view.scale}px ${24 * view.scale}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
      >
        <div
          ref={contentRef}
          className="absolute top-0 left-0 origin-top-left"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            transformOrigin: "0 0",
          }}
        >
          {children}
        </div>
        <p className="pointer-events-none absolute top-2 left-2 rounded-md bg-background/90 px-2 py-1 text-xs text-muted-foreground">
          Seret untuk menggeser · gulir untuk memperbesar
        </p>
      </div>

      <div
        className="absolute bottom-2 left-2 z-10 flex items-center gap-1 rounded-md border bg-background/95 p-1"
        onPointerDown={(event) => event.stopPropagation()}
        onWheel={(event) => event.stopPropagation()}
      >
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Perbesar diagram"
          onClick={() => zoomBy(1.25)}
        >
          <Plus aria-hidden="true" className="size-5" />
        </Button>
        <span
          className="min-w-12 text-center text-sm tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          {zoomPercent}%
        </span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Perkecil diagram"
          onClick={() => zoomBy(1 / 1.25)}
        >
          <Minus aria-hidden="true" className="size-5" />
        </Button>
        <span className="mx-1 h-5 border-l" aria-hidden="true" />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Tampilkan seluruh diagram"
          onClick={fit}
        >
          <LocateFixed aria-hidden="true" className="size-5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={
            expanded ? "Keluar dari layar penuh" : "Tampilkan diagram layar penuh"
          }
          aria-pressed={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? (
            <Minimize2 aria-hidden="true" className="size-5" />
          ) : (
            <Maximize2 aria-hidden="true" className="size-5" />
          )}
        </Button>
      </div>
    </div>
  );
}
