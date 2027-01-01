import { useEffect, useState } from "react";
import { Effect, Either } from "effect";
import { log } from "~/lib/log";
import { service } from "~/services";
import type { FlowBucket, FlowLine } from "~/services/report";
import type { SankeySelection } from "./z-Sankey";

type Async<T> = {
  key?: string | null;
  loading: boolean;
  error: string | null;
  data: T;
};

function selectionParts(selection: SankeySelection | null) {
  return {
    kind: selection?.kind ?? null,
    mode: selection?.mode ?? null,
    categoryId:
      selection?.kind === "category" ? selection.categoryId : null,
  };
}

/**
 * Hourly buckets for one day of the currently expanded subject.
 *
 * Fetched only when the drill actually needs them — a month report would
 * otherwise ask for an hour-by-hour query per day before the operator clicked a
 * single date.
 */
export function useHourlyDrill(
  day: { start: number; end: number } | null,
  selection: SankeySelection | null,
  refreshKey: string,
): Async<FlowBucket[]> {
  const [state, setState] = useState<Async<FlowBucket[]>>({
    key: null,
    loading: false,
    error: null,
    data: [],
  });
  const dayStart = day?.start ?? null;
  const dayEnd = day?.end ?? null;
  const { kind, mode, categoryId } = selectionParts(selection);
  const key =
    dayStart === null || dayEnd === null || mode === null
      ? null
      : `${dayStart}:${dayEnd}:${kind}:${mode}:${categoryId}:${refreshKey}`;

  useEffect(() => {
    if (
      key === null ||
      dayStart === null ||
      dayEnd === null ||
      mode === null
    ) {
      setState({ key: null, loading: false, error: null, data: [] });
      return;
    }
    let cancelled = false;
    setState({ key, loading: true, error: null, data: [] });

    const effect =
      kind === "category" && categoryId !== null
        ? service.report.get.categoryFlow(dayStart, dayEnd, "hour").pipe(
            Effect.map((rows) =>
              rows
                .filter(
                  (row) => row.categoryId === categoryId && row.mode === mode,
                )
                .map(
                  (row): FlowBucket => ({
                    at: row.at,
                    total: row.total,
                    records: row.records,
                    lines: 0,
                  }),
                ),
            ),
          )
        : service.report.get.flow(dayStart, dayEnd, mode, "hour");

    void Effect.runPromise(Effect.either(effect))
      .then((result) => {
        if (cancelled) return;
        Either.match(result, {
          onLeft(error) {
            log.error(error.message);
            setState({ key, loading: false, error: error.message, data: [] });
          },
          onRight(data) {
            setState({ key, loading: false, error: null, data });
          },
        });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        log.error(cause instanceof Error ? cause : String(cause));
        setState({
          key,
          loading: false,
          error: "Gagal memuat rincian jam.",
          data: [],
        });
      });

    return () => {
      cancelled = true;
    };
  }, [key, dayStart, dayEnd, kind, mode, categoryId, refreshKey]);

  return key === null
    ? { loading: false, error: null, data: [] }
    : state.key === key
      ? state
      : { loading: true, error: null, data: [] };
}

/** The individual lines inside one hour/day interval of the expanded subject. */
export function useDrillLines(
  interval: { start: number; end: number } | null,
  selection: SankeySelection | null,
  refreshKey: string,
): Async<FlowLine[]> {
  const [state, setState] = useState<Async<FlowLine[]>>({
    key: null,
    loading: false,
    error: null,
    data: [],
  });
  const start = interval?.start ?? null;
  const end = interval?.end ?? null;
  const { mode, categoryId } = selectionParts(selection);
  const key =
    start === null || end === null || mode === null
      ? null
      : `${start}:${end}:${mode}:${categoryId}:${refreshKey}`;

  useEffect(() => {
    if (key === null || start === null || end === null || mode === null) {
      setState({ key: null, loading: false, error: null, data: [] });
      return;
    }
    let cancelled = false;
    setState({ key, loading: true, error: null, data: [] });

    const effect = service.report.get.flowLines(start, end, mode, categoryId);

    void Effect.runPromise(Effect.either(effect))
      .then((result) => {
        if (cancelled) return;
        Either.match(result, {
          onLeft(error) {
            log.error(error.message);
            setState({ key, loading: false, error: error.message, data: [] });
          },
          onRight(data) {
            setState({ key, loading: false, error: null, data });
          },
        });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        log.error(cause instanceof Error ? cause : String(cause));
        setState({
          key,
          loading: false,
          error: "Gagal memuat baris.",
          data: [],
        });
      });

    return () => {
      cancelled = true;
    };
  }, [key, start, end, mode, categoryId, refreshKey]);

  return key === null
    ? { loading: false, error: null, data: [] }
    : state.key === key
      ? state
      : { loading: true, error: null, data: [] };
}
