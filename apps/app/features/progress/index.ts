// The app's progress singleton plus React hooks. Everything works offline: events live in local storage.
import { useSyncExternalStore } from 'react';
import { type GameEvent, type PlayerState } from '@stackopolis/game-core';
import { getItem, setItem } from '../../platform/storage';
import { randomUuid } from '../../platform/uuid';
import { eventRecorded } from '../sync/bridge';
import { content } from '../level/content';
import { appNow } from './clock';
import { buildCurriculum } from './curriculum';
import { createProgressStore, ensureDefaults, type NewEvent } from './store';

export const progress = createProgressStore({ storage: { getItem, setItem }, now: appNow, newId: randomUuid, onRecord: eventRecorded });
export const built = buildCurriculum(content as never);
export const curriculum = built.curriculum;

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
