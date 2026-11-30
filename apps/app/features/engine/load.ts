import { useEffect, useState } from 'react';

export type Engine = typeof import('./engine');

let cached: Engine | undefined;
let pending: Promise<Engine> | undefined;

/** Loads the simulation engine chunk once. On native, Metro bundles it with the app and this resolves at once. */
export function loadEngine(): Promise<Engine> {
  pending ??= import('./engine').then((m) => (cached = m));
  return pending;
}

/** The engine once loaded, else undefined. Starts loading on first use. */
export function useEngine(): Engine | undefined {
  const [engine, setEngine] = useState<Engine | undefined>(cached);
  useEffect(() => {
    if (engine) return;
    let live = true;
    void loadEngine().then((e) => live && setEngine(e));
    return () => {
      live = false;
    };
  }, [engine]);
  return engine;
}
