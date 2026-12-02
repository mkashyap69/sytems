// A tiny seam between the progress store and sync, so the store never imports sync code (or the other way round).
// Sync loads after first paint; events recorded before it registers are held and handed over when it does.
import type { GameEvent } from '@stackopolis/game-core/core';

type Listener = (event: GameEvent) => void;
let listener: Listener | null = null;
let held: GameEvent[] = [];
const HOLD_LIMIT = 500;

/** Sync registers here; every newly recorded event is passed on (earlier ones first). */
export function onEventRecorded(fn: Listener | null): void {
  listener = fn;
  if (fn) {
    const early = held;
    held = [];
    early.forEach(fn);
  }
}
export function eventRecorded(event: GameEvent): void {
  if (listener) listener(event);
  else if (held.length < HOLD_LIMIT) held.push(event);
}
