// Pure: the number line for an estimate. Sliders move on a log scale (each step is a multiple, not an amount), because
// estimates are judged on order of magnitude. Text entry accepts "1,200", "1.2k", "3 million" and "2e5".
export interface Scale {
  min: number;
  max: number;
}

/** The authored slider range, or a span of about 30x either side of the accepted range. */
export function scaleFor(q: { accepted: { min: number; max: number }; scale?: Scale | undefined }): Scale {
  if (q.scale) return q.scale;
  return { min: Math.max(1e-6, q.accepted.min / 30), max: q.accepted.max * 30 };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Two significant digits, so a slider reads "1,200" and never "1,183.4". */
export function roundSig(x: number, digits = 2): number {
  if (!Number.isFinite(x) || x === 0) return x;
  const p = Math.pow(10, digits - 1 - Math.floor(Math.log10(Math.abs(x))));
  return Math.round(x * p) / p;
}

export function valueToFraction(value: number, scale: Scale): number {
  if (!(value > 0)) return 0;
  const lo = Math.log10(scale.min);
  const hi = Math.log10(scale.max);
  return clamp((Math.log10(value) - lo) / (hi - lo), 0, 1);
}

export function fractionToValue(fraction: number, scale: Scale): number {
  const lo = Math.log10(scale.min);
  const hi = Math.log10(scale.max);
  const f = clamp(fraction, 0, 1);
  // The ends are exact so the slider can reach the authored limits.
  if (f === 0) return scale.min;
  if (f === 1) return scale.max;
  return clamp(roundSig(Math.pow(10, lo + f * (hi - lo))), scale.min, scale.max);
}

/** Where a slider starts: the middle of the log range. */
export const startValue = (scale: Scale): number => fractionToValue(0.5, scale);

export const SLIDER_STEPS = 40;
/** One notch up or down the slider. Always moves, even when rounding would hide a small step. */
export function stepValue(value: number, scale: Scale, direction: 1 | -1): number {
  const f = valueToFraction(value, scale);
  let next = fractionToValue(f + direction / SLIDER_STEPS, scale);
  if (next === value) next = fractionToValue(f + (2 * direction) / SLIDER_STEPS, scale);
  return next;
}

const SUFFIX: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };

/** A positive number from what the player typed, or null. */
export function parseEstimate(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/,/g, '').replace(/\s+/g, ' ');
  if (s === '') return null;
  const m = /^(\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z]*)$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  const mult = m[2] === '' ? 1 : SUFFIX[m[2]!];
  if (mult === undefined || !Number.isFinite(n)) return null;
  const v = n * mult;
  return v > 0 && Number.isFinite(v) ? v : null;
}

/** "1,160", "12.5", "3.4 million": plain words for big numbers. */
export function formatEstimate(n: number): string {
  if (!Number.isFinite(n)) return '';
  const short = (x: number, unit: string) => `${Number(x.toPrecision(3)).toString()} ${unit}`;
  if (n >= 1e12) return short(n / 1e12, 'trillion');
  if (n >= 1e9) return short(n / 1e9, 'billion');
  if (n >= 1e6) return short(n / 1e6, 'million');
  if (n >= 100) return Math.round(n).toLocaleString('en-US');
  return Number(n.toPrecision(3)).toString();
}
