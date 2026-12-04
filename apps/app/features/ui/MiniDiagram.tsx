import { View } from 'react-native';
import { Path, Rect, Svg } from './svg';
import { DotGrid } from './DotGrid';
import { Txt } from './kit';
import { C } from './theme';
import { t } from '../i18n';

/** The small system sketch on the Home "continue" card: a read line (red), a write line (blue) and a node being placed. */
export function MiniDiagram({ height = 150 }: { height?: number }) {
  const node = { fill: C.bg, stroke: '#3A3E48' } as const;
  return (
    <DotGrid style={{ height, backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.line }} background={C.card}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center' }}>
        <Svg width={350} height={150} viewBox="0 0 350 150">
          <Path d="M30 75 H110 C135 75 135 45 160 45 H230" stroke={C.read} strokeWidth={2} fill="none" />
          <Path d="M30 79 H110 C135 79 135 105 160 105 H300" stroke={C.write} strokeWidth={2} fill="none" />
          <Path d="M230 45 H300" stroke={C.read} strokeWidth={2} fill="none" strokeDasharray="3 4" opacity={0.6} />
          <Rect x={16} y={64} width={28} height={28} rx={7} {...node} />
          <Rect x={146} y={31} width={28} height={28} rx={7} {...node} />
          <Rect x={146} y={91} width={28} height={28} rx={7} {...node} />
          <Rect x={216} y={31} width={28} height={28} rx={7} fill={C.bg} stroke={C.ink} strokeDasharray="3 3" />
          <Rect x={290} y={64} width={40} height={56} rx={8} {...node} />
        </Svg>
      </View>
      <View style={{ position: 'absolute', left: 14, bottom: 10, flexDirection: 'row', gap: 12 }}>
        <Legend color={C.read} label={t('home.legendReads')} />
        <Legend color={C.write} label={t('home.legendWrites')} />
      </View>
    </DotGrid>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 10, height: 2, backgroundColor: color }} />
      <Txt style={{ fontSize: 11, color: C.muted }}>{label}</Txt>
    </View>
  );
}
