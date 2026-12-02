// Interview Sprint on web in headless Chromium, against the community e2e API (real request handler, in-memory data):
// a guest is asked to sign in, a free player sees the Pro upsell (and Plans), and a player with Pro (a seat on a team that has a
// plan, the same grant the community e2e uses) plans a Sprint, sees the countdown, today's tasks, the readiness trend and
// the whole plan, and keeps it after a reload. Screenshots: e2e-screenshots/sprint-*.png.
// Run with: node e2e/sprint.cjs   (uses dist from build:web, and dist-community from the community e2e or builds it)
const http = require('node:http');
const fs = require('node:fs');
const { spawn, execSync } = require('node:child_process');
const crypto = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..', '..');
const PLAIN = path.join(APP, 'dist');
const SYNC = path.join(APP, 'dist-community');
const SHOTS = path.join(APP, 'e2e-screenshots');
let PORT = Number(process.env.SPRINT_PORT ?? 0);
let API = '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };

function serve(dir) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(dir, url);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}
function killApi(child) {
  try {
    process.kill(-child.pid);
  } catch {
    child.kill();
  }
}
function startApi() {
  const tsx = require.resolve('tsx/cli', { paths: [path.join(ROOT, 'tools', 'content-cli')] });
  const child = spawn(process.execPath, [tsx, path.join(__dirname, 'community-server.ts')], { cwd: APP, env: { ...process.env, COMMUNITY_PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      if (/READY \d+/.test(buf)) resolve(child);
    });
    child.on('exit', (code) => reject(new Error(`api server exited early (${code})`)));
  });
}

/** A free port, found before the web build, which bakes the API address in. */
function freePort() {
  return new Promise((resolve) => {
    const s = require('node:net').createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function main() {
  if (!PORT) PORT = await freePort();
  API = `http://127.0.0.1:${PORT}`;
  assert.ok(fs.existsSync(path.join(PLAIN, 'index.html')), 'run build:web first');
  // The sync build points at this script's API port, so it is built again here (the community e2e's build uses its own port).
  if (!process.env.E2E_SKIP_BUILD) {
    execSync('npx expo export --platform web --output-dir dist-sprint --clear', {
      cwd: APP,
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_SYNC_URL: API, EXPO_PUBLIC_CHECKOUT_URL: 'https://checkout.example/pro' },
    });
  }
  const SPRINT_DIST = path.join(APP, 'dist-sprint');
  assert.ok(fs.existsSync(path.join(SPRINT_DIST, 'index.html')), 'dist-sprint is missing');
  fs.mkdirSync(SHOTS, { recursive: true });

  const api = await startApi();
  const plainServer = await serve(PLAIN);
  const syncServer = await serve(SPRINT_DIST);
  const plainBase = `http://127.0.0.1:${plainServer.address().port}`;
  const base = `http://127.0.0.1:${syncServer.address().port}`;
  const browser = await chromium.launch();
  const problems = [];
  const step = (msg) => console.log(`  ok  ${msg}`);
  let page;
  const newUser = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, timezoneId: 'UTC' });
    await ctx.addInitScript((id) => {
      const key = 'stackopolis.progress.events.v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{ id, at: Date.now() - 86_400_000, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 }]));
    }, crypto.randomUUID());
    const p = await ctx.newPage();
    p.on('console', (m) => {
      // The 402 on the Pro check is the point of the free-player case; the browser logs it.
      if (m.type() === 'error' && !/status of (402|409|422)/.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    return p;
  };
  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const text = async (id) => (await tid(id).innerText()).trim();
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `sprint-${name}.png`), fullPage: true });
  const open = (b, route) => page.goto(b + route, { waitUntil: 'load' });

  try {
    // ---------- 1. A guest with no backend ----------
    page = await newUser();
    await open(plainBase, '/sprint');
    await tid('sprint-sign-in').waitFor({ timeout: 30000 });
    assert.match(await text('sprint-sign-in'), /needs an account/);
    await shot('1-guest');
    step('a guest is asked to sign in');

    // ---------- 2. A free player: the upsell ----------
    page = await newUser();
    await open(base, '/sprint');
    await tid('sprint-upsell').waitFor({ timeout: 30000 });
    const upsell = await text('sprint-upsell');
    assert.match(upsell, /part of Stackopolis Pro/);
    assert.match(upsell, /free forever/);
    assert.equal(await tid('sprint-setup').count(), 0, 'no planner for a free player');
    await shot('2-free-upsell');
    await tid('sprint-see-plans').click();
    await tid('plan-table').waitFor();
    step('a free player sees the Pro upsell and can open Plans; the planner stays hidden');

    // ---------- 3. A player with Pro (a seat on a team that has a plan) ----------
    page = await newUser();
    await open(base, '/teams');
    await tid('team-create-name').fill('Interview Crew');
    await tid('team-create').click();
    await tid('team-title').waitFor();
    await fetch(`${API}/__e2e/grant-team-plan`, { method: 'POST' });
    await open(base, '/sprint');
    await tid('sprint-setup').waitFor({ timeout: 30000 });
    assert.equal(await tid('sprint-upsell').count(), 0);
    await shot('3-setup');
    await tid('sprint-date').fill('not a date');
    assert.equal(await tid('sprint-start').getAttribute('aria-disabled'), 'true', 'a bad date cannot start a sprint');
    await tid('sprint-date-error').waitFor();
    await tid('sprint-length-7').click();
    assert.equal(await tid('sprint-date-error').count(), 0, 'picking a length fills a valid date');
    await tid('sprint-start').click();
    await tid('sprint-countdown').waitFor();
    assert.match(await text('sprint-days-left'), /^6 days to go$/);
    assert.match(await text('sprint-status'), /0 days fully done out of 1 so far/);
    assert.match(await text('sprint-readiness'), /Interview readiness: \d+%/);
    assert.match(await text('sprint-trend-line'), /Come back tomorrow/);
    const today = await text('sprint-today');
    assert.match(today, /TODAY: DAY 1 OF 7/);
    assert.match(today, /To do: Morning Rounds, 8 cards/);
    assert.match(today, /Study: /);
    assert.match(today, /Seven Doors drill: /);
    for (let n = 1; n <= 7; n++) assert.equal(await tid(`sprint-day-${n}`).count(), 1, `plan lists day ${n}`);
    assert.match(await text('sprint-day-7'), /Rest\. You have prepared well/);
    await shot('4-plan');
    step('a Pro player plans a 7-day Sprint: countdown, readiness, today and the whole plan');

    await page.reload({ waitUntil: 'load' });
    await tid('sprint-countdown').waitFor({ timeout: 30000 });
    assert.match(await text('sprint-days-left'), /6 days to go/);
    step('the plan is kept after a reload');

    await tid('sprint-go-0').click();
    await page.waitForURL(/\/review$/);
    await open(base, '/sprint');
    await tid('sprint-countdown').waitFor({ timeout: 30000 });
    step('a task opens its screen (Morning Rounds)');

    await tid('sprint-change').click();
    await tid('sprint-setup').waitFor();
    step('Change or end this Sprint returns to the planner');

    assert.deepEqual(problems, [], 'console errors:\n' + problems.join('\n'));
    step('no console errors');
    console.log('SPRINT E2E PASSED');
  } catch (e) {
    await page?.screenshot({ path: path.join(SHOTS, 'sprint-failure.png'), fullPage: true }).catch(() => {});
    console.error(e);
    if (problems.length) console.error('Problems seen:\n' + problems.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
    plainServer.close();
    syncServer.close();
    killApi(api);
  }
}

main();
