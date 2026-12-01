// Pure: the clock and the flow of a Speed Round. Time is passed in (milliseconds), never read here, so tests can drive it.
// Scoring (accuracy, time bonus) is scoreSpeedRound from @stackopolis/dojo.
import type { SpeedRoundBeat } from '@stackopolis/content-schema';
import { scoreSpeedRound, type SpeedAnswer, type SpeedScore } from '@stackopolis/dojo/speedRound';

type Round = Pick<SpeedRoundBeat, 'timeLimitSec' | 'items'>;

export interface RoundState {
  phase: 'ready' | 'running' | 'done';
  /** The item on screen. */
  index: number;
  answers: SpeedAnswer[];
  startedAtMs: number | null;
  /** Seconds into the round when it ended (last answer, or the limit). */
  finishedAtSec: number | null;
  timedOut: boolean;
}

export const initRound = (): RoundState => ({ phase: 'ready', index: 0, answers: [], startedAtMs: null, finishedAtSec: null, timedOut: false });

export const startRound = (s: RoundState, nowMs: number): RoundState => (s.phase === 'ready' ? { ...s, phase: 'running', startedAtMs: nowMs } : s);

export const elapsedSec = (s: RoundState, nowMs: number): number => (s.startedAtMs === null ? 0 : Math.max(0, (nowMs - s.startedAtMs) / 1000));

export const timeLeftSec = (round: Round, s: RoundState, nowMs: number): number => {
  if (s.phase === 'done') return Math.max(0, round.timeLimitSec - (s.finishedAtSec ?? round.timeLimitSec));
  return Math.max(0, round.timeLimitSec - elapsedSec(s, nowMs));
};

/** Ends the round when the clock runs out. Safe to call every tick. */
export function tick(round: Round, s: RoundState, nowMs: number): RoundState {
  if (s.phase !== 'running' || elapsedSec(s, nowMs) < round.timeLimitSec) return s;
  return { ...s, phase: 'done', finishedAtSec: round.timeLimitSec, timedOut: true };
}

/** Answers the item on screen. An answer that comes in after the limit does not count and ends the round. */
export function answer(round: Round, s: RoundState, value: boolean | number, nowMs: number): RoundState {
  if (s.phase !== 'running') return s;
  const expired = tick(round, s, nowMs);
  if (expired.phase === 'done') return expired;
  const item = round.items[s.index];
  if (!item) return s;
  const at = elapsedSec(s, nowMs);
  const answers = [...s.answers, { itemId: item.id, answer: value, atSec: at }];
  const last = s.index + 1 >= round.items.length;
  return last ? { ...s, answers, index: s.index, phase: 'done', finishedAtSec: at } : { ...s, answers, index: s.index + 1 };
}

export const resultOf = (round: Round, s: RoundState): SpeedScore => scoreSpeedRound(round, s.answers, s.finishedAtSec ?? undefined);

/** Scored answers for BeatAnswered: every item, right or not (an item that ran out of time is a miss), with its concept. */
export function scoredItems(round: Round, score: SpeedScore): { correct: boolean; concept: string | undefined }[] {
  return round.items.map((it) => ({ correct: score.correctIds.includes(it.id), concept: it.concept }));
}

export const formatClock = (sec: number): string => {
  const s = Math.ceil(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
