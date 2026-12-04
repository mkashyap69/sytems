import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MutableRefObject, ReactElement } from 'react';
import { kindDef, type ModelKey } from '../canvas/kinds';
import { useEffectiveEquipped } from '../engagement/useEffectiveEquipped';
import { skinColor, skinStyle } from './skin';
import { COLORS, routesFor, type Layout, type LayoutEdge, type LayoutNode, type Lot } from './layout';
import { MAX_PIPS, type Frame } from './playback';
import { Pip } from '../characters/Pip';
import { moodToPose, type PipMood } from '../characters/pipFaces';
import { useFrame } from './r3f';

/** Bevelled block: a rounded box. Shared by every building and every Pip. */
function useBlock(w: number, h: number, d: number, radius = 0.12) {
  const geo = useMemo(() => new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), [w, h, d, radius]);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

interface BlockProps {
  size: [number, number, number];
  position: [number, number, number];
  color: string;
  radius?: number;
}

/** Thin light edges on every block (the Studio night look). */
function Edges({ size }: { size: [number, number, number] }) {
  const lines = useMemo(() => {
    const e = new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2]));
    return new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color: '#6B7080', transparent: true, opacity: 0.55 }));
  }, [size[0], size[1], size[2]]);
  useEffect(() => () => lines.geometry.dispose(), [lines]);
  return <primitive object={lines} />;
}

/** A small lit window: warm emissive square on a wall. */
function Win({ position, size = [0.42, 0.42, 0.06] }: { position: [number, number, number]; size?: [number, number, number] }) {
  return <Block size={size} position={position} color="#FFD98A" lit radius={0.03} plain />;
}

function Block({ size, position, color, radius, plain, lit }: BlockProps & { /** Ground and other fixtures keep their colour. */ plain?: boolean; /** A lit window: warm and emissive. */ lit?: boolean }) {
  const geo = useBlock(size[0], size[1], size[2], radius);
  const skinId = useEffectiveEquipped().skin;
  const style = plain ? null : skinStyle(skinId);
  const c = plain ? color : skinColor(color, skinId);
  return (
    <mesh geometry={geo} position={position} castShadow={!lit} receiveShadow>
      {lit ? (
        <meshStandardMaterial color={c} emissive="#FFB347" emissiveIntensity={0.9} roughness={0.6} />
      ) : style ? (
        <meshStandardMaterial
          color={c}
          roughness={style.roughness}
          metalness={style.metalness}
          transparent={style.opacity < 1}
          opacity={style.opacity}
          emissive={style.glow > 0 ? c : '#000000'}
          emissiveIntensity={style.glow}
        />
      ) : (
        <meshStandardMaterial color={c} roughness={0.7} metalness={0} />
      )}
      {!plain && !lit && <Edges size={size} />}
    </mesh>
  );
}

const GROUND_TOP = 0;

function Ground() {
  const grid = useMemo(() => {
    // Grid lines inside the slab (46 x 20), one unit per cell.
    const pts: number[] = [];
    for (let x = -22; x <= 22; x++) pts.push(x, 0, -10, x, 0, 10);
    for (let z = -10; z <= 10; z++) pts.push(-22, 0, z, 22, 0, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#23262E' }));
    lines.position.set(0, GROUND_TOP + 0.01, 0);
    return lines;
  }, []);
  return (
    <group>
      <Block size={[46, 0.6, 20]} position={[0, GROUND_TOP - 0.3, 0]} color="#111317" radius={0.2} plain />
      <primitive object={grid} />
    </group>
  );
}

function HostGate() {
  return (
    <group>
      <Block size={[0.7, 2.6, 0.7]} position={[0, 1.3, -1.2]} color="#2A2D35" />
      <Block size={[0.7, 2.6, 0.7]} position={[0, 1.3, 1.2]} color="#2A2D35" />
      <Block size={[0.9, 0.6, 3.4]} position={[0, 2.7, 0]} color="#1C1F26" />
      <Win position={[0.38, 2.7, -0.7]} size={[0.06, 0.3, 0.4]} />
      <Win position={[0.38, 2.7, 0.7]} size={[0.06, 0.3, 0.4]} />
    </group>
  );
}

function Kitchen() {
  return (
    <group>
      <Block size={[3.2, 2, 2.4]} position={[0, 1, 0]} color="#2B3140" />
      <Block size={[3.5, 0.55, 2.7]} position={[0, 2.27, 0]} color="#1C1F26" />
      <Block size={[0.5, 0.9, 0.5]} position={[1.0, 3.0, 0.4]} color="#3A3E48" />
      <Win position={[-0.8, 1.2, 1.2]} />
      <Win position={[0.2, 1.2, 1.2]} />
      <Win position={[1.1, 1.2, 1.2]} />
    </group>
  );
}

const PASTRIES = 6;
function ReadyShelf({ id, frameRef }: { id: string; frameRef: FrameRef }) {
  const stripes = [0, 1, 2, 3, 4];
  const mats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lit = useRef(-1);
  useFrame(() => {
    // Pastries light up as the hit ratio rises (target 0.9 is fully lit).
    const hit = frameRef.current.nodes[id]?.hitRatio ?? 0;
    const n = Math.min(PASTRIES, Math.round((hit / 0.9) * PASTRIES));
    if (n === lit.current) return;
    lit.current = n;
    mats.current.forEach((m, k) => {
      if (!m) return;
      const on = k < n;
      m.color.set(on ? '#F2A33A' : '#3A3E48');
      m.emissive.set(on ? '#FFB347' : '#000000');
      m.emissiveIntensity = on ? 0.7 : 0;
    });
  });
  return (
    <group>
      <Block size={[2.8, 1.1, 1.6]} position={[0, 0.55, 0]} color="#2B2F3A" />
      {stripes.map((i) => (
        <Block
          key={i}
          size={[0.56, 0.2, 2.2]}
          position={[-1.12 + i * 0.56, 1.95, 0]}
          color={i % 2 === 0 ? '#3A3E48' : '#1C1F26'}
          radius={0.05}
        />
      ))}
      <Block size={[0.14, 1.4, 0.14]} position={[-1.3, 1.2, 1.0]} color="#4A4F5C" radius={0.04} />
      <Block size={[0.14, 1.4, 0.14]} position={[1.3, 1.2, 1.0]} color="#4A4F5C" radius={0.04} />
      {Array.from({ length: PASTRIES }, (_, k) => (
        <PastryBlock key={k} position={[-1.05 + k * 0.42, 1.3, 0]} matRef={(m) => (mats.current[k] = m)} />
      ))}
    </group>
  );
}

function PastryBlock({ position, matRef }: { position: [number, number, number]; matRef: (m: THREE.MeshStandardMaterial | null) => void }) {
  const geo = useBlock(0.34, 0.3, 0.34, 0.1);
  return (
    <mesh geometry={geo} position={position} castShadow>
      <meshStandardMaterial ref={matRef} color="#3A3E48" roughness={0.6} />
    </mesh>
  );
}

function Storeroom() {
  return (
    <group>
      <Block size={[4, 2.6, 3]} position={[0, 1.3, 0]} color="#262A33" />
      <Block size={[4.3, 0.6, 3.3]} position={[0, 2.9, 0]} color="#1C1F26" />
      <Block size={[1.0, 1.5, 0.12]} position={[0, 0.75, 1.5]} color="#3A3E48" radius={0.04} />
      <Win position={[-1.3, 1.8, 1.53]} />
      <Win position={[1.3, 1.8, 1.53]} />
    </group>
  );
}

function UsersPlaza() {
  return (
    <group>
      <Block size={[2.2, 0.15, 5.4]} position={[0, 0.075, 0]} color="#23262E" radius={0.05} />
      {[-1.6, 0, 1.6].map((z) => (
        <Block key={z} size={[0.6, 0.9, 0.6]} position={[0, 0.6, z]} color="#3A3E48" radius={0.2} />
      ))}
    </group>
  );
}


/** A plain bevelled block for kinds the registry has no model for yet. On web it carries its name on a label. */
function GenericBlock({ label }: { label: string }) {
  const tex = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#14161B';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#E8EAF0';
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label.slice(0, 16), 128, 34);
    return new THREE.CanvasTexture(c);
  }, [label]);
  useEffect(() => () => tex?.dispose(), [tex]);
  return (
    <group>
      <Block size={[2.6, 1.8, 2.2]} position={[0, 0.9, 0]} color="#2B2F3A" />
      <Block size={[2.9, 0.4, 2.5]} position={[0, 2.0, 0]} color="#1C1F26" />
      {tex && (
        <sprite position={[0, 3.2, 0]} scale={[3.2, 0.8, 1]}>
          <spriteMaterial map={tex} />
        </sprite>
      )}
    </group>
  );
}

type FrameRef = MutableRefObject<Frame>;

const MODELS: Record<Exclude<ModelKey, 'shelf' | 'generic'>, () => ReactElement> = {
  plaza: UsersPlaza,
  gate: HostGate,
  kitchen: Kitchen,
  storeroom: Storeroom,
};

export type Mark = 'selected' | 'source';
const MARK_COLOR: Record<Mark, string> = { selected: '#E8EAF0', source: '#7BA4FF' };

function Building({ node, frameRef, mark, onNode }: { node: LayoutNode; frameRef: FrameRef; mark?: Mark; onNode?: (id: string) => void }) {
  const plate = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (plate.current) plate.current.visible = !!frameRef.current.nodes[node.id]?.overloaded && node.kind !== 'client';
  });
  const model = kindDef(node.kind).model;
  return (
    <group position={[node.x, 0, node.z]} onClick={onNode ? (e) => { e.stopPropagation(); onNode(node.id); } : undefined}>
      {model === 'shelf' ? <ReadyShelf id={node.id} frameRef={frameRef} /> : model === 'generic' ? <GenericBlock label={node.plainName} /> : (() => {
        const B = MODELS[model];
        return <B />;
      })()}
      <mesh ref={plate} position={[0, 0.03, 0]} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[node.kind === 'database' ? 5.2 : 4.4, 4.2]} />
        <meshBasicMaterial color={COLORS.alert} transparent opacity={0.75} />
      </mesh>
      {mark && (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[node.kind === 'database' ? 5.6 : 4.8, 4.6]} />
          <meshBasicMaterial color={MARK_COLOR[mark]} transparent opacity={0.55} />
        </mesh>
      )}
    </group>
  );
}

const LANE = 0.75;

function Road({ edge, a, b }: { edge: LayoutEdge; a: LayoutNode; b: LayoutNode }) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const ang = -Math.atan2(dz, dx);
  const px = -dz / len;
  const pz = dx / len;
  const lane = (off: number, color: string, key: string) => (
    <group key={key} position={[(a.x + b.x) / 2 + px * off, 0.04, (a.z + b.z) / 2 + pz * off]} rotation={[0, ang, 0]}>
      <Block size={[len, 0.08, 0.9]} position={[0, 0, 0]} color={color} radius={0.03} />
    </group>
  );
  return (
    <>
      {edge.reads && lane(-LANE, COLORS.read, 'r')}
      {edge.writes && lane(LANE, COLORS.write, 'w')}
    </>
  );
}

/** A free lot: where the next building of its kind can go. Pulses when its kind is picked from the palette. */
function FreeLot({ lot, active, onLot }: { lot: Lot; active: boolean; onLot?: (kind: string) => void }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const geo = useBlock(3.4, 0.24, 2.2, 0.1);
  useFrame((state) => {
    if (!mat.current) return;
    const pulse = active ? 0.55 + 0.35 * Math.sin(state.clock.elapsedTime * 5) : 0.15;
    mat.current.emissiveIntensity = pulse;
    mat.current.opacity = active ? 0.85 : 0.5;
  });
  return (
    <mesh geometry={geo} position={[lot.x, 0.12, lot.z]} onClick={onLot ? (e) => { e.stopPropagation(); onLot(lot.kind); } : undefined}>
      <meshStandardMaterial ref={mat} color={active ? '#E8EAF0' : '#6B7080'} emissive="#E8EAF0" transparent opacity={0.6} />
    </mesh>
  );
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface PipState {
  kind: 'read' | 'write';
  route: number; // which of the parallel routes (which kitchen) this Pip takes, round-robin
  s: number; // distance travelled along the route
  checked: number; // last node index passed
  waiting: boolean;
  r: number; // wait roll
  e: number; // drop roll
  dropT: number; // -1 when not dropping
  jitter: number;
  phase: number;
  speedMul: number;
}

interface Path {
  nodes: LayoutNode[];
  cum: number[];
  total: number;
  lane: number;
}

function buildPaths(layout: Layout, kind: 'read' | 'write'): Path[] {
  return routesFor(layout, kind).map((nodes) => buildPath(nodes, kind));
}

function buildPath(nodes: LayoutNode[], kind: 'read' | 'write'): Path {
  const cum = [0];
  for (let i = 1; i < nodes.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(nodes[i]!.x - nodes[i - 1]!.x, nodes[i]!.z - nodes[i - 1]!.z));
  }
  return { nodes, cum, total: Math.max(cum[cum.length - 1]!, 1e-6), lane: kind === 'read' ? -LANE : LANE };
}

const COLOR_OBJ = { read: new THREE.Color(COLORS.read), write: new THREE.Color(COLORS.write) };

function Pips({ layout, frameRef, maxPips, stress }: { layout: Layout; frameRef: FrameRef; maxPips: number; stress: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useBlock(0.42, 0.42, 0.42, 0.1);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const paths = useMemo(() => ({ read: buildPaths(layout, 'read'), write: buildPaths(layout, 'write') }), [layout]);
  const rnd = useMemo(() => mulberry32(42), []);
  const pips = useMemo<PipState[]>(
    () => {
      const seen = { read: 0, write: 0 };
      return Array.from({ length: MAX_PIPS }, (_, i): PipState => {
        const kind = i % 5 < 3 ? 'read' : 'write';
        return {
        kind,
        route: seen[kind]++,
        s: rnd() * 20,
        checked: 0,
        waiting: false,
        r: rnd(),
        e: rnd(),
        dropT: -1,
        jitter: (rnd() - 0.5) * 0.5,
        phase: rnd() * Math.PI * 2,
        speedMul: 0.8 + rnd() * 0.4,
        };
      });
    },
    [rnd],
  );

  // Colours are per instance and never change after this.
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    pips.forEach((p, i) => m.setColorAt(i, COLOR_OBJ[p.kind]));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [pips]);

  useFrame((state, rawDt) => {
    const m = mesh.current;
    if (!m) return;
    const dt = Math.min(rawDt, 0.1);
    const frame = frameRef.current;
    m.count = stress ? Math.min(STRESS_PIPS, MAX_PIPS) : Math.min(frame.pipCount, maxPips, MAX_PIPS);
    const t = state.clock.elapsedTime;
    for (let i = 0; i < m.count; i++) {
      const p = pips[i]!;
      const lanes = paths[p.kind];
      const path = lanes[p.route % lanes.length]!;
      const last = path.nodes.length - 1;
      if (last < 1) continue;
      let x = 0;
      let y = 0.55 + Math.sin(t * 4 + p.phase) * 0.06;
      let z = 0;
      let scale = 1;

      if (p.dropT >= 0) {
        // Dropped on an error: tumbles off the road and shrinks away.
        p.dropT += dt;
        const n = path.nodes[p.checked]!;
        const k = Math.min(p.dropT / 0.7, 1);
        x = n.x;
        z = n.z + path.lane + k * 1.6;
        y = 0.55 - k * 0.5;
        scale = 1 - k;
        if (p.dropT > 0.7) {
          p.dropT = -1;
          p.s = 0;
          p.checked = 0;
          p.r = rnd();
          p.e = rnd();
        }
      } else {
        const nextK = Math.min(p.checked + 1, last);
        const atNode = p.s >= path.cum[nextK]!;
        if (!p.waiting) p.s += frame.speed * p.speedMul * dt;
        if (p.s >= path.cum[nextK]! && p.checked < last) {
          const node = path.nodes[nextK]!;
          const nf = frame.nodes[node.id];
          // Drop here when this is the busiest overloaded node and the Pip rolled an error.
          if (nf && nf.utilization > 1 && p.e < frame.errorRate && nf.utilization >= maxUtil(frame, path)) {
            p.dropT = 0;
            p.checked = nextK;
            p.s = path.cum[nextK]!;
            p.waiting = false;
          } else if (nf && p.r < nf.waitShare) {
            p.waiting = true;
            p.s = path.cum[nextK]!;
          } else {
            p.waiting = false;
            p.checked = nextK;
          }
        } else if (p.waiting && atNode) {
          const nf = frame.nodes[path.nodes[nextK]!.id];
          if (!nf || p.r >= nf.waitShare) {
            p.waiting = false;
            p.checked = nextK;
          }
        }
        if (p.s >= path.total && !p.waiting && p.dropT < 0) {
          p.s = 0;
          p.checked = 0;
          p.r = rnd();
          p.e = rnd();
        }
        if (p.waiting) {
          // Circle above the building while it catches up.
          const n = path.nodes[Math.min(p.checked + 1, last)]!;
          const a = t * 1.8 + p.phase;
          x = n.x + Math.cos(a) * 1.5;
          z = n.z + Math.sin(a) * 1.5;
          y = 3.9 + Math.sin(t * 3 + p.phase) * 0.1;
        } else {
          const s = Math.min(p.s, path.total);
          let seg = 1;
          while (seg < path.cum.length - 1 && path.cum[seg]! < s) seg++;
          const a = path.nodes[seg - 1]!;
          const b = path.nodes[seg]!;
          const f = Math.max(0, Math.min(1, (s - path.cum[seg - 1]!) / Math.max(1e-6, path.cum[seg]! - path.cum[seg - 1]!)));
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.max(Math.hypot(dx, dz), 1e-6);
          x = a.x + dx * f - (dz / len) * path.lane + (-dz / len) * p.jitter * 0.3;
          z = a.z + dz * f + (dx / len) * path.lane + (dx / len) * p.jitter * 0.3;
        }
      }
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(Math.max(scale, 0.001));
      dummy.rotation.set(0, t * 0.8 + p.phase, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[geo, undefined, MAX_PIPS]} castShadow frustumCulled={false}>
      <meshStandardMaterial roughness={0.5} />
    </instancedMesh>
  );
}

function maxUtil(frame: Frame, path: Path): number {
  let m = 0;
  for (const n of path.nodes) m = Math.max(m, frame.nodes[n.id]?.utilization ?? 0);
  return m;
}

/** Pip count used while the tier benchmark runs, so it measures a busy town. */
const STRESS_PIPS = 150;

export interface SceneContentsProps {
  layout: Layout;
  frameRef: FrameRef;
  /** Kind picked in the palette: its free lot pulses. */
  activeKind?: string | null;
  /** A free lot was tapped. */
  onLot?: (kind: string) => void;
  /** A building was tapped. */
  onNode?: (id: string) => void;
  /** Buildings to highlight (selected, or the source of a road being drawn). */
  marks?: Record<string, Mark>;
  /** Device tier limits. Defaults are the high tier. */
  shadows?: boolean;
  maxPips?: number;
  /** Render STRESS_PIPS Pips regardless of the frame (tier benchmark). */
  stress?: boolean;
  /** How the last rush hour went; drives Pip's clip and face. */
  mood?: PipMood;
}

/** Pip waits beside the Host gate, turned toward the default camera. */
function GatePip({ node, mood }: { node: LayoutNode; mood: PipMood }) {
  const pose = moodToPose(mood);
  const at: [number, number, number] = [node.x - 0.4, 0.15, node.z - 2.8];
  const facing = Math.atan2(-14 - at[0], 22 - at[2]);
  return <Pip position={at} rotationY={facing} scale={0.9} clip={pose.clip} face={pose.face} />;
}

export function SceneContents({ layout, frameRef, activeKind = null, onLot, onNode, marks, shadows = true, maxPips = MAX_PIPS, stress = false, mood = 'idle' }: SceneContentsProps) {
  const byId = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const firstGate = layout.nodes.find((n) => n.kind === 'loadBalancer');
  return (
    <>
      <color attach="background" args={['#0B0C0F']} />
      <hemisphereLight args={['#9DB0D8', '#14161B', 0.9]} />
      <directionalLight
        position={[-12, 22, 14]}
        intensity={0.9}
        castShadow={shadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.0005}
      />
      <Ground />
      {layout.edges.map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        return a && b ? <Road key={`${e.from}-${e.to}`} edge={e} a={a} b={b} /> : null;
      })}
      {layout.nodes.map((n) => (
        <Building key={n.id} node={n} frameRef={frameRef} mark={marks?.[n.id]} onNode={onNode} />
      ))}
      {layout.lots.map((l) => (
        <FreeLot key={l.id} lot={l} active={activeKind === l.kind} onLot={onLot} />
      ))}
      <Pips layout={layout} frameRef={frameRef} maxPips={maxPips} stress={stress} />
      {firstGate && <GatePip node={firstGate} mood={mood} />}
    </>
  );
}
