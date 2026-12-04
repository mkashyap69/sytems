// One estimate input: a log-scale slider (tap or drag, plus Lower and Higher buttons for keyboards and screen readers)
// and a number box. Both edit the same value. No SVG: plain views, so it stays light.
import { useState } from 'react';
import { TextInput, View, type LayoutChangeEvent } from 'react-native';
import { Btn, Txt } from '../ui/kit';
import { C, MONO } from '../ui/theme';
import { formatEstimate, fractionToValue, parseEstimate, stepValue, valueToFraction, type Scale } from './logScale';
import { t } from '../i18n';

interface Props {
  id: string;
  scale: Scale;
  unit: string;
  /** null until the player has set something. */
  value: number | null;
  onChange: (v: number) => void;
  disabled?: boolean;
  accent?: string;
  fontFamily?: string | undefined;
}

export function EstimateField({ id, scale, unit, value, onChange, disabled, accent = C.ink, fontFamily }: Props) {
  const [width, setWidth] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const f = value === null ? 0 : valueToFraction(value, scale);
  const set = (v: number) => {
    setText(null);
    onChange(v);
  };
  const fromX = (x: number) => {
    if (disabled || width <= 0) return;
    set(fractionToValue(x / width, scale));
  };
  const shown = text ?? (value === null ? '' : formatEstimate(value));
  return (
    <View style={{ gap: 8 }}>
      <View
        testID={`est-${id}-slider`}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('practice.estimateField.estimateOnAScaleFrom', { v1: formatEstimate(scale.min), v2: formatEstimate(scale.max), unit })}
        accessibilityValue={{ text: value === null ? 'not set' : `${formatEstimate(value)} ${unit}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => set(stepValue(value ?? fractionToValue(0.5, scale), scale, e.nativeEvent.actionName === 'increment' ? 1 : -1))}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !disabled}
        onResponderGrant={(e) => fromX(e.nativeEvent.locationX)}
        onResponderMove={(e) => fromX(e.nativeEvent.locationX)}
        style={{ height: 40, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: C.line }}>
          <View style={{ width: `${Math.round(f * 100)}%`, height: 8, borderRadius: 4, backgroundColor: value === null ? C.borderStrong : accent }} />
        </View>
        {value !== null && (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', left: Math.max(0, f * width - 11), width: 22, height: 22, borderRadius: 11, backgroundColor: C.raised, borderWidth: 3, borderColor: accent }}
          />
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} pointerEvents="none">
        <Txt style={{ fontSize: 12, color: C.muted, fontFamily: fontFamily ?? MONO }}>{formatEstimate(scale.min)}</Txt>
        <Txt style={{ fontSize: 12, color: C.muted, fontFamily: fontFamily ?? MONO }}>{t('practice.estimateField.eachNotchIsAMultiple', { unit })}</Txt>
        <Txt style={{ fontSize: 12, color: C.muted, fontFamily: fontFamily ?? MONO }}>{formatEstimate(scale.max)}</Txt>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Btn testID={`est-${id}-down`} small tone="secondary" label={t('practice.estimateField.lower')} disabled={disabled} onPress={() => set(stepValue(value ?? fractionToValue(0.5, scale), scale, -1))} />
        <TextInput
          testID={`est-${id}-input`}
          accessibilityLabel={t('practice.estimateField.yourEstimateIn', { unit })}
          editable={!disabled}
          value={shown}
          placeholder={t('practice.estimateField.typeANumber')}
          placeholderTextColor={C.sub}
          keyboardType="numbers-and-punctuation"
          onChangeText={(t) => {
            setText(t);
            const v = parseEstimate(t);
            if (v !== null) onChange(v);
          }}
          onBlur={() => setText(null)}
          style={{ flex: 1, minWidth: 120, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 46, fontSize: 18, fontFamily: fontFamily ?? MONO, color: C.ink, backgroundColor: C.raised }}
        />
        <Btn testID={`est-${id}-up`} small tone="secondary" label={t('practice.estimateField.higher')} disabled={disabled} onPress={() => set(stepValue(value ?? fractionToValue(0.5, scale), scale, 1))} />
      </View>
    </View>
  );
}
