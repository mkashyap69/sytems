import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { C, FONT } from './theme';

export function Txt({ style, ...rest }: React.ComponentProps<typeof Text>) {
  return <Text {...rest} style={[{ fontFamily: FONT, color: C.ink, fontSize: 16 }, style]} />;
}

type Tone = 'primary' | 'good' | 'sand' | 'dark';
const TONES: Record<Tone, { bg: string; edge: string; fg: string }> = {
  primary: { bg: C.primary, edge: C.primaryDark, fg: '#fff' },
  good: { bg: C.good, edge: C.goodDark, fg: '#fff' },
  sand: { bg: C.sand, edge: C.sandDark, fg: C.ink },
  dark: { bg: C.ink, edge: '#15141A', fg: '#fff' },
};

interface BtnProps {
  label: string;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
  testID?: string;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  selected?: boolean;
  accessibilityHint?: string;
}

/** Chunky bevelled button: a block with a darker bottom edge. */
export function Btn({ label, onPress, tone = 'primary', disabled, testID, small, style, textStyle, selected, accessibilityHint }: BtnProps) {
  const t = TONES[tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: t.bg, borderBottomColor: t.edge, opacity: disabled ? 0.5 : 1 },
        selected && { borderColor: C.ink, borderWidth: 2, borderBottomWidth: 5 },
        pressed && { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
        style,
      ]}
    >
      <Txt style={[{ color: t.fg, fontWeight: '700', fontSize: small ? 14 : 17, textAlign: 'center' }, textStyle]}>{label}</Txt>
    </Pressable>
  );
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View testID={testID} style={[styles.card, style]}>{children}</View>;
}

export function Chip({ label, value, testID, tone }: { label: string; value: string; testID?: string; tone?: 'bad' | 'alert' }) {
  const bg = tone === 'bad' ? '#FDE4E1' : tone === 'alert' ? '#FFF1C2' : 'rgba(255,255,255,0.92)';
  return (
    <View style={[styles.chip, { backgroundColor: bg }]} testID={testID} accessible accessibilityLabel={`${label} ${value}`}>
      <Txt style={{ fontSize: 12, color: C.sub }}>{label}</Txt>
      <Txt style={{ fontSize: 15, fontWeight: '700' }}>{value}</Txt>
    </View>
  );
}

const STAR_POINTS = '12,2 15,9 22,9.5 16.5,14 18.5,21.5 12,17.5 5.5,21.5 7.5,14 2,9.5 9,9';
export function StarRow({ stars, size = 32, testID }: { stars: number; size?: number; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} testID={testID} accessible accessibilityLabel={`${stars} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <Svg key={i} width={size} height={size} viewBox="0 0 24 24">
          <Polygon points={STAR_POINTS} fill={i < stars ? C.amber : '#E9E3D4'} stroke={i < stars ? C.amberInk : C.sandDark} strokeWidth={1.2} strokeLinejoin="round" />
        </Svg>
      ))}
    </View>
  );
}

const FACE_COLORS = ['#5B8DEF', '#F59E4B', '#2BB5A8', '#F4A9C4', '#9B7BEA'];
/** Block character: a bevelled square with eyes and a mouth. */
export function BlockFace({ name, size = 52 }: { name: string; size?: number }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = FACE_COLORS[h % FACE_COLORS.length]!;
  const eye = { width: size * 0.12, height: size * 0.16, backgroundColor: C.ink, borderRadius: 2 };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size * 0.2, backgroundColor: color, borderBottomWidth: 4, borderBottomColor: 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ flexDirection: 'row', gap: size * 0.24 }}>
        <View style={eye} />
        <View style={eye} />
      </View>
      <View style={{ marginTop: size * 0.12, width: size * 0.3, height: size * 0.06, backgroundColor: C.ink, borderRadius: 3 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14, borderBottomWidth: 5, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  btnSmall: { paddingHorizontal: 14, paddingVertical: 8, minHeight: 40, borderRadius: 12 },
  card: { backgroundColor: C.card, borderRadius: 18, padding: 18, borderBottomWidth: 4, borderBottomColor: C.line, gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: C.line },
});
