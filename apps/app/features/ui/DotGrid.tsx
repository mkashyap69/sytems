import { useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Path, Svg } from './svg';
import { C } from './theme';

/** The Studio canvas ground: a field of 1px dots on a regular grid (A-Home and A-Build). Children draw on top. */
export function DotGrid({ gap = 14, color = '#1F222A', background, style, children, testID }: { gap?: number; color?: string; background?: string; style?: StyleProp<ViewStyle>; children?: ReactNode; testID?: string }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  let d = '';
  for (let y = gap / 2; y < size.h; y += gap) for (let x = gap / 2; x < size.w; x += gap) d += `M${x} ${y}h0.01`;
  return (
    <View
      testID={testID}
      onLayout={(e) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}
      style={[{ backgroundColor: background ?? C.bg, overflow: 'hidden' }, style]}
    >
      {size.w > 0 && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
            <Path d={d} stroke={color} strokeWidth={1.5} strokeLinecap="round" fill="none" />
          </Svg>
        </View>
      )}
      {children}
    </View>
  );
}
