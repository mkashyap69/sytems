// Fails if the JS Home needs on web is over budget, or pulls in a package that must stay lazy.
// Usage: pnpm bundle:check [--skip-export]. The limit is 300 KB gzipped (routes sit near 290, leaving room for new features; the i18n and sprint work keeps them at about 287-289).
import { analyze, exportWeb, kb, routeChunks } from './bundle-lib.mjs';

const LIMIT = 300 * 1024;
const LAZY = ['three', '@react-three/fiber', 'posthog-react-native', '@sentry/react-native', 'firebase', '@firebase/auth', '@firebase/app'];
if (!process.argv.includes('--skip-export')) exportWeb();

const chunks = analyze();
let failed = false;
for (const route of ['index.tsx', 'town.tsx', 'onboarding.tsx', 'path.tsx', 'review.tsx', 'profile.tsx']) {
  const set = routeChunks(chunks, route);
  const gzip = set.reduce((s, c) => s + c.gzip, 0);
  const bad = LAZY.filter((h) => set.some((c) => c.modules.some((m) => m.group === h)));
  const over = gzip > LIMIT;
  console.log(`${route.padEnd(16)} ${kb(gzip).padStart(10)} gzip in ${set.length} files${bad.length ? `; eager: ${bad.join(', ')}` : ''}${over ? '  OVER LIMIT' : ''}`);
  if (over || bad.length) failed = true;
}
if (failed) {
  console.error(`\nbundle:check failed: limit is ${kb(LIMIT)} gzipped and ${LAZY.join(', ')} must load lazily.`);
  process.exit(1);
}
console.log('\nbundle:check ok');
