// One new-player journey through the whole product on web in headless Chromium, against the single mock backend
// (apps/app/mock/server.ts: sync, leagues, Daily Incident, community, events, teams, entitlements and an automatic canned AI).
// It takes a numbered screenshot per step into e2e-screenshots/journey/NN-name.png and writes e2e-screenshots/journey/report.json:
//   [{ step, title, route, status: "pass" | "fail", note }]
// A failing step is recorded and the journey carries on with the next one; the exit code is non-zero if any step failed.
// Phone viewport for the journey, then a short desktop pass.
// Run with: pnpm --filter @stackopolis/app e2e:journey   (builds its own export, dist-journey, with fake auth and the mock's URL,
// unless E2E_SKIP_BUILD is set). Set JOURNEY_PORT to pin the mock's port, JOURNEY_HEADED=1 to watch.
const { execSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..', '..');
const DIST = path.join(APP, 'dist-journey');
const OUT = path.join(APP, 'e2e-screenshots', 'journey');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };
const CONTENT = JSON.parse(fs.readFileSync(path.join(APP, 'generated', 'content.json'), 'utf8'));
// The Dojo opens after World 3 (see features/dojo/unlock.ts): a player who reaches it has finished every W3 level, when the content has that world.
const W3_LEVELS = Object.keys(CONTENT.level ?? {}).filter((id) => CONTENT.level[id].world === 'w3');
const DAY = 86_400_000;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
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
const killTree = (child) => {
  try {
    process.kill(-child.pid);
  } catch {
    child.kill();
  }
};
function startMock(port) {
  const tsx = require.resolve('tsx/cli', { paths: [path.join(ROOT, 'tools', 'content-cli')] });
  const child = spawn(process.execPath, [tsx, path.join(APP, 'mock', 'server.ts')], { cwd: APP, env: { ...process.env, MOCK_PORT: String(port), MOCK_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      if (/READY \d+/.test(buf)) resolve(child);
    });
    child.on('exit', (code) => reject(new Error(`mock server exited early (${code})`)));
  });
}

async function main() {
  // The export bakes the mock's address in, so a reused export (E2E_SKIP_BUILD) must reuse the port it was built for.
  const portFile = path.join(DIST, 'mock-port.txt');
  const reused = process.env.E2E_SKIP_BUILD && !process.env.JOURNEY_PORT && fs.existsSync(portFile) ? Number(fs.readFileSync(portFile, 'utf8')) : 0;
  const port = Number(process.env.JOURNEY_PORT) || reused || (await freePort());
  const API = `http://127.0.0.1:${port}`;
  if (!process.env.E2E_SKIP_BUILD) {
    // --clear: Expo inlines EXPO_PUBLIC_* at transform time, so a cache from a build without them must not be reused.
    execSync('npx expo export --platform web --output-dir dist-journey --clear', { cwd: APP, stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_SYNC_URL: API } });
  }
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('dist-journey is missing');
  if (!process.env.E2E_SKIP_BUILD) fs.writeFileSync(portFile, String(port));
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const mock = await startMock(port);
  const web = await serve(DIST);
  const base = `http://127.0.0.1:${web.address().port}`;
  const browser = await chromium.launch({ headless: !process.env.JOURNEY_HEADED });

  const report = [];
  const problems = [];
  let n = 0;
  let page;
  let ctx;
  let stepProblems = [];

  const watch = (p) => {
    p.setDefaultTimeout(25_000);
    p.on('console', (m) => {
      // Refusals answered on purpose (Pro gate, no team plan yet, daily allowance, bad input) are logged by the browser as errors.
      if (m.type() === 'error' && !/status of (400|401|402|409|422|429)|Failed to load resource|net::ERR/.test(m.text())) problems.push(`step ${n}: console: ${m.text()}`);
    });
    p.on('pageerror', (e) => problems.push(`step ${n}: pageerror: ${e.message}`));
  };
  const newContext = async (opts = {}) => {
    const c = await browser.newContext({ viewport: opts.viewport ?? PHONE, timezoneId: 'UTC', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, deviceScaleFactor: 1 });
    if (opts.seedOnboarded)
      await c.addInitScript(({ id, w3 }) => {
        const key = 'stackopolis.progress.events.v1';
        if (!localStorage.getItem(key))
          localStorage.setItem(
            key,
            JSON.stringify([
              { id, at: Date.now() - 86_400_000, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 },
              ...w3.map((levelId) => ({ id: `${id}:${levelId}`, at: Date.now() - 86_000_000, type: 'LevelCompleted', levelId, stars: 2, xp: 40 })),
            ]),
          );
      }, { id: crypto.randomUUID(), w3: W3_LEVELS });
    if (opts.accounts) await c.addInitScript((dir) => localStorage.setItem('stackopolis.fakeauth.accounts.v1', dir), opts.accounts);
    return c;
  };

  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const starts = (prefix) => page.locator(`[data-testid^="${prefix}"]`);
  const text = async (id) => (await tid(id).innerText()).trim();
  const go = (route, b = base) => page.goto(b + route, { waitUntil: 'load' });
  const check = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };
  const matches = (value, re, what) => check(re.test(value), `${what}: expected ${re}, got "${String(value).slice(0, 160)}"`);
  const until = async (what, fn, ms = 25_000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn().catch(() => false);
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 150));
    }
  };
  const untilText = (id, re, ms) => until(`${id} to match ${re}`, async () => re.test((await tid(id).innerText()).trim()), ms);
  const userId = () => page.evaluate(() => JSON.parse(localStorage.getItem('stackopolis.fakeauth.v1')).userId);
  const mockPost = (route, body = {}) => fetch(`${API}/__mock/${route}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
  const apiAs = async (uid, method, route, body) => {
    const r = await fetch(API + route, { method, headers: { authorization: `Bearer fake.${uid}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  const eventsOf = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('stackopolis.progress.events') && !k.endsWith('.salt'))
        .flatMap((k) => {
          try {
            const v = JSON.parse(localStorage.getItem(k));
            return Array.isArray(v) ? v : [];
          } catch {
            return [];
          }
        }),
    );

  /** Runs one step. A failure is recorded with its message; the screenshot is taken either way; the journey goes on. */
  const stopAfter = Number(process.env.JOURNEY_STOP_AFTER) || Infinity;
  const step = async (name, title, route, fn) => {
    if (n >= stopAfter) return;
    n++;
    stepProblems = problems.length;
    const entry = { step: n, title, route, status: 'pass', note: '' };
    try {
      entry.note = (await fn()) ?? '';
    } catch (e) {
      entry.status = 'fail';
      entry.note = String(e?.message ?? e).split('\n').slice(0, 3).join(' ').slice(0, 400);
    }
    try {
      await page.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-${name}.png`) });
    } catch {
      // The page may be gone; the report still records the step.
    }
    report.push(entry);
    console.log(`  ${entry.status === 'pass' ? 'ok  ' : 'FAIL'} ${String(n).padStart(2, '0')} ${title}${entry.note ? ` (${entry.note})` : ''}`);
  };

  // ---- Shared play helpers ----
  /** Plays the open level generically: tap through, answer whatever is asked, stop on the finish screen. */
  const playToFinish = async () => {
    await tid('beat-label').waitFor();
    for (let guard = 0; guard < 400 && (await tid('finish').count()) === 0; guard++) {
      if ((await tid('advance').count()) > 0) await tid('advance').first().click();
      else if ((await tid('retry').count()) > 0) await tid('retry').click();
      else if ((await tid('check').count()) > 0 && (await tid('check').getAttribute('aria-disabled')) !== 'true') await tid('check').click();
      else if ((await starts('step-').count()) > 0) {
        const ids = await starts('step-').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid').slice(5))));
        await tid(`step-${Math.min(...ids)}`).click();
      } else if ((await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').count()) > 0) await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').first().click();
      else if ((await tid('option-0').count()) > 0) await tid('option-0').click();
      else if ((await tid('duel-0').count()) > 0) await tid('duel-0').click();
      await page.waitForTimeout(60);
    }
    await tid('finish').waitFor();
  };
  const prepareCanvas = async () => {
    await tid('run').waitFor({ timeout: 40_000 });
    await page.waitForTimeout(1200);
    if ((await tid('map-banner').count()) > 0) await tid('banner-keep').click().catch(() => {});
  };
  const place = async (kind) => {
    await tid(`palette-${kind}`).click();
    await tid('place-here').click();
    await page.waitForTimeout(400);
  };
  const connect = async (a, b) => {
    await tid(`list-from-${a}`).click();
    await tid(`list-to-${b}`).click();
    await tid('list-connect').click();
    await tid(`list-edge-${a}-${b}`).waitFor();
  };
  /** A ready shelf between the kitchen and the storeroom (the shared canvas of the Daily Incident, events and ready-shelf level). */
  const buildShelfDesign = async () => {
    await prepareCanvas();
    await place('cache');
    await tid('view-list').click();
    await connect('kitchen', 'shelf');
    await connect('shelf', 'storeroom');
    await tid('view-city').click();
  };
  const runIt = async () => {
    await tid('run').click();
    await tid('result-panel').waitFor({ timeout: 60_000 });
  };
  const bytesIn = async () => Number(/(\d+)/.exec(await text('bytes-balance'))[1]);

  try {
    // ================= Phone journey =================
    ctx = await newContext();
    page = await ctx.newPage();
    watch(page);

    await step('onboarding', 'First launch and onboarding (hook, why, goal, placement, reminder)', '/', async () => {
      await go('/');
      await tid('onboarding').waitFor();
      matches(page.url(), /\/onboarding$/, 'first launch goes to onboarding');
      await page.waitForFunction(() => /of orders failed/.test(document.querySelector('[data-testid="hook-status"]')?.textContent ?? ''), null, { timeout: 40_000 });
      await tid('hook-add-kitchen').click();
      await page.waitForFunction(() => /Handled/.test(document.querySelector('[data-testid="hook-status"]')?.textContent ?? ''), null, { timeout: 40_000 });
      await tid('onb-next').click();
      await tid('onb-why-interview').click();
      await tid('onb-next').click();
      await tid('onb-goal-10').click();
      await tid('onb-next').click();
      let asked = 0;
      while ((await tid('placement-result').count()) === 0 && asked < 12) {
        await tid('place-unsure').click();
        asked++;
        await page.waitForFunction((k) => !!document.querySelector('[data-testid="placement-result"]') || new RegExp(`Question ${k + 1} of`).test(document.querySelector('[data-testid="placement-progress"]')?.textContent ?? ''), asked);
      }
      await tid('onb-next').click();
      await tid('onb-remind-none').click();
      await tid('onb-finish').click();
      await tid('start-session').waitFor();
      matches(await text('goal-text'), /0 of 40 XP/, 'daily goal from onboarding');
      return `${asked} placement questions`;
    });

    await step('first-level', 'First level played to completion (story, pictures, sequence, gremlin, duel)', '/level/w0.order-slip', async () => {
      await go('/');
      await tid('start-session').click();
      await playToFinish();
      if (process.env.JOURNEY_DEBUG) console.log('DEBUG finish url', page.url(), (await page.locator('body').innerText()).slice(0, 300));
      matches(await text('xp'), /^\+\d+ XP$/, 'XP on the finish screen');
      const stars = await tid('finish-stars').getAttribute('aria-label');
      const xp = await text('xp');
      await tid('back-to-town').click();
      await tid('start-session').waitFor();
      return `${xp}, ${stars}`;
    });

    await step('build-run-result', 'Build level: place the ready shelf, run it, see the result and stars', '/level/w1.ready-shelf', async () => {
      await go('/level/w1.ready-shelf?dev=1');
      await tid('beat-label').waitFor();
      while (!/^4 of 7/.test(await text('beat-label'))) {
        await tid('advance').click();
        await page.waitForTimeout(60);
      }
      await prepareCanvas();
      await tid('run').click();
      await tid('result-panel').waitFor({ timeout: 60_000 });
      matches(await text('result-title'), /better of the town/, 'a run without the shelf fails');
      await tid('try-again').click();
      await place('cache');
      await tid('view-list').click();
      await connect('kitchen', 'shelf');
      await connect('shelf', 'storeroom');
      await tid('view-city').click();
      await runIt();
      matches(await text('result-title'), /handled/, 'a run with the shelf passes');
      const stars = await tid('stars').getAttribute('aria-label');
      await tid('continue').click();
      await tid('option-0').click();
      await tid('advance').click();
      await tid('duel-0').click();
      await tid('advance').click();
      await tid('advance').click();
      await tid('finish').waitFor();
      await tid('back-to-town').click();
      return `fail then pass, ${stars}`;
    });

    await step('home', 'Home: streak, daily goal, XP, next level, due reviews', '/', async () => {
      await go('/');
      await tid('start-session').waitFor();
      matches(await text('streak'), /^[1-9]/, 'streak after the first day');
      const goal = await text('goal-text');
      matches(goal, /Goal met|\d+ of 40 XP/, 'daily goal progress');
      matches(await text('xp-total'), /^\d+ XP/, 'total XP');
      return `streak ${await text('streak')}, ${goal}`;
    });

    await step('town', 'Town: 3D view (or its low-power fallback) and the lit buildings', '/town', async () => {
      await go('/town');
      await tid('town').waitFor();
      const has3d = await until('3D town or the town map', async () => (await tid('town-3d').count()) > 0 || (await tid('town-map').count()) > 0, 30_000);
      let note = '3D town';
      if ((await tid('town-3d').count()) > 0) {
        await page.locator('[data-testid="town-3d"] canvas').waitFor({ timeout: 25_000 });
        await page.waitForTimeout(2500);
        await tid('town-view-toggle').click();
        await tid('town-map').waitFor();
        note = '3D town, then the flat town map';
      } else note = 'flat town map (fallback)';
      matches(await text('town-summary'), /^\d+ of \d+ buildings lit/, 'lit buildings');
      check(has3d, 'town did not show');
      return note;
    });

    await step('map-view', 'Map view: the same system as a flat metro map', '/map', async () => {
      await go('/');
      await tid('open-map').click();
      await page.waitForURL(/\/map$/);
      await until('map nodes', async () => (await starts('map-node-').count()) > 0, 30_000);
      return `${await starts('map-node-').count()} stops on the map`;
    });

    await step('path', 'Path: finished levels are marked, the next one is ready', '/path', async () => {
      await go('/path');
      await tid('path').waitFor();
      matches(await text('status-w0.order-slip'), /Completed/, 'first level');
      matches(await text('status-w1.ready-shelf'), /Completed/, 'ready shelf level');
      return 'both finished levels show Completed';
    });

    await step('nightly-session', 'Nightly session: Start session runs the focus timer', '/', async () => {
      await go('/');
      matches(await text('session-timer'), /Tonight's session/, 'timer before starting');
      await tid('start-session').click();
      await tid('beat-label').waitFor();
      await page.waitForTimeout(2500);
      // The timer lives in memory for the session, so leave the level from inside the app (a reload would start a fresh one).
      await tid('exit').click();
      await tid('session-timer').waitFor();
      matches(await text('session-timer'), /Session time left/, 'timer label after starting');
      matches(await text('session-timer'), /\d+:\d\d/, 'timer value');
      return (await text('session-timer')).replace(/\s+/g, ' ');
    });

    await step('daily-incident', 'Daily Incident: play today\'s puzzle, post the score, see the leaderboard', '/daily', async () => {
      await go('/daily');
      await tid('daily-brief').waitFor();
      matches(await text('daily-title'), /Lunch rush, served live/, 'today\'s incident');
      await tid('daily-start').click();
      await buildShelfDesign();
      await runIt();
      await tid('daily-submit').click();
      await tid('daily-leaderboard').waitFor();
      matches(await text('daily-submit-message'), /Posted\. You are #\d+/, 'posted');
      check((await starts('board-row-').count()) >= 4, 'three seeded players plus me on the board');
      return await text('daily-my-rank');
    });

    await step('achievements', 'Achievements: unlocked ones with dates and Bytes', '/achievements', async () => {
      await go('/achievements');
      await tid('achievements').waitFor();
      matches(await text('achievements-count'), /^\d+ of \d+ unlocked$/, 'count');
      matches(await text('achievement-first-level-status'), /^Unlocked /, 'first level achievement');
      return await text('achievements-count');
    });

    await step('shop', 'Shop: buy and equip a hat with Bytes', '/shop', async () => {
      await go('/shop');
      await tid('shop').waitFor();
      let note = '';
      if ((await bytesIn()) < 40) {
        // A new player has only a few Bytes after two levels; add past practice days (as the other e2e runs do) so there is something to spend.
        await page.evaluate(() => {
          const key = 'stackopolis.progress.events.v1';
          const log = JSON.parse(localStorage.getItem(key) ?? '[]');
          for (let ago = 10; ago >= 2; ago--) {
            const d = new Date(Date.now() - ago * 86_400_000);
            d.setUTCHours(12, 0, 0, 0);
            log.push({ id: crypto.randomUUID(), at: d.getTime(), type: 'LevelCompleted', levelId: `journey.practice-${ago}`, stars: 2, xp: 40 });
          }
          localStorage.setItem(key, JSON.stringify(log));
        });
        await page.reload({ waitUntil: 'load' });
        await tid('shop').waitFor();
        note = 'added 9 past practice days to have Bytes to spend; ';
      }
      const before = await bytesIn();
      check(before >= 40, `needs 40 Bytes, has ${before}`);
      await tid('buy-hat.beret').click();
      await tid('equip-hat.beret').waitFor();
      check((await bytesIn()) === before - 40, 'Bytes went down by the price');
      await tid('equip-hat.beret').click();
      await page.waitForFunction(() => /Equipped/.test(document.querySelector('[data-testid="equip-hat.beret"]')?.textContent ?? ''));
      return `${note}beret bought for 40 Bytes (${before} to ${before - 40}) and equipped`;
    });

    await step('leagues', 'Leagues: opt in, standings with eight other players', '/leagues', async () => {
      await go('/leagues');
      await tid('leagues-opt-in').waitFor();
      await tid('league-join').click();
      await tid('leagues-standings').waitFor();
      const rows = await starts('league-row-').count();
      check(rows === 9, `expected 9 rows (eight others and me), got ${rows}`);
      matches(await text('league-tier'), /league$/, 'tier');
      return `${await text('league-tier')}, ${await text('league-my-rank')}`;
    });

    let xpA = '';
    let levelsA = '';
    let accounts = '';
    let me = '';
    await step('sign-in-sync', 'Sign in (fake): save progress with email, sync status says Synced', '/profile', async () => {
      await go('/profile');
      await tid('profile').waitFor();
      await untilText('sync-status', /^Synced/);
      me = await userId();
      await tid('account-email').fill('journey@example.com');
      await tid('account-password').fill('journey-password-1');
      await tid('save-password').click();
      await tid('account-card').waitFor();
      matches(await text('account-email-shown'), /journey@example\.com/, 'signed-in email');
      await untilText('sync-status', /^Synced/);
      check((await userId()) === me, 'same user id after saving progress');
      xpA = await text('profile-xp');
      levelsA = await text('profile-levels');
      accounts = await page.evaluate(() => localStorage.getItem('stackopolis.fakeauth.accounts.v1'));
      return `${xpA}; ${levelsA}`;
    });

    await step('second-device', 'Second device: a fresh browser signs in and shows the same progress', '/profile', async () => {
      const first = { page, ctx };
      ctx = await newContext({ accounts });
      page = await ctx.newPage();
      watch(page);
      try {
        await go('/onboarding');
        await tid('onboarding').waitFor();
        for (let i = 0; i < 5; i++) await tid('onb-skip').click();
        await tid('start-session').waitFor();
        await tid('tab-profile').click();
        await tid('profile-xp').waitFor();
        matches(await text('profile-xp'), /^0 XP/, 'a new device starts empty');
        await tid('show-signin').click();
        await tid('signin-email').fill('journey@example.com');
        await tid('signin-password').fill('journey-password-1');
        await tid('signin-go').click();
        await tid('account-card').waitFor();
        await until('restored XP', async () => (await text('profile-xp')) === xpA, 30_000);
        check((await text('profile-levels')) === levelsA, `levels differ: "${await text('profile-levels')}" vs "${levelsA}"`);
        await until('restoring finished', async () => (await tid('restoring').count()) === 0);
        await page.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-second-device-profile.png`) });
        await tid('tab-town').click();
        await tid('city-seg-path').click();
        await until('level shown completed on device two', async () => /Completed|Tested out/.test(await text('status-w0.order-slip')));
        return `device two shows ${xpA} and the same levels`;
      } finally {
        // The screenshot of device two was taken above; the step's own screenshot is then taken from device one.
        await ctx.close().catch(() => {});
        page = first.page;
        ctx = first.ctx;
      }
    });

    await step('dojo-seven-doors', 'Interview Dojo: Seven Doors drill with scorecard and model answers', '/dojo', async () => {
      await go('/');
      if (W3_LEVELS.length) {
        // The Dojo opens after World 3. Finish its levels the way the shop step adds practice days, then reload.
        await page.evaluate((levels) => {
          // A signed-in member's log lives in a slot of their own (features/progress/namespace.ts), so write to the one on screen.
          const key = localStorage.getItem('stackopolis.profile.activeSlot.v1') ?? 'stackopolis.progress.events.v1';
          const log = JSON.parse(localStorage.getItem(key) ?? '[]');
          for (const levelId of levels) log.push({ id: crypto.randomUUID(), at: Date.now() - 60_000, type: 'LevelCompleted', levelId, stars: 2, xp: 40 });
          localStorage.setItem(key, JSON.stringify(log));
        }, W3_LEVELS);
        await page.reload({ waitUntil: 'load' });
      }
      await tid('open-dojo').click();
      await tid('dojo-home').waitFor();
      await tid('dojo-drill-dojo.url-shortener').click();
      await tid('drill').waitFor();
      const drill = CONTENT.dojoDrill['dojo.url-shortener'];
      for (const door of drill.doors) {
        await tid('drill-notes').fill(`My notes for ${door.name}: ${door.modelAnswer[0]}`);
        await tid('drill-done-writing').click();
        for (const c of door.door <= 4 ? door.checklist : [door.checklist[0]]) await tid(`drill-check-${c.id}`).click();
        await tid('drill-next').click();
      }
      await tid('drill-summary').waitFor();
      const ready = await text('drill-readiness');
      matches(ready, /^\d+%: /, 'readiness after the drill');
      return `readiness ${ready}`;
    });

    await step('estimation-gym', 'Estimation gym: log-scale guesses with feedback', '/dojo', async () => {
      await go('/dojo');
      await tid('dojo-gym-dojo.estimation-gym-1').click();
      await tid('gym').waitFor();
      const gym = CONTENT.estimationDrill['dojo.estimation-gym-1'];
      for (const [i, item] of gym.items.entries()) {
        await tid(`est-${item.id}-input`).fill(String(i === 0 ? item.answer * 1000 : item.answer));
        await tid('gym-check').click();
        await tid('gym-feedback').waitFor();
        if (i === 0) matches(await text('gym-feedback'), /Too high by about 3 orders of magnitude/, 'a wrong guess is explained');
        await tid('gym-next').click();
      }
      await tid('gym-summary').waitFor();
      return await text('gym-full');
    });

    await step('fast-track-gate', 'Fast-Track Gate: test out of World 0', '/path', async () => {
      await go('/path');
      await tid('testout-world-w0').click();
      await tid('gate').waitFor();
      for (const q of CONTENT.gate['gate.w0'].questions) {
        await tid('gate-progress').waitFor();
        if (q.kind === 'trueFalse') await tid(q.answer ? 'gq-true' : 'gq-false').click();
        else if (q.kind === 'quiz') await tid(`gq-choice-${q.answerIndex}`).click();
        else {
          await tid(`est-gq-${q.id}-input`).fill(String(q.answer));
          await tid('gq-answer').click();
        }
      }
      await tid('gate-result').waitFor();
      check((await text('gate-verdict')) === 'Tested out', `verdict: ${await text('gate-verdict')}`);
      await tid('gate-done').click();
      await tid('tested-out-w0').waitFor();
      return 'passed with 100%, W0 marked tested out';
    });

    await step('ai-teach-pip', 'AI: Teach Pip explanation graded (checked on the API; the app has no screen for it yet)', '/ai/teach-pip', async () => {
      await go('/profile');
      const res = await apiAs(await userId(), 'POST', '/ai/teach-pip', {
        concept: { title: 'Latency', plain: 'How long one order waits.', builder: 'Time from request to response.', interview: 'Latency versus throughput.', interviewNotes: 'Mention percentiles.' },
        question: 'What is latency?',
        explanation: 'It is how long a single order takes from the moment you ask until it arrives, not how many orders we can do.',
      });
      check(res.status === 200 && res.body.status === 'ok', `status ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`);
      check(res.body.result.rubric.length === 5 && res.body.result.score > 0, 'a rubric of five criteria and a score');
      return `score ${res.body.result.score}, ${res.body.result.rubric.filter((r) => r.met).length} of 5 criteria met`;
    });

    await step('ai-hint', 'AI: build hint (checked on the API; the in-app Hint button uses authored hints)', '/ai/hint', async () => {
      const g = { nodes: [{ id: 'client', kind: 'client' }, { id: 'kitchen', kind: 'server', plainName: 'Kitchen', capacityRps: 120 }, { id: 'storeroom', kind: 'database', plainName: 'Storeroom', capacityRps: 80 }], edges: [{ from: 'client', to: 'kitchen' }, { from: 'kitchen', to: 'storeroom' }] };
      const res = await apiAs(await userId(), 'POST', '/ai/hint', { beat: { title: 'Ready shelf', starter: g, goals: ['p99 latency under 200 ms'] }, graph: g, explainLines: ['The Storeroom is the slowest stop.'], level: 1 });
      check(res.status === 200 && res.body.status === 'ok', `status ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`);
      return res.body.hint.slice(0, 100);
    });

    await step('ai-mock-interview', 'AI: mock interview with Wren through to the scorecard', '/dojo/interview/url-shortener', async () => {
      await go('/dojo/interview/url-shortener');
      await tid('ai-intro').waitFor();
      await untilText('ai-plan-note', /Free plan/, 20_000);
      await tid('ai-start').click();
      await tid('ai-chat').waitFor();
      for (const [i, msg] of ['It creates short links and redirects fast. I would ask about scale and expiry.', 'About 100 million new links a month and ten times as many reads.'].entries()) {
        await tid('ai-input').fill(msg);
        await tid('ai-send').click();
        await page.waitForFunction((k) => document.querySelectorAll('[data-testid="ai-wren"]').length === k + 2, i, { timeout: 20_000 });
      }
      await tid('ai-finish').click();
      await tid('ai-scorecard').waitFor();
      matches(await text('ai-readiness'), /^\d+%: /, 'readiness on the scorecard');
      const doors = await starts('ai-door-score-').count();
      check(doors === 7, `seven door scores, got ${doors}`);
      return `scorecard: ${await text('ai-readiness')}`;
    });

    await step('sprint-free-upsell', 'Interview Sprint as a free player: the Pro upsell, no planner', '/sprint', async () => {
      await go('/sprint');
      await tid('sprint-upsell').waitFor();
      matches(await text('sprint-upsell'), /part of Stackopolis Pro/, 'upsell wording');
      matches(await text('sprint-upsell'), /free forever/, 'the core path stays free');
      check((await tid('sprint-setup').count()) === 0, 'no planner for a free player');
      return 'upsell shown, planner hidden';
    });

    await step('sprint-pro-plan', 'Grant Pro through the mock, then plan a 7-day Sprint', '/sprint', async () => {
      const granted = await mockPost('grant-pro', { userId: await userId() });
      check(granted.ok, 'mock grant-pro');
      await go('/sprint');
      await tid('sprint-setup').waitFor({ timeout: 30_000 });
      await tid('sprint-length-7').click();
      await tid('sprint-start').click();
      await tid('sprint-countdown').waitFor();
      matches(await text('sprint-days-left'), /6 days to go/, 'countdown');
      matches(await text('sprint-today'), /TODAY: DAY 1 OF 7/, 'today');
      return `${await text('sprint-days-left')}; ${await text('sprint-readiness')}`;
    });

    await step('plans', 'Plans: shows the player has Pro', '/plans', async () => {
      await go('/plans');
      await tid('plan-table').waitFor();
      await untilText('plan-headline', /You have Stackopolis Pro/, 20_000);
      check((await tid('upgrade-pro').count()) === 0, 'no Upgrade button for Pro');
      return await text('plan-headline');
    });

    let designLink = '';
    await step('gallery-share', 'Community and gallery: browse seeded designs and share one', '/gallery', async () => {
      await go('/community');
      await tid('community').waitFor();
      for (const id of ['sandbox', 'gallery', 'events', 'friends', 'teams', 'plans', 'your-data']) check((await tid(`community-open-${id}`).count()) === 1, `hub links to ${id}`);
      await go('/gallery');
      await tid('gallery').waitFor();
      await starts('design-title-').first().waitFor();
      const count = await starts('design-title-').count();
      check(count >= 2, `two seeded designs, got ${count}`);
      const id = (await starts('design-share-').first().getAttribute('data-testid')).slice('design-share-'.length);
      await tid(`design-share-${id}`).click();
      await tid(`design-link-text-${id}`).waitFor();
      designLink = await text(`design-link-text-${id}`);
      matches(designLink, /\/shared\/[A-Za-z0-9_-]{20,}$/, 'share link');
      return `${count} designs; shared as ${designLink.replace(/^.*\/shared\//, '/shared/').slice(0, 30)}...`;
    });

    await step('shared-link-remix', 'Open a design shared by another player and remix it', '/shared/demo-shared-design-maya-0001', async () => {
      await go('/shared/demo-shared-design-maya-0001');
      await tid('shared-title').waitFor();
      matches(await text('shared-byline'), /^By Maya$/, 'author');
      await tid('shared-remix').click();
      await page.waitForURL(/\/sandbox\?from=/);
      await untilText('build-prompt', /Opened "Remix of /, 20_000);
      return 'remix opened in the sandbox, crediting Maya';
    });

    const sandboxFlow = async () => {
      await go('/sandbox');
      await tid('scenario-blurb').waitFor();
      await tid('scenario-crash').click();
      await prepareCanvas();
      await place('server');
      await place('database');
      await tid('view-list').click({ timeout: 8000 });
      await connect('client', 'kitchen');
      await connect('kitchen', 'storeroom');
      await tid('view-city').click();
      await runIt();
      matches(await text('sandbox-summary'), /per month/, 'summary');
      await tid('save-design-open').click();
      await tid('save-design-title').fill('Journey design');
      await tid('save-design-submit').click();
      await tid('save-design-done').waitFor();
      return await text('sandbox-summary');
    };
    // Known app problem: on a 390x844 phone the sandbox's long palette squeezes the city view to nothing and the City/Map/List
    // switch ends up under the instruction text, so it cannot be tapped. Left failing on purpose (see the report notes).
    await step('sandbox-phone', 'Sandbox on a phone screen: build, test against a scenario and save to the gallery', '/sandbox', sandboxFlow);
    await step('sandbox-tall', 'Sandbox on a tall screen (390x1500): the same build, test and save', '/sandbox', async () => {
      await page.setViewportSize({ width: 390, height: 1500 });
      try {
        return await sandboxFlow();
      } finally {
        await page.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-sandbox-tall-view.png`) }).catch(() => {});
        await page.setViewportSize(PHONE);
      }
    });

    await step('seasonal-event', 'Seasonal event: play Winter Rush, post, see the leaderboard', '/events', async () => {
      await go('/events');
      await tid('event-winter-rush').waitFor();
      matches(await text('event-name-winter-rush'), /Winter Rush/, 'event name');
      await tid('event-play-winter-rush').click();
      await tid('event-brief').waitFor();
      await tid('event-start').click();
      await buildShelfDesign();
      await runIt();
      await tid('event-submit').click();
      await tid('event-posted').waitFor();
      matches(await text('event-submit-message'), /Posted\. You are #\d+ on the event leaderboard/, 'posted');
      check((await starts('event-row-').count()) >= 4, 'three seeded entries plus me');
      await tid('event-back').click();
      await tid('event-board-winter-rush').click();
      await tid('event-winter-rush-leaderboard').waitFor();
      return await text('event-my-rank').catch(() => 'on the board');
    });

    await step('friends', 'Friends: a friend is listed, a request is accepted, my friend code shows', '/friends', async () => {
      await go('/friends');
      await tid('friend-code').waitFor();
      matches(await text('friend-code'), /^[A-Z2-9]{8}$/, 'friend code');
      await tid('friend-list').waitFor();
      matches(await tid('friend-list').innerText(), /Maya/, 'Maya is a friend');
      await starts('request-accept-').first().click();
      await untilText('friends-message', /now friends/);
      matches(await tid('friend-list').innerText(), /Noor/, 'Noor after accepting');
      return 'Maya listed; accepted a request from Noor';
    });

    await step('teams', 'Teams: create a team, invite needs a plan, then an invite link', '/teams', async () => {
      await go('/teams');
      await tid('team-create-name').fill('Journey Study Group');
      await tid('team-create').click();
      await tid('team-title').waitFor();
      await tid('invite-email').fill('friend@example.com');
      await tid('invite-send').click();
      await tid('invite-failure-message').waitFor();
      matches(await text('invite-failure-message'), /no active plan/i, 'a team without a plan cannot invite');
      await mockPost('grant-team-plan');
      await tid('invite-send').click();
      await tid('invite-link').waitFor();
      matches(await text('invite-link'), /\/team-invite\/[A-Za-z0-9_-]{20,}$/, 'invite link');
      return 'invite refused without a plan, then a one-time link after the team plan';
    });

    await step('profile-language', 'Profile: switch the language to Spanish and back', '/profile', async () => {
      await go('/profile');
      await tid('language-card').waitFor();
      await tid('language-es').click();
      await tid('language-needs-review').waitFor();
      matches(await text('language-needs-review'), /Traducción automática/, 'machine translation note');
      const spanish = await text('open-shop');
      await page.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-profile-spanish.png`) });
      await tid('language-en').click();
      await until('English back', async () => (await tid('language-needs-review').count()) === 0);
      check((await text('open-shop')) !== spanish, 'screen text changed back');
      return `Shop button read "${spanish}" in Spanish`;
    });

    await step('morning-rounds', 'Morning Rounds: two days later, cards are due and get reviewed', '/review', async () => {
      await go(`/?clockOffsetMs=${2 * DAY}`);
      await tid('start-session').waitFor();
      matches(await text('due-card'), /\d+ due/, 'cards due after two days');
      await tid('due-card').click();
      await tid('review-card').waitFor();
      let graded = 0;
      while ((await tid('review-card').count()) > 0 && graded < 40) {
        if (graded === 0) await page.screenshot({ path: path.join(OUT, `${String(n).padStart(2, '0')}-morning-rounds-card.png`) });
        if ((await tid('review-option-0').count()) > 0) await tid('review-option-0').click();
        else {
          await tid('review-reveal').click();
          await tid('review-recall').click();
        }
        await tid('review-feedback').waitFor();
        graded++;
        await tid('review-next').click();
        await page.waitForTimeout(40);
      }
      await tid('review-done').waitFor();
      return `${graded} cards reviewed`;
    });

    await step('your-data', 'Your data: export a JSON file, then delete the account', '/your-data', async () => {
      await go('/?clockOffsetMs=0'); // back to today's date after Morning Rounds
      await go('/your-data');
      await tid('export-data').waitFor();
      await page.waitForTimeout(1500);
      const uid = await userId();
      const [download] = await Promise.all([page.waitForEvent('download'), tid('export-data').click()]);
      matches(download.suggestedFilename(), /^stackopolis-my-data-\d{4}-\d{2}-\d{2}\.json$/, 'file name');
      const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
      check(exported.format === 1 && 'progress' in exported && 'blueprints' in exported, 'export holds the player data');
      check(exported.blueprints.length >= 3, `blueprints in the export: ${exported.blueprints.length}`);
      await tid('delete-confirm-input').fill('DELETE MY ACCOUNT');
      await tid('delete-account').click();
      await tid('deleted').waitFor();
      check((await apiAs(uid, 'GET', '/account/export')).status === 401, 'the server no longer knows the account');
      return `exported ${exported.blueprints.length} designs and the progress log; account deleted`;
    });

    await ctx.close();

    // ================= Desktop pass =================
    ctx = await newContext({ viewport: DESKTOP, seedOnboarded: true });
    page = await ctx.newPage();
    watch(page);
    await step('desktop-home-town', 'Desktop: Home and Town', '/', async () => {
      await go('/');
      await tid('start-session').waitFor();
      await tid('open-town').click();
      await tid('town').waitFor();
      await until('town view', async () => (await tid('town-3d').count()) > 0 || (await tid('town-map').count()) > 0, 30_000);
      await page.waitForTimeout(2500);
      return 'Home and Town load at 1280x800';
    });
    await step('desktop-path-dojo', 'Desktop: Path and Interview Dojo', '/path', async () => {
      await go('/path');
      await tid('path').waitFor();
      await go('/dojo');
      await tid('dojo-home').waitFor();
      return 'Path and Dojo load';
    });
    await step('desktop-community', 'Desktop: Community hub, Plans and Events', '/community', async () => {
      await go('/community');
      await tid('community').waitFor();
      await go('/plans');
      await tid('plan-table').waitFor();
      await go('/events');
      await tid('event-winter-rush').waitFor();
      return 'Community, Plans and Events load';
    });
    await ctx.close();

    n++;
    const unexpected = problems.slice();
    report.push({ step: n, title: 'No unexpected console errors or page errors during the journey', route: '*', status: unexpected.length ? 'fail' : 'pass', note: unexpected.slice(0, 5).join(' | ').slice(0, 500) });
    console.log(`  ${unexpected.length ? 'FAIL' : 'ok  '} ${String(n).padStart(2, '0')} ${report[report.length - 1].title}`);
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    await browser.close().catch(() => {});
    web.close();
    killTree(mock);
  }
  const failed = report.filter((r) => r.status === 'fail');
  console.log(`\nJOURNEY: ${report.length - failed.length} of ${report.length} steps passed. Report: e2e-screenshots/journey/report.json`);
  if (failed.length) {
    for (const f of failed) console.log(`  FAIL ${f.step} ${f.title}: ${f.note}`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
