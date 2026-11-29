import { Platform } from 'react-native';

/** Rubik-like friendly sans. Falls back to the system sans, never a serif. */
export const FONT = Platform.select({
  web: 'Rubik, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  default: undefined,
});

export const C = {
  bg: '#F4EFE6',
  ink: '#2B2A33',
  sub: '#5B5963',
  card: '#FFFFFF',
  line: '#E3DCCD',
  primary: '#2563EB',
  primaryDark: '#1B4BB0',
  good: '#16A34A',
  goodDark: '#0F7A37',
  bad: '#E8473B',
  badDark: '#B5342A',
  amber: '#F5B700',
  amberInk: '#7A5B00',
  teal: '#2BB5A8',
  tealDark: '#1F8F85',
  sand: '#E3DCCD',
  sandDark: '#C9BFA9',
} as const;
