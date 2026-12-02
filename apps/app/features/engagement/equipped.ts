// What the player has equipped: one block skin and one Pip hat. game-core only knows what is owned (inventory), so
// the choice is a local preference. It is kept on this device; owning the item is checked again every time it is used.
import { useSyncExternalStore } from 'react';
import type { PlayerState } from '@stackopolis/game-core/core';
import { getItem, setItem } from '../../platform/storage';

export interface Equipped {
  skin: string | null;
  hat: string | null;
}

export const NOTHING_EQUIPPED: Equipped = { skin: null, hat: null };
export const EQUIPPED_KEY = 'stackopolis.equipped.v1';

export function parseEquipped(raw: string | null): Equipped {
  if (!raw) return NOTHING_EQUIPPED;
  try {
    const v = JSON.parse(raw) as Partial<Equipped>;
    return { skin: typeof v.skin === 'string' ? v.skin : null, hat: typeof v.hat === 'string' ? v.hat : null };
  } catch {
    return NOTHING_EQUIPPED;
  }
}

const SKIN = /^skin\./;
const HAT = /^hat\./;

/** The equipped ids that the player really owns. A skin or hat that is not owned (any more) is ignored. */
export function effectiveEquipped(equipped: Equipped, state: Pick<PlayerState, 'inventory'>): Equipped {
  return {
    skin: equipped.skin && SKIN.test(equipped.skin) && state.inventory[equipped.skin] ? equipped.skin : null,
    hat: equipped.hat && HAT.test(equipped.hat) && state.inventory[equipped.hat] ? equipped.hat : null,
  };
}

/** Toggle: equipping the item that is already equipped takes it off. Only owned skins and hats can be equipped. */
export function toggleEquip(current: Equipped, itemId: string, state: Pick<PlayerState, 'inventory'>): Equipped {
  const kind = SKIN.test(itemId) ? 'skin' : HAT.test(itemId) ? 'hat' : null;
  if (!kind || !state.inventory[itemId]) return current;
  return { ...current, [kind]: current[kind] === itemId ? null : itemId };
}

export function createEquippedStore(storage: { get(): Promise<string | null>; set(v: string): Promise<void> }) {
  let value: Equipped = NOTHING_EQUIPPED;
  let loaded: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const load = () =>
    (loaded ??= storage.get().then((raw) => {
      const parsed = parseEquipped(raw);
      if (parsed.skin !== value.skin || parsed.hat !== value.hat) {
        // A choice made while loading wins over the stored one.
        value = value === NOTHING_EQUIPPED ? parsed : value;
        emit();
      }
    }));
  return {
    getSnapshot: () => value,
    subscribe(l: () => void) {
      void load();
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    load,
    set(next: Equipped) {
      value = next;
      emit();
      void storage.set(JSON.stringify(next));
    },
  };
}

export const equippedStore = createEquippedStore({ get: () => getItem(EQUIPPED_KEY), set: (v) => setItem(EQUIPPED_KEY, v) });

export function useEquipped(): Equipped {
  return useSyncExternalStore(equippedStore.subscribe, equippedStore.getSnapshot, equippedStore.getSnapshot);
}
