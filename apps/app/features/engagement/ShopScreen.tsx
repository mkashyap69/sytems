import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { canPurchase, FREEZE_COST_BYTES, SHOP_FREEZE_ID } from '@stackopolis/game-core/core';
import { skinColor, skinStyle } from '../city/skin';
import { record, usePlayer } from '../progress';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { equippedStore, toggleEquip, useEquipped } from './equipped';
import { ScreenFrame } from './ScreenFrame';
import { purchaseReason, rowsByCategory, shopRows, type ShopRow } from './shopView';
import { t } from '../i18n';

/** Three little blocks in the skin's colours, so you see what the town will look like. */
function SkinPreview({ id }: { id: string }) {
  const s = skinStyle(id);
  const base = ['#5B8DEF', '#F59E4B', '#F4A9C4'];
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {base.map((b) => (
        <View key={b} style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: skinColor(b, id), opacity: s ? Math.max(0.6, s.opacity) : 1, borderBottomWidth: 4, borderBottomColor: 'rgba(0,0,0,0.2)', borderWidth: s && s.glow > 0 ? 1 : 0, borderColor: '#35E0C6' }} />
      ))}
    </View>
  );
}

const HAT_LOOK: Record<string, { color: string; wide: number; tall: number; round?: boolean }> = {
  'hat.beret': { color: '#2563EB', wide: 38, tall: 12, round: true },
  'hat.hardhat': { color: '#F5B700', wide: 36, tall: 18, round: true },
  'hat.chef': { color: '#FFFFFF', wide: 28, tall: 30, round: true },
  'hat.crown': { color: '#F5B700', wide: 34, tall: 16 },
};

/** A small drawing of the hat on a Pip block. */
function HatPreview({ id }: { id: string }) {
  const h = HAT_LOOK[id];
  return (
    <View style={{ alignItems: 'center', width: 52 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {h && <View style={{ width: h.wide, height: h.tall, backgroundColor: h.color, borderWidth: 1, borderColor: 'rgba(0,0,0,0.25)', borderTopLeftRadius: h.round ? h.tall : 4, borderTopRightRadius: h.round ? h.tall : 4, marginBottom: -1 }} />}
      <View style={{ width: 30, height: 24, borderRadius: 7, backgroundColor: '#F7F7F2', borderWidth: 1, borderColor: C.line, borderBottomWidth: 4 }} />
    </View>
  );
}

export function ShopScreen() {
  const { state } = usePlayer();
  const equipped = useEquipped();
  const [message, setMessage] = useState('');
  const rows = useMemo(() => shopRows(state, equipped), [state, equipped]);
  const groups = rowsByCategory(rows);

  const buy = (row: ShopRow) => {
    // The same check the reducer uses, so the screen and the game rules cannot disagree.
    const check = canPurchase(state, row.item.id);
    if (!check.ok) {
      setMessage(purchaseReason(state, check, row.item.priceBytes) ?? 'That cannot be bought right now.');
      return;
    }
    record({ type: 'ShopPurchased', itemId: row.item.id });
    setMessage(row.item.id === SHOP_FREEZE_ID ? 'Streak Freeze bought. It protects the next day you miss.' : `${row.item.title} bought. Equip it below.`);
  };
  const equip = (row: ShopRow) => {
    equippedStore.set(toggleEquip(equipped, row.item.id, state));
    setMessage(row.equipped ? `${row.item.title} taken off.` : `${row.item.title} equipped.`);
  };

  return (
    <ScreenFrame title={t('community.shopScreen.shop')} testID="shop">
      <Card>
        <Txt style={{ color: C.sub, fontSize: 14 }}>{t('community.shopScreen.yourBytes')}</Txt>
        <Txt testID="bytes-balance" accessibilityLabel={t('community.shopScreen.bytes', { bytes: state.bytes })} style={{ fontSize: 34, fontWeight: '800' }}>{String(state.bytes)}</Txt>
        <Txt style={{ color: C.sub, fontSize: 14 }}>{t('community.shopScreen.earnBytesByFinishingLevels')}</Txt>
      </Card>
      {message !== '' && <Txt testID="shop-message" accessibilityLiveRegion="polite" style={{ fontWeight: '700' }}>{message}</Txt>}

      {groups.map((g) => (
        <View key={g.category} style={{ gap: 10 }}>
          <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{g.title.toUpperCase()}</Txt>
          {g.rows.map((r) => (
            <Card key={r.item.id} testID={`shop-item-${r.item.id}`}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                {r.item.category === 'block-skin' && <SkinPreview id={r.item.id} />}
                {r.item.category === 'pip-hat' && <HatPreview id={r.item.id} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt style={{ fontWeight: '800', fontSize: 17 }}>{r.item.title}</Txt>
                  <Txt style={{ color: C.sub, fontSize: 14 }}>{r.item.description}</Txt>
                  {r.holding && <Txt testID="freeze-holding" style={{ fontSize: 14, fontWeight: '700' }}>{r.holding}</Txt>}
                </View>
                <Txt style={{ fontWeight: '800' }}>{r.owned ? t('community.shopScreen.owned') : t('community.shopScreen.bytes2', { priceBytes: r.item.priceBytes })}</Txt>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {r.owned ? (
                  <Btn small testID={`equip-${r.item.id}`} tone={r.equipped ? 'dark' : 'primary'} selected={r.equipped} label={r.equipped ? t('community.shopScreen.equippedTapToTakeOff') : t('community.shopScreen.equip')} onPress={() => equip(r)} />
                ) : (
                  <Btn small testID={`buy-${r.item.id}`} tone={r.canBuy ? 'good' : 'sand'} label={r.item.id === SHOP_FREEZE_ID ? t('community.shopScreen.buyForBytes', { FREEZE_COST_BYTES }) : t('community.shopScreen.buyForBytes2', { priceBytes: r.item.priceBytes })} onPress={() => buy(r)} />
                )}
                {!r.owned && r.reason && <Txt testID={`reason-${r.item.id}`} style={{ fontSize: 13, color: C.sub, flex: 1 }}>{r.reason}</Txt>}
              </View>
            </Card>
          ))}
        </View>
      ))}
      <Txt style={{ fontSize: 13, color: C.sub }}>{t('community.shopScreen.blockSkinsRecolourTheTown')}</Txt>
    </ScreenFrame>
  );
}
