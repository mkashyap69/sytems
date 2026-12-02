// Pure: Fast-Track Gates (docs/02 section 6). Which gate belongs to which chapter or world, what passing records, and what the
// Path shows. A chapter gate covers one chapter; a world gate (no chapter) covers every chapter of the world. Capstone and boss
// levels are never skipped: they stay open as ordinary levels (see neverTestedOut in progress/index.ts).
import type { Curriculum, PlayerState } from '@stackopolis/game-core/core';

export interface GateRef {
  id: string;
  world: string;
  chapter?: string | undefined;
}

export interface GateIndex {
  /** Gate id by chapter id (chapter gates). */
  chapter: Record<string, string>;
  /** Gate id by world id (world gates). */
  world: Record<string, string>;
}

export function indexGates(gates: Iterable<GateRef>): GateIndex {
  const out: GateIndex = { chapter: {}, world: {} };
  for (const g of gates) {
    if (g.chapter) out.chapter[`${g.world}/${g.chapter}`] = g.id;
    else out.world[g.world] = g.id;
  }
  return out;
}

/** Chapters a gate covers, in curriculum order. */
export function chaptersCovered(curriculum: Curriculum, gate: GateRef): { worldId: string; chapterId: string; levelIds: string[] }[] {
  const w = curriculum.find((x) => x.id === gate.world);
  if (!w) return [];
  return w.chapters.filter((c) => gate.chapter === undefined || c.id === gate.chapter).map((c) => ({ worldId: w.id, chapterId: c.id, levelIds: c.levels.map((l) => l.id) }));
}

export type GateStatus = 'open' | 'tested-out';

/** A gate is "tested out" when every chapter it covers is marked tested out. */
export function gateStatus(curriculum: Curriculum, state: PlayerState, gate: GateRef): GateStatus {
  const ch = chaptersCovered(curriculum, gate);
  return ch.length > 0 && ch.every((c) => state.testedOutChapters[c.chapterId]) ? 'tested-out' : 'open';
}

/** True when there is nothing left to skip: every level the gate covers is already done. */
export function nothingToSkip(curriculum: Curriculum, state: PlayerState, gate: GateRef, never: ReadonlySet<string> = new Set()): boolean {
  return chaptersCovered(curriculum, gate).every((c) => c.levelIds.every((id) => state.levels[id] || never.has(id)));
}

export interface TestedOutEvent {
  type: 'ChapterTestedOut';
  chapterId: string;
  conceptIds: string[];
}

/**
 * The events a passed gate records: one ChapterTestedOut per chapter it covers, listing every concept the chapter's levels teach.
 * A failed gate records nothing (a chapter is tested out whole or not at all); the screen assigns the missed ideas for review.
 */
export function testOutEvents(
  curriculum: Curriculum,
  gate: GateRef,
  levelConcepts: Readonly<Record<string, readonly string[]>>,
  passed: boolean,
): TestedOutEvent[] {
  if (!passed) return [];
  return chaptersCovered(curriculum, gate).map((c) => ({
    type: 'ChapterTestedOut' as const,
    chapterId: c.chapterId,
    conceptIds: [...new Set(c.levelIds.flatMap((id) => levelConcepts[id] ?? []))],
  }));
}
