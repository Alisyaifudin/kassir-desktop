import { SaveError } from "~/components/SaveError";

/**
 * The bottom-left corner of the app shell.
 *
 * `SaveError` — a cart write that failed — has lived in this corner since the
 * POS was written. The sync pill used to be stacked here too, but it is
 * draggable now (its own fixed element), so it no longer needs a container to
 * keep the two from overlapping.
 *
 * The container is not interactive; the banner sets its own pointer behaviour.
 * That keeps the empty corner click-through on every screen.
 */
export function BottomRail() {
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-50">
      <SaveError />
    </div>
  );
}
