// Pure beat sequencing for the level player.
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
  stars: Stars;
  finished: boolean;
}

export type LevelAction =
  | { type: 'advance' }
  | { type: 'buildResult'; passed: boolean; stars: Stars }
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
    stars: 0,
    finished: false,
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
      return { ...state, buildPassed: true, stars: Math.max(state.stars, action.stars) as Stars };
    }
    case 'restart':
      return { ...state, beatIndex: 0, step: 0, buildPassed: false, stars: 0, finished: false };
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

export const XP_PER_STAR = 10;
export const XP_FOR_FINISHING = 20;
export function xpFor(stars: Stars): number {
  return stars * XP_PER_STAR + XP_FOR_FINISHING;
}
