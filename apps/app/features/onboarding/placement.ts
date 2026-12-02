// Placement-lite: five quick questions drawn from the content bundle, mapped to a starting chapter. Pure.
import type { Beat, Level } from '@stackopolis/content-schema';
import type { Curriculum } from '@stackopolis/game-core/core';

export interface PlacementQuestion {
  /** Level the question was taken from. */
  levelId: string;
  worldId: string;
  chapterId: string;
  conceptId: string;
  /** Plain-words scene, may be empty. */
  context: string;
  prompt: string;
  choices: string[];
  answerIndex: number;
}

export interface PlacementStart {
  worldId: string;
  chapterId: string;
  /** Number answered right. */
  score: number;
  total: number;
}

/** A multiple-choice question out of a beat, or null when the beat is not one. */
export function questionFromBeat(beat: Beat): Omit<PlacementQuestion, 'levelId' | 'worldId' | 'chapterId' | 'conceptId'> | null {
  switch (beat.type) {
    case 'quiz':
      return { context: '', prompt: beat.question, choices: [...beat.choices], answerIndex: beat.answerIndex };
    case 'gremlinAttack': {
      const answerIndex = beat.options.findIndex((o) => o.correct);
      if (answerIndex < 0) return null;
      return { context: beat.event, prompt: beat.question, choices: beat.options.map((o) => o.text), answerIndex };
    }
    case 'tradeoffDuel':
      return { context: '', prompt: beat.prompt, choices: beat.options.map((o) => o.label), answerIndex: beat.bestOption };
    default:
      return null;
  }
}

/** Moves the right answer around so it is not always first, without randomness (same quiz every time). */
function rotate<T>(items: T[], by: number): T[] {
  const k = items.length === 0 ? 0 : by % items.length;
  return [...items.slice(k), ...items.slice(0, k)];
}

/**
 * One candidate per level, in teaching order, then `count` of them spread evenly from the first level to the
 * last, so the questions span every world and chapter the content has (W0 to W2 as they exist).
 */
export function buildPlacementQuestions(
  curriculum: Curriculum,
  levels: Record<string, Level>,
  count = 5,
): PlacementQuestion[] {
  const order = ['quiz', 'gremlinAttack', 'tradeoffDuel'] as const;
  const all: PlacementQuestion[] = [];
  for (const w of curriculum)
    for (const ch of w.chapters)
      for (const l of ch.levels) {
        const level = levels[l.id];
        if (!level) continue;
        const beat = order.map((t) => level.beats.find((b) => b.type === t)).find((b) => b !== undefined);
        const q = beat && questionFromBeat(beat);
        if (!q) continue;
        all.push({ ...q, levelId: l.id, worldId: w.id, chapterId: ch.id, conceptId: level.concepts[0]! });
      }
  const n = Math.min(count, all.length);
  const picked = Array.from({ length: n }, (_, i) => all[n === 1 ? 0 : Math.round((i * (all.length - 1)) / (n - 1))]!);
  return picked.map((q, i) => {
    const by = (i * 2 + 1) % q.choices.length;
    return { ...q, choices: rotate(q.choices, by), answerIndex: (q.answerIndex - by + q.choices.length) % q.choices.length };
  });
}

/**
 * `answers[i]` is the choice picked for question i, or null for "not sure" / skipped. Questions run from early to
 * late, so the player starts at the chapter of the first one they missed (everything before it is known). When
 * every answer is right they start at the chapter of the last question: capstones and later lessons still count.
 */
export function recommendStart(questions: readonly PlacementQuestion[], answers: readonly (number | null)[]): PlacementStart | null {
  if (questions.length === 0) return null;
  const right = questions.map((q, i) => answers[i] === q.answerIndex);
  const firstMiss = right.indexOf(false);
  const at = questions[firstMiss === -1 ? questions.length - 1 : firstMiss]!;
  return { worldId: at.worldId, chapterId: at.chapterId, score: right.filter(Boolean).length, total: questions.length };
}
