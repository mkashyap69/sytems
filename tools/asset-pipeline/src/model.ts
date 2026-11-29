// Pip, the delivery drone, built as a bone hierarchy with bone-parented block meshes and 3 clips.
// A Blender export has to match the names below (see README.md).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const BONES = ['root', 'body', 'rotorL', 'rotorR', 'parcel'] as const;
export const CLIPS = ['idle', 'fly', 'celebrate'] as const;
export const FACE_MATERIAL = 'pip-face';
export const FACE_MESH = 'face';

const BODY_Y = 0.8;

const GEO = new Map<string, THREE.BufferGeometry>();

function block(w: number, h: number, d: number, radius: number, material: THREE.Material, name: string): THREE.Mesh {
  const key = `${w}x${h}x${d}`;
  let geo = GEO.get(key);
  if (!geo) {
    // One bevel segment keeps the file small; the look is a chamfered block.
    geo = new RoundedBoxGeometry(w, h, d, 1, Math.min(radius, w / 2, h / 2, d / 2));
    GEO.set(key, geo);
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  return mesh;
}

function mat(name: string, color: string, roughness = 0.7): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
  m.name = name;
  return m;
}

export function buildPipScene(): THREE.Group {
  const white = mat('pip-white', '#F7F7F2');
  const screen = mat('pip-screen', '#1E2A3A', 0.4);
  const teal = mat('pip-teal', '#2BB5A8');
  const tealDark = mat('pip-teal-dark', '#1F8F85');
  const kraft = mat('pip-parcel', '#C58B4E');
  const tape = mat('pip-tape', '#F5B700');
  const face = mat(FACE_MATERIAL, '#FFFFFF', 0.5);

  const scene = new THREE.Group();
  scene.name = 'PipScene';

  const root = new THREE.Bone();
  root.name = 'root';
  scene.add(root);

  const body = new THREE.Bone();
  body.name = 'body';
  body.position.set(0, BODY_Y, 0);
  root.add(body);

  body.add(block(1, 0.86, 1, 0.16, white, 'body-mesh'));
  // Dark screen, slightly proud of the front (+Z), then the face plane on top of it.
  const bezel = block(0.82, 0.58, 0.06, 0.05, screen, 'screen-mesh');
  bezel.position.set(0, 0.04, 0.5);
  body.add(bezel);
  const planeGeo = new THREE.PlaneGeometry(0.74, 0.5);
  // glTF textures are not flipped on load, so flip V here to keep the PNG upright on the screen.
  const uv = planeGeo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const plane = new THREE.Mesh(planeGeo, face);
  plane.name = FACE_MESH;
  plane.position.set(0, 0.04, 0.535);
  body.add(plane);
  const antenna = block(0.08, 0.2, 0.08, 0.03, teal, 'antenna-mesh');
  antenna.position.set(0.28, 0.5, -0.2);
  body.add(antenna);

  // Static arms from the body, spinning rotor bars on the rotor bones.
  for (const [name, side] of [['rotorL', -1], ['rotorR', 1]] as const) {
    const arm = block(0.55, 0.12, 0.16, 0.04, teal, `${name}-arm-mesh`);
    arm.position.set(side * 0.72, 0.22, 0);
    body.add(arm);
    const hub = new THREE.Bone();
    hub.name = name;
    hub.position.set(side * 1.0, 0.34, 0);
    body.add(hub);
    hub.add(block(0.9, 0.06, 0.16, 0.025, tealDark, `${name}-blade-mesh`));
    hub.add(block(0.16, 0.06, 0.9, 0.025, tealDark, `${name}-blade2-mesh`));
  }

  const parcel = new THREE.Bone();
  parcel.name = 'parcel';
  parcel.position.set(0, -0.43, 0); // hangs from the underside; the mesh sits below the pivot
  body.add(parcel);
  const box = block(0.46, 0.34, 0.46, 0.06, kraft, 'parcel-mesh');
  box.position.set(0, -0.19, 0);
  parcel.add(box);
  const strap = block(0.12, 0.36, 0.48, 0.03, tape, 'parcel-tape-mesh');
  strap.position.set(0, -0.19, 0);
  parcel.add(strap);

  return scene;
}

// --- Animation clips. Every clip drives the same five tracks so crossfades never leave stray pose.

const quat = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const flat = (qs: THREE.Quaternion[]) => qs.flatMap((q) => [q.x, q.y, q.z, q.w]);

/** Turns about Y in 90 degree steps so the shortest-path slerp spins the right way. */
function spinTrack(name: string, duration: number, turns: number, dir: 1 | -1): THREE.QuaternionKeyframeTrack {
  const steps = Math.round(turns * 4);
  const times: number[] = [];
  const qs: THREE.Quaternion[] = [];
  for (let i = 0; i <= steps; i++) {
    times.push((i / steps) * duration);
    qs.push(quat(0, dir * (i * Math.PI) / 2, 0));
  }
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, flat(qs));
}

const posTrack = (name: string, times: number[], ys: number[]) =>
  new THREE.VectorKeyframeTrack(`${name}.position`, times, ys.flatMap((y) => [0, y, 0]));

const rotTrack = (name: string, times: number[], eulers: [number, number, number][]) =>
  new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, flat(eulers.map(([x, y, z]) => quat(x, y, z))));

export function buildClips(): THREE.AnimationClip[] {
  // idle: gentle hover bob, slow rotors, parcel sways.
  const idle = new THREE.AnimationClip('idle', 2, [
    posTrack('body', [0, 1, 2], [BODY_Y, BODY_Y + 0.07, BODY_Y]),
    rotTrack('body', [0, 0.5, 1, 1.5, 2], [[0, 0, 0], [0.02, 0, 0.03], [0, 0, 0], [-0.02, 0, -0.03], [0, 0, 0]]),
    spinTrack('rotorL', 2, 1, 1),
    spinTrack('rotorR', 2, 1, -1),
    rotTrack('parcel', [0, 1, 2], [[0.04, 0, 0], [-0.04, 0, 0], [0.04, 0, 0]]),
  ]);

  // fly: tilt forward (+X rotation pitches the +Z face down), fast rotors, parcel trails back.
  const fly = new THREE.AnimationClip('fly', 1, [
    posTrack('body', [0, 0.5, 1], [BODY_Y, BODY_Y + 0.04, BODY_Y]),
    rotTrack('body', [0, 0.25, 0.5, 0.75, 1], [[0.38, 0, 0.02], [0.4, 0, -0.02], [0.38, 0, 0.02], [0.36, 0, -0.02], [0.38, 0, 0.02]]),
    spinTrack('rotorL', 1, 5, 1),
    spinTrack('rotorR', 1, 5, -1),
    rotTrack('parcel', [0, 0.5, 1], [[-0.3, 0, 0], [-0.36, 0, 0], [-0.3, 0, 0]]),
  ]);

  // celebrate: hop and a full spin, fast rotors, parcel swings.
  const celebrate = new THREE.AnimationClip('celebrate', 1.2, [
    posTrack('body', [0, 0.3, 0.6, 0.9, 1.2], [BODY_Y, BODY_Y + 0.55, BODY_Y, BODY_Y + 0.35, BODY_Y]),
    spinTrack('body', 1.2, 1, 1),
    spinTrack('rotorL', 1.2, 4, 1),
    spinTrack('rotorR', 1.2, 4, -1),
    rotTrack('parcel', [0, 0.3, 0.6, 0.9, 1.2], [[0, 0, 0], [0, 0, 0.35], [0, 0, -0.35], [0, 0, 0.2], [0, 0, 0]]),
  ]);
  return [idle, fly, celebrate];
}
