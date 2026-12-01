import { useSyncExternalStore } from 'react';
import type { Concept, DojoDrill, EstimationDrill, Gate, Level, Term, World } from '@stackopolis/content-schema';
import index from '../../generated/content.index.json';

// Two tiers, so the web start-up bundle does not grow with the content:
//  - the index (worlds, level titles and order, concept titles) is bundled and always there;
//  - the full bundle (beats, questions, terms) is generated/content.json, loaded on demand with loadContent().
// Both files are written by `pnpm content:build`.

export interface ContentBundle {
  concept: Record<string, Concept>;
  world: Record<string, World>;
  level: Record<string, Level>;
  term: Record<string, Term>;
  dojoDrill: Record<string, DojoDrill>;
  estimationDrill: Record<string, EstimationDrill>;
  gate: Record<string, Gate>;
}

export interface LevelSummary {
  id: string;
  world: string;
  chapter: string;
  title: string;
  plainTitle?: string;
  order?: number;
  concepts: string[];
  boss?: boolean;
  capstone?: boolean;
}
/** A gate's label only (the questions load with the full bundle). */
export interface GateSummary {
  id: string;
  world: string;
  chapter?: string;
  title: string;
  plainTitle: string;
}
/** A Seven Doors drill's system and concepts only. */
export interface DrillSummary {
  id: string;
  system: string;
  concepts: string[];
  level?: string;
}
export interface ContentIndex {
  world: Record<string, World>;
  level: Record<string, LevelSummary>;
  concept: Record<string, { id: string; title: string }>;
  gate: Record<string, GateSummary>;
  drill: Record<string, DrillSummary>;
}

export const contentIndex = index as unknown as ContentIndex;

export const getWorld = (id: string): World | undefined => contentIndex.world[id];
export const getLevelTitle = (id: string): string | undefined => contentIndex.level[id]?.title;
export const FIRST_LEVEL_ID = 'w1.ready-shelf';

// ---- the full bundle ----

let full: ContentBundle | null = null;
let pending: Promise<ContentBundle> | null = null;
const listeners = new Set<() => void>();

/** Loads the full content once (a separate chunk on web). Safe to call again; resolves to the same bundle. */
export function loadContent(): Promise<ContentBundle> {
  pending ??= import('../../generated/content.json').then((m) => {
    full = (m.default ?? m) as unknown as ContentBundle;
    for (const l of listeners) l();
    return full;
  });
  return pending;
}

/** The full bundle, or null while it loads. Starts loading on first use. */
export function useContent(): ContentBundle | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      void loadContent();
      return () => listeners.delete(l);
    },
    () => full,
    () => null,
  );
}

/** Sync lookups into the full bundle. Only call these where the screen has waited for useContent(). */
export const getLevel = (id: string): Level | undefined => full?.level[id];
export const getTerm = (id: string): Term | undefined => full?.term[id];
export const getConcept = (id: string): Concept | undefined => full?.concept[id];
