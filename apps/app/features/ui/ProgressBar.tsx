import { View } from 'react-native';
import { C } from './theme';

export function ProgressBar({ fraction, color = C.good, testID, label }: { fraction: number; color?: string; testID?: string; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 14, borderRadius: 7, backgroundColor: C.sand, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct}%`, height: 14, backgroundColor: color, borderRadius: 7 }} />
    </View>
  );
}
