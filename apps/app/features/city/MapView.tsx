import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { C, FONT } from '../ui/theme';
import { COLORS, mapViewBox, routeFor, type Layout, type LayoutNode } from './layout';
import type { Frame } from './playback';
import { t } from '../i18n';
import '../../generated/i18n/ns/map';

const VIEW_W = 100;
const VIEW_H = 70;

const LINE_OFFSET = 1.4;
const RING_R = 5.2;
const RING_LEN = 2 * Math.PI * RING_R;

type Pt = { x: number; y: number };

function pointAt(pts: Pt[], t: number): Pt {
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    lens.push(l);
    total += l;
  }
  if (!lens.length) return pts[0] ?? { x: 0, y: 0 };
  let d = (((t % 1) + 1) % 1) * total;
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
const line = (nodes: LayoutNode[], dy: number): Pt[] => nodes.map((n) => ({ x: n.mx, y: n.my + dy }));

export interface MapViewProps {
  layout: Layout;
  frame: Frame;
  /** Kind picked in the palette: its free lot is highlighted. */
  activeKind?: string | null;
  onLot?: (kind: string) => void;
  onNode?: (id: string) => void;
  /** Buildings to highlight (selected, or the source of a road being drawn). */
  marks?: Record<string, 'selected' | 'source'>;
  width: number;
}

/** The same live system as a flat metro map: trains per line, load rings on stations. */
export function MapView({ layout, frame, activeKind = null, onLot, onNode, marks, width }: MapViewProps) {
  const [clock, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const start = Date.now();
    const tick = () => {
      const now = Date.now();
      if (now - last > 33) {
        last = now;
        setT((now - start) / 1000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const readRoute = routeFor(layout, 'read');
  const writeRoute = routeFor(layout, 'write');
  const readPts = line(readRoute, -LINE_OFFSET);
  const writePts = line(writeRoute, LINE_OFFSET);
  const cache = layout.nodes.find((n) => n.kind === 'cache');
  const db = layout.nodes.find((n) => n.kind === 'database');
  const missPts: Pt[] = cache && db ? [{ x: cache.mx, y: cache.my }, { x: db.mx, y: db.my }] : [];

  const perLine = Math.max(2, Math.min(8, Math.round(frame.pipCount / 25)));
  const lineSpeed = frame.speed * 0.03;
  const trains: { pts: Pt[]; color: string; offset: number; speed: number }[] = [];
  for (let i = 0; i < perLine; i++) {
    trains.push({ pts: readPts, color: COLORS.read, offset: i / perLine, speed: lineSpeed });
    trains.push({ pts: writePts, color: COLORS.write, offset: (i + 0.5) / perLine, speed: lineSpeed * 0.8 });
  }
  if (missPts.length) {
    const misses = frame.nodes[cache!.id]?.hitRatio === undefined ? 2 : Math.max(1, Math.round((1 - (frame.nodes[cache!.id]!.hitRatio ?? 0)) * 4));
    for (let i = 0; i < misses; i++) trains.push({ pts: missPts, color: COLORS.read, offset: i / misses, speed: 0.12 });
  }

  const box = mapViewBox(layout);
  const h = (width * box.h) / VIEW_W;
  return (
    <View style={{ width, height: h }}>
      <Svg width={width} height={h} viewBox={`0 ${box.y0} ${VIEW_W} ${box.h}`} accessibilityLabel={t('map.mapView.transitMapOfTheTown')}>
        <Rect x={0} y={box.y0} width={VIEW_W} height={box.h} fill={C.bg} />

        {layout.edges.map((e) => {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (!a || !b) return null;
          const key = `${e.from}-${e.to}`;
          return (
            <G key={key}>
              {e.reads && !e.miss && (
                <Polyline points={toStr([{ x: a.mx, y: a.my - LINE_OFFSET }, { x: b.mx, y: b.my - LINE_OFFSET }])} fill="none" stroke={COLORS.read} strokeWidth={1.4} strokeLinecap="round" />
              )}
              {e.writes && (
                <Polyline points={toStr([{ x: a.mx, y: a.my + LINE_OFFSET }, { x: b.mx, y: b.my + LINE_OFFSET }])} fill="none" stroke={COLORS.write} strokeWidth={1.4} strokeLinecap="round" />
              )}
              {e.miss && (
                <Polyline points={toStr([{ x: a.mx, y: a.my }, { x: b.mx, y: b.my }])} fill="none" stroke={COLORS.read} strokeWidth={1.1} strokeDasharray="0.1 2" strokeLinecap="round" />
              )}
            </G>
          );
        })}
        {layout.edges.some((e) => e.miss) && cache && db && (
          <SvgText x={(cache.mx + db.mx) / 2 + 3} y={(cache.my + db.my) / 2 - 1} fontSize={2.4} fontFamily={FONT} fill={COLORS.read}>
            {t('map.mapView.misses')}
          </SvgText>
        )}

        {layout.nodes.map((n) => {
          const nf = frame.nodes[n.id];
          const util = nf?.utilization ?? 0;
          const showRing = nf !== undefined && n.kind !== 'client';
          const over = !!nf?.overloaded && n.kind !== 'client';
          const above = n.kind === 'cache';
          return (
            <G key={n.id} onPress={onNode ? () => onNode(n.id) : undefined} testID={`map-node-${n.id}`}>
              {onNode && <Circle cx={n.mx} cy={n.my} r={7} fill="rgba(0,0,0,0.001)" />}
              {marks?.[n.id] && <Circle cx={n.mx} cy={n.my} r={4.6} fill={marks[n.id] === 'source' ? 'rgba(91,141,239,0.35)' : 'rgba(43,181,168,0.35)'} stroke={marks[n.id] === 'source' ? '#5B8DEF' : C.teal} strokeWidth={0.9} />}
              {showRing && (
                <>
                  <Circle cx={n.mx} cy={n.my} r={RING_R} fill="none" stroke="#E3DCCD" strokeWidth={1} />
                  <Circle
                    cx={n.mx}
                    cy={n.my}
                    r={RING_R}
                    fill="none"
                    stroke={over ? COLORS.alert : '#2B2A33'}
                    strokeWidth={over ? 1.8 : 1}
                    strokeDasharray={`${RING_LEN * Math.min(util, 1)} ${RING_LEN}`}
                    transform={`rotate(-90 ${n.mx} ${n.my})`}
                  />
                  {over && <Circle cx={n.mx} cy={n.my} r={RING_R + 1.4} fill="none" stroke={COLORS.alert} strokeWidth={0.9} />}
                </>
              )}
              <Circle cx={n.mx} cy={n.my} r={3} fill="#fff" stroke="#2B2A33" strokeWidth={0.9} />
              <SvgText x={n.mx} y={n.my + (above ? -8.4 : 9.2)} fontSize={2.6} fontWeight="700" fontFamily={FONT} fill="#2B2A33" textAnchor="middle">
                {n.plainName}
              </SvgText>
              <SvgText x={n.mx} y={n.my + (above ? -10.7 : 11.6)} fontSize={1.9} fontFamily={FONT} fill="#5B5963" textAnchor="middle">
                {n.realName.toLowerCase()}
              </SvgText>
              {showRing && (
                <SvgText x={n.mx} y={n.my + 0.9} fontSize={2.4} fontWeight="700" fontFamily={FONT} fill="#2B2A33" textAnchor="middle">
                  {Math.round(util * 100)}%
                </SvgText>
              )}
              {over && (
                <SvgText x={n.mx} y={n.my + (above ? -13.2 : 14)} fontSize={2.3} fontWeight="700" fontFamily={FONT} fill={C.amberInk} textAnchor="middle">
                  {t('map.mapView.overloaded')}
                </SvgText>
              )}
            </G>
          );
        })}

        {layout.lots.map((lot) => {
          const active = activeKind === lot.kind;
          return (
            <G key={lot.id} onPress={onLot ? () => onLot(lot.kind) : undefined} testID={`map-lot-${lot.kind}`}>
              <Circle cx={lot.mx} cy={lot.my} r={5.2} fill={active ? 'rgba(43,181,168,0.25)' : 'rgba(43,181,168,0.08)'} stroke={C.teal} strokeWidth={active ? 1.4 : 0.8} strokeDasharray="1.6 1.2" />
              <SvgText x={lot.mx} y={lot.my - 0.4} fontSize={2} fontWeight="700" fontFamily={FONT} fill={C.tealDark} textAnchor="middle">
                {t('map.mapView.freeLot')}
              </SvgText>
              <SvgText x={lot.mx} y={lot.my + 2.3} fontSize={1.9} fontFamily={FONT} fill={C.tealDark} textAnchor="middle">
                {lot.plainName}
              </SvgText>
            </G>
          );
        })}

        {trains.map((tr, i) => {
          const p = pointAt(tr.pts, tr.offset + clock * tr.speed);
          return <Rect key={i} x={p.x - 1.1} y={p.y - 1.1} width={2.2} height={2.2} rx={0.5} fill="#fff" stroke={tr.color} strokeWidth={0.7} />;
        })}
      </Svg>
    </View>
  );
}
