import type { FsrsMemory, Grade } from './types';

/**
 * FSRS v4.5 with the published default parameters (17 weights) and the
 * v4.5 power forgetting curve R(t,S) = (1 + FACTOR * t / S) ^ DECAY.
 */
export const FSRS_WEIGHTS: readonly number[] = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246,
  1.587, 0.2272, 2.8755,
];
export const DECAY = -0.5;
export const FACTOR = 19 / 81;
export const REQUEST_RETENTION = 0.9;
export const MAX_INTERVAL_DAYS = 36_500;

const w = (i: number): number => FSRS_WEIGHTS[i] as number;
const clampD = (d: number) => Math.min(10, Math.max(1, d));

/** Probability of recall after t days with stability S. */
export function retrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);
}

/** Days until retrievability falls to the requested retention (equals S at 0.9). */
export function intervalFor(stability: number, retention = REQUEST_RETENTION): number {
  const raw = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(raw)));
}

export function initialMemory(grade: Grade): FsrsMemory {
  return { stability: w(grade - 1), difficulty: clampD(w(4) - (grade - 3) * w(5)) };
}

function nextDifficulty(d: number, grade: Grade): number {
  const next = d - w(6) * (grade - 3);
  return clampD(w(7) * w(4) + (1 - w(7)) * next); // mean reversion toward D0(Good)
}

function recallStability(m: FsrsMemory, r: number, grade: Grade): number {
  const hardPenalty = grade === 2 ? w(15) : 1;
  const easyBonus = grade === 4 ? w(16) : 1;
  return (
    m.stability *
    (1 +
      Math.exp(w(8)) *
        (11 - m.difficulty) *
        Math.pow(m.stability, -w(9)) *
        (Math.exp((1 - r) * w(10)) - 1) *
        hardPenalty *
        easyBonus)
  );
}

function forgetStability(m: FsrsMemory, r: number): number {
  return (
    w(11) * Math.pow(m.difficulty, -w(12)) * (Math.pow(m.stability + 1, w(13)) - 1) * Math.exp((1 - r) * w(14))
  );
}

export interface FsrsResult {
  memory: FsrsMemory;
  intervalDays: number;
  /** True when the grade was Again on an existing memory. */
  lapse: boolean;
}

/** One review. `memory` is null for a never-reviewed card; `elapsedDays` is time since the previous review. */
export function fsrsReview(memory: FsrsMemory | null, elapsedDays: number, grade: Grade): FsrsResult {
  if (!memory) {
    const m = initialMemory(grade);
    return { memory: m, intervalDays: intervalFor(m.stability), lapse: false };
  }
  const r = retrievability(elapsedDays, memory.stability);
  const difficulty = nextDifficulty(memory.difficulty, grade);
  const lapse = grade === 1;
  const stability = lapse
    ? Math.min(memory.stability, forgetStability(memory, r))
    : recallStability(memory, r, grade);
  const next = { stability, difficulty };
  return { memory: next, intervalDays: intervalFor(stability), lapse };
}

/** Infer a grade from correctness and response time (no self-rating buttons). */
export function gradeFromAnswer(correct: boolean, responseMs: number, fastMs = 8_000, slowMs = 20_000): Grade {
  if (!correct) return 1;
  if (responseMs <= fastMs) return 4;
  if (responseMs >= slowMs) return 2;
  return 3;
}
