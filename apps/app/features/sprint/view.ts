// Pure glue between the player's data and the Sprint scheduler in @stackopolis/dojo/sprint: what to plan from, and what the
// player has done, read from the event log (rounds, levels, drills, mock interviews and gate attempts are all existing events).
import { allMastery, localDate, type GameEvent, type PlayerState, type TimeZoneSpec } from '@stackopolis/game-core/core';
import type { SprintActivity, SprintGate, SprintInput, SprintLength, SprintMastery, SprintSystem } from '@stackopolis/dojo/sprint';
import { parseMarker, readinessView, type DrillLike } from '../dojo/readiness';

export interface SprintContent {
  conceptIds: readonly string[];
  drills: readonly DrillLike[];
  /** Gates still open, with the levels each covers. */
  gates: readonly { id: string; levelIds: readonly string[] }[];
  conceptsOfLevel: (levelId: string) => readonly string[];
  levelsOfConcept: Readonly<Record<string, readonly string[]>>;
  /** Gate ids that cover a chapter. */
  gatesOfChapter: (chapterId: string) => readonly string[];
}

export function sprintInputFor(args: {
  today: string;
  targetDate: string;
  length: SprintLength;
  state: PlayerState;
  events: readonly GameEvent[];
  content: SprintContent;
  aiAvailable: boolean;
}): SprintInput {
  const { state, events, content } = args;
  const all = allMastery(state);
  const mastery: Record<string, SprintMastery> = {};
  for (const id of content.conceptIds) mastery[id] = (all[id] as SprintMastery | undefined) ?? 'new';
  const view = readinessView(state, events, content.conceptIds, content.drills);
  const systems: SprintSystem[] = content.drills.map((d) => {
    const r = view.systems.find((s) => s.id === d.id)?.readiness;
    const tried = r && (r.parts.interviews !== undefined || r.parts.drills !== undefined);
    return { id: d.id, concepts: d.concepts, readiness: tried ? r.readiness : null };
  });
  const gates: SprintGate[] = content.gates.map((g) => ({ id: g.id, concepts: [...new Set(g.levelIds.flatMap((l) => content.conceptsOfLevel(l)))] }));
  const levelOfConcept: Record<string, string> = {};
  for (const [c, ls] of Object.entries(content.levelsOfConcept)) if (ls[0]) levelOfConcept[c] = ls[0];
  return { today: args.today, targetDate: args.targetDate, length: args.length, mastery, systems, gates, aiAvailable: args.aiAvailable, levelOfConcept };
}

/** What the event log says the player did, by local day. */
export function activityFromEvents(events: readonly GameEvent[], tz: TimeZoneSpec, content: Pick<SprintContent, 'drills' | 'gatesOfChapter' | 'conceptsOfLevel'>): SprintActivity[] {
  const out: SprintActivity[] = [];
  for (const e of events) {
    const day = localDate(e.at, tz);
    switch (e.type) {
      case 'ReviewGraded':
        out.push({ day, kind: 'rounds' });
        break;
      case 'BeatAnswered':
        out.push({ day, kind: 'concept', ref: e.conceptId });
        break;
      case 'LevelCompleted':
        for (const c of e.conceptIds ?? content.conceptsOfLevel(e.levelId)) out.push({ day, kind: 'concept', ref: c });
        break;
      case 'ChapterTestedOut':
        for (const g of content.gatesOfChapter(e.chapterId)) out.push({ day, kind: 'gate', ref: g });
        break;
      case 'InterviewScored': {
        const m = parseMarker(e.conceptIds);
        if (m?.kind === 'drill') out.push({ day, kind: 'drill', ref: m.ref });
        else if (m?.kind === 'ai' || m === null) {
          const id = m ? content.drills.find((d) => d.id === `dojo.${m.ref}` || d.id === m.ref)?.id : undefined;
          if (id) out.push({ day, kind: 'ai', ref: id });
        }
        break;
      }
      default:
        break;
    }
  }
  return out;
}

/** The entitlement answer, reduced to what the screen shows. */
export type SprintAccess = 'checking' | 'allowed' | 'upsell' | 'sign-in' | 'offline';
export function accessFrom(ent: { ok: true; data: { features: Record<string, boolean>; plan: string } } | { ok: false; reason: string; error?: string } | null): SprintAccess {
  if (!ent) return 'checking';
  if (ent.ok) return ent.data.features.sprint_mode ? 'allowed' : 'upsell';
  if (ent.reason === 'guest' || ent.reason === 'unauthorized') return 'sign-in';
  if (ent.error === 'pro_required') return 'upsell';
  return 'offline';
}
