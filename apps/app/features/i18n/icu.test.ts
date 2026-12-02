import { describe, expect, it } from 'vitest';
import { argNames, formatMessage, validateMessage } from './icu.mjs';
import { isRtlLocale, matchLocale } from './locales';

describe('formatMessage', () => {
  it('returns plain text as is', () => expect(formatMessage('Hello there', undefined, 'en')).toBe('Hello there'));
  it('fills arguments and leaves unknown ones visible', () => {
    expect(formatMessage('Hi {name}, {n} left, {missing}', { name: 'Ada', n: 3 }, 'en')).toBe('Hi Ada, 3 left, {missing}');
    expect(formatMessage('Hi {name}.', { name: null }, 'en')).toBe('Hi .');
  });
  it('picks plural branches with Intl.PluralRules', () => {
    const m = '{n, plural, =0 {No days} one {# day} other {# days}} left';
    expect(formatMessage(m, { n: 0 }, 'en')).toBe('No days left');
    expect(formatMessage(m, { n: 1 }, 'en')).toBe('1 day left');
    expect(formatMessage(m, { n: 1234 }, 'en')).toBe('1,234 days left');
  });
  it('uses the locale own plural rules', () => {
    const m = '{n, plural, one {# libro} many {# de libros} other {# libros}}';
    expect(formatMessage(m, { n: 1 }, 'es')).toBe('1 libro');
    expect(formatMessage(m, { n: 2 }, 'es')).toBe('2 libros');
    expect(formatMessage('{n, plural, one {# книга} few {# книги} other {# книг}}', { n: 3 }, 'ru')).toBe('3 книги');
  });
  it('supports select and nested arguments', () => {
    const m = '{kind, select, a {Plan A for {who}} other {Other plan}}';
    expect(formatMessage(m, { kind: 'a', who: 'you' }, 'en')).toBe('Plan A for you');
    expect(formatMessage(m, { kind: 'zzz' }, 'en')).toBe('Other plan');
  });
  it('formats numbers by locale', () => {
    expect(formatMessage('{n, number} XP', { n: 12345.5 }, 'en')).toBe('12,345.5 XP');
    expect(formatMessage('{n, number} XP', { n: 12345.5 }, 'de')).toBe('12.345,5 XP');
  });
});

describe('message checks', () => {
  it('lists argument names at any depth', () => expect([...argNames('{a} {n, plural, one {# {b}} other {x}}')].sort()).toEqual(['a', 'b', 'n']));
  it('flags unbalanced braces and plurals without other', () => {
    expect(validateMessage('{a')).toBe('unbalanced braces');
    expect(validateMessage('{n, plural, one {x}}')).toMatch(/other/);
    expect(validateMessage('fine {a}')).toBeNull();
  });
});

describe('locales', () => {
  it('matches by language', () => {
    expect(matchLocale('es-MX')).toBe('es');
    expect(matchLocale('en-GB')).toBe('en');
    expect(matchLocale('en-XA')).toBe('en-XA');
    expect(matchLocale('fr')).toBeNull();
  });
  it('knows right-to-left languages', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('he-IL')).toBe(true);
    expect(isRtlLocale('es')).toBe(false);
  });
});
