import { useRef } from 'react';
import { recordDetectedTier } from './graphics';
import { useFrame } from './r3f';
import { benchStep, newBench } from './tier';

/** Inside the Canvas: measures average frame time for about 2 s, then stores the tier once. */
export function TierBench({ onDone }: { onDone?: () => void }) {
  const bench = useRef(newBench());
  const done = useRef(false);
  useFrame((_, dt) => {
    if (done.current) return;
    const r = benchStep(bench.current, dt);
    bench.current = r.bench;
    if (r.result) {
      done.current = true;
      recordDetectedTier(r.result);
      onDone?.();
    }
  });
  return null;
}
