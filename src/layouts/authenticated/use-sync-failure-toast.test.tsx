import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import { Stream } from "effect";
import { MemoryRouter, useLocation } from "react-router";
import { offerServiceStub } from "~/integration/service-proxy";
import { realModule } from "../../../test/real-modules";
import { SYNC_IDLE, type SyncState } from "~/services/sync";

type CapturedToast = {
  message: unknown;
  options: {
    id?: string;
    description?: string;
    action?: { label?: unknown; onClick?: (event: unknown) => void };
  };
};

const errors: CapturedToast[] = [];
const dismissed: unknown[] = [];

const toastError = spyOn(realModule("sonner").toast, "error").mockImplementation(
  (message: unknown, options) => {
    errors.push({ message, options: options as CapturedToast["options"] });
    return options?.id ?? "toast";
  },
);
const toastDismiss = spyOn(realModule("sonner").toast, "dismiss").mockImplementation(
  (id?: string | number) => {
    dismissed.push(id);
    return id ?? "toast";
  },
);
afterAll(() => {
  toastError.mockRestore();
  toastDismiss.mockRestore();
});

let sync: SyncState = SYNC_IDLE;
let path = "/";

function LocationProbe() {
  path = useLocation().pathname;
  return null;
}

offerServiceStub({
  service: {
    sync: {
      get state() {
        return Stream.make(sync);
      },
    },
  },
});

const { useSyncFailureToast } = await import("./use-sync-failure-toast");

function Harness() {
  useSyncFailureToast();
  return <LocationProbe />;
}

function failed(finishedAt: number): SyncState {
  return {
    ...SYNC_IDLE,
    status: "failed",
    message: "Server tidak menjawab",
    error: "Server tidak menjawab",
    startedAt: 1_000,
    finishedAt,
  };
}

function renderHarness() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Harness />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sync = SYNC_IDLE;
  path = "/";
  errors.length = 0;
  dismissed.length = 0;
});

describe("useSyncFailureToast", () => {
  test("a failed run shows one error toast with the action and description", async () => {
    sync = failed(2_000);
    renderHarness();

    await waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]?.message).toBe("Sinkronisasi gagal");
    expect(errors[0]?.options.id).toBe("sync-failed");
    expect(errors[0]?.options.description).toBe("Server tidak menjawab");
    expect(errors[0]?.options.action).toBeDefined();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("the action dismisses the toast and opens the Sinkronisasi screen", async () => {
    sync = failed(2_000);
    renderHarness();

    await waitFor(() => expect(errors).toHaveLength(1));
    act(() => {
      errors[0]?.options.action?.onClick?.({});
    });

    await waitFor(() => expect(path).toBe("/setting/sync"));
    expect(dismissed).toContain("sync-failed");
  });

  test("no toast while idle or running", async () => {
    sync = { ...SYNC_IDLE, status: "running", startedAt: 1_000 };
    renderHarness();
    await waitFor(() => expect(path).toBe("/"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(errors).toEqual([]);
  });

  test("a later failure with a new finishedAt toasts again", async () => {
    sync = failed(2_000);
    const first = renderHarness();
    await waitFor(() => expect(errors).toHaveLength(1));
    first.unmount();

    sync = failed(5_000);
    renderHarness();
    await waitFor(() => expect(errors).toHaveLength(2));
  });
});
