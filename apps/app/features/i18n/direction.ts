// Text direction for the active locale: dir/lang on web, I18nManager on native (where it applies at the next launch).
// Kept apart from index.ts, which has no react-native import so unit tests can load it.
import { I18nManager, Platform } from 'react-native';
import { isRtlLocale } from './locales';

export function applyDirection(locale: string): void {
  const rtl = isRtlLocale(locale);
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale === 'en-XA' ? 'en' : locale;
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    }
  } else if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
  }
}
