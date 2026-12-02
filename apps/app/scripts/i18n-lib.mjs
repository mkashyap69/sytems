// Shared by i18n-build.mjs, i18n-check.mjs and the tests. Plain JS so node can run it without a TypeScript step.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const localesDir = new URL('../locales/', import.meta.url).pathname;
export const readLocale = (code) => JSON.parse(readFileSync(join(localesDir, `${code}.json`), 'utf8'));
export const isMeta = (key) => key.startsWith('_');
export const namespaceOf = (key) => key.split('.')[0];

/** Group a flat catalog by namespace (the part before the first dot). */
export function splitNamespaces(catalog) {
  const out = {};
  for (const [k, v] of Object.entries(catalog)) {
    if (isMeta(k)) continue;
    (out[namespaceOf(k)] ??= {})[k] = v;
  }
  return out;
}

// Characters for the pseudo-locale: accented look-alikes keep text readable while proving that non-ASCII renders.
const ACCENT = { a: 'à', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ', k: 'ķ', l: 'ļ', m: 'ɱ', n: 'ñ', o: 'ö', p: 'þ', q: 'ǫ', r: 'ŕ', s: 'š', t: 'ţ', u: 'û', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'À', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Î', J: 'Ĵ', K: 'Ķ', L: 'Ļ', M: 'Ṁ', N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Ǫ', R: 'Ŕ', S: 'Š', T: 'Ţ', U: 'Û', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž' };
const FILLER = 'ŀöŕéɱ ïþšûɱ ðöļöŕ šïţ àɱéţ ';

/**
 * Pseudo-localize one ICU message: accent the words (not the {args}, plural keywords or #), grow it by about 30 percent and
 * wrap it in brackets, so a clipped or truncated string is easy to spot (the closing bracket goes missing).
 */
export function pseudoLocalize(msg) {
  let depth = 0;
  let out = '';
  let visible = 0;
  for (const ch of msg) {
    if (ch === '{') {
      depth++;
      out += ch;
      continue;
    }
    if (ch === '}') {
      depth--;
      out += ch;
      continue;
    }
    // depth 0 and depth 2 (a plural/select branch) are text; depth 1 is syntax such as "n, plural, one".
    const isText = depth === 0 || depth === 2;
    if (isText && ch !== '#' && ACCENT[ch]) out += ACCENT[ch];
    else out += ch;
    if (isText) visible++;
  }
  const extra = Math.ceil(visible * 0.3);
  let pad = '';
  while (pad.length < extra) pad += FILLER;
  return `[${out} ${pad.slice(0, Math.max(1, extra)).trimEnd() || 'ŀ'}]`;
}

export { argNames, validateMessage } from '../features/i18n/icu.mjs';
