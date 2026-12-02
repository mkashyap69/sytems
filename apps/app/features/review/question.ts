// Pure: builds a Morning Rounds question from a concept card.
import type { Grade } from '@stackopolis/game-core/core';
import { gradeFromAnswer } from '@stackopolis/game-core/core';

export interface ConceptLike {
  id: string;
  title: string;
  summary: string;
  depth?: { plain?: string };
}

export type QuestionMode = 'choice' | 'recall';

export interface Question {
  conceptId: string;
  mode: QuestionMode;
  /** Plain-words description, with the real term hidden. */
  prompt: string;
  /** The real term, revealed after answering. */
  term: string;
  /** Choice mode: 3 real terms in a fixed shuffled order. */
  options: string[];
  answerIndex: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/**
 * Hide the real term if the prompt text repeats it. A leading article and a plural ending go with it,
 * so "A client is..." becomes "This idea is...", and only whole words are replaced.
 */
export function maskTerm(text: string, term: string): string {
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<!\\w)(?:(?:a|an|the)\\s+)?${esc}(?:es|s)?(?!\\w)`, 'gi');
  return text.replace(re, (_m, offset: number, whole: string) => {
    const before = whole.slice(0, offset).trimEnd();
    const startsSentence = before === '' || /[.!?:]$/.test(before);
    return startsSentence ? 'This idea' : 'this idea';
  });
}

/**
 * Siblings are other concepts, ones from the same levels first. Recall mode is used when fewer than two
 * siblings exist, and on every other card so reviews stay varied.
 */
export function buildQuestion(
  concept: ConceptLike,
  siblings: readonly ConceptLike[],
  index: number,
): Question {
  const prompt = maskTerm(concept.depth?.plain?.trim() || concept.summary, concept.title);
  const pool = siblings.filter((s) => s.id !== concept.id && s.title !== concept.title);
  const picked = pool.slice(0, 2); // callers pass the nearest concepts first
  const mode: QuestionMode = picked.length >= 2 && index % 2 === 0 ? 'choice' : 'recall';
  const terms = [concept.title, ...picked.map((p) => p.title)];
  const options = mode === 'choice' ? [...terms].sort((a, b) => hash(concept.id + a) - hash(concept.id + b)) : [];
  return {
    conceptId: concept.id,
    mode,
    prompt,
    term: concept.title,
    options,
    answerIndex: options.indexOf(concept.title),
  };
}

/** Sibling candidates: concepts that share a level with this one first, then the rest by id. */
export function siblingsFor(
  conceptId: string,
  levelsOfConcept: Record<string, string[]>,
  conceptsOfLevel: (levelId: string) => readonly string[],
  getConcept: (id: string) => ConceptLike | undefined,
  allIds: readonly string[],
): ConceptLike[] {
  const near = new Set<string>();
  for (const l of levelsOfConcept[conceptId] ?? []) for (const c of conceptsOfLevel(l)) near.add(c);
  const ordered = [...near, ...allIds.filter((id) => !near.has(id))].filter((id) => id !== conceptId);
  return ordered.map(getConcept).filter((c): c is ConceptLike => !!c);
}

/** Recall: remembered or forgot. Choice: right or wrong. Both go through the shared FSRS grading. */
export function gradeAnswer(correct: boolean, responseMs: number): Grade {
  return gradeFromAnswer(correct, responseMs);
}
