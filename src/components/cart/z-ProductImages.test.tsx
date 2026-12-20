import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import { Effect, PubSub, Stream } from "effect";
import { image } from "~/lib/image";
import { offerServiceStub } from "~/integration/service-proxy";
import type { ProductFull } from "~/services/product";
import type { AppService } from "~/services/wiring";
import { ProductImagesDialog } from "./z-ProductImages";

const load = spyOn(image, "load").mockImplementation((name) =>
  Effect.succeed(`blob:${name}`),
);

afterAll(() => {
  load.mockRestore();
});

const baseProduct: ProductFull = {
  id: "p1",
  name: "Kopi Susu",
  note: "",
  flag: 0,
  altNames: [],
  listings: [],
  stock: 0,
  capital: 0,
  maxCapital: 0,
  cover: { id: "i1", productId: "p1", order: 0, name: "first.png", mime: "image/png", updatedAt: 1, syncAt: null },
  updatedAt: 1,
  syncAt: null,
  stocks: [],
  properties: [],
  productNames: [],
  images: [
    { id: "i1", productId: "p1", order: 0, name: "first.png", mime: "image/png", updatedAt: 1, syncAt: null },
  ],
  categoryIds: [],
};

const withSecond: ProductFull = {
  ...baseProduct,
  images: [
    ...baseProduct.images,
    { id: "i2", productId: "p1", order: 1, name: "second.png", mime: "image/png", updatedAt: 2, syncAt: null },
  ],
};

describe("ProductImagesDialog live gallery", () => {
  test("adds a newly synced image row while the viewer is open", async () => {
    const bus = Effect.runSync(PubSub.unbounded<ProductFull[]>({ replay: 1 }));
    Effect.runSync(PubSub.publish(bus, [baseProduct]));
    offerServiceStub({
      service: {
        product: {
          get: {
            changesFull: Stream.fromPubSub(bus),
            byId: () => Effect.succeed(baseProduct),
          },
        },
      } as unknown as AppService,
    });

    render(
      <ProductImagesDialog open onOpenChange={() => undefined} productId="p1" cover={null} />,
    );
    await waitFor(() => expect(screen.getByAltText("Gambar 1 dari 1")).toBeTruthy());

    await act(async () => {
      Effect.runSync(PubSub.publish(bus, [withSecond]));
    });

    await waitFor(() => expect(screen.getByText(/^2 gambar/)).toBeTruthy());
    expect(screen.getByRole("button", { name: "Gambar 2" })).toBeTruthy();
  });
});
