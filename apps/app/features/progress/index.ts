// The app's progress singleton plus React hooks. Everything works offline: events live in local storage.
import { useSyncExternalStore } from 'react';
import { type GameEvent, type PlayerState } from '@stackopolis/game-core/core';
import { getItem, removeItem, setItem } from '../../platform/storage';
import { randomUuid } from '../../platform/uuid';
import { eventRecorded } from '../sync/bridge';
import { isCapstoneLevel } from '../level/capstone';
import { contentIndex } from '../level/content';
import { appNow } from './clock';
import { createProfileSlots } from './namespace';
import { worldSizesOf } from './worlds';
import { buildCurriculum } from './curriculum';
import { createProgressStore, ensureDefaults, type NewEvent } from './store';

// The log on screen is the signed-in player's own (see namespace.ts); a restart reopens the one used last.
const slotStorage = { getItem, setItem, removeItem };
const slots = createProfileSlots({ storage: slotStorage, store: { flush: () => progress.flush(), useKey: (k) => progress.useKey(k) } });
export const progress = createProgressStore({
  storage: { getItem, setItem },
  now: appNow,
  newId: randomUuid,
  onRecord: eventRecorded,
  resolveKey: () => slots.activeKey(),
  replayOptions: { worldSizes: worldSizesOf(contentIndex.level) },
});
export const profileSlots = slots;
export const built = buildCurriculum(contentIndex as never);
export const curriculum = built.curriculum;
/** Levels a tested-out chapter does not skip: capstones and bosses must be played (docs/02 section 6). */
export const neverTestedOut: ReadonlySet<string> = new Set(
  Object.values(contentIndex.level)
    .filter((l) => isCapstoneLevel(l.id, l.chapter, contentIndex.world[l.world]?.chapters.find((c) => c.id === l.chapter)?.title, { capstone: l.capstone, boss: l.boss }))
    .map((l) => l.id),
);

let started = false;
function start() {
  if (started) return;
  started = true;
  void progress.load().then(() => ensureDefaults(progress, -new Date().getTimezoneOffset()));
}

function subscribe(l: () => void) {
  start();
  return progress.subscribe(l);
}

export interface PlayerView {
  ready: boolean;
  state: PlayerState;
  events: readonly GameEvent[];
  /** Epoch ms, taken when the snapshot changed. */
  now: number;
}

let cached: { snap: unknown; view: PlayerView } | null = null;
function getView(): PlayerView {
  const snap = progress.getSnapshot();
  if (!cached || cached.snap !== snap) cached = { snap, view: { ready: snap.ready, state: snap.state, events: snap.events, now: progress.now() } };
  return cached.view;
}

export function usePlayer(): PlayerView {
  return useSyncExternalStore(subscribe, getView, getView);
}

export function record(event: NewEvent): GameEvent {
  start();
  return progress.record(event);
}
