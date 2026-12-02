// The Block Town overview scene: districts as ground slabs, levels as stacks of bevelled blocks.
//  lit windows = learned, glowing roof ring = the next level, faint outline = not unlocked yet, more floors = more mastery.
// three.js code: only import this through features/city/scene3d.ts (it must stay in the lazy 3D chunk).
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Pip } from '../characters/Pip';
import { useFrame } from '../city/r3f';
import { FLOOR_HEIGHT } from './constants';
import type { TownBuilding, TownDistrict, TownLayout } from './layout';

export interface TownContentsProps {
  town: TownLayout;
  /** A building was tapped (locked ones too: the screen says why it is closed). */
  onSelect?: (levelId: string) => void;
  /** No flight or pulsing: Pip stands at the next level. */
  reducedMotion?: boolean;
}

const BODY = 2.2;
const WORLD_HUES = ['#9DB8F2', '#8FD3C4', '#F2B48F', '#C9A8E8'];

function useBlock(w: number, h: number, d: number, radius = 0.12) {
  const geo = useMemo(() => new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), [w, h, d, radius]);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

function Block({ size, position, color, radius, emissive, opacity }: { size: [number, number, number]; position: [number, number, number]; color: string; radius?: number; emissive?: string; opacity?: number }) {
  const geo = useBlock(size[0], size[1], size[2], radius);
  return (
    <mesh geometry={geo} position={position}>
      <meshStandardMaterial color={color} roughness={0.7} metalness={0} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 0.8 : 0} transparent={opacity !== undefined} opacity={opacity ?? 1} depthWrite={opacity === undefined} />
    </mesh>
  );
}

function District({ d }: { d: TownDistrict }) {
  // Unlit districts are pale; the more of it is learned, the warmer the ground.
  const color = useMemo(() => new THREE.Color('#EEF1E8').lerp(new THREE.Color('#FFE3A3'), d.glow).getStyle(), [d.glow]);
  return (
    <group>
      <Block size={[d.width, 0.4, d.depth]} position={[d.x, -0.2, d.z]} color={color} radius={0.15} opacity={d.open ? undefined : 0.7} />
      {d.chapters.map((c) => (
        <Block key={c.id} size={[c.width - 0.2, 0.06, c.depth - 0.2]} position={[c.x, 0.03, c.z]} color="#FFFFFF" radius={0.03} opacity={0.55} />
      ))}
    </group>
  );
}

function Outline({ w, h, d, y }: { w: number; h: number; d: number; y: number }) {
  const edges = useMemo(() => {
    const e = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
    return new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color: '#8A93A6', transparent: true, opacity: 0.55 }));
  }, [w, h, d]);
  useEffect(() => () => edges.geometry.dispose(), [edges]);
  return <primitive object={edges} position={[0, y, 0]} />;
}

function Building({ b, hue, onSelect, reducedMotion }: { b: TownBuilding; hue: string; onSelect?: (id: string) => void; reducedMotion: boolean }) {
  const ring = useRef<THREE.Mesh>(null);
  const topY = b.floors * FLOOR_HEIGHT;
  useFrame(({ clock }) => {
    if (!b.current || !ring.current) return;
    const k = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(clock.elapsedTime * 3);
    ring.current.scale.set(k, 1, k);
    (ring.current.material as THREE.MeshStandardMaterial).emissiveIntensity = reducedMotion ? 1 : 0.6 + 0.6 * k;
  });
  const wall = b.lit ? hue : b.current ? '#FFE2A0' : '#E6E2D6';
  return (
    <group position={[b.x, 0, b.z]} onClick={onSelect ? (e) => { e.stopPropagation(); onSelect(b.levelId); } : undefined}>
      {b.open ? (
        <>
          {Array.from({ length: b.floors }, (_, i) => (
            <group key={i}>
              <Block size={[BODY, FLOOR_HEIGHT - 0.06, BODY]} position={[0, i * FLOOR_HEIGHT + FLOOR_HEIGHT / 2, 0]} color={wall} emissive={b.current ? '#FFC24D' : undefined} />
              {(b.lit || b.current) && [-0.55, 0.55].map((wx) => (
                <Block key={wx} size={[0.5, 0.5, 0.08]} position={[wx, i * FLOOR_HEIGHT + FLOOR_HEIGHT / 2, BODY / 2 + 0.02]} color={b.lit ? '#FFD166' : '#FFF3C4'} emissive="#FFB703" radius={0.04} />
              ))}
            </group>
          ))}
          <Block size={[BODY + 0.3, 0.25, BODY + 0.3]} position={[0, topY + 0.1, 0]} color={b.lit ? '#6D7A99' : '#B9B4A6'} radius={0.06} />
        </>
      ) : (
        <>
          <Block size={[BODY, FLOOR_HEIGHT, BODY]} position={[0, FLOOR_HEIGHT / 2, 0]} color="#CBD2DE" opacity={0.18} />
          <Outline w={BODY} h={FLOOR_HEIGHT} d={BODY} y={FLOOR_HEIGHT / 2} />
        </>
      )}
      {b.current && (
        <mesh ref={ring} position={[0, topY + 0.35, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.5, 0.1, 8, 32]} />
          <meshStandardMaterial color="#F5B700" emissive="#F5B700" emissiveIntensity={1} />
        </mesh>
      )}
    </group>
  );
}

const FLIGHT_SECONDS = 2.4;

/** Pip flies from the edge of town to the next level, then hovers there. */
function PipVisitor({ town, reducedMotion }: { town: TownLayout; reducedMotion: boolean }) {
  const target = town.buildings.find((b) => b.levelId === town.pip.levelId);
  const hover = (target ? target.floors * FLOOR_HEIGHT : 0) + 1.7;
  const start = useMemo<[number, number, number]>(() => [-town.bounds.width / 2 - 4, 8, town.pip.z + 6], [town.bounds.width, town.pip.z]);
  const group = useRef<THREE.Group>(null);
  const t0 = useRef<number | null>(null);
  const [flying, setFlying] = useState(!reducedMotion);
  const end: [number, number, number] = [town.pip.x, hover, town.pip.z + 0.2];
  useEffect(() => {
    t0.current = null;
    setFlying(!reducedMotion);
  }, [town.pip.levelId, reducedMotion]);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    if (reducedMotion) {
      g.position.set(end[0], end[1], end[2]);
      return;
    }
    t0.current ??= clock.elapsedTime;
    const k = Math.min(1, (clock.elapsedTime - t0.current) / FLIGHT_SECONDS);
    const e = k * k * (3 - 2 * k);
    const arc = Math.sin(Math.PI * e) * 3;
    g.position.set(start[0] + (end[0] - start[0]) * e, start[1] + (end[1] - start[1]) * e + arc + (k >= 1 ? Math.sin(clock.elapsedTime * 2.2) * 0.12 : 0), start[2] + (end[2] - start[2]) * e);
    g.rotation.y = k >= 1 ? Math.atan2(-14 - end[0], 22 - end[2]) : Math.atan2(end[0] - start[0], end[2] - start[2]);
    if (k >= 1 && flying) setFlying(false);
  });
  return (
    <group ref={group} position={start}>
      <Pip scale={0.9} clip={flying ? 'fly' : 'idle'} face={flying ? 'focused' : 'happy'} />
    </group>
  );
}

export function TownContents({ town, onSelect, reducedMotion = false }: TownContentsProps) {
  const hueOf = (worldId: string) => WORLD_HUES[Math.max(0, town.districts.findIndex((d) => d.id === worldId)) % WORLD_HUES.length]!;
  return (
    <>
      <color attach="background" args={['#DDEBF2']} />
      <hemisphereLight args={['#FFFFFF', '#B8C4A8', 1.0]} />
      <directionalLight position={[-12, 22, 14]} intensity={1.4} />
      {town.districts.map((d) => (
        <District key={d.id} d={d} />
      ))}
      {town.buildings.map((b) => (
        <Building key={b.levelId} b={b} hue={hueOf(b.worldId)} onSelect={onSelect} reducedMotion={reducedMotion} />
      ))}
      <PipVisitor town={town} reducedMotion={reducedMotion} />
    </>
  );
}
