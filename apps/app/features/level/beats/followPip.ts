// Pure: the step-by-step state of a Follow Pip beat. At each hop the player picks the next building (when the hop asks),
// then the latency so far (when the hop offers choices), then reads the feedback. Checking itself comes from @stackopolis/dojo.
import type { FollowPipBeat } from '@stackopolis/content-schema';
import { checkHop, scoreFollowPip, type HopAnswer, type HopCheck } from '@stackopolis/dojo/hop';

export type FollowStage = 'pickNext' | 'pickLatency' | 'feedback';

export interface FollowState {
  hop: number;
  stage: FollowStage;
  answers: HopAnswer[];
  /** Filled in when a hop reaches its feedback. */
  checks: (HopCheck | undefined)[];
}

type Shape = Pick<FollowPipBeat, 'path' | 'hops'>;

/** First stage of a hop: the next-building question, else the latency question, else straight to the explanation. */
export function firstStage(beat: Shape, hop: number): FollowStage {
  const h = beat.hops[hop]!;
  if (h.options) return 'pickNext';
  if (h.latencyChoices) return 'pickLatency';
  return 'feedback';
}

export function initFollow(beat: Shape): FollowState {
  const s: FollowState = { hop: 0, stage: firstStage(beat, 0), answers: beat.hops.map(() => ({})), checks: beat.hops.map(() => undefined) };
  return settle(beat, s);
}

/** Reaching feedback means the hop is checked. */
function settle(beat: Shape, s: FollowState): FollowState {
  if (s.stage !== 'feedback') return s;
  const checks = [...s.checks];
  checks[s.hop] = checkHop(beat, s.hop, s.answers[s.hop] ?? {});
  return { ...s, checks };
}

export interface Step {
  state: FollowState;
  /** Scored answers this step produced (for BeatAnswered), true for right. */
  scored: boolean[];
}

function patch(s: FollowState, answer: HopAnswer): FollowState {
  const answers = [...s.answers];
  answers[s.hop] = { ...answers[s.hop], ...answer };
  return { ...s, answers };
}

/** The player picks the next building. */
export function pickNext(beat: Shape, s: FollowState, nodeId: string): Step {
  if (s.stage !== 'pickNext') return { state: s, scored: [] };
  const hop = beat.hops[s.hop]!;
  if (!hop.options?.includes(nodeId)) return { state: s, scored: [] };
  const correct = nodeId === beat.path[s.hop + 1];
  const withAnswer = patch(s, { next: nodeId });
  const stage: FollowStage = hop.latencyChoices ? 'pickLatency' : 'feedback';
  return { state: settle(beat, { ...withAnswer, stage }), scored: [correct] };
}

/** The player picks the latency so far, in ms. */
export function pickLatency(beat: Shape, s: FollowState, ms: number): Step {
  if (s.stage !== 'pickLatency') return { state: s, scored: [] };
  const withAnswer = patch(s, { latencyMs: ms });
  const state = settle(beat, { ...withAnswer, stage: 'feedback' });
  return { state, scored: [state.checks[s.hop]?.latencyCorrect === true] };
}

export const isLastHop = (beat: Shape, s: FollowState): boolean => s.hop >= beat.hops.length - 1;

/** Moves on from the feedback of a hop. Does nothing on the last hop (the beat is over). */
export function nextHop(beat: Shape, s: FollowState): FollowState {
  if (s.stage !== 'feedback' || isLastHop(beat, s)) return s;
  const hop = s.hop + 1;
  return settle(beat, { ...s, hop, stage: firstStage(beat, hop) });
}

/** Nodes Pip has passed through so far (for the diagram): the path up to the current hop. */
export const visited = (beat: Shape, s: FollowState): string[] => beat.path.slice(0, s.hop);

export const summary = (beat: Shape, s: FollowState) => scoreFollowPip(beat, s.answers);
