// Pure hop checking for Follow Pip (no engine import, so the app can load it eagerly).
import type { FollowPipBeat } from "@stackopolis/content-schema";

export interface HopAnswer {
  /** Chosen next building (omit on the last hop). */
  next?: string;
  /** Chosen latency so far, in ms. */
  latencyMs?: number;
}
export interface HopCheck {
  nextCorrect: boolean | undefined;
  latencyCorrect: boolean | undefined;
  explanation: string;
}
/** Latency answers within this share of the true value count as right. */
export const LATENCY_TOLERANCE = 0.25;

export function checkHop(beat: Pick<FollowPipBeat, "path" | "hops">, hopIndex: number, answer: HopAnswer): HopCheck {
  const hop = beat.hops[hopIndex];
  if (!hop) throw new RangeError(`no hop ${hopIndex}`);
  const nextCorrect = hop.options ? answer.next === beat.path[hopIndex + 1] : undefined;
  const latencyCorrect =
    answer.latencyMs === undefined
      ? undefined
      : Math.abs(answer.latencyMs - hop.latencySoFarMs) <= Math.max(1, hop.latencySoFarMs * LATENCY_TOLERANCE);
  return { nextCorrect, latencyCorrect, explanation: hop.explanation };
}

export function scoreFollowPip(beat: Pick<FollowPipBeat, "path" | "hops">, answers: readonly HopAnswer[]): { correct: number; total: number; score: number } {
  let correct = 0;
  let total = 0;
  beat.hops.forEach((_, i) => {
    const c = checkHop(beat, i, answers[i] ?? {});
    if (c.nextCorrect !== undefined) { total++; if (c.nextCorrect) correct++; }
    if (answers[i]?.latencyMs !== undefined || beat.hops[i]!.latencyChoices) { total++; if (c.latencyCorrect) correct++; }
  });
  return { correct, total, score: total ? correct / total : 0 };
}
