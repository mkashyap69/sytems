// Exports the web build with source maps and prints every JS file's raw and gzipped size, the biggest
// packages per chunk, and the JS that loading Home needs. Usage: pnpm bundle:report [--skip-export] [--top=8]
import { analyze, exportWeb, gzipOf, kb, routeChunks } from './bundle-lib.mjs';

const args = process.argv.slice(2);
const top = Number(args.find((a) => a.startsWith('--top='))?.slice(6) ?? 8);
if (!args.includes('--skip-export')) exportWeb();

const chunks = analyze().sort((a, b) => b.gzip - a.gzip);
console.log('\nJS files (raw / gzip):');
for (const c of chunks) console.log(`  ${kb(c.raw).padStart(10)} / ${kb(c.gzip).padStart(9)}  ${c.file}`);

for (const c of chunks.filter((c) => c.raw > 20_000)) {
  const byGroup = new Map();
  for (const m of c.modules) byGroup.set(m.group, [...(byGroup.get(m.group) ?? []), m]);
  console.log(`\n${c.file}: top packages (raw / gzip)`);
  for (const [g, mods] of [...byGroup].sort((a, b) => b[1].reduce((s, m) => s + m.bytes, 0) - a[1].reduce((s, m) => s + m.bytes, 0)).slice(0, top))
    console.log(`  ${kb(mods.reduce((s, m) => s + m.bytes, 0)).padStart(10)} / ${kb(gzipOf(mods)).padStart(9)}  ${g}`);
  console.log('  top modules:');
  for (const m of [...c.modules].sort((a, b) => b.bytes - a.bytes).slice(0, top)) console.log(`  ${kb(m.bytes).padStart(10)}  ${m.source.replace(/^.*node_modules\//, '')}`);
}

const home = routeChunks(chunks, 'index.tsx');
console.log('\nHome initial JS:');
for (const c of home) console.log(`  ${kb(c.gzip).padStart(9)} gzip  ${c.file}`);
console.log(`  total ${kb(home.reduce((s, c) => s + c.gzip, 0))} gzip (budget 300 KB, check fails above 300 KB)`);
const heavy = ['three', '@react-three/fiber', 'posthog-react-native', '@sentry/react-native', 'firebase', '@firebase/auth', '@firebase/app'];
const present = heavy.filter((h) => home.some((c) => c.modules.some((m) => m.group === h)));
console.log(present.length ? `  heavy packages on the Home path: ${present.join(', ')}` : '  no three, r3f, PostHog, Sentry or Firebase on the Home path');
