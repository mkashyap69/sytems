import type { Concept, Level, Term, World } from '@stackopolis/content-schema';
import bundle from '../../generated/content.json';

interface Bundle {
  concept: Record<string, Concept>;
  world: Record<string, World>;
  level: Record<string, Level>;
  term: Record<string, Term>;
}

// generated/content.json is written by `pnpm content:build` (content compile --out).
const content = bundle as unknown as Bundle;

export const getLevel = (id: string): Level | undefined => content.level[id];
export const getTerm = (id: string): Term | undefined => content.term[id];
export const FIRST_LEVEL_ID = 'w1.ready-shelf';
