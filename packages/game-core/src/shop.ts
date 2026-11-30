import { FREEZE_COST_BYTES, MAX_FREEZES } from './streak';
import type { PlayerState } from './types';

/** Cosmetic only: nothing here changes XP, Bytes earned, hints or sim results. */
export type ShopCategory = 'freeze' | 'block-skin' | 'pip-hat';

export interface ShopItem {
  id: string;
  category: ShopCategory;
  title: string;
  /** Plain-words description. */
  description: string;
  priceBytes: number;
}

export const SHOP_FREEZE_ID = 'streak-freeze';

export const SHOP_ITEMS: readonly ShopItem[] = [
  {
    id: SHOP_FREEZE_ID,
    category: 'freeze',
    title: 'Streak Freeze',
    description: 'Protects one missed day. You can hold up to 2.',
    priceBytes: FREEZE_COST_BYTES,
  },
  { id: 'skin.sandstone', category: 'block-skin', title: 'Sandstone blocks', description: 'Warm sandy blocks for your town.', priceBytes: 60 },
  { id: 'skin.brick', category: 'block-skin', title: 'Red brick blocks', description: 'Classic brick-red blocks.', priceBytes: 120 },
  { id: 'skin.glass', category: 'block-skin', title: 'Glass blocks', description: 'Clear blocks with a soft shine.', priceBytes: 200 },
  { id: 'skin.neon', category: 'block-skin', title: 'Night-light blocks', description: 'Blocks that glow after dark.', priceBytes: 300 },
  { id: 'hat.beret', category: 'pip-hat', title: 'Beret', description: 'A small blue beret for Pip.', priceBytes: 40 },
  { id: 'hat.hardhat', category: 'pip-hat', title: 'Hard hat', description: 'Pip on the building site.', priceBytes: 80 },
  { id: 'hat.chef', category: 'pip-hat', title: 'Chef hat', description: 'For the lemonade stand days.', priceBytes: 80 },
  { id: 'hat.crown', category: 'pip-hat', title: 'Tiny crown', description: 'Pip, mayor of the town.', priceBytes: 250 },
];

const BY_ID = new Map(SHOP_ITEMS.map((i) => [i.id, i]));

export function shopItem(id: string): ShopItem | undefined {
  return BY_ID.get(id);
}

export type PurchaseCheck = { ok: true; item: ShopItem } | { ok: false; reason: 'unknown-item' | 'not-enough-bytes' | 'already-owned' | 'freeze-cap' };

/** Single source of truth for whether a purchase is valid; the reducer and the UI both use it. */
export function canPurchase(state: PlayerState, itemId: string): PurchaseCheck {
  const item = BY_ID.get(itemId);
  if (!item) return { ok: false, reason: 'unknown-item' };
  if (item.category === 'freeze') {
    if (state.freezes >= MAX_FREEZES) return { ok: false, reason: 'freeze-cap' };
  } else if (state.inventory[item.id]) {
    return { ok: false, reason: 'already-owned' };
  }
  if (state.bytes < item.priceBytes) return { ok: false, reason: 'not-enough-bytes' };
  return { ok: true, item };
}

/** Apply a validated purchase. Returns the same state object when invalid. */
export function applyPurchase(state: PlayerState, itemId: string): PlayerState {
  const check = canPurchase(state, itemId);
  if (!check.ok) return state;
  const { item } = check;
  const bytes = state.bytes - item.priceBytes;
  if (item.category === 'freeze') return { ...state, bytes, freezes: state.freezes + 1 };
  return { ...state, bytes, inventory: { ...state.inventory, [item.id]: true } };
}
