import { afterEach, describe, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { useIsPhone, useMediaQuery } from "./use-media-query";

const original = window.matchMedia;

afterEach(() => {
  window.matchMedia = original;
});

function stubMatchMedia(matches: boolean) {
  let listener: (() => void) | null = null;
  let current = matches;
  const media = {
    get matches() {
      return current;
    },
    media: "(max-width: 39.999rem)",
    onchange: null,
    addEventListener: (_type: string, next: () => void) => {
      listener = next;
    },
    removeEventListener: () => {
      listener = null;
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  window.matchMedia = (() => media) as typeof window.matchMedia;
  return {
    change(next: boolean) {
      current = next;
      listener?.();
    },
  };
}

describe("useMediaQuery", () => {
  test("reads the current query and follows changes", () => {
    const media = stubMatchMedia(true);
    const { result } = renderHook(() => useMediaQuery("(max-width: 39.999rem)"));

    expect(result.current).toBe(true);
    act(() => media.change(false));
    expect(result.current).toBe(false);
  });

  test("useIsPhone uses the phone breakpoint and returns false without matchMedia", () => {
    stubMatchMedia(true);
    expect(renderHook(() => useIsPhone()).result.current).toBe(true);

    // @ts-expect-error simulate an environment without matchMedia
    window.matchMedia = undefined;
    expect(renderHook(() => useIsPhone()).result.current).toBe(false);
  });
});
