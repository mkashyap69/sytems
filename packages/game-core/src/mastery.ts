import type { MasteryState, PlayerState } from './types';

export const PRACTICED_MIN_SUCCESSES = 2;
export const MASTERED_MIN_STABILITY_DAYS = 21;
export const INTERVIEW_READY_MIN_SCORE = 0.8;

export function conceptMastery(state: PlayerState, conceptId: string): MasteryState {
  const c = state.concepts[conceptId];
  if (!c || !c.taught) return 'new';
  let successes = 0;
  let stability = 0;
  for (const card of Object.values(state.cards)) {
    if (card.conceptId !== conceptId) continue;
    successes += card.spacedSuccesses;
    stability = Math.max(stability, card.fsrs?.stability ?? 0);
  }
  const practiced = c.testedOut || successes >= PRACTICED_MIN_SUCCESSES;
  if (!practiced) return 'learning';
  const mastered = stability >= MASTERED_MIN_STABILITY_DAYS && c.appliedCorrectly;
  if (!mastered) return 'practiced';
  return (c.interviewScore ?? 0) >= INTERVIEW_READY_MIN_SCORE ? 'interview-ready' : 'mastered';
}

export function allMastery(state: PlayerState): Record<string, MasteryState> {
  const out: Record<string, MasteryState> = {};
  for (const id of Object.keys(state.concepts)) out[id] = conceptMastery(state, id);
  return out;
}
