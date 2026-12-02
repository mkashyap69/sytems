// Glue between the player's state and the pure Town layout. No React.
import { conceptMastery, levelStatuses, nextLevel, type Curriculum, type PlayerState } from '@stackopolis/game-core/core';
import { MASTERY_ORDER } from '../progress/viewModels';
import { layoutTown, type TownLayout } from './layout';

/** Mean mastery step (0..4) over the concepts a level teaches. A level with no concepts counts as new. */
export function levelMastery(state: PlayerState, concepts: readonly string[]): number {
  if (concepts.length === 0) return 0;
  const sum = concepts.reduce((n, c) => n + MASTERY_ORDER.indexOf(conceptMastery(state, c)), 0);
  return sum / concepts.length;
}

export function buildTown(opts: {
  curriculum: Curriculum;
  state: PlayerState;
  conceptsOf: (levelId: string) => readonly string[];
  titles: Parameters<typeof layoutTown>[0]['titles'];
}): TownLayout {
  const { curriculum, state } = opts;
  return layoutTown({
    curriculum,
    statuses: levelStatuses(curriculum, state),
    masteryOf: (id) => levelMastery(state, opts.conceptsOf(id)),
    nextLevelId: nextLevel(curriculum, state),
    titles: opts.titles,
  });
}
