// Localization: t(key, params), the active locale, locale detection, RTL, and number/date formatting (all through Intl).
// English is split into namespaces (the part of a key before the first dot). Each namespace is registered by the chunk that
// uses it (generated/i18n/ns/<ns>.ts, written by `pnpm i18n:build`), so first paint only carries the strings it shows. Other
// locales are one lazily loaded file each. A key missing in the active locale falls back to English, then to the key itself.
import { useSyncExternalStore } from 'react';
import { getItem, setItem } from '../../platform/storage';
import { formatMessage, formatNumber as fmtNumber, type Params } from './icu.mjs';
import '../../generated/i18n/ns/common';
import { english } from './registry';
import { LOCALES, LOCALE_KEY, isRtlLocale, matchLocale, type LocaleChoice, type LocaleCode } from './locales';

export { LOCALES, isRtlLocale, matchLocale, type LocaleChoice, type LocaleCode };
export type { Params };

type Catalog = Readonly<Record<string, string>>;
const loaded = new Map<LocaleCode, Catalog>();

const LOADERS: Record<Exclude<LocaleCode, 'en'>, () => Promise<{ default: Catalog }>> = {
  es: () => import('../../locales/es.json') as unknown as Promise<{ default: Catalog }>,
  'en-XA': () => import('../../generated/i18n/en-XA.json') as Promise<{ default: Catalog }>,
};

interface State {
  choice: LocaleChoice;
  locale: LocaleCode;
}
let state: State = { choice: 'system', locale: 'en' };
const listeners = new Set<() => void>();
const setState = (s: State) => {
  state = s;
  for (const l of listeners) l();
};

export const currentLocale = (): LocaleCode => state.locale;
/** The BCP 47 tag for Intl: the pseudo-locale formats like English. */
export const intlLocale = (): string => (state.locale === 'en-XA' ? 'en' : state.locale);

/** Marks a message key that is chosen at run time (a table of labels), so i18n:check sees it as used. */
export const k = <K extends string>(key: K): K => key;

export function t(key: string, params?: Params): string {
  const msg = (state.locale === 'en' ? undefined : loaded.get(state.locale)?.[key]) ?? english[key];
  if (msg === undefined) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn(`i18n: missing key ${key}`);
    return key;
  }
  return formatMessage(msg, params, intlLocale());
}

export const formatNumber = (n: number, opts?: Intl.NumberFormatOptions): string => fmtNumber(n, intlLocale(), opts);
export const formatPercent = (fraction: number): string => fmtNumber(fraction, intlLocale(), { style: 'percent', maximumFractionDigits: 0 });
export function formatDate(d: Date | number | string, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }): string {
  const date = typeof d === 'string' ? new Date(`${d}T12:00:00`) : new Date(d);
  try {
    return new Intl.DateTimeFormat(intlLocale(), opts).format(date);
  } catch {
    return date.toDateString();
  }
}

/** The device's preferred languages, best first. */
export function deviceLanguages(): string[] {
  if (typeof navigator !== 'undefined' && navigator.languages?.length) return [...navigator.languages];
  try {
    return [Intl.DateTimeFormat().resolvedOptions().locale];
  } catch {
    return ['en'];
  }
}

export const resolveChoice = (choice: LocaleChoice, languages: readonly string[] = deviceLanguages()): LocaleCode =>
  choice === 'system' ? (languages.map(matchLocale).find((m): m is LocaleCode => m !== null && m !== 'en-XA') ?? 'en') : choice;

async function ensure(locale: LocaleCode): Promise<void> {
  if (locale === 'en' || loaded.has(locale)) return;
  try {
    loaded.set(locale, (await LOADERS[locale]()).default);
  } catch {
    // Offline or blocked: keep showing English.
  }
}

let started: Promise<void> | null = null;
/** Reads the saved choice and loads that locale. Call once at start-up. */
export function initLocale(): Promise<void> {
  started ??= (async () => {
    const saved = await getItem(LOCALE_KEY);
    const choice: LocaleChoice = saved === 'en' || saved === 'es' || saved === 'en-XA' ? saved : 'system';
    const locale = resolveChoice(choice);
    await ensure(locale);
    setState({ choice, locale });
  })();
  return started;
}

export async function setLocaleChoice(choice: LocaleChoice): Promise<void> {
  const locale = resolveChoice(choice);
  await ensure(locale);
  await setItem(LOCALE_KEY, choice);
  setState({ choice, locale });
}

export function useLocale(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
