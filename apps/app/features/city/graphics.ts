// Graphics settings store: user preference, detected tier, banner answer, reduced motion.
// Persisted through the platform storage adapter. Pure policy lives in tier.ts.
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { getItem, setItem } from '../../platform/storage';
import {
  effectiveTier, nextPref, parsePref, parseTier, shouldShowMapBanner, tierSettings,
  type GraphicsPref, type Tier, type TierSettings,
} from './tier';

interface State {
  pref: GraphicsPref;
  detected: Tier | null;
  answered: boolean;
  reducedMotion: boolean;
  loaded: boolean;
}

const KEYS = { pref: 'stackopolis.graphics.pref', tier: 'stackopolis.graphics.tier', answered: 'stackopolis.graphics.mapAnswered' };

let state: State = { pref: 'auto', detected: null, answered: false, reducedMotion: false, loaded: false };
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

let started = false;
function start() {
  if (started) return;
  started = true;
  void Promise.all([getItem(KEYS.pref), getItem(KEYS.tier), getItem(KEYS.answered)]).then(([p, t, a]) => {
    set({ pref: parsePref(p), detected: parseTier(t), answered: a === '1', loaded: true });
  });
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      set({ reducedMotion: mq.matches });
      mq.addEventListener?.('change', (e) => set({ reducedMotion: e.matches }));
    }
  } else {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => set({ reducedMotion: v }));
    AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => set({ reducedMotion: v }));
  }
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const getState = () => state;

export function useGraphicsState(): State {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function useTierSettings(): TierSettings & { tier: Tier } {
  const s = useGraphicsState();
  const tier = effectiveTier(s.pref, s.detected);
  return { ...tierSettings(tier, s.reducedMotion), tier };
}

export function useMapBanner(): boolean {
  const s = useGraphicsState();
  return s.loaded && shouldShowMapBanner(s);
}

export function cyclePref() {
  const pref = nextPref(state.pref);
  set({ pref });
  void setItem(KEYS.pref, pref);
}

/** Called once by the City benchmark. Ignored if a result is already stored. */
export function recordDetectedTier(tier: Tier) {
  if (state.detected) return;
  set({ detected: tier });
  void setItem(KEYS.tier, tier);
}

export function answerMapBanner() {
  set({ answered: true });
  void setItem(KEYS.answered, '1');
}

/** True until a tier is detected and stored, i.e. the benchmark should run. */
export function useNeedsBenchmark(): boolean {
  const s = useGraphicsState();
  return s.loaded && s.pref === 'auto' && s.detected === null;
}

