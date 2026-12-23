import { useEffect, useSyncExternalStore } from "react";

let titleOverride: string | null = null;
let backOverride: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getTitleSnapshot() {
  return titleOverride;
}

function getBackSnapshot() {
  return backOverride;
}

export function usePhoneTitle(): string | null {
  return useSyncExternalStore(subscribe, getTitleSnapshot, () => null);
}

export function usePhoneBackOverride(): (() => void) | null {
  return useSyncExternalStore(subscribe, getBackSnapshot, () => null);
}

/** Set a dynamic phone app-bar title (e.g. a pocket name) for the mounted page. */
export function useSetPhoneTitle(title: string | null) {
  useEffect(() => {
    titleOverride = title;
    emit();
    return () => {
      if (titleOverride === title) {
        titleOverride = null;
        emit();
      }
    };
  }, [title]);
}

/** Override the phone app-bar back action for the mounted screen. */
export function useSetPhoneBack(handler: (() => void) | null) {
  useEffect(() => {
    backOverride = handler;
    emit();
    return () => {
      if (backOverride === handler) {
        backOverride = null;
        emit();
      }
    };
  }, [handler]);
}
