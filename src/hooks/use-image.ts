import { useEffect, useState } from "react";
import { Effect } from "effect";
import { image } from "~/lib/image";
import { subscribeImageChanged } from "~/lib/image-events";
import type { Mime } from "~/services/product";

/**
 * Resolves a stored image file to an object URL; revokes it on unmount.
 *
 * A file on disk can change after this hook has already read it: sync downloads
 * a row's bytes after the row reaches the catalogue, and a manual save/import
 * writes or replaces a file. Both announce through `image-events`; the hook
 * re-reads the file then, so a viewer that first loaded before the bytes arrived
 * (or loaded an older version) shows the newest picture without remounting.
 */
export function useImageUrl(name: string | null, mime: Mime | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (name === null || mime === null) return;
    return subscribeImageChanged((changed) => {
      if (changed === null || changed === name) {
        setRevision((current) => current + 1);
      }
    });
  }, [name, mime]);

  useEffect(() => {
    if (name === null || mime === null) {
      setUrl(null);
      return;
    }

    let active = true;
    let created: string | null = null;
    // Do not keep a revoked/stale URL on screen while the new bytes are read.
    setUrl(null);

    Effect.runPromise(image.load(name, mime))
      .then((next) => {
        if (active) {
          created = next;
          setUrl(next);
        } else {
          URL.revokeObjectURL(next);
        }
      })
      .catch(() => {
        if (active) setUrl(null);
      });

    return () => {
      active = false;
      if (created !== null) URL.revokeObjectURL(created);
    };
  }, [name, mime, revision]);

  return url;
}
