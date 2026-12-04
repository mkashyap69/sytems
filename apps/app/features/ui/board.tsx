// The Dojo surface, restyled to Studio (docs/design/studio, A-Dojo): dark ground, hairline panels, Geist text. The names
// (Board, Marker, pens) are kept so the Dojo, Sprint and gym screens keep working until their own restyle pass.
// The request colour code still applies to the pens (reads red, writes blue, queues green, copies purple, alerts amber).
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, FONT, fontFor } from './theme';
import { t } from '../i18n';

/** Kept for the screens that import it; text is Geist now. */
export const MARKER_FONT = FONT;

export const PEN = {
  ink: C.ink,
  read: C.read,
  write: C.write,
  queue: C.queue,
  copy: C.copy,
  alert: C.alert,
} as const;
export type PenName = keyof typeof PEN;
/** The pens are for lines, fills and borders. As text on the dark ground the blue and purple need a lighter tint (>= 4.5:1). */
export const penText = (p: PenName): string =>
  ({ ink: C.ink, read: C.readText, write: C.writeText, queue: C.queueText, copy: C.copyText, alert: C.alertText })[p];

export const BOARD = {
  paper: C.bg,
  frame: C.borderStrong,
  tray: C.bg,
  faint: C.muted,
  grid: C.line,
} as const;

export function Marker({ style, pen = 'ink', ...rest }: React.ComponentProps<typeof Text> & { pen?: PenName }) {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const family = flat?.fontFamily ?? fontFor(flat?.fontWeight);
  return <Text {...rest} style={[{ color: penText(pen), fontSize: 16, lineHeight: 23 }, style, { fontFamily: family ?? FONT, fontWeight: 'normal' }]} />;
}

/** The Dojo screen: a dark ground with a hairline-framed work area. */
export function BoardScreen({ children, testID, tray }: { children: ReactNode; testID?: string; tray?: ReactNode }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID={testID}>
      <View style={styles.frame} accessibilityLabel={t('common.board.whiteboard')}>
        <View style={{ flex: 1, backgroundColor: BOARD.paper }}>{children}</View>
      </View>
      {tray ? <View style={styles.tray}>{tray}</View> : null}
    </SafeAreaView>
  );
}

type Tone = 'ink' | 'read' | 'write' | 'queue' | 'copy' | 'alert';
interface BtnProps {
  label: string;
  onPress: () => void;
  pen?: Tone;
  filled?: boolean;
  disabled?: boolean;
  testID?: string;
  small?: boolean;
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/** A Dojo button: filled is the light primary pill, otherwise a raised panel with a 1px border (selected adds the pen colour). */
export function BoardBtn({ label, onPress, pen = 'write', filled, disabled, testID, small, selected, style, textStyle }: BtnProps) {
  const c = PEN[pen];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        small && { paddingVertical: 6, paddingHorizontal: 12, minHeight: 40, borderRadius: 10 },
        filled ? { backgroundColor: C.primaryBg, borderColor: C.primaryBg } : { backgroundColor: C.raised, borderColor: selected ? c : C.borderStrong, borderWidth: selected ? 1.5 : 1 },
        { opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      <Marker style={[{ color: filled ? C.primaryFg : C.ink, fontWeight: '600', textAlign: 'center', fontSize: small ? 13 : 15 }, textStyle]}>{label}</Marker>
    </Pressable>
  );
}

/** A panel with a small coloured heading. The heading is words, never colour alone. */
export function BoardCard({ children, pen = 'ink', title, testID, style }: { children: ReactNode; pen?: Tone; title?: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View testID={testID} style={[styles.card, pen !== 'ink' && { borderColor: PEN[pen] }, style]}>
      {title ? <Marker style={{ color: penText(pen), fontWeight: '600', fontSize: 12, letterSpacing: 0.4 }}>{title}</Marker> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, marginHorizontal: 10, marginTop: 10, borderWidth: 1, borderColor: C.border, borderRadius: 16, overflow: 'hidden' },
  tray: { minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  card: { borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, gap: 6, backgroundColor: C.card },
});
