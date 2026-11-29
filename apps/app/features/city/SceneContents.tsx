import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COLORS, LANE_Z, NODES, ROUTES } from './graph';
import { useFrame } from './r3f';

export const MAX_DRONES = 200;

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

function Road({ kind }: { kind: 'read' | 'write' }) {
  const route = ROUTES[kind];
  const first = NODES[route[0]!];
  const last = NODES[route[route.length - 1]!];
  const len = last.x - first.x;
  return (
    <Block
      size={[len, 0.08, 1.1]}
      position={[(first.x + last.x) / 2, GROUND_TOP + 0.04, LANE_Z[kind]]}
      color={kind === 'read' ? COLORS.read : COLORS.write}
      radius={0.03}
    />
  );
}

function HostGate() {
  const { x } = NODES.gate;
  return (
    <group position={[x, 0, 0]}>
      <Block size={[0.7, 2.6, 0.7]} position={[0, 1.3, -1.2]} color="#2BB5A8" />
      <Block size={[0.7, 2.6, 0.7]} position={[0, 1.3, 1.2]} color="#2BB5A8" />
      <Block size={[0.9, 0.6, 3.4]} position={[0, 2.7, 0]} color="#1F8F85" />
    </group>
  );
}

function Kitchen() {
  const { x } = NODES.kitchen;
  return (
    <group position={[x, 0, 0]}>
      <Block size={[3.2, 2, 2.4]} position={[0, 1, 0]} color="#5B8DEF" />
      <Block size={[3.5, 0.55, 2.7]} position={[0, 2.27, 0]} color="#F59E4B" />
      <Block size={[0.5, 0.9, 0.5]} position={[1.0, 3.0, 0.4]} color="#8A9BB8" />
    </group>
  );
}

function ReadyShelf() {
  const { x } = NODES.shelf;
  const stripes = [0, 1, 2, 3, 4];
  return (
    <group position={[x, 0, 0]}>
      <Block size={[2.8, 1.1, 1.6]} position={[0, 0.55, 0]} color="#F6E7C8" />
      {stripes.map((i) => (
        <Block
          key={i}
          size={[0.56, 0.2, 2.2]}
          position={[-1.12 + i * 0.56, 1.75, 0]}
          color={i % 2 === 0 ? '#FFFFFF' : '#F2766B'}
          radius={0.05}
        />
      ))}
      <Block size={[0.14, 1.2, 0.14]} position={[-1.3, 1.1, 1.0]} color="#8B6B4A" radius={0.04} />
      <Block size={[0.14, 1.2, 0.14]} position={[1.3, 1.1, 1.0]} color="#8B6B4A" radius={0.04} />
    </group>
  );
}

function Storeroom() {
  const { x } = NODES.store;
  return (
    <group position={[x, 0, 0]}>
      <Block size={[4, 2.6, 3]} position={[0, 1.3, 0]} color="#F4A9C4" />
      <Block size={[4.3, 0.6, 3.3]} position={[0, 2.9, 0]} color="#3B3550" />
      <Block size={[1.0, 1.5, 0.12]} position={[0, 0.75, 1.5]} color="#7A5C74" radius={0.04} />
    </group>
  );
}

function UsersPlaza() {
  const { x } = NODES.users;
  return (
    <group position={[x, 0, 0]}>
      <Block size={[2.2, 0.15, 5.4]} position={[0, 0.075, 0]} color="#D9D4C7" radius={0.05} />
      {[-1.6, 0, 1.6].map((z) => (
        <Block key={z} size={[0.6, 0.9, 0.6]} position={[0, 0.6, z]} color="#9AA3B2" radius={0.2} />
      ))}
    </group>
  );
}

// Small deterministic RNG so every run looks the same.
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Drone {
  kind: 'read' | 'write';
  progress: number; // 0..1 along the route
  speed: number; // units per second
  jitter: number;
  phase: number;
}

interface Path {
  xs: number[];
  cum: number[];
  total: number;
  z: number;
}

function buildPath(kind: 'read' | 'write'): Path {
  const xs = ROUTES[kind].map((id) => NODES[id].x);
  const cum = [0];
  for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1]! + Math.abs(xs[i]! - xs[i - 1]!));
  return { xs, cum, total: cum[cum.length - 1]!, z: LANE_Z[kind] };
}

const PATHS = { read: buildPath('read'), write: buildPath('write') };
const COLOR_OBJ = { read: new THREE.Color(COLORS.read), write: new THREE.Color(COLORS.write) };

function Pips({ count }: { count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useBlock(0.42, 0.42, 0.42, 0.1);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const drones = useMemo<Drone[]>(() => {
    const rnd = mulberry32(42);
    return Array.from({ length: MAX_DRONES }, (_, i) => ({
      kind: i % 5 < 3 ? 'read' : 'write',
      progress: rnd(),
      speed: 2.5 + rnd() * 2.5,
      jitter: (rnd() - 0.5) * 0.7,
      phase: rnd() * Math.PI * 2,
    }));
  }, []);

  // Colours are per instance and never change after this.
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    drones.forEach((d, i) => m.setColorAt(i, COLOR_OBJ[d.kind]));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [drones]);

  useFrame((state, dt) => {
    const m = mesh.current;
    if (!m) return;
    m.count = count;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const d = drones[i]!;
      const p = PATHS[d.kind];
      d.progress += (d.speed * Math.min(dt, 0.1)) / p.total;
      if (d.progress >= 1) d.progress -= 1;
      const s = d.progress * p.total;
      let seg = 1;
      while (seg < p.cum.length - 1 && p.cum[seg]! < s) seg++;
      const a = p.xs[seg - 1]!;
      const b = p.xs[seg]!;
      const f = (s - p.cum[seg - 1]!) / Math.max(1e-6, p.cum[seg]! - p.cum[seg - 1]!);
      const x = a + (b - a) * f;
      dummy.position.set(x, 0.55 + Math.sin(t * 4 + d.phase) * 0.06, p.z + d.jitter);
      dummy.rotation.set(0, t * 0.8 + d.phase, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[geo, undefined, MAX_DRONES]} castShadow frustumCulled={false}>
      <meshStandardMaterial roughness={0.5} />
    </instancedMesh>
  );
}

/** Reports frames per second about twice a second. */
function FpsProbe({ onFps }: { onFps: (fps: number) => void }) {
  const acc = useRef({ frames: 0, time: 0 });
  useFrame((_, dt) => {
    const a = acc.current;
    a.frames += 1;
    a.time += dt;
    if (a.time >= 0.5) {
      onFps(Math.round(a.frames / a.time));
      a.frames = 0;
      a.time = 0;
    }
  });
  return null;
}

export interface SceneContentsProps {
  droneCount: number;
  onFps: (fps: number) => void;
}

export function SceneContents({ droneCount, onFps }: SceneContentsProps) {
  return (
    <>
      <color attach="background" args={['#DDEBF2']} />
      <hemisphereLight args={['#FFFFFF', '#B8C4A8', 1.0]} />
      <directionalLight
        position={[-12, 22, 14]}
        intensity={1.5}
        castShadow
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
      <Road kind="read" />
      <Road kind="write" />
      <UsersPlaza />
      <HostGate />
      <Kitchen />
      <ReadyShelf />
      <Storeroom />
      <Pips count={droneCount} />
      <FpsProbe onFps={onFps} />
    </>
  );
}
