import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CityScene } from '../features/city/CityScene';
import { COLORS } from '../features/city/graph';

const MIN = 50;
const MAX = 200;
const STEP = 25;

export default function Play() {
  const [count, setCount] = useState(100);
  const [fps, setFps] = useState(0);
  const onFps = useCallback((v: number) => setFps(v), []);

  return (
    <View style={styles.root}>
      <View style={styles.canvas}>
        <CityScene droneCount={count} onFps={onFps} />
      </View>

      <View style={styles.hud} pointerEvents="box-none">
        <View style={styles.panel}>
          <Text style={styles.fps} testID="fps">
            FPS {fps}
          </Text>
          <View style={styles.row}>
            <Pressable
              style={styles.step}
              accessibilityLabel="Fewer Pips"
              onPress={() => setCount((c) => Math.max(MIN, c - STEP))}
            >
              <Text style={styles.stepText}>-</Text>
            </Pressable>
            <Text style={styles.count} testID="drone-count">
              {count} Pips
            </Text>
            <Pressable
              style={styles.step}
              accessibilityLabel="More Pips"
              onPress={() => setCount((c) => Math.min(MAX, c + STEP))}
            >
              <Text style={styles.stepText}>+</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.panel}>
          <Legend color={COLORS.read} label="Reads (look up)" />
          <Legend color={COLORS.write} label="Writes (save)" />
        </View>
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legend}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#DDEBF2' },
  canvas: { flex: 1 },
  hud: { position: 'absolute', top: 12, left: 12, gap: 8 },
  panel: { backgroundColor: 'rgba(255,255,255,0.88)', borderRadius: 12, padding: 10, gap: 6 },
  fps: { fontFamily: 'monospace', fontSize: 14, fontWeight: '700', color: '#2B2A33' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  step: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#2B2A33', alignItems: 'center', justifyContent: 'center' },
  stepText: { color: '#fff', fontSize: 20, fontWeight: '800' },
  count: { fontSize: 14, fontWeight: '600', color: '#2B2A33', minWidth: 70, textAlign: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 22, height: 8, borderRadius: 4 },
  legendText: { fontSize: 13, color: '#2B2A33' },
});
