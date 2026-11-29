// Pure: samples a finished sim run at a playback time, for Pips, chips and rings.
import type { SimResult } from '@stackopolis/sim-engine';

/** Simulated seconds shown per real second. */
export const PLAYBACK_SPEEDUP = 4;
export const MAX_PIPS = 200;
export const WAIT_ABOVE = 0.9;

export interface NodeFrame {
  utilization: number;
  /** Utilization above 0.9: Pips circle and wait above this building. */
  overloaded: boolean;
  /** Share of Pips that wait here instead of passing, 0..0.9. */
  waitShare: number;
  hitRatio?: number;
}

export interface Frame {
  tSec: number;
  /** 0..1 through the run. */
  progress: number;
  rps: number;
  p99: number;
  errorRate: number;
  pipCount: number;
  /** City units per second. */
  speed: number;
  nodes: Record<string, NodeFrame>;
  done: boolean;
}

export const IDLE_FRAME: Frame = {
  tSec: 0,
  progress: 0,
  rps: 0,
  p99: 0,
  errorRate: 0,
  pipCount: 14,
  speed: 1.8,
  nodes: {},
  done: false,
};

export function waitShare(utilization: number): number {
  if (utilization <= WAIT_ABOVE) return 0;
  return Math.min(0.9, 0.25 + (utilization - WAIT_ABOVE) * 2);
}

export function pipCountFor(rps: number): number {
  return Math.max(8, Math.min(MAX_PIPS, Math.round(8 + rps * 0.25)));
}

export function peakRps(result: SimResult): number {
  let m = 1;
  for (const t of result.ticks) m = Math.max(m, t.global.rps);
  return m;
}

export function speedFor(rps: number, peak: number): number {
  return 1.5 + 3 * Math.min(1, rps / Math.max(peak, 1));
}

export function sampleFrame(result: SimResult, tSec: number): Frame {
  const n = result.ticks.length;
  const duration = result.durationSec;
  if (n === 0) return { ...IDLE_FRAME, done: true, progress: 1 };
  const i = Math.max(0, Math.min(n - 1, Math.floor((tSec * 1000) / result.tickMs)));
  const tk = result.ticks[i]!;
  const nodes: Record<string, NodeFrame> = {};
  for (const [id, m] of Object.entries(tk.nodes)) {
    const f: NodeFrame = { utilization: m.utilization, overloaded: m.utilization > WAIT_ABOVE, waitShare: waitShare(m.utilization) };
    if (m.hitRatio !== undefined) f.hitRatio = m.hitRatio;
    nodes[id] = f;
  }
  return {
    tSec: Math.min(tSec, duration),
    progress: Math.max(0, Math.min(1, tSec / Math.max(duration, 1e-9))),
    rps: tk.global.rps,
    // Once the run is over, show the run's totals rather than its last instant.
    p99: tSec >= duration ? result.summary.p99Ms : tk.global.p99,
    errorRate: tSec >= duration ? result.summary.errorRate : tk.global.errorRate,
    pipCount: pipCountFor(tk.global.rps),
    speed: speedFor(tk.global.rps, peakRps(result)),
    nodes,
    done: tSec >= duration,
  };
}
