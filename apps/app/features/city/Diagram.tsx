// The Studio build view: the same live system as a dot-grid diagram. Nodes are labelled boxes ("plain name" over "real term"),
// roads are thin 2px lines in the request colours (reads red, writes blue, misses dashed red), the free lot is a dashed box.
// Rows run top to bottom in the order a request travels; buildings of one kind sit side by side in their row.
import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { DotGrid } from '../ui/DotGrid';
import { Txt } from '../ui/kit';
import { Circle, Path, Svg } from '../ui/svg';
import { C, MONO } from '../ui/theme';
import { COLORS, type Layout } from './layout';
import type { Frame } from './playback';
import { t } from '../i18n';
import '../../generated/i18n/ns/map';

const BOX_H = 46;
const ROAD_GAP = 3.5;

interface Box {
  key: string;
  id: string;
  lot: boolean;
  kind: string;
  plain: string;
  real: string;
  cx: number;
  cy: number;
  w: number;
}
interface Road {
  key: string;
  a: Box;
  b: Box;
  color: string;
  dx: number;
  dashed: boolean;
}

export interface DiagramProps {
  layout: Layout;
  frame: Frame;
  activeKind?: string | null;
  onLot?: (kind: string) => void;
  onNode?: (id: string) => void;
  marks?: Record<string, 'selected' | 'source'>;
}

/** Rows by Map column, boxes spread across the width. */
function place(layout: Layout, width: number, height: number, activeKind: string | null) {
  // A free lot shows only for the part picked in the tray, so the diagram stays as quiet as the mockup.
  const lots = layout.lots.filter((l) => l.kind === activeKind);
  const rowsX = [...new Set([...layout.nodes.map((n) => n.mx), ...lots.map((l) => l.mx)])].sort((a, b) => a - b);
  const rowH = Math.max(60, Math.min(120, (height - 28) / Math.max(1, rowsX.length)));
  // Tall boxes: centre the rows vertically instead of hugging the top.
  const used = rowH * Math.max(0, rowsX.length - 1) + BOX_H;
  const top = Math.max(16, (height - used) / 2);
  const boxes: Box[] = [];
  rowsX.forEach((mx, r) => {
    const members = [
      ...layout.nodes.filter((n) => n.mx === mx).sort((a, b) => a.my - b.my).map((n) => ({ key: n.id, id: n.id, lot: false, kind: n.kind, plain: n.plainName, real: n.realName })),
      ...lots.filter((l) => l.mx === mx).map((l) => ({ key: l.id, id: l.id, lot: true, kind: l.kind, plain: l.plainName, real: l.realName })),
    ];
    const w = Math.max(92, Math.min(150, (width - 24) / members.length - 10));
    members.forEach((m, i) => boxes.push({ ...m, cx: (width * (i + 0.5)) / members.length, cy: top + rowH * r + BOX_H / 2, w }));
  });
  return { boxes, contentH: Math.max(height, top + used + 16) };
}

const roadPath = (a: Box, b: Box, dx: number) => {
  const x1 = a.cx + dx;
  const y1 = a.cy + BOX_H / 2;
  const x2 = b.cx + dx;
  const y2 = b.cy - BOX_H / 2;
  const my = (y1 + y2) / 2;
  return { d: `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`, p: [x1, y1, x1, my, x2, my, x2, y2] as const };
};
const bez = (p: readonly number[], t: number) => {
  const u = 1 - t;
  const f = (i: number) => u * u * u * p[i]! + 3 * u * u * t * p[i + 2]! + 3 * u * t * t * p[i + 4]! + t * t * t * p[i + 6]!;
  return { x: f(0), y: f(1) };
};

/** Small squares riding the roads while the system runs (or idling slowly). Own clock so the boxes do not re-render. */
function Traffic({ roads, frame, width, height }: { roads: Road[]; frame: Frame; width: number; height: number }) {
  const [clock, setClock] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const start = Date.now();
    const tick = () => {
      const now = Date.now();
      if (now - last > 40) {
        last = now;
        setClock((now - start) / 1000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const per = Math.max(1, Math.min(4, Math.round(frame.pipCount / 40)));
  const speed = frame.speed * 0.06;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {roads.map((r, ri) => {
        const { p } = roadPath(r.a, r.b, r.dx);
        return Array.from({ length: per }, (_, i) => {
          const f = (((i / per + clock * speed + ri * 0.13) % 1) + 1) % 1;
          const pt = bez(p, f);
          return <Circle key={`${r.key}-${i}`} cx={pt.x} cy={pt.y} r={2.6} fill={r.color} />;
        });
      })}
    </Svg>
  );
}

const NodeBox = memo(function NodeBox({ b, util, over, mark, active, onPress }: { b: Box; util: number | undefined; over: boolean; mark: 'selected' | 'source' | undefined; active: boolean; onPress: (() => void) | undefined }) {
  const lit = mark === 'selected' || (b.lot && active);
  const border = over ? C.alert : mark === 'source' ? C.writeText : lit ? C.ink : b.lot ? C.borderStrong : C.borderStrong;
  return (
    <Pressable
      testID={b.lot ? `city-lot-${b.kind}` : `city-node-${b.id}`}
      accessibilityRole="button"
      accessibilityLabel={b.lot ? `${t('map.mapView.freeLot')}: ${b.plain}` : `${b.plain}, ${b.real.toLowerCase()}`}
      disabled={!onPress}
      onPress={onPress}
      style={{
        position: 'absolute',
        left: b.cx - b.w / 2,
        top: b.cy - BOX_H / 2,
        width: b.w,
        height: BOX_H,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 10,
        backgroundColor: lit ? '#16181D' : b.lot ? 'transparent' : C.raised,
        borderWidth: lit || mark === 'source' ? 1.5 : 1,
        borderStyle: b.lot && !lit ? 'dashed' : 'solid',
        borderColor: border,
        justifyContent: 'center',
        gap: 1,
        ...(lit ? { shadowColor: C.ink, shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } } : {}),
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <Txt numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, fontWeight: lit ? '600' : '500', color: b.lot ? C.sub : C.ink }}>{b.plain}</Txt>
        {util !== undefined && <Txt style={{ fontFamily: MONO, fontSize: 11, color: over ? C.warnText : C.sub }}>{`${Math.round(util * 100)}%`}</Txt>}
      </View>
      <Txt numberOfLines={1} style={{ fontSize: 11, color: lit ? C.sub : C.muted }}>
        {b.lot ? t('map.mapView.freeLot') : over ? `${b.real.toLowerCase()} · ${t('map.mapView.overloaded')}` : b.real.toLowerCase()}
      </Txt>
    </Pressable>
  );
});

export function Diagram({ layout, frame, activeKind = null, onLot, onNode, marks }: DiagramProps) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { boxes, contentH } = useMemo(() => place(layout, size.w, size.h, activeKind), [layout, size.w, size.h, activeKind]);
  const roads = useMemo(() => {
    const byId = new Map(boxes.filter((b) => !b.lot).map((b) => [b.id, b]));
    const out: Road[] = [];
    for (const e of layout.edges) {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (!a || !b) continue;
      const both = e.reads && e.writes && !e.miss;
      if (e.miss) out.push({ key: `${e.from}-${e.to}-m`, a, b, color: COLORS.read, dx: 0, dashed: true });
      else {
        if (e.reads) out.push({ key: `${e.from}-${e.to}-r`, a, b, color: COLORS.read, dx: both ? -ROAD_GAP : 0, dashed: false });
        if (e.writes) out.push({ key: `${e.from}-${e.to}-w`, a, b, color: COLORS.write, dx: both ? ROAD_GAP : 0, dashed: false });
      }
    }
    return out;
  }, [boxes, layout.edges]);
  const hasMiss = roads.some((r) => r.dashed);
  const missRoad = roads.find((r) => r.dashed);

  return (
    <DotGrid
      testID="diagram"
      gap={16}
      background="#0E1013"
      style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: C.line }}
    >
      <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
        {size.w > 0 && (
          <ScrollView contentContainerStyle={{ height: contentH }} showsVerticalScrollIndicator={false}>
            <View style={{ width: size.w, height: contentH }}>
              <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0 }}>
                <Svg width={size.w} height={contentH} viewBox={`0 0 ${size.w} ${contentH}`}>
                  {roads.map((r) => (
                    <Path key={r.key} d={roadPath(r.a, r.b, r.dx).d} stroke={r.color} strokeWidth={2} fill="none" {...(r.dashed ? { strokeDasharray: '4 4' } : {})} />
                  ))}
                </Svg>
              </View>
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
                <Traffic roads={roads} frame={frame} width={size.w} height={contentH} />
              </View>
              {hasMiss && missRoad && (
                <Txt style={{ position: 'absolute', left: (missRoad.a.cx + missRoad.b.cx) / 2 + 8, top: (missRoad.a.cy + missRoad.b.cy) / 2 - 8, fontSize: 11, color: C.readText }}>{t('map.mapView.misses')}</Txt>
              )}
              {boxes.map((b) => {
                const nf = b.lot ? undefined : frame.nodes[b.id];
                const isClient = b.kind === 'client';
                return (
                  <NodeBox
                    key={b.key}
                    b={b}
                    util={nf && !isClient ? nf.utilization : undefined}
                    over={!!nf?.overloaded && !isClient}
                    mark={b.lot ? undefined : marks?.[b.id]}
                    active={b.lot && activeKind === b.kind}
                    onPress={b.lot ? (onLot ? () => onLot(b.kind) : undefined) : onNode ? () => onNode(b.id) : undefined}
                  />
                );
              })}
            </View>
          </ScrollView>
        )}
      </View>
    </DotGrid>
  );
}
