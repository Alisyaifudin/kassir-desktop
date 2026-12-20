import { beforeEach, describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Stream } from "effect";
import { MemoryRouter } from "react-router";
import { offerServiceStub } from "~/integration/service-proxy";
import { LIVE_IDLE, SYNC_IDLE, type LiveState, type SyncState } from "~/services/sync";

let live: LiveState = LIVE_IDLE;
let sync: SyncState = SYNC_IDLE;

offerServiceStub({
  service: {
    info: {
      get changes() {
        return Stream.make({
          name: "",
          owner: "Toko Maju",
          address: "",
          footer: "",
          header: "",
          showCashier: false,
        });
      },
    },
    sync: {
      get live() {
        return {
          get changes() {
            return Stream.make(live);
          },
        };
      },
      get state() {
        return Stream.make(sync);
      },
    },
  },
});

const { Title } = await import("./z-Title");

function connected(): LiveState {
  return { ...LIVE_IDLE, enabled: true, connection: "connected" };
}

function running(): SyncState {
  return { ...SYNC_IDLE, status: "running", startedAt: 1_000, message: "Menyinkronkan…" };
}

function renderTitle() {
  return render(
    <MemoryRouter>
      <Title />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  live = LIVE_IDLE;
  sync = SYNC_IDLE;
});

describe("Title live-sync dot", () => {
  test("no dot while live sync is off", async () => {
    renderTitle();
    expect(await screen.findByText("Toko Maju")).toBeTruthy();
    expect(screen.queryByTitle(/Sinkronisasi langsung/)).toBeNull();
  });

  test("green dot beside the shop name while connected, centred on its line", async () => {
    live = connected();
    renderTitle();

    const dot = await screen.findByTitle("Sinkronisasi langsung terhubung");
    expect(dot.querySelector(".bg-emerald-500")).toBeTruthy();
    expect(dot.querySelector(".animate-ping")).toBeNull();
    expect(screen.getByRole("link", { name: /Toko Maju/ }).className).toContain("items-center");
  });

  test("the dot pulses while a sync run is moving rows", async () => {
    live = connected();
    sync = running();
    renderTitle();

    const dot = await screen.findByTitle("Sinkronisasi langsung terhubung, sedang menyinkronkan");
    const halo = dot.querySelector(".animate-ping");
    expect(halo).toBeTruthy();
    expect(halo?.className).toContain("bg-emerald-500/60");
    expect(halo?.className).toContain("motion-reduce:animate-none");
    expect(dot.querySelector(".bg-emerald-500")).toBeTruthy();
  });

  test("red dot when live sync is enabled but the connection is down", async () => {
    live = { ...LIVE_IDLE, enabled: true, connection: "reconnecting" };
    renderTitle();

    const dot = await screen.findByTitle("Sinkronisasi langsung terputus");
    expect(dot.querySelector(".bg-destructive")).toBeTruthy();
    expect(dot.querySelector(".bg-emerald-500")).toBeNull();
  });
});
