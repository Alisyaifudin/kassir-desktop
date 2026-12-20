/**
 * Change notifications for the picture files under `AppData/images/`.
 *
 * A photo is a file on disk, not a row with a URL. Two writers change those
 * files without going through any React state: the sync byte channel downloads
 * a version after its row has already reached the catalogue, and a manual save
 * writes/converts a newly picked file. Without a signal, `useImageUrl` holds the
 * object URL from its first read (or `null` when that first read happened before
 * the bytes arrived), so every viewer keeps showing the old picture or nothing at
 * all.
 *
 * This is deliberately a tiny listener set rather than a service: the hook is a
 * low-level reader that must work outside the app's Effect layer (and in tests
 * that stub `~/lib/image`). A `null` name means "every file may have changed"
 * (for example an optimizer pass that renamed files); a concrete name only wakes
 * the viewers of that file.
 */
export type ImageChangeListener = (name: string | null) => void;

const listeners = new Set<ImageChangeListener>();

/** Announces that `name`'s bytes on disk changed; omit `name` for all files. */
export function notifyImageChanged(name?: string | null): void {
  const changed = name ?? null;
  for (const listener of [...listeners]) {
    try {
      listener(changed);
    } catch {
      // A broken listener must never fail the write that produced the file.
    }
  }
}

/** Subscribes to image-file changes; returns the unsubscribe function. */
export function subscribeImageChanged(listener: ImageChangeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
