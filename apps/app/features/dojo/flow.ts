// Pure: the Seven Doors drill flow. For each door the player writes notes, then ticks the checklist honestly (self-assessment).
// After the last door the drill is scored (scoreDrill from @stackopolis/dojo) and the model answers open up.
import type { DojoDrill } from '@stackopolis/content-schema';
import { scoreDrill, type DrillScore } from '@stackopolis/dojo/sevenDoors';

export type DrillStage = 'write' | 'assess' | 'summary';

export interface DrillFlow {
  /** 0 to 6: the door on the board. */
  door: number;
  stage: DrillStage;
  /** Notes by door number (1 to 7). */
  notes: Record<number, string>;
  /** Ticked checklist ids by door number. */
  checked: Record<number, string[]>;
}

export const initFlow = (): DrillFlow => ({ door: 0, stage: 'write', notes: {}, checked: {} });

export type FlowAction =
  | { type: 'notes'; text: string }
  | { type: 'toggle'; id: string }
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'restart' };

export function flowReducer(drill: Pick<DojoDrill, 'doors'>, s: DrillFlow, a: FlowAction): DrillFlow {
  const door = drill.doors[s.door];
  if (a.type === 'restart') return initFlow();
  if (!door || s.stage === 'summary') return s;
  switch (a.type) {
    case 'notes':
      return s.stage === 'write' ? { ...s, notes: { ...s.notes, [door.door]: a.text } } : s;
    case 'toggle': {
      if (s.stage !== 'assess' || !door.checklist.some((c) => c.id === a.id)) return s;
      const cur = s.checked[door.door] ?? [];
      const next = cur.includes(a.id) ? cur.filter((x) => x !== a.id) : [...cur, a.id];
      return { ...s, checked: { ...s.checked, [door.door]: next } };
    }
    case 'next':
      if (s.stage === 'write') return { ...s, stage: 'assess' };
      return s.door + 1 >= drill.doors.length ? { ...s, stage: 'summary' } : { ...s, door: s.door + 1, stage: 'write' };
    case 'back':
      return s.stage === 'assess' ? { ...s, stage: 'write' } : s;
  }
}

/** Progress through the drill, 0 to 1: a door counts half once written, whole once assessed. */
export function flowProgress(drill: Pick<DojoDrill, 'doors'>, s: DrillFlow): number {
  if (s.stage === 'summary') return 1;
  return (s.door + (s.stage === 'assess' ? 0.5 : 0)) / drill.doors.length;
}

export const scoreFlow = (drill: DojoDrill, s: DrillFlow): DrillScore => scoreDrill(drill, s.checked);

/** The InterviewScored event for a finished drill. A marker concept id tells readiness it was a self-assessed drill (see readiness.ts). */
export const drillEvent = (drill: Pick<DojoDrill, 'id'>, score: Pick<DrillScore, 'readiness'>) =>
  ({ type: 'InterviewScored' as const, conceptIds: [`drill:${drill.id}`], score: Math.min(1, Math.max(0, score.readiness)) });
