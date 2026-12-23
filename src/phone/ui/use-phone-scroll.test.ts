import { describe, expect, test } from "bun:test";
import { phoneSlot } from "./use-phone-scroll";

describe("phoneSlot", () => {
  test("canonicalizes params, drops overlay selection and keeps suffixes isolated", () => {
    expect(phoneSlot("/pos", "?stage=payment&draft=b&selected=line-1", "listing")).toBe(
      "/pos?draft=b&stage=payment|listing",
    );
    expect(phoneSlot("/records", "", undefined)).toBe("/records");
    expect(phoneSlot("/records", "?selected=rec-1", "item:rec-1:detail")).toBe(
      "/records|item:rec-1:detail",
    );
    expect(phoneSlot("/products", "?q=kopi&mode=x")).toBe(
      phoneSlot("/products", "?mode=x&q=kopi"),
    );
    expect(phoneSlot("/products", "?q=kopi&q=teh")).toBe("/products?q=kopi&q=teh");
  });
});
