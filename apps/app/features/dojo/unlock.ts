// Pure: what opens the Dojo and the Grand Expeditions. A world counts as complete when every level in it is done (or skipped
// by a Fast-Track test-out), or when its Fast-Track Gate is passed (every chapter tested out). No React.
import { levelStatuses, type Curriculum, type PlayerState } from '@stackopolis/game-core/core';
import type { Expedition } from '@stackopolis/content-schema';

/** The Dojo tab opens once this world is complete (when the content has it). */
export const DOJO_UNLOCK_WORLD = 'w3';

export interface WorldProgress {
  done: number;
  total: number;
  complete: boolean;
}

/** Null when the curriculum has no such world (a world that is not written yet is never complete). */
export function worldProgress(curriculum: Curriculum, state: PlayerState, worldId: string): WorldProgress | null {
  const world = curriculum.find((w) => w.id === worldId);
  if (!world) return null;
  const st = levelStatuses(curriculum, state);
  const levels = world.chapters.flatMap((c) => c.levels);
  const done = levels.filter((l) => st[l.id] === 'completed' || st[l.id] === 'tested-out').length;
  const gatePassed = world.chapters.length > 0 && world.chapters.every((c) => !!state.testedOutChapters[c.id]);
  return { done, total: levels.length, complete: levels.length > 0 && (done === levels.length || gatePassed) };
}

export type DojoLock = { open: true } | { open: false; done: number; total: number; worldId: string };

/** The Dojo is open when the content has no unlock world (or it has no levels yet), or that world is complete. */
export function dojoLock(curriculum: Curriculum, state: PlayerState, worldId: string = DOJO_UNLOCK_WORLD): DojoLock {
  const p = worldProgress(curriculum, state, worldId);
  if (!p || p.total === 0 || p.complete) return { open: true };
  return { open: false, done: p.done, total: p.total, worldId };
}

export interface ExpeditionDrillLike {
  id: string;
  system: string;
  expedition?: { number: number; title: string; requires: readonly string[] } | undefined;
}

export interface ExpeditionRow {
  id: string;
  number: number;
  title: string;
  system: string;
  requires: string[];
  /** Required worlds not complete yet. */
  missing: string[];
  unlocked: boolean;
}

/** Expedition drills only, by number, each with its world lock state. */
export function expeditionRows(drills: readonly ExpeditionDrillLike[], curriculum: Curriculum, state: PlayerState): ExpeditionRow[] {
  return drills
    .filter((d): d is ExpeditionDrillLike & { expedition: NonNullable<ExpeditionDrillLike['expedition']> } => !!d.expedition)
    .sort((a, b) => a.expedition.number - b.expedition.number)
    .map((d) => {
      const requires = [...d.expedition.requires];
      const missing = requires.filter((w) => !worldProgress(curriculum, state, w)?.complete);
      return { id: d.id, number: d.expedition.number, title: d.expedition.title, system: d.system, requires, missing, unlocked: missing.length === 0 };
    });
}

/** Regular drills: everything that is not an expedition. */
export const regularDrills = <T extends { expedition?: unknown }>(drills: readonly T[]): T[] => drills.filter((d) => !d.expedition);

export type ExpeditionAccess = 'checking' | 'allowed' | 'upsell' | 'sign-in' | 'offline';

/** The entitlement answer for the 'expeditions' feature. */
export function expeditionAccess(ent: { ok: true; data: { features: Record<string, boolean> } } | { ok: false; reason: string; error?: string } | null): ExpeditionAccess {
  if (!ent) return 'checking';
  if (ent.ok) return ent.data.features.expeditions ? 'allowed' : 'upsell';
  if (ent.reason === 'guest' || ent.reason === 'unauthorized') return 'sign-in';
  if (ent.error === 'pro_required') return 'upsell';
  return 'offline';
}

/** A single pick is right when that option is marked correct. */
export const incidentCorrect = (inc: Expedition['incidents'][number], picked: number): boolean => !!inc.options[picked]?.correct;

export function incidentScore(incidents: Expedition['incidents'], picks: Readonly<Record<string, number>>): { right: number; total: number } {
  return { right: incidents.filter((i) => picks[i.id] !== undefined && incidentCorrect(i, picks[i.id]!)).length, total: incidents.length };
}
