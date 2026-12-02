import { buildSharePayload } from '@stackopolis/game-core/share';
import { describe, expect, it } from 'vitest';
import { outcomeMessage, shareCard } from './share';

const payload = buildSharePayload({ kind: 'streak-milestone', days: 7 });

describe('shareCard', () => {
  it('uses the share sheet when there is one', async () => {
    const seen: { title: string; message: string }[] = [];
    const r = await shareCard(payload, { share: async (d) => (seen.push(d), 'shared'), copy: async () => {} });
    expect(r).toBe('shared');
    expect(seen[0]).toEqual({ title: payload.title, message: payload.text });
  });
  it('a closed sheet does nothing more', async () => {
    let copied = false;
    expect(await shareCard(payload, { share: async () => 'dismissed', copy: async () => void (copied = true) })).toBe('dismissed');
    expect(copied).toBe(false);
    expect(outcomeMessage('dismissed')).toBe('');
  });
  it('falls back to copying when the sheet fails or is missing', async () => {
    let text = '';
    const copy = async (t: string) => void (text = t);
    expect(await shareCard(payload, { share: async () => Promise.reject(new Error('no')), copy })).toBe('copied');
    expect(text).toBe(payload.text);
    expect(await shareCard(payload, { copy })).toBe('copied');
  });
  it('says so when nothing works', async () => {
    expect(await shareCard(payload, {})).toBe('unavailable');
    expect(await shareCard(payload, { copy: async () => Promise.reject(new Error('blocked')) })).toBe('unavailable');
    expect(outcomeMessage('unavailable')).toMatch(/not available/);
  });
  it('the text carries no personal data', () => {
    expect(payload.text).not.toMatch(/@|user|http/i);
  });
});
