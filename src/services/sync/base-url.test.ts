import { describe, expect, test } from "bun:test";
import {
  HTTPS_REQUIRED_MESSAGE,
  INVALID_BASE_URL_MESSAGE,
  validateBaseUrl,
} from "./base-url";

describe("validateBaseUrl", () => {
  test("allows https and plain http only for local hosts", () => {
    expect(validateBaseUrl("https://sync.contoh.id")).toEqual({ ok: true });
    for (const host of ["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "api.localhost"]) {
      expect(validateBaseUrl(`http://${host}:8877/api`)).toEqual({ ok: true });
    }
    expect(validateBaseUrl("")).toEqual({ ok: true });
  });

  test("rejects non-local http with the required message", () => {
    expect(validateBaseUrl("http://sync.contoh.id")).toEqual({
      ok: false,
      message: HTTPS_REQUIRED_MESSAGE,
    });
    expect(HTTPS_REQUIRED_MESSAGE).toBe(
      "Alamat server harus memakai https. http hanya diizinkan untuk server lokal.",
    );
  });

  test("rejects malformed and non-http(s) addresses", () => {
    for (const value of ["not a url", "ftp://sync.contoh.id", "ws://localhost:8877"]) {
      expect(validateBaseUrl(value)).toEqual({ ok: false, message: INVALID_BASE_URL_MESSAGE });
    }
  });
});
