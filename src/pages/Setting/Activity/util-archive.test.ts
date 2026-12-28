import { describe, expect, test } from "bun:test";
import { Temporal } from "temporal-polyfill";
import { tz } from "~/lib/constants";
import {
  archiveDialogReducer,
  initialArchiveDialog,
  resolveArchiveCutoff,
} from "./util-archive";

function localMs(year: number, month: number, day: number, hour = 14, minute = 30): number {
  return Temporal.ZonedDateTime.from({ timeZone: tz, year, month, day, hour, minute })
    .epochMilliseconds;
}

const NOW = localMs(2026, 10, 26, 14, 30);

describe("resolveArchiveCutoff", () => {
  test("all archives through now", () => {
    expect(resolveArchiveCutoff("all", "2026-01-01", NOW)).toEqual({
      ok: true,
      throughAt: NOW,
    });
  });

  test("through includes the whole chosen local day", () => {
    const result = resolveArchiveCutoff("through", "2026-10-20", NOW);
    expect(result).toEqual({
      ok: true,
      throughAt: localMs(2026, 10, 20, 23, 59) + 59_999,
    });
  });

  test("through never reaches past now", () => {
    expect(resolveArchiveCutoff("through", "2026-10-26", NOW)).toEqual({
      ok: true,
      throughAt: NOW,
    });
  });

  test("an invalid date returns a message rather than a cutoff", () => {
    expect(resolveArchiveCutoff("through", "", NOW)).toEqual({
      ok: false,
      message: "Pilih tanggal arsip yang valid.",
    });
    expect(resolveArchiveCutoff("through", "not-a-date", NOW).ok).toBe(false);
  });
});

describe("archiveDialogReducer", () => {
  test("open resets to defaults and close clears transient state", () => {
    const initial = initialArchiveDialog(NOW);
    expect(initial.open).toBe(false);
    expect(initial.date).toBe("2026-10-26");

    const opened = archiveDialogReducer(initial, { type: "open", now: NOW });
    expect(opened.open).toBe(true);
    expect(opened.mode).toBe("all");
    expect(opened.submitting).toBe(false);

    const closed = archiveDialogReducer(
      { ...opened, submitting: true, message: "x" },
      { type: "close" },
    );
    expect(closed.open).toBe(false);
    expect(closed.submitting).toBe(false);
    expect(closed.message).toBeNull();
  });

  test("choosing a date switches to through mode and clears the old message", () => {
    const opened = archiveDialogReducer(
      { ...initialArchiveDialog(NOW), open: true, message: "Tidak ada aktivitas untuk diarsipkan." },
      { type: "date", date: "2026-10-20" },
    );
    expect(opened.mode).toBe("through");
    expect(opened.date).toBe("2026-10-20");
    expect(opened.message).toBeNull();
  });

  test("empty result keeps the dialog open with an inline message", () => {
    const started = archiveDialogReducer(
      { ...initialArchiveDialog(NOW), open: true },
      { type: "submit-start" },
    );
    expect(started.submitting).toBe(true);
    const empty = archiveDialogReducer(started, { type: "submit-empty" });
    expect(empty.open).toBe(true);
    expect(empty.submitting).toBe(false);
    expect(empty.message).toBe("Tidak ada aktivitas untuk diarsipkan.");
  });

  test("cancelled closes quietly; archived stores the result; failure stays open", () => {
    const opened = { ...initialArchiveDialog(NOW), open: true };
    expect(archiveDialogReducer(opened, { type: "submit-cancelled" }).open).toBe(false);

    const archived = archiveDialogReducer(opened, {
      type: "submit-archived",
      count: 12,
      path: "C:/arsip/a.sqlite",
    });
    expect(archived.open).toBe(false);
    expect(archived.result).toEqual({
      type: "archived",
      count: 12,
      path: "C:/arsip/a.sqlite",
    });

    const failed = archiveDialogReducer(opened, {
      type: "submit-failed",
      message: "Gagal menyimpan arsip.",
    });
    expect(failed.open).toBe(true);
    expect(failed.submitting).toBe(false);
    expect(failed.message).toBe("Gagal menyimpan arsip.");
  });
});
