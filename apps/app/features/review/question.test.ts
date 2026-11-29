import { describe, expect, it } from 'vitest';
import { buildQuestion, maskTerm, siblingsFor, type ConceptLike } from './question';

const c = (id: string, title: string, plain?: string): ConceptLike => ({ id, title, summary: `${title} summary.`, depth: plain ? { plain } : undefined });
const cache = c('cache', 'Cache', 'A ready shelf next to the kitchen. Cache keeps answers close.');
const sibs = [c('db', 'Database', 'x'), c('hit', 'Cache hit ratio', 'y'), c('cdn', 'CDN', 'z')];

describe('buildQuestion', () => {
  it('uses the plain depth text and hides the real term in it', () => {
    const q = buildQuestion(cache, sibs, 0);
    expect(q.prompt).toBe('A ready shelf next to the kitchen. This idea keeps answers close.');
    expect(q.term).toBe('Cache');
  });
  it('falls back to the summary', () => {
    expect(buildQuestion(c('a', 'Alpha'), sibs, 1).prompt).toBe('This idea summary.');
  });
  it('choice mode: three options, the answer included once, siblings from the front of the list', () => {
    const q = buildQuestion(cache, sibs, 0);
    expect(q.mode).toBe('choice');
    expect([...q.options].sort()).toEqual(['Cache', 'Cache hit ratio', 'Database']);
    expect(q.options[q.answerIndex]).toBe('Cache');
  });
  it('is deterministic', () => {
    expect(buildQuestion(cache, sibs, 0)).toEqual(buildQuestion(cache, sibs, 0));
  });
  it('alternates with recall, and recall has no options', () => {
    const q = buildQuestion(cache, sibs, 1);
    expect(q).toMatchObject({ mode: 'recall', options: [], answerIndex: -1 });
  });
  it('uses recall when there are not enough siblings, and never offers itself as a sibling', () => {
    expect(buildQuestion(cache, [cache, sibs[0]!], 0).mode).toBe('recall');
  });
});

describe('maskTerm', () => {
  it('escapes regex characters', () => {
    expect(maskTerm('We like C++ and c++.', 'C++')).toBe('We like this idea and this idea.');
  });
  it('takes a leading article and plural with the term', () => {
    expect(maskTerm('A client is a customer at the counter.', 'Client')).toBe('This idea is a customer at the counter.');
    expect(maskTerm('Many clients ask. The client waits.', 'client')).toBe('Many this idea ask. This idea waits.');
  });
  it('only replaces whole words', () => {
    expect(maskTerm('Caching helps the cache.', 'cache')).toBe('Caching helps this idea.');
  });
});

describe('siblingsFor', () => {
  it('puts concepts from the same levels first', () => {
    const all = { cache, db: sibs[0]!, hit: sibs[1]!, cdn: sibs[2]! } as Record<string, ConceptLike>;
    const out = siblingsFor('cache', { cache: ['l1'] }, () => ['cache', 'hit'], (id) => all[id], ['cache', 'cdn', 'db', 'hit']);
    expect(out.map((x) => x.id)).toEqual(['hit', 'cdn', 'db']);
  });
});
