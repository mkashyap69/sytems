// Pure: Interview Readiness for the Profile (docs/01 section 5, docs/02 section 7). Inputs come from the player's own event log:
// concept mastery, interview scores (AI mock interviews and boss levels) and drills (Seven Doors drills, the estimation gym).
// The InterviewScored event has no field for where it came from, so each source adds one marker concept id next to its score:
//   drill:<drillId>  a Seven Doors drill (self-assessed)       ai:<capstoneId>  an AI mock interview
//   gym:<drillId>    an estimation gym round                   boss:<levelId>   a boss level
// Markers are never shown as concepts; the Profile lists real concepts only.
import { allMastery, type GameEvent, type PlayerState } from '@stackopolis/game-core/core';
import { markerOf, type MarkerKind } from './markers';
import { overallReadiness, systemReadiness, type MasteryLabel, type Readiness, type ReadinessInput } from '@stackopolis/dojo/readiness';

export { markerOf, type MarkerKind };
export interface Marker {
  kind: MarkerKind;
  ref: string;
}
const MARKER = /^(drill|gym|ai|boss):(.+)$/;

export function parseMarker(conceptIds: readonly string[]): Marker | null {
  for (const id of conceptIds) {
    const m = MARKER.exec(id);
    if (m) return { kind: m[1] as MarkerKind, ref: m[2]! };
  }
  return null;
}

export interface DrillLike {
  id: string;
  system: string;
  concepts: readonly string[];
  level?: string | undefined;
}

/** The drill a marker points at: by id for drills, by capstone id for AI interviews, by capstone level for bosses. */
export function systemOf(m: Marker, drills: readonly DrillLike[]): string | undefined {
  switch (m.kind) {
    case 'drill':
      return drills.find((d) => d.id === m.ref)?.id;
    case 'ai':
      return drills.find((d) => d.id === `dojo.${m.ref}` || d.id === m.ref)?.id;
    case 'boss':
      return drills.find((d) => d.level === m.ref)?.id;
    case 'gym':
      return undefined;
  }
}

export function readinessInput(
  state: PlayerState,
  events: readonly GameEvent[],
  conceptIds: readonly string[],
  drills: readonly DrillLike[],
): ReadinessInput {
  const all = allMastery(state);
  const mastery: Record<string, MasteryLabel> = {};
  for (const id of conceptIds) mastery[id] = (all[id] as MasteryLabel | undefined) ?? 'new';
  const interviews: { systemId?: string; score: number }[] = [];
  const drillScores: { systemId?: string; score: number }[] = [];
  for (const e of events) {
    if (e.type !== 'InterviewScored') continue;
    const m = parseMarker(e.conceptIds);
    // An event without a marker is an interview whose source is unknown (an older client): it counts as an interview.
    const kind = m?.kind ?? 'ai';
    const systemId = m ? systemOf(m, drills) : undefined;
    const row = systemId ? { systemId, score: e.score } : { score: e.score };
    (kind === 'drill' || kind === 'gym' ? drillScores : interviews).push(row);
  }
  const systems = Object.fromEntries(drills.map((d) => [d.id, d.concepts]));
  return { mastery, interviews, drills: drillScores, systems };
}

export interface ReadinessView {
  overall: Readiness;
  systems: { id: string; name: string; readiness: Readiness }[];
}

export function readinessView(
  state: PlayerState,
  events: readonly GameEvent[],
  conceptIds: readonly string[],
  drills: readonly DrillLike[],
): ReadinessView {
  const input = readinessInput(state, events, conceptIds, drills);
  return {
    overall: overallReadiness(input),
    systems: drills.map((d) => ({ id: d.id, name: d.system, readiness: systemReadiness(input, d.id) })),
  };
}

export const pct = (x: number): string => `${Math.round(x * 100)}%`;

/** The best InterviewScored result from one source (a drill, an AI interview, a gym), or null when there is none. */
export function bestScore(events: readonly GameEvent[], kind: MarkerKind, ref: string): number | null {
  let best: number | null = null;
  for (const e of events) {
    if (e.type !== 'InterviewScored') continue;
    const m = parseMarker(e.conceptIds);
    if (m?.kind === kind && m.ref === ref && (best === null || e.score > best)) best = e.score;
  }
  return best;
}
