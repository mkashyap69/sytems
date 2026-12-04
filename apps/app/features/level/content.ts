import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Concept, DojoDrill, EstimationDrill, Gate, Level, Term, World } from '@stackopolis/content-schema';
import { CONTENT_LOCALES } from '../../generated/content.locales';
import { currentLocale } from '../i18n';

// Two tiers, so the web start-up bundle does not grow with the content:
//  - the index (worlds, level titles and order, concept ids) is its own small chunk, loaded once at boot by the root
//    layout (loadContentIndex) before any screen renders, so every screen can read contentIndex synchronously;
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
  /** Set on Grand Expedition drills (never the incidents; those load with the full bundle). */
  expedition?: { number: number; title: string; requires: string[] };
}
export interface ContentIndex {
  world: Record<string, World>;
  level: Record<string, LevelSummary>;
  /** Every concept id; titles come with the full bundle. */
  conceptIds: string[];
  gate: Record<string, GateSummary>;
  drill: Record<string, DrillSummary>;
}

/** Filled in place by loadContentIndex(); the root layout renders no screen until it has run. */
export const contentIndex: ContentIndex = { world: {}, level: {}, conceptIds: [], gate: {}, drill: {} };

let indexPending: Promise<void> | null = null;
/** Loads the index once (a separate chunk on web). Safe to call again. */
export function loadContentIndex(): Promise<void> {
  indexPending ??= import('../../generated/content.index.json').then((m) => {
    Object.assign(contentIndex, (m.default ?? m) as unknown as ContentIndex);
  });
  return indexPending;
}

/** True once the index is in memory. */
export function useContentIndexReady(): boolean {
  const [ready, setReady] = useState(contentIndex.conceptIds.length > 0);
  useEffect(() => {
    let live = true;
    void loadContentIndex().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

export const getWorld = (id: string): World | undefined => contentIndex.world[id];
export const getLevelTitle = (id: string): string | undefined => contentIndex.level[id]?.title;
export const FIRST_LEVEL_ID = 'w1.ready-shelf';

// ---- the full bundle ----

let full: ContentBundle | null = null;
let pending: Promise<ContentBundle> | null = null;
const listeners = new Set<() => void>();

/** Loads the full content once (a separate chunk on web). Safe to call again; resolves to the same bundle. */
export function loadContent(): Promise<ContentBundle> {
  pending ??= import('../../generated/content.json').then(async (m) => {
    const base = (m.default ?? m) as unknown as ContentBundle;
    full = await withLocale(base);
    for (const l of listeners) l();
    return full;
  });
  return pending;
}

/**
 * The swap point for translated lessons: when content/locales/<code>/ exists for the active language (see
 * scripts/compile-content.mjs), its entities replace the English ones by id, kind by kind; anything it leaves out stays English.
 * With no locale folders CONTENT_LOCALES is empty and this returns the base bundle untouched.
 */
async function withLocale(base: ContentBundle): Promise<ContentBundle> {
  const load = CONTENT_LOCALES[currentLocale()];
  if (!load) return base;
  try {
    const overlay = ((await load()) as { default?: Partial<ContentBundle> }).default ?? {};
    const merged: Record<string, unknown> = { ...base };
    for (const kind of Object.keys(base) as (keyof ContentBundle)[]) merged[kind] = { ...base[kind], ...(overlay[kind] ?? {}) };
    return merged as unknown as ContentBundle;
  } catch {
    return base;
  }
}

/** Forgets the loaded bundle, so the next screen loads the one for the new language. Called when the language changes. */
export function reloadContentForLocale(): void {
  full = null;
  pending = null;
  for (const l of listeners) l();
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
