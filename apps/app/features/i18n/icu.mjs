// A tiny ICU-style message formatter. Supported: {name}, {n, number}, {n, plural, =0 {..} one {..} other {..}} with # for the
// number, and {x, select, a {..} other {..}}. No escaping: messages never contain literal braces (i18n:check enforces it).
// Plain JS so the i18n scripts can import it too; icu.d.mts has the types.

const cache = new Map();

export function parse(src) {
  let i = 0;
  const seq = (stop) => {
    const out = [];
    let text = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '}' && stop) break;
      if (c !== '{') {
        text += c;
        i++;
        continue;
      }
      if (text) out.push(text);
      text = '';
      i++;
      const end = () => {
        let n = i;
        while (n < src.length && src[n] !== ',' && src[n] !== '}') n++;
        return n;
      };
      let e = end();
      const arg = src.slice(i, e).trim();
      i = e;
      if (src[i] === '}') {
        i++;
        out.push({ arg, kind: 'plain' });
        continue;
      }
      i++; // comma
      e = end();
      const kind = src.slice(i, e).trim();
      i = e;
      if (kind === 'number') {
        i++; // closing brace
        out.push({ arg, kind: 'number' });
        continue;
      }
      i++; // comma
      const cases = {};
      while (i < src.length && src[i] !== '}') {
        while (src[i] === ' ') i++;
        let s = i;
        while (i < src.length && src[i] !== '{' && src[i] !== ' ') i++;
        const key = src.slice(s, i);
        while (src[i] === ' ') i++;
        i++; // opening brace
        cases[key] = seq(true);
        i++; // closing brace
        while (src[i] === ' ') i++;
        s = i;
      }
      i++; // closing brace of the argument
      out.push({ arg, kind: kind === 'select' ? 'select' : 'plural', cases });
    }
    if (text) out.push(text);
    return out;
  };
  return seq(false);
}

const rules = new Map();
export function pluralCategory(locale, n) {
  let r = rules.get(locale);
  if (!r) {
    try {
      r = new Intl.PluralRules(locale);
    } catch {
      r = new Intl.PluralRules('en');
    }
    rules.set(locale, r);
  }
  return r.select(n);
}

function render(nodes, params, locale, hash) {
  let out = '';
  for (const n of nodes) {
    if (typeof n === 'string') {
      out += hash === null ? n : n.replace(/#/g, formatNumber(hash, locale));
      continue;
    }
    const v = params[n.arg];
    if (n.kind === 'plain') out += v === undefined && !(n.arg in params) ? `{${n.arg}}` : String(v ?? '');
    else if (n.kind === 'number') out += typeof v === 'number' ? formatNumber(v, locale) : String(v ?? '');
    else if (n.kind === 'select') out += render(n.cases[String(v)] ?? n.cases.other ?? [], params, locale, hash);
    else {
      const num = Number(v);
      const body = n.cases[`=${num}`] ?? n.cases[pluralCategory(locale, num)] ?? n.cases.other ?? [];
      out += render(body, params, locale, num);
    }
  }
  return out;
}

export function formatNumber(n, locale, opts) {
  try {
    return new Intl.NumberFormat(locale, opts).format(n);
  } catch {
    return String(n);
  }
}

/** Formats one message. A message without braces is returned as is. */
export function formatMessage(message, params, locale) {
  if (!message.includes('{')) return message;
  let ast = cache.get(message);
  if (!ast) {
    ast = parse(message);
    cache.set(message, ast);
  }
  return render(ast, params ?? {}, locale, null);
}

/** Every argument name a message uses, at any depth. */
export function argNames(message) {
  const names = new Set();
  const walk = (nodes) => {
    for (const n of nodes) {
      if (typeof n === 'string') continue;
      names.add(n.arg);
      if (n.cases) for (const body of Object.values(n.cases)) walk(body);
    }
  };
  walk(parse(message));
  return names;
}

/** Null when the message is well formed, otherwise a short reason. */
export function validateMessage(message) {
  let depth = 0;
  for (const ch of message) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (depth < 0) return 'unbalanced braces';
  }
  if (depth !== 0) return 'unbalanced braces';
  const bad = (nodes) => nodes.some((n) => typeof n !== 'string' && ((n.kind === 'plural' && !n.cases.other) || (n.cases && Object.values(n.cases).some(bad))));
  return bad(parse(message)) ? 'plural without an "other" branch' : null;
}
