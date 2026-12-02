import { describe, expect, it } from 'vitest';
import { pseudoLocalize } from '../../scripts/i18n-lib.mjs';
import { formatMessage } from './icu.mjs';

describe('pseudoLocalize', () => {
  it('accents words, wraps in brackets and grows the text by about 30 percent', () => {
    const s: string = pseudoLocalize('Start the next level now');
    expect(s.startsWith('[') && s.endsWith(']')).toBe(true);
    expect(s).not.toContain('Start');
    expect(s.length).toBeGreaterThanOrEqual(Math.floor('Start the next level now'.length * 1.3));
  });
  it('keeps arguments and plural syntax working', () => {
    const msg = pseudoLocalize('{n, plural, one {# day left} other {# days left}} for {name}');
    expect(formatMessage(msg, { n: 1, name: 'Ada' }, 'en')).toContain('1 ');
    expect(formatMessage(msg, { n: 5, name: 'Ada' }, 'en')).toContain('5 ');
    expect(formatMessage(msg, { n: 5, name: 'Ada' }, 'en')).toContain('Ada');
  });
});
