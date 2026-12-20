import { describe, expect, test } from "bun:test";
import { stripSyncTokenForBackup } from "./backup";

describe("backup store sanitisation", () => {
  test("removes sync.token while keeping other settings intact", () => {
    const original = {
      "sync.base_url": "https://sync.test",
      "sync.token": "kst_secret",
      "sync.live": { enabled: true },
      theme: "dark",
    };
    const safe = stripSyncTokenForBackup(original);

    expect(safe).toEqual({
      "sync.base_url": "https://sync.test",
      "sync.live": { enabled: true },
      theme: "dark",
    });
    expect("sync.token" in safe).toBe(false);
    // The caller's object is not mutated.
    expect(original["sync.token"]).toBe("kst_secret");
  });
});
