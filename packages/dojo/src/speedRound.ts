import type { SpeedItem } from "@stackopolis/content-schema";

export const POINTS_PER_CORRECT = 100;
/** Time left adds up to this share of the base points. */
export const MAX_TIME_BONUS = 0.5;
export const SPEED_PASS_ACCURACY = 0.8;

export interface SpeedAnswer {
  itemId: string;
  /** true/false for trueFalse items, choice index for pickOne. */
  answer: boolean | number;
  /** Seconds since the round started; answers after the limit do not count. */
  atSec?: number;
}
export interface SpeedScore {
  correct: number;
  total: number;
  accuracy: number;
  /** Share of the time limit left when the last counted answer came in, 0 to 1. */
  timeLeftFraction: number;
  timeBonusPoints: number;
  points: number;
  passed: boolean;
  correctIds: string[];
  missedIds: string[];
}

export function scoreSpeedRound(
  round: { readonly timeLimitSec: number; readonly items: readonly SpeedItem[] },
  answers: readonly SpeedAnswer[],
  finishedAtSec?: number,
): SpeedScore {
  const byId = new Map<string, SpeedAnswer>();
  for (const a of answers) {
    if (a.atSec !== undefined && a.atSec > round.timeLimitSec) continue;
    if (!byId.has(a.itemId)) byId.set(a.itemId, a);
  }
  const correctIds: string[] = [];
  const missedIds: string[] = [];
  for (const it of round.items) {
    const a = byId.get(it.id);
    const ok = a !== undefined && (it.kind === "trueFalse" ? a.answer === it.answer : a.answer === it.answerIndex);
    (ok ? correctIds : missedIds).push(it.id);
  }
  const total = round.items.length;
  const correct = correctIds.length;
  const accuracy = total ? correct / total : 0;
  const end = Math.min(round.timeLimitSec, Math.max(0, finishedAtSec ?? Math.max(0, ...[...byId.values()].map((a) => a.atSec ?? 0))));
  const timeLeftFraction = 1 - end / round.timeLimitSec;
  // Speed only pays when you are accurate: scaled by accuracy so guessing fast does not win.
  const timeBonusPoints = Math.round(correct * POINTS_PER_CORRECT * MAX_TIME_BONUS * timeLeftFraction * accuracy);
  return {
    correct, total, accuracy, timeLeftFraction, timeBonusPoints,
    points: correct * POINTS_PER_CORRECT + timeBonusPoints,
    passed: accuracy >= SPEED_PASS_ACCURACY - 1e-9,
    correctIds, missedIds,
  };
}
