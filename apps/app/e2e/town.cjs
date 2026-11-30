// End-to-end: the Town screen. Seeds a player who finished the first level, then checks the 3D town loads (lazily,
// no console errors), the Map-style view shows lit / next / locked buildings, a locked one will not open and a
// completed one opens its level. Run after the web export exists (pnpm --filter @stackopolis/app e2e does both).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = path.join(__dirname, '..', 'e2e-screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };
const FIRST = 'w0.order-slip';
const SECOND = 'w0.three-rooms';
const LOCKED = 'w0.chef-and-roads';

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(DIST, url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const seed = () => {
  const at = Date.now() - 3600_000;
  return JSON.stringify([
    { id: U(1), at, type: 'TimezoneChanged', tz: 0 },
    { id: U(2), at: at + 1, type: 'OnboardingCompleted', dailyGoalMinutes: 10 },
    { id: U(3), at: at + 2, type: 'LevelCompleted', levelId: FIRST, stars: 3, xp: 50, conceptIds: [] },
  ]);
};

async function main() {
  assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'run build:web first');
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const problems = [];
  const step = (msg) => console.log(`  ok  ${msg}`);

  async function open(contextOptions) {
    const context = await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1, ...contextOptions });
    const events = seed();
    await context.addInitScript((json) => {
      if (!localStorage.getItem('stackopolis.progress.events.v1')) localStorage.setItem('stackopolis.progress.events.v1', json);
    }, events);
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`console: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    return { context, page };
  }

  let page;
  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `town-${name}.png`) });

  try {
    ({ page } = await open({}));
    await page.goto(base + '/', { waitUntil: 'load' });
    await tid('home').waitFor();
    await tid('open-town').click(); // reachable from Home
    await tid('town').waitFor();
    step('Home opens the Town');

    // 3D: the lazy chunk loads and draws a canvas without errors.
    await tid('town-3d').waitFor();
    await page.locator('[data-testid="town-3d"] canvas').waitFor({ timeout: 20000 });
    await page.waitForTimeout(3500); // Pip finishes her flight
    await shot('3d');
    assert.equal(await tid('town-loading').count(), 0, 'loading placeholder is gone');
    assert.match(await tid('town-summary').innerText(), /^1 of \d+ buildings lit/);
    assert.match(await tid('town-next').innerText(), /Pip is heading to/);
    step('3D town renders with a canvas');

    // Flat Map-style view: same data, tappable.
    await tid('town-view-toggle').click();
    await tid('town-map').waitFor();
    await shot('map');
    assert.equal(await tid(`town-status-${FIRST}`).innerText(), 'Lit');
    assert.equal(await tid(`town-status-${SECOND}`).innerText(), 'Next');
    assert.equal(await tid(`town-status-${LOCKED}`).innerText(), 'Locked');
    assert.equal(await tid('district-progress-w0').innerText(), '1 of 9 lit');
    step('completed level is lit, the next one is marked, later ones are locked');

    await tid(`town-level-${LOCKED}`).click();
    await tid('town-note').waitFor();
    assert.match(await tid('town-note').innerText(), /locked/i);
    assert.match(new URL(page.url()).pathname, /^\/town$/);
    step('a locked building does not open');

    await tid(`town-level-${FIRST}`).click();
    await tid('beat-label').waitFor({ timeout: 15000 });
    assert.match(new URL(page.url()).pathname, new RegExp(`^/level/${FIRST}$`));
    await shot('opened-level');
    step('tapping a completed building opens its level');

    // Tab bar entry.
    await page.goBack();
    await tid('town').waitFor();
    await page.locator('[data-testid="town"] [data-testid="tab-path"]').click();
    await tid('path').waitFor();
    await page.locator('[data-testid="path"] [data-testid="tab-town"]').click();
    await page.waitForFunction(() => new URL(location.href).pathname === '/town');
    step('the tab bar reaches the Town');
    await page.context().close();

    // Reduced motion starts on the flat map (no 3D).
    ({ page } = await open({ reducedMotion: 'reduce' }));
    await page.goto(base + '/town', { waitUntil: 'load' });
    await tid('town-map').waitFor();
    assert.equal(await tid('town-3d').count(), 0);
    await shot('reduced-motion');
    step('reduced motion shows the flat map');
    await page.context().close();

    assert.deepEqual(problems, [], `console problems:\n${problems.join('\n')}`);
    step('no console errors');
  } catch (e) {
    await shot('failure').catch(() => {});
    console.error(e);
    if (problems.length) console.error(problems.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

main();
