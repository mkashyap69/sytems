// The whiteboard look (docs/01 section 9, the Board view). Used ONLY by the Interview Dojo and boss interviews, because real
// interviews happen on a whiteboard. Paper-white surface, a marker tray, handwriting type, and the request colour code
// for marker pens (reads red, writes blue, queues green, copies purple, alerts amber). Colour is always paired with a label.
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../i18n';

/** Shantell Sans is not bundled yet; until it is, the first handwriting face the device has is used. */
export const MARKER_FONT = Platform.select({
  web: '"Shantell Sans", "Segoe Print", "Bradley Hand", "Chalkboard SE", "Marker Felt", "Comic Sans MS", cursive',
  ios: 'Noteworthy',
  default: 'cursive',
});

export const PEN = {
  ink: '#23262F',
  read: '#E8473B',
  write: '#2563EB',
  queue: '#16A34A',
  copy: '#7C3AED',
  alert: '#F5B700',
} as const;
export type PenName = keyof typeof PEN;
/** Amber is for fills and borders; as text on paper it is too faint, so text uses a dark amber (the same hue). */
export const penText = (p: PenName): string => (p === 'alert' ? '#7A5B00' : PEN[p]);

export const BOARD = {
  paper: '#FBFAF5',
  frame: '#C9C7BE',
  tray: '#D9D6CC',
  faint: '#6B6E78',
  grid: '#ECEAE0',
} as const;

export function Marker({ style, pen = 'ink', ...rest }: React.ComponentProps<typeof Text> & { pen?: PenName }) {
  return <Text {...rest} style={[{ fontFamily: MARKER_FONT, color: PEN[pen], fontSize: 17, lineHeight: 25 }, style]} />;
}

/** The board: a full-screen white surface with a thick frame and a marker tray along the bottom. */
export function BoardScreen({ children, testID, tray }: { children: ReactNode; testID?: string; tray?: ReactNode }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BOARD.tray }} testID={testID}>
      <View style={styles.frame} accessibilityLabel={t('common.board.whiteboard')}>
        <View style={{ flex: 1, backgroundColor: BOARD.paper }}>{children}</View>
      </View>
      <View style={styles.tray}>
        {(['ink', 'read', 'write', 'queue', 'copy', 'alert'] as const).map((p) => (
          <View key={p} style={[styles.pen, { backgroundColor: PEN[p] }]} />
        ))}
        {tray}
      </View>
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

/** A marker-drawn button: an outlined box in one pen colour. The label always says what it does. */
export function BoardBtn({ label, onPress, pen = 'write', filled, disabled, testID, small, selected, style, textStyle }: BtnProps) {
  const c = PEN[pen];
  const on = filled || selected;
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
        small && { paddingVertical: 6, paddingHorizontal: 12, minHeight: 38 },
        { borderColor: c, backgroundColor: on ? c : BOARD.paper, opacity: disabled ? 0.45 : 1 },
        pressed && { transform: [{ translateY: 1 }] },
        style,
      ]}
    >
      <Marker style={[{ color: on ? (pen === 'alert' ? PEN.ink : '#fff') : penText(pen), fontWeight: '700', textAlign: 'center', fontSize: small ? 15 : 17 }, textStyle]}>{label}</Marker>
    </Pressable>
  );
}

/** A box drawn on the board, with a coloured heading stripe. */
export function BoardCard({ children, pen = 'ink', title, testID, style }: { children: ReactNode; pen?: Tone; title?: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View testID={testID} style={[styles.card, { borderColor: PEN[pen] }, style]}>
      {title ? <Marker style={{ color: penText(pen), fontWeight: '800', fontSize: 14, letterSpacing: 0.5 }}>{title}</Marker> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, margin: 10, marginBottom: 0, borderWidth: 6, borderColor: BOARD.frame, borderRadius: 6, overflow: 'hidden' },
  tray: { height: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: BOARD.tray },
  pen: { width: 26, height: 7, borderRadius: 4 },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  card: { borderWidth: 2.5, borderRadius: 12, padding: 14, gap: 6, backgroundColor: BOARD.paper },
});
