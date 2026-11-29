import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { COLORS, NODES, ROUTES, type NodeId } from '../features/city/graph';

const VIEW_W = 100;
const VIEW_H = 70;
const LINE_OFFSET = 1.4;

type Pt = { x: number; y: number };

function linePoints(route: NodeId[], dy: number): Pt[] {
  return route.map((id) => ({ x: NODES[id].mx, y: NODES[id].my + dy }));
}

function pointAt(pts: Pt[], t: number): Pt {
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    lens.push(l);
    total += l;
  }
  let d = (t % 1) * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]!) {
      const f = d / lens[i]!;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    d -= lens[i]!;
  }
  return pts[pts.length - 1]!;
}

const toStr = (pts: Pt[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

const READ_PTS = linePoints(ROUTES.read, -LINE_OFFSET);
const WRITE_PTS = linePoints(ROUTES.write, LINE_OFFSET);
const MISS_PTS: Pt[] = [
  { x: NODES.shelf.mx, y: NODES.shelf.my },
  { x: NODES.store.mx, y: NODES.store.my },
];

// Train markers: [progress offset, line]. Squares so colour is not the only cue.
const TRAINS: { offset: number; speed: number; kind: 'read' | 'write' | 'miss' }[] = [
  { offset: 0, speed: 0.09, kind: 'read' },
  { offset: 0.5, speed: 0.09, kind: 'read' },
  { offset: 0.25, speed: 0.07, kind: 'write' },
  { offset: 0.75, speed: 0.07, kind: 'write' },
  { offset: 0.1, speed: 0.12, kind: 'miss' },
];

const KIND_PTS = { read: READ_PTS, write: WRITE_PTS, miss: MISS_PTS };
const KIND_COLOR = { read: COLORS.read, write: COLORS.write, miss: COLORS.read };

export default function MapScreen() {
  const { width } = useWindowDimensions();
  const [t, setT] = useState(0);

  useEffect(() => {
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      setT((Date.now() - start) / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const w = Math.min(width, 900);
  const h = (w * VIEW_H) / VIEW_W;

  return (
    <View style={styles.root}>
      <Svg width={w} height={h} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} accessibilityLabel="Transit map of the Rush Hour district">
        <Rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill="#F4EFE6" />

        <Polyline points={toStr(READ_PTS)} fill="none" stroke={COLORS.read} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
        <Polyline points={toStr(WRITE_PTS)} fill="none" stroke={COLORS.write} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
        <Line
          x1={MISS_PTS[0]!.x}
          y1={MISS_PTS[0]!.y}
          x2={MISS_PTS[1]!.x}
          y2={MISS_PTS[1]!.y}
          stroke={COLORS.read}
          strokeWidth={1.1}
          strokeDasharray="0.1 2"
          strokeLinecap="round"
        />

        {Object.values(NODES).map((n) => (
          <G key={n.id}>
            <Circle cx={n.mx} cy={n.my} r={3} fill="#fff" stroke="#2B2A33" strokeWidth={0.9} />
            <SvgText x={n.mx} y={n.my + (n.id === 'shelf' ? -5.5 : 8)} fontSize={3.2} fontWeight="700" fill="#2B2A33" textAnchor="middle">
              {n.label}
            </SvgText>
            <SvgText x={n.mx} y={n.my + (n.id === 'shelf' ? -9 : 11.5)} fontSize={2.2} fill="#5B5963" textAnchor="middle">
              {n.term}
            </SvgText>
          </G>
        ))}

        <SvgText x={(NODES.shelf.mx + NODES.store.mx) / 2 + 3} y={(NODES.shelf.my + NODES.store.my) / 2 - 1} fontSize={2.4} fill={COLORS.read}>
          misses
        </SvgText>

        {TRAINS.map((tr, i) => {
          const p = pointAt(KIND_PTS[tr.kind], tr.offset + t * tr.speed);
          return <Rect key={i} x={p.x - 1.1} y={p.y - 1.1} width={2.2} height={2.2} rx={0.5} fill="#fff" stroke={KIND_COLOR[tr.kind]} strokeWidth={0.7} />;
        })}
      </Svg>

      <View style={styles.legend}>
        <LegendRow color={COLORS.read} label="Reads: look something up (solid red)" />
        <LegendRow color={COLORS.write} label="Writes: save something (solid blue)" />
        <LegendRow color={COLORS.read} label="Misses: shelf was empty, fetch from storeroom (dotted red)" />
      </View>
    </View>
  );
}

function LegendRow({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', backgroundColor: '#F4EFE6', paddingTop: 12 },
  legend: { gap: 6, padding: 16 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 22, height: 8, borderRadius: 4 },
  legendText: { fontSize: 14, color: '#2B2A33' },
});
