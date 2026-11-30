import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useFrame } from '../city/r3f';
import { useEffectiveEquipped } from '../engagement/useEffectiveEquipped';
import { buildHat } from './hats';
import { FACE_REPEAT_U, faceOffsetU, type PipClip, type PipFace } from './pipFaces';

export interface PipProps {
  clip?: PipClip;
  face?: PipFace;
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
  /** Called once the model is loaded and shown. */
  onReady?: () => void;
}

export interface PipAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

const FADE = 0.25;

/** Renders a loaded pip.glb: plays a clip by name with a crossfade and sets the face by UV offset. */
export function PipRig({ asset, clip = 'idle', face = 'happy', position, rotationY = 0, scale = 1, onReady }: PipProps & { asset: PipAsset }) {
  const rig = useMemo(() => {
    const root = clone(asset.scene);
    const textures = new Set<THREE.Texture>();
    const materials: THREE.Material[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.name !== 'pip-face') return;
      // Own material and texture per Pip so each one keeps its own face.
      const own = mat.clone();
      const base = (own.map ?? own.emissiveMap)?.clone();
      if (base) {
        base.needsUpdate = true;
        base.repeat.set(FACE_REPEAT_U, 1);
        own.map = base;
        own.emissiveMap = base;
        textures.add(base);
      }
      mesh.material = own;
      materials.push(own);
    });
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const c of asset.animations) actions.set(c.name, mixer.clipAction(c));
    return { root, mixer, actions, textures, materials };
  }, [asset]);

  useEffect(() => {
    const off = faceOffsetU(face);
    rig.textures.forEach((t) => t.offset.set(off, 0));
  }, [rig, face]);

  useEffect(() => {
    const next = rig.actions.get(clip);
    if (!next) return;
    rig.actions.forEach((a) => {
      if (a !== next && a.isRunning()) a.fadeOut(FADE);
    });
    next.reset().fadeIn(FADE).play();
  }, [rig, clip]);

  useEffect(() => {
    onReady?.();
    // Fire once per loaded rig, not when the callback identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rig]);

  // The equipped hat sits on top of the head block (the mesh that carries the face), so it moves with it.
  const hat = useEffectiveEquipped().hat;
  useEffect(() => {
    if (!hat) return;
    let head: THREE.Mesh | null = null;
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === 'pip-face') head = m;
    });
    const h = head as THREE.Mesh | null;
    const obj = buildHat(hat);
    if (!h || !obj) return;
    h.geometry.computeBoundingBox();
    const box = h.geometry.boundingBox!;
    const w = box.max.x - box.min.x;
    obj.scale.setScalar(w);
    obj.position.set((box.min.x + box.max.x) / 2, box.max.y - 0.02 * w, (box.min.z + box.max.z) / 2);
    h.add(obj);
    return () => {
      h.remove(obj);
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    };
  }, [rig, hat]);

  useEffect(
    () => () => {
      rig.mixer.stopAllAction();
      rig.textures.forEach((t) => t.dispose());
      rig.materials.forEach((m) => m.dispose());
    },
    [rig],
  );

  useFrame((_, dt) => rig.mixer.update(Math.min(dt, 0.1)));

  return <primitive object={rig.root} position={position} rotation={[0, rotationY, 0]} scale={scale} />;
}
