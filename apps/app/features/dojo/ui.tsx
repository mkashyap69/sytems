// Interview surface in the Studio look (docs/design/studio/A-Dojo.dc.html): a header with a close button, a 7-segment door bar,
// chat bubbles (Wren left with a W monogram, the player right), an estimate card and an answer bar. Neutral panels only:
// request colours appear on the Writes and Reads labels of the estimate card, nowhere else.
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Mono, Txt } from '../ui/kit';
import { Path, Svg } from '../ui/svg';
import { C } from '../ui/theme';
import { t } from '../i18n';

/** The page: header on top, a centred scrolling body, and an optional footer that stays put (the answer bar). */
export function DojoShell({ testID, header, children, footer, scroll = true, contentStyle }: { testID: string; header?: ReactNode; children: ReactNode; footer?: ReactNode; scroll?: boolean; contentStyle?: StyleProp<ViewStyle> }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID={testID}>
      {header}
      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center', padding: 16, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
          <View style={[{ width: '100%', maxWidth: 560, gap: 16 }, contentStyle]}>{children}</View>
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

/** Close button, title and subtitle, an optional trailing chip, and optional children below (the door bar). */
export function DojoHeader({ title, subtitle, onClose, closeTestID, closeLabel, right, children }: { title: string; subtitle?: string; onClose?: () => void; closeTestID?: string; closeLabel?: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {onClose ? (
            <Pressable testID={closeTestID} accessibilityRole="button" accessibilityLabel={closeLabel ?? t('practice.dojoUi.close')} onPress={onClose} hitSlop={4} style={styles.close}>
              <Svg width={12} height={12} viewBox="0 0 12 12">
                <Path d="M2 2 L10 10 M10 2 L2 10" stroke={C.ink} strokeWidth={1.6} fill="none" />
              </Svg>
            </Pressable>
          ) : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Txt accessibilityRole="header" numberOfLines={2} style={{ fontSize: 15, fontWeight: '600' }}>{title}</Txt>
            {subtitle ? <Txt numberOfLines={2} style={{ fontSize: 12, color: C.muted }}>{subtitle}</Txt> : null}
          </View>
          {right}
        </View>
        {children}
      </View>
    </View>
  );
}

/** Seven thin segments (done light, here mid-grey, to come dark) and a "Door N of 7: name" line under them. */
export function DoorBar({ total = 7, done, here, line, trailing, label, testID, lineTestID }: { total?: number; done: number; here: number | null; line: string; trailing?: string; label: string; testID?: string; lineTestID?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <View testID={testID} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: done }} style={{ flexDirection: 'row', gap: 4 }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i < done ? C.ink : i === here ? C.inactive : C.border }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Txt testID={lineTestID} style={{ fontSize: 12, color: C.muted, flexShrink: 1 }}>{line}</Txt>
        {trailing ? <Txt style={{ fontSize: 12, color: C.muted }}>{trailing}</Txt> : null}
      </View>
    </View>
  );
}

/** A message from Wren: a W monogram and plain text on the ground. */
export function WrenBubble({ text, testID, children }: { text?: string; testID?: string; children?: ReactNode }) {
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.mono}>
        <Txt style={{ fontSize: 12, fontWeight: '600' }}>W</Txt>
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        {text ? <Txt style={{ fontSize: 15, lineHeight: 23, color: '#D6D9E0' }}>{text}</Txt> : null}
        {children}
      </View>
    </View>
  );
}

/** The player's message: right-aligned on #1A1D24. */
export function YouBubble({ text, testID }: { text: string; testID?: string }) {
  return (
    <View testID={testID} style={styles.you}>
      <Txt style={{ fontSize: 15, lineHeight: 23 }}>{text}</Txt>
    </View>
  );
}

/** A small bordered chip (hints, links). */
export function Tag({ label }: { label: string }) {
  return (
    <View style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7, borderWidth: 1, borderColor: C.border }}>
      <Txt style={{ fontSize: 12, color: C.sub }}>{label}</Txt>
    </View>
  );
}

/** Two numbers side by side in mono (A-Dojo estimate card). Writes read blue, Reads read red, each with its word. */
export function EstimateCard({ title, trailing, cols, testID }: { title: string; trailing?: string; cols: { label: string; kind?: 'write' | 'read'; value: string; note?: string }[]; testID?: string }) {
  return (
    <View testID={testID} style={styles.estimate}>
      <View style={styles.estimateHead}>
        <Txt style={{ fontSize: 11, color: C.muted }}>{title}</Txt>
        {trailing ? <Txt style={{ fontSize: 11, color: C.muted }}>{trailing}</Txt> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 12, padding: 12 }}>
        {cols.map((c) => (
          <View key={c.label} style={{ flex: 1, gap: 4 }}>
            <Mono style={{ fontSize: 11, color: c.kind === 'write' ? C.writeText : c.kind === 'read' ? C.readText : C.muted }}>{c.label}</Mono>
            <Mono style={{ fontSize: 18 }}>{c.value}</Mono>
            {c.note ? <Mono style={{ fontSize: 11, color: C.muted }}>{c.note}</Mono> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Input and a light send button (A-Dojo answer bar). The button keeps the old label as its accessible name. */
export function AnswerBar({ value, onChange, onSend, canSend, placeholder, inputLabel, sendLabel, inputTestID, sendTestID, editable = true, multiline = true }: { value: string; onChange: (v: string) => void; onSend: () => void; canSend: boolean; placeholder: string; inputLabel: string; sendLabel: string; inputTestID: string; sendTestID: string; editable?: boolean; multiline?: boolean }) {
  return (
    <View style={styles.bar}>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <TextInput
          testID={inputTestID}
          accessibilityLabel={inputLabel}
          multiline={multiline}
          value={value}
          onChangeText={onChange}
          editable={editable}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          style={styles.input}
        />
        <Pressable testID={sendTestID} accessibilityRole="button" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !canSend }} disabled={!canSend} onPress={onSend} style={[styles.send, !canSend && { opacity: 0.45 }]}>
          <Svg width={16} height={16} viewBox="0 0 16 16">
            <Path d="M8 13 V3 M3.5 7.5 L8 3 L12.5 7.5" stroke={C.primaryFg} strokeWidth={1.7} fill="none" />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

/** Numbered score dots for a door: three dots, filled up to the score. Words sit beside them. */
export function ScoreDots({ score, max = 3 }: { score: number; max?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: max }, (_, i) => (
        <View key={i} style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: i < score ? C.ink : C.inactive, backgroundColor: i < score ? C.ink : 'transparent' }} />
      ))}
    </View>
  );
}

/** A panel that opens and closes (model answers, notes). The title row is the button. */
export function Collapsible({ title, children, open, onToggle, testID, toggleTestID }: { title: string; children: ReactNode; open: boolean; onToggle: () => void; testID?: string; toggleTestID?: string }) {
  return (
    <View testID={testID} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, gap: 8 }}>
      <Pressable testID={toggleTestID} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title} onPress={onToggle} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt style={{ fontSize: 13, fontWeight: '500', color: C.sub }}>{title}</Txt>
        <Svg width={12} height={12} viewBox="0 0 12 12">
          <Path d={open ? 'M2 8 L6 4 L10 8' : 'M2 4 L6 8 L10 4'} stroke={C.muted} strokeWidth={1.5} fill="none" />
        </Svg>
      </Pressable>
      {open ? <View style={{ gap: 6 }}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: C.line },
  close: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  mono: { width: 28, height: 28, borderRadius: 8, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  you: { alignSelf: 'flex-end', maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderBottomRightRadius: 4, backgroundColor: C.selBg },
  estimate: { borderWidth: 1, borderColor: C.border, borderRadius: 14, overflow: 'hidden' },
  estimateHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  bar: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: C.line },
  input: { flex: 1, minHeight: 46, maxHeight: 120, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, color: C.ink, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  send: { width: 46, height: 46, borderRadius: 12, backgroundColor: C.primaryBg, alignItems: 'center', justifyContent: 'center' },
});
