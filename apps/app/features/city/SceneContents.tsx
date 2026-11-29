import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MutableRefObject } from 'react';
import { COLORS, routeFor, type Layout, type LayoutEdge, type LayoutNode, type Slot } from './layout';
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

function Block({ size, position, color, radius }: BlockProps) {
  const geo = useBlock(size[0], size[1], size[2], radius);
  return (
    <mesh geometry={geo} position={position} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.7} metalness={0} />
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
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#D3DACF' }));
    lines.position.set(0, GROUND_TOP + 0.01, 0);
    return lines;
  }, []);
  return (
    <group>
      <Block size={[46, 0.6, 20]} position={[0, GROUND_TOP - 0.3, 0]} color="#F6F8F1" radius={0.2} />
      <primitive object={grid} />
    </group>
  );
}

function HostGate() {
  return (
    <group>
      <Block size={[0.7, 2.6, 0.7]} position={[0, 1.3, -1.2]} color="#2BB5A8" />
      <Block size={[0.7, 2.6, 0.7]} position={[0, 1.3, 1.2]} color="#2BB5A8" />
      <Block size={[0.9, 0.6, 3.4]} position={[0, 2.7, 0]} color="#1F8F85" />
    </group>
  );
}

function Kitchen() {
  return (
    <group>
      <Block size={[3.2, 2, 2.4]} position={[0, 1, 0]} color="#5B8DEF" />
      <Block size={[3.5, 0.55, 2.7]} position={[0, 2.27, 0]} color="#F59E4B" />
      <Block size={[0.5, 0.9, 0.5]} position={[1.0, 3.0, 0.4]} color="#8A9BB8" />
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
      m.color.set(on ? '#F2A33A' : '#CFC8BA');
      m.emissive.set(on ? '#FFB347' : '#000000');
      m.emissiveIntensity = on ? 0.7 : 0;
    });
  });
  return (
    <group>
      <Block size={[2.8, 1.1, 1.6]} position={[0, 0.55, 0]} color="#F6E7C8" />
      {stripes.map((i) => (
        <Block
          key={i}
          size={[0.56, 0.2, 2.2]}
          position={[-1.12 + i * 0.56, 1.95, 0]}
          color={i % 2 === 0 ? '#FFFFFF' : '#F2766B'}
          radius={0.05}
        />
      ))}
      <Block size={[0.14, 1.4, 0.14]} position={[-1.3, 1.2, 1.0]} color="#8B6B4A" radius={0.04} />
      <Block size={[0.14, 1.4, 0.14]} position={[1.3, 1.2, 1.0]} color="#8B6B4A" radius={0.04} />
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
      <meshStandardMaterial ref={matRef} color="#CFC8BA" roughness={0.6} />
    </mesh>
  );
}

function Storeroom() {
  return (
    <group>
      <Block size={[4, 2.6, 3]} position={[0, 1.3, 0]} color="#F4A9C4" />
      <Block size={[4.3, 0.6, 3.3]} position={[0, 2.9, 0]} color="#3B3550" />
      <Block size={[1.0, 1.5, 0.12]} position={[0, 0.75, 1.5]} color="#7A5C74" radius={0.04} />
    </group>
  );
}

function UsersPlaza() {
  return (
    <group>
      <Block size={[2.2, 0.15, 5.4]} position={[0, 0.075, 0]} color="#D9D4C7" radius={0.05} />
      {[-1.6, 0, 1.6].map((z) => (
        <Block key={z} size={[0.6, 0.9, 0.6]} position={[0, 0.6, z]} color="#9AA3B2" radius={0.2} />
      ))}
    </group>
  );
}


type FrameRef = MutableRefObject<Frame>;

const KIND_BUILDING = {
  client: UsersPlaza,
  loadBalancer: HostGate,
  server: Kitchen,
  database: Storeroom,
} as const;

function Building({ node, frameRef }: { node: LayoutNode; frameRef: FrameRef }) {
  const plate = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (plate.current) plate.current.visible = !!frameRef.current.nodes[node.id]?.overloaded && node.kind !== 'client';
  });
  return (
    <group position={[node.x, 0, node.z]}>
      {node.kind === 'cache' ? <ReadyShelf id={node.id} frameRef={frameRef} /> : (() => {
        const B = KIND_BUILDING[node.kind];
        return <B />;
      })()}
      <mesh ref={plate} position={[0, 0.03, 0]} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[node.kind === 'database' ? 5.2 : 4.4, 4.2]} />
        <meshBasicMaterial color={COLORS.alert} transparent opacity={0.75} />
      </mesh>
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

/** The empty lot where a building can go. Pulses when picked from the palette. */
function EmptyLot({ slot, active, onPlace }: { slot: Slot; active: boolean; onPlace: () => void }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const geo = useBlock(3.4, 0.24, 2.6, 0.1);
  useFrame((state) => {
    if (!mat.current) return;
    const pulse = active ? 0.55 + 0.35 * Math.sin(state.clock.elapsedTime * 5) : 0.15;
    mat.current.emissiveIntensity = pulse;
    mat.current.opacity = active ? 0.85 : 0.5;
  });
  return (
    <mesh geometry={geo} position={[slot.x, 0.12, slot.z]} onClick={(e) => { e.stopPropagation(); onPlace(); }}>
      <meshStandardMaterial ref={mat} color={active ? '#2BB5A8' : '#9FD9D3'} emissive="#2BB5A8" transparent opacity={0.6} />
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

function buildPath(layout: Layout, kind: 'read' | 'write'): Path {
  const nodes = routeFor(layout, kind);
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
  const paths = useMemo(() => ({ read: buildPath(layout, 'read'), write: buildPath(layout, 'write') }), [layout]);
  const rnd = useMemo(() => mulberry32(42), []);
  const pips = useMemo<PipState[]>(
    () =>
      Array.from({ length: MAX_PIPS }, (_, i) => ({
        kind: i % 5 < 3 ? 'read' : 'write',
        s: rnd() * 20,
        checked: 0,
        waiting: false,
        r: rnd(),
        e: rnd(),
        dropT: -1,
        jitter: (rnd() - 0.5) * 0.5,
        phase: rnd() * Math.PI * 2,
        speedMul: 0.8 + rnd() * 0.4,
      })),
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
      const path = paths[p.kind];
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
  slot: Slot | null;
  slotActive: boolean;
  onPlace: () => void;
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
  const at: [number, number, number] = [node.x - 0.4, 0.15, node.z + 2.6];
  const facing = Math.atan2(-14 - at[0], 22 - at[2]);
  return <Pip position={at} rotationY={facing} scale={0.9} clip={pose.clip} face={pose.face} />;
}

export function SceneContents({ layout, frameRef, slot, slotActive, onPlace, shadows = true, maxPips = MAX_PIPS, stress = false, mood = 'idle' }: SceneContentsProps) {
  const byId = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  return (
    <>
      <color attach="background" args={['#DDEBF2']} />
      <hemisphereLight args={['#FFFFFF', '#B8C4A8', 1.0]} />
      <directionalLight
        position={[-12, 22, 14]}
        intensity={1.5}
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
        <Building key={n.id} node={n} frameRef={frameRef} />
      ))}
      {slot && <EmptyLot slot={slot} active={slotActive} onPlace={onPlace} />}
      <Pips layout={layout} frameRef={frameRef} maxPips={maxPips} stress={stress} />
      {layout.nodes.filter((n) => n.kind === 'loadBalancer').map((n) => (
        <GatePip key={n.id} node={n} mood={mood} />
      ))}
    </>
  );
}
