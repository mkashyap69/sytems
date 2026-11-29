// Shared by bundle-report.mjs and bundle-check.mjs: exports the web build with source maps and measures it.
// Metro emits one module per line and an indexed source map with one section per module, so a module's
// size is the bytes of the lines from its section offset to the next one. No dependencies.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const reportDir = join(appDir, 'dist-report');
const jsDir = join(reportDir, '_expo', 'static', 'js', 'web');

export function exportWeb() {
  const r = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--source-maps', '--output-dir', reportDir], { cwd: appDir, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

/** "/x/node_modules/.pnpm/a@1/node_modules/@s/pkg/lib/f.js" -> "@s/pkg"; workspace files -> "app" or the package dir. */
export function groupOf(source) {
  const i = source.lastIndexOf('node_modules/');
  if (i >= 0) {
    const parts = source.slice(i + 'node_modules/'.length).split('/');
    return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
  }
  const m = /^\/(apps|packages)\/([^/]+)/.exec(source);
  return m ? `${m[1]}/${m[2]}` : source;
}

export function analyze() {
  if (!existsSync(jsDir)) throw new Error(`no export at ${jsDir}; run the report first`);
  const files = readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  const chunks = files.map((file) => {
    const code = readFileSync(join(jsDir, file));
    const text = code.toString('utf8');
    const lines = text.split('\n');
    const mapPath = join(jsDir, `${file}.map`);
    const modules = [];
    if (existsSync(mapPath)) {
      const map = JSON.parse(readFileSync(mapPath, 'utf8'));
      const sections = map.sections ?? [];
      sections.forEach((s, k) => {
        const from = s.offset.line;
        const to = k + 1 < sections.length ? sections[k + 1].offset.line : lines.length;
        const body = lines.slice(from, to).join('\n');
        const bytes = Buffer.byteLength(body) + 1;
        const source = s.map.sources?.[0] ?? '(unknown)';
        modules.push({ source, group: groupOf(source), bytes, body });
      });
    }
    return { file, raw: code.length, gzip: gzipSync(code, { level: 9 }).length, modules };
  });
  return chunks;
}

/** The scripts index.html loads up front. */
export function htmlScripts() {
  const html = readFileSync(join(reportDir, 'index.html'), 'utf8');
  return [...html.matchAll(/<script src="\/_expo\/static\/js\/web\/([^"]+)"/g)].map((m) => m[1]);
}

/** Initial JS for a route: the scripts in index.html plus the async chunk(s) holding the route file (and the root layout). */
export function routeChunks(chunks, routeFile) {
  const names = new Set(htmlScripts());
  for (const c of chunks) {
    if (c.modules.some((m) => m.source.endsWith(`/apps/app/app/${routeFile}`) || m.source.endsWith('/apps/app/app/_layout.tsx'))) names.add(c.file);
  }
  return chunks.filter((c) => names.has(c.file));
}

/** Gzipped size of one package's modules in a chunk, compressed together (an estimate of its share). */
export const gzipOf = (mods) => gzipSync(Buffer.from(mods.map((m) => m.body).join('\n')), { level: 9 }).length;

export const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
