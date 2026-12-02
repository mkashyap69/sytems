// The locales the app knows. "system" is a choice, not a locale: it follows the device.
export type LocaleCode = 'en' | 'es' | 'en-XA';
export type LocaleChoice = LocaleCode | 'system';
export const LOCALE_KEY = 'stackopolis.locale.v1';

export const LOCALES: readonly { code: LocaleCode; name: string; /** Machine translation, not yet reviewed by a person. */ needsReview?: boolean; test?: boolean }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español', needsReview: true },
  { code: 'en-XA', name: 'Pseudo-locale (testing)', test: true },
];

const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'yi', 'dv']);
/** Right-to-left scripts. No shipped locale is RTL yet; layouts use start/end so adding one is a catalog and a flag. */
export const isRtlLocale = (code: string): boolean => RTL.has(code.split('-')[0]!.toLowerCase());

/** The known locale for a BCP 47 tag, by language (es-MX gives es), or null. */
export function matchLocale(tag: string): LocaleCode | null {
  if (tag.toLowerCase() === 'en-xa') return 'en-XA';
  const lang = tag.split(/[-_]/)[0]!.toLowerCase();
  return lang === 'en' || lang === 'es' ? lang : null;
}
