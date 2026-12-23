import { useEffect, useSyncExternalStore } from "react";

let override: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return override;
}

export function usePhoneTitle(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

/** Set a dynamic phone app-bar title (e.g. a pocket name) for the mounted page. */
export function useSetPhoneTitle(title: string | null) {
  useEffect(() => {
    override = title;
    emit();
    return () => {
      if (override === title) {
        override = null;
        emit();
      }
    };
  }, [title]);
}
