// Pure: adaptive placement (docs/02 section 6). 6 to 10 items drawn from the Fast-Track Gate questions of every world, stepping
// up a chapter on a right answer and down on a wrong one. The engine is @stackopolis/dojo; this file feeds it the curriculum and gates.
import type { Gate, GateQuestion } from '@stackopolis/content-schema';
import { isCorrect, type GateAnswer } from '@stackopolis/dojo/gate';
import {
  answerPlacement, nextPlacementItem, placementPool, placementStop, recommendStart, startPlacement,
  type PlacementChapter, type PlacementState,
} from '@stackopolis/dojo/placement';
import type { Curriculum } from '@stackopolis/game-core/core';

export const chaptersOf = (curriculum: Curriculum): PlacementChapter[] => curriculum.flatMap((w) => w.chapters.map((c) => ({ worldId: w.id, chapterId: c.id })));

/** For each world, the chapter that first teaches each concept (a world gate's questions belong to the chapter that teaches them). */
export function conceptChapters(curriculum: Curriculum, levelConcepts: Readonly<Record<string, readonly string[]>>): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const w of curriculum) {
    const m: Record<string, string> = {};
    for (const ch of w.chapters) for (const l of ch.levels) for (const c of levelConcepts[l.id] ?? []) m[c] ??= ch.id;
    out[w.id] = m;
  }
  return out;
}

export interface Plan {
  state: PlacementState;
  /** The question behind each pool item id ("gate.w0/q1"). */
  questions: Map<string, { gate: Gate; question: GateQuestion }>;
}

export function buildPlan(curriculum: Curriculum, gates: readonly Gate[], levelConcepts: Readonly<Record<string, readonly string[]>>): Plan {
  const chapters = chaptersOf(curriculum);
  const byWorld = conceptChapters(curriculum, levelConcepts);
  const questions: Plan['questions'] = new Map();
  const items = gates.flatMap((g) => {
    for (const q of g.questions) questions.set(`${g.id}/${q.id}`, { gate: g, question: q });
    return placementPool([g], chapters, byWorld[g.world] ?? {});
  });
  return { state: startPlacement(items, chapters), questions };
}

export interface Ask {
  itemId: string;
  question: GateQuestion;
}

export function nextAsk(plan: Plan, state: PlacementState): Ask | undefined {
  const item = nextPlacementItem(state);
  const q = item && plan.questions.get(item.id);
  return item && q ? { itemId: item.id, question: q.question } : undefined;
}

/** `answer` null is "not sure": counts as a miss. */
export function respond(state: PlacementState, ask: Ask, answer: GateAnswer | null): PlacementState {
  return answerPlacement(state, ask.itemId, answer !== null && isCorrect(ask.question, answer));
}

export interface Start {
  worldId: string;
  chapterId: string;
  right: number;
  total: number;
}

/**
 * Where to start. The engine starts at the lowest chapter missed. When nothing at all was right it starts at the very first
 * chapter: a learner who showed no knowledge starts at the beginning, whichever chapters the questions happened to cover.
 */
export function startOf(state: PlacementState): Start | null {
  if (state.asked.length === 0 || state.chapters.length === 0) return null;
  const right = state.asked.filter((a) => a.correct).length;
  const r = recommendStart(state);
  const first = state.chapters[0]!;
  return right === 0 ? { worldId: first.worldId, chapterId: first.chapterId, right, total: state.asked.length } : { worldId: r.worldId, chapterId: r.chapterId, right, total: state.asked.length };
}

export const isDone = (state: PlacementState): boolean => placementStop(state) !== undefined;
