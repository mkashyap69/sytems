// The privacy gate. Everything that leaves the device goes through these functions.
import type { TelemetryProps, TelemetryValue } from './types';

const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
/** Ids, enum words and numbers pass; anything with spaces or punctuation (free text, emails) does not. */
const STRING_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,59}$/;
const BLOCKED_KEYS = /(email|mail|name|password|token|text|answer|message|phone|address)/;
const EMAIL_IN_TEXT = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

export function sanitizeProps(props: Record<string, unknown> | undefined): TelemetryProps {
  const out: TelemetryProps = {};
  if (!props) return out;
  for (const [k, v] of Object.entries(props)) {
    if (!KEY_RE.test(k) || BLOCKED_KEYS.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 100) / 100;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && STRING_RE.test(v)) out[k] = v as TelemetryValue;
  }
  return out;
}

/** Screen names are route names such as "profile" or "level/w0.order-slip". */
export function sanitizeScreen(name: string): string | null {
  return /^[A-Za-z0-9/_.\-[\]]{1,80}$/.test(name) ? name : null;
}

/** Error text can carry user input by accident, so emails are masked and the length is capped. */
export function scrubText(s: string, max = 300): string {
  return s.replace(EMAIL_IN_TEXT, '[email]').slice(0, max);
}
