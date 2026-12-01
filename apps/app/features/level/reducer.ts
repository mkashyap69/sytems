// Pure beat sequencing for the level player.
import { isMultiItem, isScored, starsForRetries } from './scoring';

export interface BeatLike {
  type: string;
  lines?: readonly unknown[];
  cards?: readonly unknown[];
}

export type Stars = 0 | 1 | 2 | 3;

export interface LevelState {
  beatIndex: number;
  /** Line or card inside the current beat. */
  step: number;
  stepCounts: number[];
  /** Index of the build beat that gates progress, or -1. */
  buildIndex: number;
  buildPassed: boolean;
  /** The build was cleared with Hard Mode on (any passing run). */
  hard: boolean;
  stars: Stars;
  finished: boolean;
  /** Indexes of the scored beats (quiz, sortIt, sequenceIt and the Phase 2 mission types). */
  scoredBeats: number[];
  /** Scored beats that hold many items: they count as at most one retry each for the stars. */
  multiItem: number[];
  /** Wrong answers so far, by beat index. */
  wrong: Record<number, number>;
}

export type LevelAction =
  | { type: 'advance' }
  | { type: 'buildResult'; passed: boolean; stars: Stars; hard?: boolean }
  /** A scored answer on the current beat. */
  | { type: 'answered'; correct: boolean }
  | { type: 'restart' };

export function stepCount(beat: BeatLike): number {
  if (beat.type === 'story') return Math.max(1, beat.lines?.length ?? 1);
  if (beat.type === 'pictureCards') return Math.max(1, beat.cards?.length ?? 1);
  return 1;
}

export function initLevel(beats: readonly BeatLike[]): LevelState {
  return {
    beatIndex: 0,
    step: 0,
    stepCounts: beats.map(stepCount),
    buildIndex: beats.findIndex((b) => b.type === 'build'),
    buildPassed: false,
    hard: false,
    stars: 0,
    finished: false,
    scoredBeats: beats.flatMap((b, i) => (isScored(b.type) ? [i] : [])),
    multiItem: beats.flatMap((b, i) => (isMultiItem(b.type) ? [i] : [])),
    wrong: {},
  };
}

export function levelReducer(state: LevelState, action: LevelAction): LevelState {
  switch (action.type) {
    case 'advance': {
      if (state.finished) return state;
      if (state.beatIndex === state.buildIndex && !state.buildPassed) return state;
      if (state.step + 1 < (state.stepCounts[state.beatIndex] ?? 1)) return { ...state, step: state.step + 1 };
      if (state.beatIndex + 1 >= state.stepCounts.length) return { ...state, finished: true };
      return { ...state, beatIndex: state.beatIndex + 1, step: 0 };
    }
    case 'buildResult': {
      if (!action.passed) return state;
      return { ...state, buildPassed: true, hard: state.hard || action.hard === true, stars: Math.max(state.stars, action.stars) as Stars };
    }
    case 'answered': {
      if (action.correct) return state;
      return { ...state, wrong: { ...state.wrong, [state.beatIndex]: (state.wrong[state.beatIndex] ?? 0) + 1 } };
    }
    case 'restart':
      return { ...state, beatIndex: 0, step: 0, buildPassed: false, hard: false, stars: 0, finished: false, wrong: {} };
  }
}

/** 0..1 for the progress bar: each step inside a beat counts a little. */
export function progressOf(state: LevelState): number {
  const total = state.stepCounts.length;
  if (state.finished) return 1;
  if (total === 0) return 0;
  const within = state.step / (state.stepCounts[state.beatIndex] ?? 1);
  return (state.beatIndex + within) / total;
}

/** Stars for the finished level: from the build when there is one, else from first-try answers. */
export function levelStars(state: LevelState): 1 | 2 | 3 {
  if (state.buildIndex >= 0) return Math.max(1, state.stars) as 1 | 2 | 3;
  return starsForRetries(state.scoredBeats.map((i) => Math.min(state.wrong[i] ?? 0, state.multiItem.includes(i) ? 1 : Infinity)));
}
