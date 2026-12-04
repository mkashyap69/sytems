// Local demo: the web app plus the mock backend, no cloud account needed. See docs/06-local-demo.md.
//   node mock/demo.cjs                web build in dist-demo, mock backend, static server (default http://localhost:8081)
//   node mock/demo.cjs --mock-only    only the mock backend
//   node mock/demo.cjs --native       the mock on all network interfaces, then `expo start` pointed at it (for a phone)
// Environment: MOCK_PORT (8787), DEMO_WEB_PORT (8081), DEMO_API_URL (what the app calls; default http://localhost:<MOCK_PORT>,
// or http://<this machine's LAN address>:<MOCK_PORT> with --native), DEMO_SKIP_BUILD=1 to reuse dist-demo.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..', '..');
const DIST = path.join(APP, 'dist-demo');
const args = new Set(process.argv.slice(2));
const MOCK_PORT = Number(process.env.MOCK_PORT ?? 8787);
const WEB_PORT = Number(process.env.DEMO_WEB_PORT ?? 8081);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) return i.address;
  return null;
}

const native = args.has('--native');
const lan = lanAddress();
const API_URL = (process.env.DEMO_API_URL ?? process.env.EXPO_PUBLIC_API_URL ?? `http://${native ? (lan ?? 'localhost') : 'localhost'}:${MOCK_PORT}`).replace(/\/+$/, '');
const appEnv = { ...process.env, EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_API_URL: API_URL };

const children = [];
function stopAll() {
  for (const c of children) {
    try {
      process.kill(-c.pid);
    } catch {
      c.kill();
    }
  }
}
process.on('SIGINT', () => {
  stopAll();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stopAll();
  process.exit(0);
});

function startMock() {
  const tsx = require.resolve('tsx/cli', { paths: [path.join(ROOT, 'tools', 'content-cli')] });
  const child = spawn(process.execPath, [tsx, path.join(__dirname, 'server.ts')], {
    cwd: APP,
    env: { ...process.env, MOCK_PORT: String(MOCK_PORT), MOCK_HOST: native ? '0.0.0.0' : (process.env.MOCK_HOST ?? '127.0.0.1') },
    stdio: ['ignore', 'pipe', 'inherit'],
    detached: true,
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      if (/READY \d+/.test(buf)) resolve(child);
    });
    child.on('exit', (code) => reject(new Error(`mock server exited early (${code}); is port ${MOCK_PORT} already in use?`)));
  });
}

function serveStatic() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(DIST, url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(WEB_PORT, process.env.DEMO_HOST ?? '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  if (args.has('--mock-only')) {
    await startMock();
    console.log(`Mock backend: http://localhost:${MOCK_PORT}  (dev routes under /__mock/)`);
    return;
  }
  if (native) {
    await startMock();
    console.log(`Mock backend on all interfaces: http://${lan ?? 'localhost'}:${MOCK_PORT}`);
    if (!lan && !process.env.DEMO_API_URL) console.log('No LAN address found. Set DEMO_API_URL=http://<your-ip>:' + MOCK_PORT + ' so the phone can reach the mock.');
    console.log(`The app will call ${API_URL}. Open Expo Go (or a dev build) on a phone on the same Wi-Fi and scan the QR code.`);
    const expo = spawn('npx', ['expo', 'start'], { cwd: APP, env: appEnv, stdio: 'inherit', detached: true });
    children.push(expo);
    expo.on('exit', (code) => {
      stopAll();
      process.exit(code ?? 0);
    });
    return;
  }
  if (!process.env.DEMO_SKIP_BUILD || !fs.existsSync(path.join(DIST, 'index.html'))) {
    console.log(`Building the web app into dist-demo (fake sign-in, API ${API_URL}) ...`);
    execSync('pnpm content:build', { cwd: APP, stdio: 'inherit' });
    // --clear: Expo inlines EXPO_PUBLIC_* at transform time, so a cache from a build with other values must not be reused.
    execSync('npx expo export --platform web --output-dir dist-demo --clear', { cwd: APP, stdio: 'inherit', env: appEnv });
  }
  await startMock();
  await serveStatic();
  console.log('');
  console.log(`App:           http://localhost:${WEB_PORT}`);
  console.log(`Mock backend:  http://localhost:${MOCK_PORT}   (dev routes under /__mock/, see docs/06-local-demo.md)`);
  console.log('Press Ctrl+C to stop.');
}

main().catch((e) => {
  console.error(e.message ?? e);
  stopAll();
  process.exit(1);
});
