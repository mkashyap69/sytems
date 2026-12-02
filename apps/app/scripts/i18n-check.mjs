// pnpm --filter @stackopolis/app i18n:check
// Fails on: keys used in code but missing from locales/en.json; keys in en.json that no code uses; raw text in JSX (outside the
// allowlist); malformed messages; and, in other locales, keys that do not exist in English or whose {arguments} differ.
// A key missing from another locale only warns (the app falls back to English); pass --strict to fail on it too.
// Keys are found as t('literal') and k('literal'); k() marks a key chosen at run time (a table of labels).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { argNames, isMeta, readLocale, validateMessage, localesDir } from './i18n-lib.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const appDir = new URL('..', import.meta.url).pathname;
const strict = process.argv.includes('--strict');
const allow = JSON.parse(readFileSync(join(appDir, 'scripts/i18n-allowlist.json'), 'utf8'));
const LABEL_ATTRS = new Set(['label', 'title', 'accessibilityLabel', 'accessibilityHint', 'placeholder', 'openLabel', 'text', 'defaultTitle']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'generated' || name.startsWith('dist')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|d)\.(ts|tsx)$/.test(name) && !name.endsWith('.d.mts')) out.push(p);
  }
  return out;
}

const errors = [];
const warnings = [];
const used = new Map(); // key -> first location
const en = readLocale('en');
const enKeys = Object.keys(en).filter((k) => !isMeta(k));

const sources = [...walk(join(appDir, 'app')), ...walk(join(appDir, 'features'))].filter((f) => !f.endsWith('test-setup.ts'));
for (const file of sources) {
  const rel = relative(appDir, file);
  const code = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(rel, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const skipRaw = allow.files.some((p) => rel.startsWith(p));
  const where = (n) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  let usesK = false;
  const dynamic = [];
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === 't' || n.expression.text === 'k')) {
      const arg = n.arguments[0];
      if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
        if (!used.has(arg.text)) used.set(arg.text, where(n));
        if (n.expression.text === 'k') usesK = true;
      } else if (n.expression.text === 't' && arg) dynamic.push(where(n));
    }
    if (!skipRaw && ts.isJsxText(n)) {
      const text = n.text.replace(/\s+/g, ' ').trim();
      if (/[A-Za-z]/.test(text) && !allow.text.includes(text)) errors.push(`raw text in JSX: ${JSON.stringify(text.slice(0, 60))} at ${where(n)}`);
    }
    if (!skipRaw && ts.isJsxAttribute(n) && LABEL_ATTRS.has(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer)) {
      const text = n.initializer.text;
      if (/[A-Za-z]{2}/.test(text) && !allow.text.includes(text)) errors.push(`raw ${n.name.getText()}="${text.slice(0, 50)}" at ${where(n)}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!usesK) for (const w of dynamic) errors.push(`t() with a key that is not a string literal at ${w} (mark the keys with k('...') or use a literal)`);
}

for (const [key, loc] of used) if (!(key in en)) errors.push(`missing key ${key} (used at ${loc})`);
for (const key of enKeys) if (!used.has(key)) errors.push(`unused key ${key}`);

const check = (code, cat, base) => {
  for (const [key, msg] of Object.entries(cat)) {
    if (isMeta(key)) continue;
    if (typeof msg !== 'string') {
      errors.push(`${code}: ${key} is not a string`);
      continue;
    }
    const bad = validateMessage(msg);
    if (bad) errors.push(`${code}: ${key}: ${bad}`);
    if (base) {
      if (!(key in base)) errors.push(`${code}: ${key} does not exist in en.json`);
      else {
        const a = [...argNames(base[key])].sort().join(',');
        const b = [...argNames(msg)].sort().join(',');
        if (a !== b) errors.push(`${code}: ${key} uses {${b}} but English uses {${a}}`);
      }
    }
  }
};
check('en', en, null);
for (const f of readdirSync(localesDir).filter((n) => n.endsWith('.json') && n !== 'en.json')) {
  const code = f.replace('.json', '');
  const cat = readLocale(code);
  check(code, cat, en);
  const missing = enKeys.filter((k) => !(k in cat));
  const msg = `${code}: ${missing.length} of ${enKeys.length} keys not translated (falls back to English)`;
  if (missing.length) (strict ? errors : warnings).push(msg);
  if (cat._needsReview !== true && cat._needsReview !== 'true') warnings.push(`${code}: _needsReview is not set; machine translations must be marked`);
}

for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`\ni18n:check failed with ${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`i18n:check ok (${enKeys.length} keys, ${used.size} used)`);
