// End-to-end: /dev/pip renders Pip without console errors and every clip and face can be selected.
// Run after the web export exists (pnpm --filter @stackopolis/app e2e does both).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = path.join(__dirname, '..', 'e2e-screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };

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

async function main() {
  assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'run build:web first');
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 900, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning' && /Pip failed/.test(m.text())) problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `pip-${name}.png`) });
  const step = (msg) => console.log(`  ok  ${msg}`);

  try {
    await page.goto(base + '/dev/pip', { waitUntil: 'load' });
    await tid('pip-state').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="pip-state"]')?.textContent?.startsWith('ready'), null, { timeout: 15000 });
    assert.ok((await page.locator('canvas').count()) > 0, 'a canvas is rendered');
    step('/dev/pip loads pip.glb');

    for (const clip of ['idle', 'fly', 'celebrate']) {
      await tid(`clip-${clip}`).click();
      await page.waitForTimeout(clip === 'celebrate' ? 350 : 700); // celebrate: catch the hop
      assert.match(await tid('pip-state').innerText(), new RegExp(`clip=${clip}`));
      await shot(`clip-${clip}`);
    }
    step('clips idle, fly and celebrate play');

    await tid('clip-idle').click();
    for (const face of ['happy', 'worried', 'focused', 'sleepy']) {
      await tid(`face-${face}`).click();
      await page.waitForTimeout(500);
      assert.match(await tid('pip-state').innerText(), new RegExp(`face=${face}`));
      await shot(`face-${face}`);
    }
    step('faces happy, worried, focused and sleepy switch');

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
