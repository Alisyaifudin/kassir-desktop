import { describe, expect, test } from "bun:test";
import {
  layoutSankey,
  SANKEY_LABEL_SLOT,
  SANKEY_MIN_FLOW_HEIGHT,
  type SankeyCategoryInput,
} from "./layout";

function category(
  id: string,
  incoming: number,
  outcoming: number,
  order = 0,
): SankeyCategoryInput {
  return { id, name: `Kategori ${id}`, order, incoming, outcoming };
}

function centers(nodes: { centerY: number }[]): number[] {
  return nodes.map((node) => node.centerY).sort((a, b) => a - b);
}

describe("Sankey layout", () => {
  test("category labels always have room for their slot, even for tiny values", () => {
    const categories = [
      category("big", 1_000_000, 0, 1),
      ...Array.from({ length: 20 }, (_, index) =>
        category(`tiny-${index}`, index % 2 === 0 ? 1 : 0, index % 2 === 0 ? 0 : 1, index + 2),
      ),
    ];
    const layout = layoutSankey(categories);

    for (const nodes of [layout.leftNodes, layout.rightNodes]) {
      const sorted = centers(nodes);
      for (let index = 1; index < sorted.length; index += 1) {
        expect(sorted[index]! - sorted[index - 1]!).toBeGreaterThanOrEqual(SANKEY_LABEL_SLOT);
      }
    }
    // The chart grows instead of squeezing labels on top of each other.
    expect(layout.height).toBeGreaterThan(20 * SANKEY_LABEL_SLOT);
  });

  test("income flows into Masuk, then Keluar, then the expense targets", () => {
    const layout = layoutSankey([
      category("a", 60_000, 0, 1),
      category("b", 40_000, 0, 2),
      category("c", 0, 25_000, 3),
      category("both", 10_000, 5_000, 0),
    ]);

    expect(layout.incomingTotal).toBe(110_000);
    expect(layout.outcomingTotal).toBe(30_000);
    expect(layout.external).toBe(0);
    // Income exceeds expenses: only the spent part reaches Keluar, and the
    // leftover leaves Masuk as a `Sisa` target.
    expect(layout.remaining).toBe(80_000);
    expect(layout.remainingNode?.amount).toBe(80_000);
    expect(layout.rightNodes.find((node) => node.name === "Sisa")).toBeUndefined();
    expect(layout.midNodes?.masuk.total).toBe(110_000);
    expect(layout.midNodes?.keluar.total).toBe(30_000);
    expect(layout.total).toBe(110_000);

    const sourceLinks = layout.links.filter((link) => link.kind === "source");
    const targetLinks = layout.links.filter((link) => link.kind === "target");
    const remainingLink = layout.links.filter((link) => link.kind === "remaining");
    const transfer = layout.links.filter((link) => link.kind === "transfer");
    expect(sourceLinks.reduce((sum, link) => sum + link.amount, 0)).toBe(110_000);
    expect(targetLinks.reduce((sum, link) => sum + link.amount, 0)).toBe(30_000);
    expect(remainingLink).toHaveLength(1);
    expect(remainingLink[0]!.amount).toBe(80_000);
    expect(transfer).toHaveLength(1);
    expect(transfer[0]!.amount).toBe(30_000);
  });

  test("out > in adds Eksternal as an income source and balances the graph", () => {
    const layout = layoutSankey([
      category("a", 40_000, 0, 1),
      category("b", 0, 100_000, 2),
    ]);

    expect(layout.external).toBe(60_000);
    expect(layout.remaining).toBe(0);
    expect(layout.leftNodes.find((node) => node.name === "Eksternal")?.amount).toBe(60_000);
    expect(layout.remainingNode).toBeNull();
    expect(layout.total).toBe(100_000);
    expect(layout.midNodes?.masuk.total).toBe(40_000);
    expect(layout.midNodes?.keluar.total).toBe(100_000);

    const sourceLinks = layout.links.filter((link) => link.kind === "source");
    const externalLink = layout.links.filter((link) => link.kind === "external");
    const targetLinks = layout.links.filter((link) => link.kind === "target");
    const transfer = layout.links.filter((link) => link.kind === "transfer");
    expect(sourceLinks.reduce((sum, link) => sum + link.amount, 0)).toBe(40_000);
    expect(externalLink).toHaveLength(1);
    expect(externalLink[0]!.amount).toBe(60_000);
    expect(transfer).toHaveLength(1);
    expect(transfer[0]!.amount).toBe(40_000);
    expect(targetLinks.reduce((sum, link) => sum + link.amount, 0)).toBe(100_000);
  });

  test("a one-rupiah category still gets a visible ribbon and bar", () => {
    const layout = layoutSankey([
      category("big", 131_972_000, 0, 1),
      category("admin", 8_010, 0, 2),
      category("rounding", 1_000, 0, 3),
      category("beli", 118_534_809, 0, 4),
      category("ppn", 2_291_099, 0, 5),
      category("ongkir", 85_000, 0, 6),
    ]);

    for (const link of layout.links) {
      expect(link.sourceY1 - link.sourceY0).toBeGreaterThanOrEqual(
        SANKEY_MIN_FLOW_HEIGHT - 0.001,
      );
      expect(link.targetY1 - link.targetY0).toBeGreaterThanOrEqual(
        SANKEY_MIN_FLOW_HEIGHT - 0.001,
      );
    }
    for (const node of [...layout.leftNodes, ...layout.rightNodes]) {
      expect(node.height).toBeGreaterThanOrEqual(SANKEY_MIN_FLOW_HEIGHT - 0.001);
    }
  });

  test("Sisa sits below Keluar with a gap instead of touching it", () => {
    const layout = layoutSankey([category("a", 100_000, 0, 1), category("b", 0, 60_000, 2)]);
    const masuk = layout.midNodes?.masuk;
    const keluar = layout.midNodes?.keluar;
    const sisa = layout.remainingNode;
    expect(masuk).toBeDefined();
    expect(keluar).toBeDefined();
    expect(sisa).toBeDefined();
    expect(sisa!.y).toBeGreaterThan(keluar!.y + keluar!.height);
    expect(keluar!.y + keluar!.height - sisa!.y).toBeLessThan(0);
  });

  test("an empty report is an empty layout, not a division by zero", () => {
    const layout = layoutSankey([]);
    expect(layout.total).toBe(0);
    expect(layout.midNodes).toBeNull();
    expect(layout.rightNodes).toEqual([]);
    expect(layout.leftNodes).toEqual([]);
    expect(layout.links).toEqual([]);
  });
});
