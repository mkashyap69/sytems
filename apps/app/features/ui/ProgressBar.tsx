import { View } from 'react-native';
import { C } from './theme';

/** A 4px hairline track with a light fill (A-Home). */
export function ProgressBar({ fraction, color = C.ink, testID, label }: { fraction: number; color?: string; testID?: string; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 4, borderRadius: 2, backgroundColor: C.line, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct}%`, height: 4, backgroundColor: color, borderRadius: 2 }} />
    </View>
  );
}
