// Localization on web in headless Chromium: switch to Spanish on Profile (translated Home, saved across a reload) and to the
// pseudo-locale en-XA (accented, 30 percent longer) and check the layout holds: no clipped buttons, no sideways scrolling, no
// raw message keys on screen. Screenshots go to e2e-screenshots/i18n-*.png.
// Run with: node e2e/i18n.cjs   (needs `pnpm build:web` first; `pnpm e2e` does that)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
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

const KEY_PATTERN = /\b(?:home|common|level|path|town|review|profile|practice|community|services|sprint|canvas|map|onboarding)\.[a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*\b/;

async function main() {
  assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'run build:web first');
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const problems = [];
  const step = (msg) => console.log(`  ok  ${msg}`);

  const newPage = async (viewport, locale) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, timezoneId: 'UTC', locale: 'en-US' });
    await ctx.addInitScript(
      ([id, loc]) => {
        const key = 'stackopolis.progress.events.v1';
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{ id, at: Date.now() - 86_400_000, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 }]));
        if (loc && !localStorage.getItem('stackopolis.locale.v1')) localStorage.setItem('stackopolis.locale.v1', loc);
      },
      [crypto.randomUUID(), locale],
    );
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`console: ${m.text()}`);
      if (/i18n: missing key/.test(m.text())) problems.push(m.text());
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    return page;
  };
  const tid = (page, id) => page.locator(`[data-testid="${id}"]`);
  const bodyText = (page) => page.evaluate(() => document.body.innerText);
  // Buttons whose label spills out of the button, and pages that scroll sideways.
  const layoutProblems = (page) =>
    page.evaluate(() => {
      const out = [];
      for (const b of document.querySelectorAll('[role="button"], [role="tab"]')) {
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const tr = range.getBoundingClientRect();
          if (tr.left < r.left - 1 || tr.right > r.right + 1 || tr.top < r.top - 1 || tr.bottom > r.bottom + 1) out.push(`${b.getAttribute('data-testid') ?? '?'}: "${n.textContent.trim().slice(0, 40)}" is outside its button`);
        }
      }
      if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${window.innerWidth})`);
      return out;
    });

  try {
    const phone = { width: 390, height: 800 };

    // ---------- 1. Spanish, chosen on Profile ----------
    {
      const page = await newPage(phone, null);
      await page.goto(`${base}/profile`, { waitUntil: 'load' });
      await tid(page, 'language-card').waitFor();
      assert.match(await bodyText(page), /Interview readiness/, 'English by default');
      assert.equal(await tid(page, 'language-en-XA').count(), 0, 'the pseudo-locale is hidden in release builds');
      assert.equal(await tid(page, 'language-needs-review').count(), 0);
      await tid(page, 'language-es').click();
      await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('idioma'));
      const profile = await bodyText(page);
      assert.match(profile, /metas? diaria/i);
      assert.match(await tid(page, 'language-needs-review').innerText(), /Traducción automática/);
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'es');
      assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr');
      assert.match(await tid(page, 'tab-home').getAttribute('aria-label'), /Inicio/);
      await page.screenshot({ path: path.join(SHOTS, 'i18n-es-profile.png'), fullPage: true });
      step('Profile: choosing Español translates the screen, marks the language as machine translated and sets lang');

      await tid(page, 'tab-home').click();
      await tid(page, 'start-session').waitFor();
      const home = await bodyText(page);
      assert.match(home, /Empezar sesión/);
      assert.match(home, /Esta noche en el pueblo|Meta de hoy/);
      assert.equal(KEY_PATTERN.exec(home), null, `raw key on Home: ${KEY_PATTERN.exec(home)?.[0]}`);
      assert.deepEqual(await layoutProblems(page), []);
      await page.screenshot({ path: path.join(SHOTS, 'i18n-es-home.png'), fullPage: true });
      step('Home in Spanish: translated, no raw keys, nothing clipped');

      await page.goto(`${base}/level/w1.ready-shelf?dev=1`, { waitUntil: 'load' });
      await tid(page, 'beat-label').waitFor();
      await page.waitForFunction(() => /Continuar|Toca para continuar|Volver al pueblo|Salir del nivel/.test(document.body.innerText));
      const level = await bodyText(page);
      assert.equal(KEY_PATTERN.exec(level), null, `raw key on a level: ${KEY_PATTERN.exec(level)?.[0]}`);
      assert.deepEqual(await layoutProblems(page), []);
      await page.screenshot({ path: path.join(SHOTS, 'i18n-es-level.png'), fullPage: true });
      step('A level in Spanish: translated buttons, no raw keys, nothing clipped');

      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => /Continuar|Toca para continuar|Volver al pueblo|Salir del nivel/.test(document.body.innerText));
      await page.goto(`${base}/`, { waitUntil: 'load' });
      await tid(page, 'start-session').waitFor();
      assert.match(await bodyText(page), /Empezar sesión/, 'the choice is saved');
      step('the language is saved across a reload');

      // Back to English with the device language option.
      await page.goto(`${base}/profile`, { waitUntil: 'load' });
      await tid(page, 'language-system').click();
      await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('language'));
      step('"Same as this device" returns to English');
      await page.context().close();
    }

    // ---------- 2. The pseudo-locale: accented and 30 percent longer ----------
    for (const [name, viewport] of [['phone', phone], ['desktop', { width: 1100, height: 800 }]]) {
      const page = await newPage(viewport, 'en-XA');
      await page.goto(`${base}/`, { waitUntil: 'load' });
      await tid(page, 'start-session').waitFor();
      await page.waitForFunction(() => /Šţàŕţ/.test(document.body.innerText));
      const home = await bodyText(page);
      assert.match(home, /\[Šţàŕţ šéššîöñ/, 'Start session is accented and bracketed');
      assert.match(home, /ŀöŕéɱ/, 'and grown with filler');
      assert.equal(KEY_PATTERN.exec(home), null, `raw key on Home: ${KEY_PATTERN.exec(home)?.[0]}`);
      const clipped = await layoutProblems(page);
      assert.deepEqual(clipped, [], `Home (${name}) has clipped text`);
      await page.screenshot({ path: path.join(SHOTS, `i18n-xa-home-${name}.png`), fullPage: true });

      await page.goto(`${base}/level/w1.ready-shelf?dev=1`, { waitUntil: 'load' });
      await tid(page, 'beat-label').waitFor();
      await page.waitForFunction(() => /\[/.test(document.body.innerText));
      const level = await bodyText(page);
      assert.equal(KEY_PATTERN.exec(level), null, `raw key on a level: ${KEY_PATTERN.exec(level)?.[0]}`);
      assert.deepEqual(await layoutProblems(page), [], `a level (${name}) has clipped text`);
      await page.screenshot({ path: path.join(SHOTS, `i18n-xa-level-${name}.png`), fullPage: true });

      await page.goto(`${base}/profile`, { waitUntil: 'load' });
      await tid(page, 'language-card').waitFor();
      assert.equal(await tid(page, 'language-en-XA').count(), 0);
      assert.deepEqual(await layoutProblems(page), [], `Profile (${name}) has clipped text`);
      await page.screenshot({ path: path.join(SHOTS, `i18n-xa-profile-${name}.png`), fullPage: true });
      step(`en-XA on ${name}: Home, a level and Profile are accented and expanded with nothing clipped`);
      await page.context().close();
    }

    assert.deepEqual(problems, [], 'console problems:\n' + problems.join('\n'));
    step('no console errors and no missing keys');
    console.log('I18N E2E PASSED');
  } catch (e) {
    console.error(e);
    if (problems.length) console.error('Problems seen:\n' + problems.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

main();
