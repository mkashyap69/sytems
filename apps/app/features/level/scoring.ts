// Pure helpers for the scored mission types (quiz, sortIt, sequenceIt): stars, grading, concept attribution.

/** Beat types whose answers are scored and recorded as BeatAnswered. */
export const SCORED_TYPES: readonly string[] = ['quiz', 'sortIt', 'sequenceIt', 'followPip', 'spotTheFlaw', 'configPuzzle', 'estimationSprint', 'speedRound'];
export const isScored = (type: string): boolean => SCORED_TYPES.includes(type);

/**
 * Beats with many scored items inside (hops, flaws, quantities, speed items, runs). However many slips they hold,
 * the beat counts as one retry for the star rule, so one rough spot cannot sink a whole level to one star.
 */
export const MULTI_ITEM_TYPES: readonly string[] = ['followPip', 'spotTheFlaw', 'configPuzzle', 'estimationSprint', 'speedRound'];
export const isMultiItem = (type: string): boolean => MULTI_ITEM_TYPES.includes(type);

/**
 * Stars for a level without a build beat. `wrongAnswers` holds, per scored beat, how many wrong answers came
 * before the right one. 3 stars: every scored beat right first try. 2: exactly one retry in the whole level.
 * 1: anything else. A level with nothing scored has nothing to get wrong, so it earns 3.
 */
export function starsForRetries(wrongAnswers: readonly number[]): 1 | 2 | 3 {
  const retries = wrongAnswers.reduce((a, b) => a + b, 0);
  return retries === 0 ? 3 : retries === 1 ? 2 : 1;
}

/** Beats carry no concept of their own: the i-th scored beat counts toward the level's i-th concept (wrapping). */
export function conceptForScored(concepts: readonly string[], scoredIndex: number): string {
  return concepts[scoredIndex % concepts.length]!;
}

export function gradeQuiz(picked: number, answerIndex: number): boolean {
  return picked === answerIndex;
}

/** `placed[i]` is the bucket the player chose for item i (undefined while in the pool). */
export function gradeSort(items: readonly { bucket: string }[], placed: readonly (string | undefined)[]): { right: boolean[]; allRight: boolean } {
  const right = items.map((it, i) => placed[i] === it.bucket);
  return { right, allRight: right.every(Boolean) };
}

/** `order` lists step indexes in the order the player put them. The steps are authored in the right order. */
export function gradeSequence(order: readonly number[]): { right: boolean[]; allRight: boolean } {
  const right = order.map((step, pos) => step === pos);
  return { right, allRight: right.length > 0 && right.every(Boolean) };
}

/**
 * Deterministic shuffle so the pool is never in the answer order (n >= 2): reverse, then rotate by one
 * when n > 2 so it is not simply the mirror either.
 */
export function shuffledOrder(n: number): number[] {
  const rev = Array.from({ length: n }, (_, i) => n - 1 - i);
  if (n > 2) rev.push(rev.shift()!);
  return rev;
}
