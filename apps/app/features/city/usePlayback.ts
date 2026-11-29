import type { SimResult } from '@stackopolis/sim-engine';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { IDLE_FRAME, PLAYBACK_SPEEDUP, sampleFrame, type Frame } from './playback';

export interface Playback {
  /** Updated every animation frame; read it from the render loop. */
  frameRef: MutableRefObject<Frame>;
  /** Updated about ten times a second, for chips and rings. */
  frame: Frame;
  skip: () => void;
}

/** Plays a finished sim run in real time (sped up). Passing null resets to the idle town. */
export function usePlayback(result: SimResult | null, onDone: () => void): Playback {
  const frameRef = useRef<Frame>(IDLE_FRAME);
  const [frame, setFrame] = useState<Frame>(IDLE_FRAME);
  const startRef = useRef(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!result) {
      frameRef.current = IDLE_FRAME;
      setFrame(IDLE_FRAME);
      return;
    }
    startRef.current = Date.now();
    let raf = 0;
    let lastPush = 0;
    const loop = () => {
      const t = ((Date.now() - startRef.current) / 1000) * PLAYBACK_SPEEDUP;
      const f = sampleFrame(result, t);
      frameRef.current = f;
      const now = Date.now();
      if (f.done || now - lastPush > 100) {
        lastPush = now;
        setFrame(f);
      }
      if (f.done) {
        doneRef.current();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [result]);

  const skip = useCallback(() => {
    startRef.current = Date.now() - 1e7;
  }, []);

  return { frameRef, frame, skip };
}
