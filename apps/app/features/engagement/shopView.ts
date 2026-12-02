// Shop, the pure parts: rows with owned and affordable state, and plain-words reasons. No React.
import { canPurchase, MAX_FREEZES, SHOP_ITEMS, type PlayerState, type ShopCategory, type ShopItem } from '@stackopolis/game-core/core';
import type { Equipped } from './equipped';
import { t } from '../i18n';

export interface ShopRow {
  item: ShopItem;
  /** Cosmetics: owned. Freezes can be bought again, so they are never "owned". */
  owned: boolean;
  equipped: boolean;
  canBuy: boolean;
  /** Plain words why not, or null when it can be bought. */
  reason: string | null;
  /** For the freeze: "You hold 1 of 2". */
  holding: string | null;
}

export function purchaseReason(state: Pick<PlayerState, 'bytes'>, check: ReturnType<typeof canPurchase>, price: number): string | null {
  if (check.ok) return null;
  switch (check.reason) {
    case 'not-enough-bytes': {
      const need = Math.max(1, price - state.bytes);
      return t('community.shop.needBytes', { need });
    }
    case 'already-owned':
      return t('community.shop.alreadyOwned');
    case 'freeze-cap':
      return t('community.shop.freezeCap', { max: MAX_FREEZES });
    case 'unknown-item':
      return t('community.shop.unknownItem');
  }
}

export function shopRows(state: PlayerState, equipped: Equipped): ShopRow[] {
  return SHOP_ITEMS.map((item) => {
    const check = canPurchase(state, item.id);
    const owned = item.category !== 'freeze' && !!state.inventory[item.id];
    return {
      item,
      owned,
      equipped: equipped.skin === item.id || equipped.hat === item.id,
      canBuy: check.ok,
      reason: owned ? null : purchaseReason(state, check, item.priceBytes),
      holding: item.category === 'freeze' ? `You hold ${state.freezes} of ${MAX_FREEZES}` : null,
    };
  });
}

export const CATEGORY_TITLE: Record<ShopCategory, string> = {
  freeze: 'Streak protection',
  'block-skin': 'Block skins',
  'pip-hat': 'Hats for Pip',
};
export const CATEGORY_ORDER: readonly ShopCategory[] = ['freeze', 'block-skin', 'pip-hat'];

export function rowsByCategory(rows: readonly ShopRow[]): { category: ShopCategory; title: string; rows: ShopRow[] }[] {
  return CATEGORY_ORDER.map((category) => ({ category, title: CATEGORY_TITLE[category], rows: rows.filter((r) => r.item.category === category) })).filter((g) => g.rows.length > 0);
}
