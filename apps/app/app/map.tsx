import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { layoutGraph } from '../features/city/layout';
import { LazyMapView as MapView } from '../features/city/LazyMapView';
import { IDLE_FRAME } from '../features/city/playback';
import { FIRST_LEVEL_ID, useContent } from '../features/level/content';
import { Txt } from '../features/ui/kit';
import { C } from '../features/ui/theme';

const COLORS = { read: '#E8473B', write: '#2563EB' };

/** The town as a metro map: the first level's starter plus its reference solution. */
export default function MapScreen() {
  const { width } = useWindowDimensions();
  const full = useContent();
  const layout = useMemo(() => {
    const build = full?.level[FIRST_LEVEL_ID]?.beats.find((b) => b.type === 'build');
    if (build?.type !== 'build') return layoutGraph({ nodes: [], edges: [] });
    return layoutGraph({
      nodes: [...build.starter.nodes, ...build.solution.nodes],
      edges: [...build.starter.edges, ...build.solution.edges],
    });
  }, [full]);
  return (
    <View style={styles.root}>
      <MapView layout={layout} frame={IDLE_FRAME} slot={null} slotActive={false} onPlace={() => {}} width={Math.min(width, 900)} />
      <View style={styles.legend}>
        <Row color={COLORS.read} label="Reads: look something up (solid red)" />
        <Row color={COLORS.write} label="Writes: save something (solid blue)" />
        <Row color={COLORS.read} label="Misses: shelf was empty, fetch from storeroom (dotted red)" />
      </View>
    </View>
  );
}

function Row({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.row}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Txt style={{ fontSize: 14 }}>{label}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', backgroundColor: C.bg, paddingTop: 12 },
  legend: { gap: 6, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 22, height: 8, borderRadius: 4 },
});
