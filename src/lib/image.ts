import {
  exists,
  mkdir,
  writeFile,
  readFile,
  remove,
  stat,
  BaseDirectory,
} from "@tauri-apps/plugin-fs";
import * as path from "@tauri-apps/api/path";
import { invoke } from "@tauri-apps/api/core";
import { Effect } from "effect";
import { ArrayBufferError, IOError, InvokeError } from "./effect-error";
import { log } from "./log";
import { notifyImageChanged } from "./image-events";
import type { Mime } from "~/services/product";

/** What a written picture ended up as: the file key the row must carry. */
export type StoredImage = { name: string; mime: Mime };

/** Whether the file behind an image row is usable on this device. */
export type ImageFileHealth = "ok" | "missing" | "broken";

const HASHED_FILE_NAME = /^([0-9a-f]{64})\.[a-z0-9]+$/;

/**
 * Writes a picked file, then hands it to the optimizer.
 *
 * The bytes go through the fs plugin (raw, one call) and the *conversion* goes
 * through Rust (`image_adopt` in `src-tauri/src/image_opt.rs`): WebP encoding needs
 * libwebp, which the webview does not have — `canvas.toBlob("image/webp")` silently
 * answers PNG under WebKitGTK, so a webview-side encoder is not one this app can
 * test or trust.
 *
 * The name that comes back is **not** `fileKey`: the picture is stored under a hash
 * of the bytes that were actually written, so two identical pictures land on one
 * file and a row can always be checked against its own content. Every caller must
 * commit the returned name and mime, not the ones it passed in — a row pointing at
 * `fileKey` after the adopt would name a file that is no longer there.
 */
function save(file: File, fileKey: string, mimeType: Mime) {
  return Effect.gen(function* () {
    const checkExist = yield* Effect.tryPromise({
      try: () =>
        exists("images", {
          baseDir: BaseDirectory.AppData,
        }),
      catch: (error) => new IOError(error, "Gagal membaca folder images"),
    });
    if (!checkExist) {
      yield* Effect.tryPromise({
        try: () =>
          mkdir("images", {
            baseDir: BaseDirectory.AppData,
            recursive: true,
          }),
        catch: (error) => new IOError(error, "Gagal membuat folder images"),
      });
    }
    const arrayBuffer = yield* Effect.tryPromise({
      try: () => file.arrayBuffer(),
      catch: (e) => new ArrayBufferError(e),
    });
    const data = new Uint8Array(arrayBuffer);
    yield* Effect.tryPromise({
      try: () =>
        writeFile(`images/${fileKey}`, data, {
          baseDir: BaseDirectory.AppData,
        }),
      catch: (e) => new IOError(e, "Gagal menyimpan file"),
    });

    // The draft name is the pick's; the stored name is the content's. Rust unlinks
    // the draft once the stored file is safely on disk.
    const stored = yield* Effect.tryPromise({
      try: () => invoke<StoredImage>("image_adopt", { name: fileKey, mime: mimeType }),
      catch: (e) => {
        log.error(e instanceof Error ? e : new Error(String(e)));
        return new InvokeError({
          message: typeof e === "string" ? e : "Gagal mengoptimalkan gambar",
        });
      },
    });
    // The final name is the content-addressed file the row will name. Announce
    // it so any mounted viewer of that file re-reads the new bytes.
    notifyImageChanged(stored.name);
    return stored;
  });
}

/**
 * The SHA-256 a content-addressed name already carries, or `null` for a legacy
 * name that makes no claim about its bytes.
 */
function claimedDigest(fileKey: string): string | null {
  return HASHED_FILE_NAME.exec(fileKey)?.[1] ?? null;
}

/** True when the bytes start with the signature of one of the gallery's formats. */
function hasImageMagic(bytes: Uint8Array): boolean {
  const webp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  const png =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return webp || png || jpeg;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Reads `images/<fileKey>` and reports whether this device can still use it.
 *
 * Missing and corrupt are separate outcomes for the log, but both mean the same
 * to the caller: the row's local copy cannot be trusted. A content-addressed
 * name is checked against the bytes it claims; any other name only has its image
 * signature checked, since it makes no digest claim.
 */
function inspect(fileKey: string) {
  return Effect.gen(function* () {
    const pathname = yield* Effect.tryPromise({
      try: () => path.join("images", fileKey),
      catch: (e) => new IOError(e, "Gagal menggabungkan path images dengan nama file"),
    });
    const read = yield* Effect.tryPromise({
      try: () =>
        readFile(pathname, {
          baseDir: BaseDirectory.AppData,
        }),
      catch: (e) => new IOError(e, "Gagal membaca gambar"),
    }).pipe(Effect.either);
    if (read._tag === "Left") return "missing" as const;
    const bytes = read.right;
    if (bytes.byteLength === 0 || !hasImageMagic(bytes)) return "broken" as const;
    const claimed = claimedDigest(fileKey);
    if (claimed !== null) {
      const actual = yield* Effect.tryPromise({
        try: () => sha256Hex(bytes),
        catch: (e) => new IOError(e, "Gagal memeriksa gambar"),
      }).pipe(Effect.orElseSucceed(() => null));
      // A runtime without WebCrypto cannot disprove the name; the image signature
      // above is still a check, and a false "broken" would re-fetch every picture.
      if (actual !== null && actual !== claimed) return "broken" as const;
    }
    return "ok" as const;
  }).pipe(Effect.catchAll(() => Effect.succeed("missing" as const)));
}

/**
 * `fileKey` is the image's `image_name` as stored in the DB, which is what
 * `save` writes to. It is NOT the row id (`image_id`) - readers and deleters must
 * pass `image_name`, otherwise they look for a file that was never written.
 */
function load(fileKey: string, mimeType: Mime) {
  return Effect.gen(function* () {
    const pathname = yield* Effect.tryPromise({
      try: () => path.join("images", fileKey),
      catch: (e) => new IOError(e, "Gagal menggabungkan path images dengan nama file"),
    });
    const image = yield* Effect.tryPromise({
      try: () =>
        readFile(pathname, {
          baseDir: BaseDirectory.AppData,
        }),
      catch: (e) => new IOError(e, "Gagal membaca gambar"),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const blob = new Blob([image as any], { type: mimeType });
    const objectURL = URL.createObjectURL(blob);
    return objectURL;
  });
}

function del(fileKey: string) {
  return Effect.gen(function* () {
    const pathname = yield* Effect.tryPromise({
      try: () => path.join("images", fileKey),
      catch: (e) => new IOError(e, "Gagal menggabungkan path images dengan nama file"),
    });
    yield* Effect.tryPromise({
      try: () =>
        remove(pathname, {
          baseDir: BaseDirectory.AppData,
        }),
      catch: (e) => new IOError(e, "Gagal membaca gambar"),
    });
    notifyImageChanged(fileKey);
  });
}

/**
 * The size of an image file on disk, in bytes.
 *
 * `fileKey` is the row's `image_name`, like every other reader here. The one
 * caller (`services/sync/blob.ts`) totals it to say how many bytes an upload
 * pass will move — the sync service otherwise only ever learns a file's size
 * from the server, after the fact.
 *
 * Fails like `load` does when the file is not there. That is not an error at the
 * call site: a pulled row names bytes that may only ever have lived on the
 * device that produced them, and the upload answers `local_missing` for exactly
 * that case.
 */
function size(fileKey: string) {
  return Effect.gen(function* () {
    const pathname = yield* Effect.tryPromise({
      try: () => path.join("images", fileKey),
      catch: (e) => new IOError(e, "Gagal menggabungkan path images dengan nama file"),
    });
    return yield* Effect.tryPromise({
      try: async () => (await stat(pathname, { baseDir: BaseDirectory.AppData })).size,
      catch: (e) => new IOError(e, "Gagal membaca ukuran gambar"),
    });
  });
}

export const image = {
  save,
  load,
  del,
  size,
  inspect,
} as const;
