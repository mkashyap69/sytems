import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PipRig, type PipAsset, type PipProps } from './PipRig';

export type { PipProps } from './PipRig';

let cached: Promise<PipAsset> | null = null;

/** Loads pip.glb once (web: Metro serves it as a URL) and shares the parsed result. */
function loadPip(): Promise<PipAsset> {
  cached ??= new Promise<PipAsset>((resolve, reject) => {
    const uri = Asset.fromModule(require('../../assets/characters/pip.glb')).uri;
    new GLTFLoader().load(uri, (g) => resolve({ scene: g.scene, animations: g.animations }), undefined, reject);
  });
  return cached;
}

/** Pip the delivery drone (web). Renders nothing until the model has loaded. */
export function Pip(props: PipProps) {
  const [asset, setAsset] = useState<PipAsset | null>(null);
  useEffect(() => {
    let alive = true;
    loadPip().then(
      (a) => alive && setAsset(a),
      (e) => console.warn('Pip failed to load', e),
    );
    return () => {
      alive = false;
    };
  }, []);
  return asset ? <PipRig asset={asset} {...props} /> : null;
}
