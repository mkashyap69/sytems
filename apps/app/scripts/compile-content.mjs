// Compiles the YAML content to generated/content.json (git-ignored) for the app bundle.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeContentIndex } from './content-index.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(appDir, 'generated', 'content.json');
const r = spawnSync('pnpm', ['--silent', '--filter', '@stackopolis/content-cli', 'run', 'cli', 'compile', '--out', out], {
  cwd: appDir,
  stdio: 'inherit',
});
if (r.status === 0) writeContentIndex(out, join(appDir, 'generated', 'content.index.json'));
process.exit(r.status ?? 1);
