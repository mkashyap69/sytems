// A tiny seam between the progress store and sync, so the store never imports sync code (or the other way round).
import type { GameEvent } from '@stackopolis/game-core';

type Listener = (event: GameEvent) => void;
let listener: Listener | null = null;

/** Sync registers here; every newly recorded event is passed on. */
export function onEventRecorded(fn: Listener | null): void {
  listener = fn;
}
export function eventRecorded(event: GameEvent): void {
  listener?.(event);
}
