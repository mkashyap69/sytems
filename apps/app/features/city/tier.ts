// Pure: device tier policy (docs/04 section 3.2) and the frame-time classifier.
export type Tier = 'high' | 'mid' | 'low';
export type GraphicsPref = 'auto' | 'high' | 'low';

/** Average frame time at or under this (about 45 fps) is high. */
export const HIGH_MAX_MS = 22;
/** Average frame time at or under this (about 28 fps) is mid; slower is low. */
export const MID_MAX_MS = 36;
export const BENCH_MS = 2000;
/** Frames ignored at the start (shader compile, first upload). */
export const BENCH_WARMUP_FRAMES = 10;
export const MIN_BENCH_FRAMES = 20;

export function classifyFrameTime(avgMs: number): Tier {
  if (!Number.isFinite(avgMs) || avgMs <= 0) return 'mid';
  if (avgMs <= HIGH_MAX_MS) return 'high';
  if (avgMs <= MID_MAX_MS) return 'mid';
  return 'low';
}

export interface TierSettings {
  shadows: boolean;
  maxPips: number;
  /** [min, max] device pixel ratio for the canvas. */
  dpr: [number, number];
  /** Suggest the Map view (low tier only). */
  recommendMap: boolean;
}

export function tierSettings(tier: Tier, reducedMotion = false): TierSettings {
  const base: TierSettings =
    tier === 'high'
      ? { shadows: true, maxPips: 200, dpr: [1, 2], recommendMap: false }
      : tier === 'mid'
        ? { shadows: false, maxPips: 120, dpr: [1, 1.25], recommendMap: false }
        : { shadows: false, maxPips: 60, dpr: [1, 1], recommendMap: true };
  return reducedMotion ? { ...base, maxPips: Math.min(base.maxPips, 40) } : base;
}

/** The tier that applies: a manual choice wins, otherwise the benchmark result (mid until measured). */
export function effectiveTier(pref: GraphicsPref, detected: Tier | null): Tier {
  if (pref === 'high') return 'high';
  if (pref === 'low') return 'low';
  return detected ?? 'mid';
}

export interface BannerState {
  pref: GraphicsPref;
  detected: Tier | null;
  /** The user already tapped Switch or Keep City. */
  answered: boolean;
}

/** Show "This phone works best in Map view" once, only when auto detection found a low tier. */
export function shouldShowMapBanner(s: BannerState): boolean {
  return s.pref === 'auto' && s.detected === 'low' && !s.answered;
}

export function nextPref(p: GraphicsPref): GraphicsPref {
  return p === 'auto' ? 'high' : p === 'high' ? 'low' : 'auto';
}

export function parsePref(v: string | null): GraphicsPref {
  return v === 'high' || v === 'low' ? v : 'auto';
}

export function parseTier(v: string | null): Tier | null {
  return v === 'high' || v === 'mid' || v === 'low' ? v : null;
}

/** Accumulates frame deltas (seconds) and reports the average once enough time has passed. */
export interface Bench {
  frames: number;
  elapsedMs: number;
  skipped: number;
}
export const newBench = (): Bench => ({ frames: 0, elapsedMs: 0, skipped: 0 });

export function benchStep(b: Bench, dtSeconds: number): { bench: Bench; result: Tier | null } {
  if (b.skipped < BENCH_WARMUP_FRAMES) return { bench: { ...b, skipped: b.skipped + 1 }, result: null };
  const next = { ...b, frames: b.frames + 1, elapsedMs: b.elapsedMs + dtSeconds * 1000 };
  if (next.elapsedMs >= BENCH_MS && next.frames >= MIN_BENCH_FRAMES / 4) {
    return { bench: next, result: classifyFrameTime(next.elapsedMs / next.frames) };
  }
  return { bench: next, result: null };
}
