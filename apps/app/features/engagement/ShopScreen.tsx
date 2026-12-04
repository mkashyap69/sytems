import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { canPurchase, FREEZE_COST_BYTES, SHOP_FREEZE_ID } from '@stackopolis/game-core/core';
import { skinColor, skinStyle } from '../city/skin';
import { record, usePlayer } from '../progress';
import { Btn, Mono, Panel, SectionLabel, Txt } from '../ui/kit';
import { Circle, Path, Rect, Svg } from '../ui/svg';
import { C } from '../ui/theme';
import { equippedStore, toggleEquip, useEquipped } from './equipped';
import { ScreenFrame } from './ScreenFrame';
import { purchaseReason, rowsByCategory, shopRows, type ShopRow } from './shopView';
import { t } from '../i18n';

/** Three flat blocks in the skin's colours (neutral greys recoloured by the skin), so you see what the town will look like. */
function SkinPreview({ id }: { id: string }) {
  const s = skinStyle(id);
  const base = ['#3A3E48', '#8A8F9C', '#E8EAF0'];
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {base.map((b) => (
        <View key={b} style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: skinColor(b, id), opacity: s ? Math.max(0.6, s.opacity) : 1, borderWidth: 1, borderColor: s && s.glow > 0 ? '#35E0C6' : C.borderStrong }} />
      ))}
    </View>
  );
}

/** Flat hat shapes on Pip's face mark (same drawing as PipMark), in light and mid greys. */
function HatPreview({ id }: { id: string }) {
  const f = C.ink;
  const g = C.muted;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 48, height: 48 }}>
      <Svg width={48} height={48} viewBox="0 0 48 48">
        <Rect x={9} y={17} width={30} height={26} rx={8} fill={C.raised} stroke={C.borderStrong} />
        <Circle cx={19} cy={29} r={2} fill={C.ink} />
        <Circle cx={29} cy={29} r={2} fill={C.ink} />
        <Path d="M20 35 Q24 37.5 28 35" stroke={C.ink} strokeWidth={1.5} fill="none" strokeLinecap="round" />
        {id === 'hat.beret' && <Path d="M8 17 C8 8 36 6 40 15 L40 17 Z" fill={g} />}
        {id === 'hat.hardhat' && <Path d="M10 17 C10 6 38 6 38 17 Z M6 17 H42 V19 H6 Z" fill={f} />}
        {id === 'hat.chef' && <Path d="M13 17 V10 C8 6 14 1 19 4 C21 0 28 0 30 4 C35 1 40 6 35 10 V17 Z" fill={f} />}
        {id === 'hat.crown' && <Path d="M10 17 L10 7 L17 12 L24 5 L31 12 L38 7 L38 17 Z" fill={f} />}
      </Svg>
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
      <Panel title={t('community.shopScreen.yourBytes')} style={{ padding: 18 }}>
        <Mono testID="bytes-balance" accessibilityLabel={t('community.shopScreen.bytes', { bytes: state.bytes })} style={{ fontSize: 40, letterSpacing: -1.2 }}>{String(state.bytes)}</Mono>
        <Txt style={{ color: C.muted, fontSize: 13 }}>{t('community.shopScreen.earnBytesByFinishingLevels')}</Txt>
      </Panel>
      {message !== '' && <Txt testID="shop-message" accessibilityLiveRegion="polite" style={{ fontWeight: '500', lineHeight: 22 }}>{message}</Txt>}

      {groups.map((g) => (
        <View key={g.category} style={{ gap: 10 }}>
          <SectionLabel>{g.title}</SectionLabel>
          {g.rows.map((r) => (
            <Panel key={r.item.id} testID={`shop-item-${r.item.id}`} style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                {r.item.category === 'block-skin' && <SkinPreview id={r.item.id} />}
                {r.item.category === 'pip-hat' && <HatPreview id={r.item.id} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt style={{ fontWeight: '600', fontSize: 16 }}>{r.item.title}</Txt>
                  <Txt style={{ color: C.sub, fontSize: 13, lineHeight: 19 }}>{r.item.description}</Txt>
                  {r.holding && <Txt testID="freeze-holding" style={{ fontSize: 13, fontWeight: '500' }}>{r.holding}</Txt>}
                </View>
                <Mono style={{ fontSize: 13, color: r.owned ? C.goodText : C.ink }}>{r.owned ? t('community.shopScreen.owned') : t('community.shopScreen.bytes2', { priceBytes: r.item.priceBytes })}</Mono>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {r.owned ? (
                  <Btn small testID={`equip-${r.item.id}`} tone={r.equipped ? 'primary' : 'secondary'} selected={r.equipped} label={r.equipped ? t('community.shopScreen.equippedTapToTakeOff') : t('community.shopScreen.equip')} onPress={() => equip(r)} />
                ) : (
                  <Btn small testID={`buy-${r.item.id}`} tone={r.canBuy ? 'primary' : 'secondary'} label={r.item.id === SHOP_FREEZE_ID ? t('community.shopScreen.buyForBytes', { FREEZE_COST_BYTES }) : t('community.shopScreen.buyForBytes2', { priceBytes: r.item.priceBytes })} onPress={() => buy(r)} />
                )}
                {!r.owned && r.reason && <Txt testID={`reason-${r.item.id}`} style={{ fontSize: 12, color: C.muted, flex: 1 }}>{r.reason}</Txt>}
              </View>
            </Panel>
          ))}
        </View>
      ))}
      <Txt style={{ fontSize: 12, color: C.muted, lineHeight: 18 }}>{t('community.shopScreen.blockSkinsRecolourTheTown')}</Txt>
    </ScreenFrame>
  );
}
