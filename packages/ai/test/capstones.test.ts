import { describe, expect, it } from 'vitest';
import { CAPSTONES, capstoneById } from '../src';
import { GENERATED_CAPSTONES } from '../src/capstones.generated';

describe('capstones', () => {
  it('keeps the three hand-written capstones first', () => {
    expect(CAPSTONES.slice(0, 3).map((c) => c.id)).toEqual(['url-shortener', 'news-feed', 'chat']);
    expect(capstoneById('chat')?.title).toBe('Chat app');
  });
  it('is hand-written plus generated, with unique ids and no empty fields', () => {
    expect(CAPSTONES).toHaveLength(3 + GENERATED_CAPSTONES.length);
    expect(new Set(CAPSTONES.map((c) => c.id)).size).toBe(CAPSTONES.length);
    for (const c of CAPSTONES) for (const v of [c.id, c.title, c.prompt, c.referenceDesign]) expect(v.trim().length).toBeGreaterThan(0);
  });
  it('generated ids never repeat a hand-written one and carry no "dojo." prefix', () => {
    for (const g of GENERATED_CAPSTONES) {
      expect(['url-shortener', 'news-feed', 'chat']).not.toContain(g.id);
      expect(g.id.startsWith('dojo.')).toBe(false);
    }
  });
});
