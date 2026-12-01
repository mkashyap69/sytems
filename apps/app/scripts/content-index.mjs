// Writes generated/content.index.json: the small part of the content every screen needs at start (worlds, level
// titles and order, concept titles). The full bundle (beats, questions, terms) loads on demand, so it stays out of
// the initial web chunk as the content grows.
import { readFileSync, writeFileSync } from 'node:fs';

const LEVEL_KEYS = ['id', 'world', 'chapter', 'title', 'plainTitle', 'order', 'concepts', 'boss', 'capstone'];

export function writeContentIndex(fullPath, indexPath) {
  const full = JSON.parse(readFileSync(fullPath, 'utf8'));
  const level = {};
  for (const [id, l] of Object.entries(full.level ?? {})) {
    level[id] = Object.fromEntries(LEVEL_KEYS.filter((k) => l[k] !== undefined).map((k) => [k, l[k]]));
  }
  const concept = {};
  for (const [id, c] of Object.entries(full.concept ?? {})) concept[id] = { id: c.id, title: c.title };
  // Gates (for "Test out" on the Path) and drills (for per-system readiness): only the labels, never the questions.
  const gate = {};
  for (const [id, g] of Object.entries(full.gate ?? {})) gate[id] = { id: g.id, world: g.world, ...(g.chapter ? { chapter: g.chapter } : {}), title: g.title, plainTitle: g.plainTitle };
  const drill = {};
  for (const [id, d] of Object.entries(full.dojoDrill ?? {})) drill[id] = { id: d.id, system: d.system, concepts: d.concepts, ...(d.level ? { level: d.level } : {}) };
  writeFileSync(indexPath, `${JSON.stringify({ world: full.world, level, concept, gate, drill })}\n`);
  console.log(`wrote ${indexPath}`);
}

// Run directly: node scripts/content-index.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  writeContentIndex(new URL('../generated/content.json', import.meta.url).pathname, new URL('../generated/content.index.json', import.meta.url).pathname);
}
