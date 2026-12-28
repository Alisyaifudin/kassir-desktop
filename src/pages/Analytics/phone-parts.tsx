import { Component, Fragment, type ReactNode } from "react";
import { AlertCircle, BarChart3 } from "lucide-react";
import { Skeleton } from "~/components/ui/skeleton";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { cn } from "~/lib/utils";
import type { AnalyticsError } from "~/services/analytics";

/** Phone chart axis geometry: smaller ticks so the plot is never clipped. */
export const PHONE_CHART_MARGIN = { top: 8, right: 4, left: 0, bottom: 0 } as const;
export const PHONE_CHART_GEOMETRY = {
  tick: { fontSize: 11 },
  yWidth: 44,
} as const;

export function PhoneStat({
  label,
  value,
  hint,
  tone,
  hintTone,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
  hintTone?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 rounded-2xl border bg-card p-3", className)}>
      <span className="truncate text-xs text-muted-foreground">{label}</span>
      <span className={cn("min-w-0 break-words text-base leading-tight font-semibold tabular-nums", tone)}>
        {value}
      </span>
      {hint === undefined ? null : (
        <span className={cn("min-w-0 break-words text-[11px] text-muted-foreground", hintTone)}>
          {hint}
        </span>
      )}
    </div>
  );
}

export function PhoneStatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>;
}

export function PhoneSummarySkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3" aria-busy="true" aria-label="Memuat analisis">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

export function PhoneChartSkeleton() {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-56 w-full" />
    </div>
  );
}

export function PhoneAnalyticsLoading() {
  return (
    <div className="flex flex-col gap-3">
      <PhoneSummarySkeleton />
      <PhoneChartSkeleton />
    </div>
  );
}

export function PhoneChartEmpty() {
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
      <BarChart3 aria-hidden="true" className="size-6" />
      <span>Belum ada data untuk ditampilkan pada periode ini.</span>
    </div>
  );
}

/**
 * Phone-only error boundary with a real retry: resetting remounts the subtree
 * so its queries run again, instead of leaving the failure on screen.
 */
export class PhoneAnalyticsBoundary extends Component<
  { children: ReactNode },
  { error: AnalyticsError | null; attempt: number }
> {
  state: { error: AnalyticsError | null; attempt: number } = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: unknown) {
    if (error instanceof Error) return { error };
    return { error: new Error(String(error)) };
  }

  private reset = () => {
    this.setState((state) => ({ error: null, attempt: state.attempt + 1 }));
  };

  render() {
    if (this.state.error !== null) {
      return (
        <PhoneErrorState
          title="Gagal memuat analisis"
          description="Data analisis belum bisa dibaca. Coba lagi setelah masalahnya hilang."
          detail={this.state.error.message}
          onRetry={this.reset}
        />
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

export function PhoneAnalyticsErrorCard({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-3"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-sm font-semibold text-foreground">Gagal memuat analisis</p>
        <p className="min-w-0 break-words text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}
