import { FREEZE_COST_BYTES, MAX_FREEZES, SHOP_FREEZE_ID, SHOP_ITEMS, initialState, reduce, type GameEvent, type PlayerState } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { createEquippedStore, effectiveEquipped, parseEquipped, toggleEquip, NOTHING_EQUIPPED } from './equipped';
import { rowsByCategory, shopRows } from './shopView';
import { skinColor, skinStyle } from '../city/skin';

const rich = (bytes: number, extra: Partial<PlayerState> = {}): PlayerState => ({ ...initialState(), bytes, ...extra });
const buy = (s: PlayerState, itemId: string): PlayerState => reduce(s, { id: `p-${itemId}-${s.bytes}`, at: 1, type: 'ShopPurchased', itemId } as GameEvent);
const row = (s: PlayerState, id: string) => shopRows(s, NOTHING_EQUIPPED).find((r) => r.item.id === id)!;

describe('shop rows', () => {
  it('lists every item once, grouped freeze, skins, hats', () => {
    const rows = shopRows(initialState(), NOTHING_EQUIPPED);
    expect(rows.map((r) => r.item.id)).toEqual(SHOP_ITEMS.map((i) => i.id));
    expect(rowsByCategory(rows).map((g) => g.category)).toEqual(['freeze', 'block-skin', 'pip-hat']);
  });
  it('too few Bytes: cannot buy, and says how many more in plain words', () => {
    const r = row(rich(FREEZE_COST_BYTES - 10), SHOP_FREEZE_ID);
    expect(r.canBuy).toBe(false);
    expect(r.reason).toBe('You need 10 more Bytes.');
    expect(row(rich(59), 'skin.sandstone').reason).toBe('You need 1 more Byte.');
  });
  it('enough Bytes: can buy, no reason', () => {
    const r = row(rich(60), 'skin.sandstone');
    expect(r).toMatchObject({ canBuy: true, reason: null, owned: false });
  });
  it('buying a freeze costs Bytes and adds one; the cap is explained', () => {
    let s = buy(rich(200), SHOP_FREEZE_ID);
    expect(s).toMatchObject({ bytes: 200 - FREEZE_COST_BYTES, freezes: 1 });
    s = buy(s, SHOP_FREEZE_ID);
    expect(s.freezes).toBe(MAX_FREEZES);
    const r = row(s, SHOP_FREEZE_ID);
    expect(r.canBuy).toBe(false);
    expect(r.reason).toMatch(/most freezes allowed/);
    expect(r.holding).toBe(`You hold ${MAX_FREEZES} of ${MAX_FREEZES}`);
  });
  it('a cosmetic bought once is owned and cannot be bought again', () => {
    const s = buy(rich(100), 'hat.beret');
    const r = row(s, 'hat.beret');
    expect(r).toMatchObject({ owned: true, canBuy: false });
    expect(s.bytes).toBe(60);
    expect(buy(s, 'hat.beret').bytes).toBe(60);
  });
});

describe('equipping', () => {
  const owned = rich(0, { inventory: { 'skin.brick': true, 'hat.crown': true } });
  it('only owned skins and hats can be equipped, one of each, and the same tap takes it off', () => {
    expect(toggleEquip(NOTHING_EQUIPPED, 'skin.glass', owned)).toEqual(NOTHING_EQUIPPED);
    expect(toggleEquip(NOTHING_EQUIPPED, SHOP_FREEZE_ID, owned)).toEqual(NOTHING_EQUIPPED);
    const a = toggleEquip(NOTHING_EQUIPPED, 'skin.brick', owned);
    const b = toggleEquip(a, 'hat.crown', owned);
    expect(b).toEqual({ skin: 'skin.brick', hat: 'hat.crown' });
    expect(toggleEquip(b, 'skin.brick', owned)).toEqual({ skin: null, hat: 'hat.crown' });
  });
  it('a stored choice that is not owned (another player, another log) is ignored', () => {
    expect(effectiveEquipped({ skin: 'skin.brick', hat: 'hat.crown' }, initialState())).toEqual(NOTHING_EQUIPPED);
    expect(effectiveEquipped({ skin: 'skin.brick', hat: 'skin.brick' }, owned)).toEqual({ skin: 'skin.brick', hat: null });
    expect(shopRows(owned, { skin: 'skin.brick', hat: null }).find((r) => r.item.id === 'skin.brick')!.equipped).toBe(true);
  });
  it('parses stored text defensively', () => {
    expect(parseEquipped(null)).toEqual(NOTHING_EQUIPPED);
    expect(parseEquipped('{bad')).toEqual(NOTHING_EQUIPPED);
    expect(parseEquipped('{"skin":"skin.brick","hat":5}')).toEqual({ skin: 'skin.brick', hat: null });
  });
  it('the store loads, saves and notifies', async () => {
    let saved = '';
    const store = createEquippedStore({ get: async () => '{"skin":"skin.neon","hat":null}', set: async (v) => void (saved = v) });
    let calls = 0;
    store.subscribe(() => calls++);
    await store.load();
    expect(store.getSnapshot().skin).toBe('skin.neon');
    store.set({ skin: null, hat: 'hat.chef' });
    expect(JSON.parse(saved)).toEqual({ skin: null, hat: 'hat.chef' });
    expect(calls).toBeGreaterThanOrEqual(2);
  });
});

describe('block skins', () => {
  it('no skin leaves colours alone', () => {
    expect(skinColor('#5B8DEF', null)).toBe('#5B8DEF');
    expect(skinColor('#5B8DEF', 'skin.unknown')).toBe('#5B8DEF');
  });
  it('a skin changes colours but keeps a valid hex, and dark stays darker than light', () => {
    for (const id of ['skin.sandstone', 'skin.brick', 'skin.glass', 'skin.neon']) {
      const dark = skinColor('#3B3550', id);
      const light = skinColor('#F6E7C8', id);
      expect(dark).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark).not.toBe('#3B3550');
      const lum = (c: string) => parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16);
      expect(lum(dark)).toBeLessThan(lum(light));
    }
    expect(skinStyle('skin.glass')!.opacity).toBeLessThan(1);
    expect(skinStyle('skin.neon')!.glow).toBeGreaterThan(0);
  });
  it('every shop skin has a style', () => {
    for (const i of SHOP_ITEMS.filter((x) => x.category === 'block-skin')) expect(skinStyle(i.id)).not.toBeNull();
  });
});
