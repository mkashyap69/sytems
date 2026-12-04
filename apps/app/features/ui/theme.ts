import { Platform } from 'react-native';

// Studio look (docs/design/studio/README.md): near-black ground, quiet panels, hairline borders, one light primary.
// Dark only for now. Request colours are fixed by CLAUDE.md; always pair them with a label or icon.

/** Geist weights, one family name per weight (expo-font loads them under these names on every platform). */
export const FONT_FILES = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  mono: 'GeistMono_400Regular',
  monoMedium: 'GeistMono_500Medium',
} as const;

const WEB_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const WEB_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

/** Default text family (regular weight). Use `fontFor(weight)` to pick another weight. */
export const FONT = Platform.select({ web: `${FONT_FILES.regular}, ${WEB_SANS}`, default: FONT_FILES.regular });
/** Numbers, metrics and small labels. */
export const MONO = Platform.select({ web: `${FONT_FILES.mono}, ${WEB_MONO}`, default: FONT_FILES.mono });
export const MONO_MEDIUM = Platform.select({ web: `${FONT_FILES.monoMedium}, ${WEB_MONO}`, default: FONT_FILES.monoMedium });

/** Family for a CSS-style weight. Geist ships 400, 500 and 600; anything bolder uses 600. */
export function fontFor(weight: string | number | undefined): string | undefined {
  const w = weight === 'bold' ? 700 : weight === 'normal' || weight === undefined ? 400 : Number(weight);
  const name = w >= 600 ? FONT_FILES.semibold : w >= 500 ? FONT_FILES.medium : FONT_FILES.regular;
  return Platform.select({ web: `${name}, ${WEB_SANS}`, default: name });
}

export const C = {
  // surfaces
  bg: '#0B0C0F',
  card: '#111317',
  raised: '#14161B',
  line: '#1C1F26',
  border: '#23262E',
  borderStrong: '#2A2D35',
  // text
  ink: '#E8EAF0',
  sub: '#A1A6B3',
  muted: '#8A8F9C',
  inactive: '#6B7080',
  // actions
  primaryBg: '#E8EAF0',
  primaryFg: '#0B0C0F',
  // status text (all >= 4.5:1 on bg and card)
  goodText: '#4ADE80',
  badText: '#F87171',
  warnText: '#F5B700',
  // status fills for small dots and bars
  good: '#16A34A',
  bad: '#E8473B',
  amber: '#F5B700',
  // quiet tinted panels for correct / incorrect / notice / selected states (always paired with a label)
  goodBg: '#0E2418',
  badBg: '#2A1214',
  warnBg: '#2A2210',
  selBg: '#1A1D24',
  // request colours (CLAUDE.md). Colour is always paired with a label or icon.
  read: '#E8473B',
  write: '#2563EB',
  queue: '#16A34A',
  copy: '#7C3AED',
  alert: '#F5B700',
  // legacy names kept so older screens pick up the dark theme; values are Studio equivalents
  primary: '#E8EAF0',
  primaryDark: '#A1A6B3',
  goodDark: '#4ADE80',
  badDark: '#F87171',
  amberInk: '#F5B700',
  teal: '#2BB5A8',
  tealDark: '#5EEAD4',
  sand: '#1C1F26',
  sandDark: '#3A3E48',
  // a lighter tint of each request colour, for text on dark (the fills above are for lines and dots)
  readText: '#F87171',
  writeText: '#7BA4FF',
  queueText: '#4ADE80',
  copyText: '#B197FC',
  alertText: '#F5B700',
} as const;

export const R = { xs: 8, sm: 10, md: 12, lg: 14, xl: 16, xxl: 18, pill: 999 } as const;
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
