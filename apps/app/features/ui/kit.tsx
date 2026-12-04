// Studio kit: flat dark panels, hairline borders, a light primary pill, Geist text and Geist Mono numbers.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { C, FONT, MONO, R, fontFor } from './theme';
import { Circle, Path, Rect, Svg } from './svg';
import { t } from '../i18n';

/** Text in Geist. The weight picks the matching font file (400, 500 or 600) because custom fonts have no synthetic bold. */
export function Txt({ style, ...rest }: React.ComponentProps<typeof Text>) {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const family = flat?.fontFamily ?? fontFor(flat?.fontWeight);
  return <Text {...rest} style={[{ color: C.ink, fontSize: 16 }, style, { fontFamily: family ?? FONT, fontWeight: 'normal' }]} />;
}

/** Numbers and small data labels in Geist Mono. */
export function Mono({ style, ...rest }: React.ComponentProps<typeof Text>) {
  return <Txt {...rest} style={[{ fontFamily: MONO }, style]} />;
}

/** Small grey caption above a group. */
export function SectionLabel({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Txt style={[{ fontSize: 12, color: C.muted }, style]}>{children}</Txt>;
}

type Tone = 'primary' | 'secondary' | 'ghost' | 'danger' | 'good' | 'sand' | 'dark' | 'bad';
type Resolved = 'primary' | 'secondary' | 'ghost' | 'danger';
// Older call sites use good, sand and dark; they map onto the four Studio tones.
const ALIAS: Record<Tone, Resolved> = { primary: 'primary', secondary: 'secondary', ghost: 'ghost', danger: 'danger', good: 'primary', dark: 'primary', sand: 'secondary', bad: 'danger' };
const TONES: Record<Resolved, { bg: string; border: string; fg: string }> = {
  primary: { bg: C.primaryBg, border: C.primaryBg, fg: C.primaryFg },
  secondary: { bg: C.raised, border: C.borderStrong, fg: C.ink },
  ghost: { bg: 'transparent', border: 'transparent', fg: C.ink },
  danger: { bg: 'transparent', border: C.badText, fg: C.badText },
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
  /** Marks a chosen answer as right or wrong (border and text in the status colour). The surrounding text still says which. */
  verdict?: 'right' | 'wrong';
  accessibilityHint?: string;
}

/** Flat button. Primary is a light pill with dark text; secondary is a raised panel with a 1px border. No bevels or shadows. */
export function Btn({ label, onPress, tone = 'primary', disabled, testID, small, style, textStyle, selected, verdict, accessibilityHint }: BtnProps) {
  const tn = TONES[ALIAS[tone]];
  const vc = verdict === 'right' ? C.goodText : verdict === 'wrong' ? C.badText : undefined;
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
        { backgroundColor: tn.bg, borderColor: tn.border, opacity: disabled && !vc ? 0.45 : pressed ? 0.85 : 1 },
        selected && { borderColor: C.ink, borderWidth: 1.5 },
        vc && { borderColor: vc, borderWidth: 1.5 },
        style,
      ]}
    >
      <Txt style={[{ color: vc ?? tn.fg, fontWeight: '600', fontSize: small ? 13 : 15, textAlign: 'center' }, textStyle]}>{label}</Txt>
    </Pressable>
  );
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View testID={testID} style={[styles.card, style]}>{children}</View>;
}

/** A small label + mono value pill (timers, live counts). */
export function Chip({ label, value, testID, tone }: { label: string; value: string; testID?: string; tone?: 'bad' | 'alert' }) {
  const color = tone === 'bad' ? C.badText : tone === 'alert' ? C.warnText : C.ink;
  return (
    <View style={[styles.chip, tone === 'bad' && { borderColor: C.badText }, tone === 'alert' && { borderColor: C.warnText }]} testID={testID} accessible accessibilityLabel={`${label} ${value}`}>
      <Txt style={{ fontSize: 12, color: C.muted }}>{label}</Txt>
      <Txt style={{ fontSize: 13, fontFamily: MONO, color }}>{value}</Txt>
    </View>
  );
}

/** A pill with a mono value and an optional small unit, such as "12 day" or "340 B". */
export function Pill({ value, unit, icon, testID, label }: { value: string; unit?: string; icon?: ReactNode; testID?: string; label?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={label ?? `${value} ${unit ?? ''}`.trim()} style={styles.pill}>
      {icon}
      <Txt style={{ fontFamily: MONO, fontSize: 13 }}>{value}</Txt>
      {unit ? <Txt style={{ fontSize: 13, color: C.muted }}>{unit}</Txt> : null}
    </View>
  );
}

/** Live metric panel: label, big mono value with a small unit, and a status line (colour plus words). */
export function Stat({ label, value, unit, status, good, bad, testID, valueTestID, style }: { label: string; value: string; unit?: string; status?: string; good?: boolean; bad?: boolean; testID?: string; valueTestID?: string; style?: StyleProp<ViewStyle> }) {
  const statusColor = good ? C.goodText : bad ? C.badText : C.muted;
  return (
    <View testID={testID} accessible accessibilityLabel={`${label} ${value}${unit ?? ''}${status ? `, ${status}` : ''}`} style={[styles.stat, style]}>
      <Txt style={{ fontSize: 11, color: C.muted }} numberOfLines={2}>{label}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <Txt {...(valueTestID ? { testID: valueTestID } : {})} style={{ fontFamily: MONO, fontSize: 20 }}>{value}</Txt>
        {unit ? <Txt style={{ fontSize: 12, color: C.muted }}>{unit}</Txt> : null}
      </View>
      {status ? <Txt style={{ fontSize: 11, color: statusColor }}>{status}</Txt> : null}
    </View>
  );
}

/** One row of a list: a small dot, a label and a mono trailing value, with a hairline under it. */
export function ListRow({ label, trailing, dot, onPress, testID, last, accessibilityLabel }: { label: string; trailing?: string; dot?: string; onPress?: () => void; testID?: string; last?: boolean; accessibilityLabel?: string }) {
  const body = (
    <>
      {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
      <Txt style={{ flex: 1, fontSize: 15 }}>{label}</Txt>
      {trailing ? <Txt style={{ fontFamily: MONO, fontSize: 13, color: C.muted }}>{trailing}</Txt> : null}
    </>
  );
  const style = [styles.row, last && { borderBottomWidth: 0 }];
  if (!onPress) return <View testID={testID} style={style}>{body}</View>;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} style={({ pressed }) => [...style, pressed && { opacity: 0.7 }]}>
      {body}
    </Pressable>
  );
}

/** Pip's face: a rounded square with two eyes and a smile (A-Home). Decorative; the label is on the surrounding text. */
export function PipMark({ size = 36 }: { size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 36 36">
        <Rect x={2} y={2} width={32} height={32} rx={9} fill={C.raised} stroke={C.borderStrong} />
        <Circle cx={13} cy={17} r={2.2} fill={C.ink} />
        <Circle cx={23} cy={17} r={2.2} fill={C.ink} />
        <Path d="M14 23 Q18 25.5 22 23" stroke={C.ink} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

/** Older name for a character face. Every speaker uses the same quiet mark now. */
export function BlockFace({ size = 52 }: { name?: string; size?: number }) {
  return <PipMark size={size} />;
}

/** Monogram avatar: the first letter of a name in a rounded square. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: C.raised, borderWidth: 1, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' }}
    >
      <Txt style={{ fontSize: size * 0.42, fontWeight: '600' }}>{letter}</Txt>
    </View>
  );
}

/** Three star outlines (filled when earned) in light grey. The label carries the meaning for screen readers. */
export function StarRow({ stars, size = 32, testID }: { stars: number; size?: number; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} testID={testID} accessible accessibilityLabel={t('common.kit.of3Stars', { stars })}>
      {[0, 1, 2].map((i) => (
        <Text key={i} style={{ fontSize: size, lineHeight: size * 1.1, color: i < stars ? C.ink : C.muted }} importantForAccessibility="no">
          {i < stars ? '★' : '☆'}
        </Text>
      ))}
    </View>
  );
}

/** Thin hairline divider. */
export function Hairline({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: C.line }, style]} />;
}

const styles = StyleSheet.create({
  btn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: R.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  btnSmall: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 40, borderRadius: R.sm },
  card: { backgroundColor: C.card, borderRadius: R.xl, padding: 16, borderWidth: 1, borderColor: C.border, gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: R.xs, backgroundColor: C.raised, borderWidth: 1, borderColor: C.border },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 10, borderRadius: R.sm, borderWidth: 1, borderColor: C.border },
  stat: { flex: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
});
