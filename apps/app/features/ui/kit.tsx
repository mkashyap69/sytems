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

export type IconName = 'rounds' | 'incident' | 'leagues' | 'dojo' | 'community' | 'trophy' | 'bag' | 'chevron';

/** Small neutral line icons (16px, 1.4 stroke, #8A8F9C). Decorative: the row's label carries the meaning. */
export function LineIcon({ name, size = 16, color = C.muted }: { name: IconName; size?: number; color?: string }) {
  const p = { stroke: color, strokeWidth: 1.4, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 16 16">
        {name === 'rounds' && (
          <>
            <Rect x={2} y={4.5} width={9} height={9} rx={1.5} {...p} />
            <Path d="M5 4.5 V2.5 H14 V10.5 H11" {...p} />
          </>
        )}
        {name === 'incident' && (
          <>
            <Path d="M8 2 L14.5 13.5 H1.5 Z" {...p} />
            <Path d="M8 6.5 V9.5 M8 11.6 V11.7" {...p} />
          </>
        )}
        {name === 'leagues' && <Path d="M2 13.5 V8 M6.5 13.5 V3 M11 13.5 V6 M14 13.5 H1" {...p} />}
        {name === 'trophy' && <Path d="M4.5 2.5 H11.5 V6 A3.5 3.5 0 0 1 4.5 6 Z M8 9.5 V12.5 M5.5 13.5 H10.5" {...p} />}
        {name === 'bag' && <Path d="M3 5.5 H13 L12.2 13.5 H3.8 Z M5.5 5.5 V4.5 A2.5 2.5 0 0 1 10.5 4.5 V5.5" {...p} />}
        {name === 'dojo' && (
          <>
            <Rect x={4} y={2} width={8} height={12} rx={1} {...p} />
            <Circle cx={9.8} cy={8} r={0.6} fill={color} />
          </>
        )}
        {name === 'community' && (
          <>
            <Circle cx={6} cy={6} r={2.3} {...p} />
            <Path d="M1.8 13 C2.4 10 9.6 10 10.2 13 M10.5 3.8 A2.3 2.3 0 0 1 10.5 8.2 M12 10.2 C13.2 10.6 14 11.5 14.2 13" {...p} />
          </>
        )}
        {name === 'chevron' && <Path d="M6 3 L11 8 L6 13" {...p} />}
      </Svg>
    </View>
  );
}

/** One row of a list: a small line icon, a label and a mono trailing value, with a hairline under it. */
export function ListRow({ label, trailing, icon, onPress, testID, last, accessibilityLabel }: { label: string; trailing?: string; icon?: IconName; onPress?: () => void; testID?: string; last?: boolean; accessibilityLabel?: string }) {
  const body = (
    <>
      {icon ? <LineIcon name={icon} /> : null}
      <Txt style={{ flex: 1, fontSize: 15 }}>{label}</Txt>
      {trailing ? <Txt style={{ fontFamily: MONO, fontSize: 13, color: C.muted }}>{trailing}</Txt> : null}
      {onPress ? <LineIcon name="chevron" size={14} color={C.inactive} /> : null}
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

/** Two-or-more way segmented control (A-Profile style): a bordered track, the chosen segment raised. */
export function Segmented<T extends string>({ options, value, onChange, testIDPrefix, label }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void; testIDPrefix: string; label: string }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={styles.seg}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            testID={`${testIDPrefix}-${o.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            onPress={() => !on && onChange(o.id)}
            style={[styles.segItem, on && { backgroundColor: C.selBg, borderColor: C.borderStrong }]}
          >
            <Txt style={{ fontSize: 14, fontWeight: on ? '600' : '400', color: on ? C.ink : C.muted }}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A single-choice row (radio): label, optional detail, and a ring that fills when chosen. The chosen row gets a light border. */
export function OptionRow({ label, detail, selected, onPress, testID }: { label: string; detail?: string; selected: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, selected && { borderColor: C.ink, backgroundColor: C.selBg }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontSize: 16, fontWeight: '500' }}>{label}</Txt>
        {detail ? <Txt style={{ fontSize: 13, lineHeight: 19, color: C.sub }}>{detail}</Txt> : null}
      </View>
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: selected ? C.ink : C.inactive, alignItems: 'center', justifyContent: 'center' }}>
        {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.ink }} /> : null}
      </View>
    </Pressable>
  );
}

/** The small uppercase grey title of a panel (use when the panel is a Card with other children). */
export function PanelTitle({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return <Txt accessibilityRole="header" style={[styles.panelTitle, style]}>{children.toUpperCase()}</Txt>;
}

/** A neutral panel with a small uppercase grey label (the Studio replacement for coloured-outline cards). */
export function Panel({ title, children, style, testID }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View testID={testID} style={[styles.card, style]}>
      {title ? <Txt style={styles.panelTitle}>{title.toUpperCase()}</Txt> : null}
      {children}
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
  seg: { flexDirection: 'row', padding: 3, gap: 3, borderRadius: R.md, borderWidth: 1, borderColor: C.border, backgroundColor: C.card },
  segItem: { flex: 1, minHeight: 44, borderRadius: R.sm, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, borderRadius: R.lg, borderWidth: 1, borderColor: C.border, backgroundColor: C.card },
  panelTitle: { fontSize: 11, letterSpacing: 0.8, color: C.muted, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
});
