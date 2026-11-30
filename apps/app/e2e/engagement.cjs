// End-to-end for the engagement screens on web in headless Chromium.
//  1. Guest (the plain export, no backend): Leagues asks to sign in; the Daily Incident plays as a practice puzzle and says
//     "Sign in to post your score".
//  2. Signed in (the export with fake auth against a local server running services/api's real handler on in-memory
//     repositories, with a Daily Incident for today and a league cohort already in place):
//     play a level, see the achievement toast and the Achievements screen, buy a Streak Freeze and a hat in the Shop,
//     play the Daily Incident (the first post is tampered with to prove the 422 path), see the leaderboard and rank,
//     share the card, then opt in to Leagues and see the standings.
// Run with: pnpm --filter @stackopolis/app e2e:engagement   (after build:web; it builds its own export, dist-engagement, with fake
// auth and a local API URL, unless E2E_SKIP_BUILD is set).
const { execSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..', '..');
const PLAIN = path.join(APP, 'dist');
const SYNC = path.join(APP, 'dist-engagement');
const SHOTS = path.join(APP, 'e2e-screenshots');
// Its own port and export folder, so it can run next to the sync e2e (or another checkout's) without clashing.
const PORT = Number(process.env.ENGAGEMENT_PORT ?? 54331);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };
const DAY = 86_400_000;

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

/** tsx starts the server as a child process of its own, so the whole process group is stopped. */
function killApi(child) {
  try {
    process.kill(-child.pid);
  } catch {
    child.kill();
  }
}

/** Starts engagement-server.ts through tsx (the workspace packages are TypeScript sources). Resolves when it prints READY. */
function startApi() {
  const tsx = require.resolve('tsx/cli', { paths: [path.join(ROOT, 'tools', 'content-cli')] });
  const child = spawn(process.execPath, [tsx, path.join(__dirname, 'engagement-server.ts')], { cwd: APP, env: { ...process.env, ENGAGEMENT_PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      if (/READY \d+/.test(buf)) resolve(child);
    });
    child.on('exit', (code) => reject(new Error(`engagement server exited early (${code})`)));
  });
}

/** A past player: onboarded, with one level done on each of the last nine days (a 9 day streak, 85 Bytes, one freeze earned). */
function seedEvents() {
  const noon = (ago) => {
    const d = new Date(Date.now() - ago * DAY);
    d.setUTCHours(12, 0, 0, 0);
    return d.getTime();
  };
  const events = [{ id: crypto.randomUUID(), at: noon(10), type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 }];
  for (let ago = 9; ago >= 1; ago--) {
    events.push({ id: crypto.randomUUID(), at: noon(ago), type: 'LevelCompleted', levelId: `e2e.seed-${ago}`, stars: 2, xp: 40 });
  }
  return events;
}

async function main() {
  assert.ok(fs.existsSync(path.join(PLAIN, 'index.html')), 'run build:web first');
  if (!process.env.E2E_SKIP_BUILD) {
    // --clear: Expo inlines EXPO_PUBLIC_* at transform time, so a cache from a build without them must not be reused.
    execSync('npx expo export --platform web --output-dir dist-engagement --clear', {
      cwd: APP,
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_SYNC_URL: `http://127.0.0.1:${PORT}` },
    });
  }
  assert.ok(fs.existsSync(path.join(SYNC, 'index.html')), 'dist-engagement is missing');
  fs.mkdirSync(SHOTS, { recursive: true });

  const api = await startApi();
  const plainServer = await serve(PLAIN);
  const syncServer = await serve(SYNC);
  const plainBase = `http://127.0.0.1:${plainServer.address().port}`;
  const base = `http://127.0.0.1:${syncServer.address().port}`;
  const browser = await chromium.launch();
  const problems = [];
  const watch = (page) => {
    page.on('console', (m) => {
      // The tampered post is answered with 422 on purpose; the browser logs every failed request as a console error.
      if (m.type() === 'error' && !/status of 422 \(Unprocessable Entity\)/.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  };
  const step = (msg) => console.log(`  ok  ${msg}`);
  let page;
  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `eng-${name}.png`) });
  const text = async (id) => (await tid(id).innerText()).trim();
  const bytesOf = async () => Number(/(\d+)/.exec(await text('bytes-balance'))[1]);

  // Builds the ready-shelf design on the shared canvas: a shelf between the kitchen and the storeroom, wired in List mode.
  const buildDesign = async () => {
    await tid('run').waitFor({ timeout: 30000 });
    await page.waitForTimeout(1200);
    if ((await tid('map-banner').count()) > 0) await tid('banner-keep').click().catch(() => {});
    await tid('palette-cache').click();
    await tid('place-here').click();
    await page.waitForTimeout(500);
    await tid('view-list').click();
    await tid('list-from-kitchen').click();
    await tid('list-to-shelf').click();
    await tid('list-connect').click();
    await tid('list-from-shelf').click();
    await tid('list-to-storeroom').click();
    await tid('list-connect').click();
    await tid('list-edge-shelf-storeroom').waitFor();
    await tid('view-city').click();
  };
  const runIt = async () => {
    await tid('run').click();
    await tid('result-panel').waitFor({ timeout: 60000 });
  };

  try {
    // ---------- 1. A guest, no backend ----------
    {
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, timezoneId: 'UTC', permissions: ['clipboard-read', 'clipboard-write'] });
      page = await ctx.newPage();
      watch(page);
      await page.goto(plainBase + '/leagues', { waitUntil: 'load' });
      await tid('leagues-guest').waitFor();
      assert.match(await text('leagues-message'), /Sign in to join a league/);
      await shot('12-guest-leagues');
      step('guest: Leagues says to sign in, in plain words');

      await page.goto(plainBase + '/daily', { waitUntil: 'load' });
      await tid('daily-brief').waitFor();
      assert.match(await text('daily-notice'), /Sign in to play the real puzzle and post your score/);
      await tid('daily-start').click();
      await buildDesign();
      await runIt();
      assert.equal(await tid('daily-submit').count(), 0, 'a guest cannot post');
      assert.match(await text('daily-sign-in'), /Sign in to post your score/);
      await shot('13-guest-daily');
      await tid('daily-share').click();
      await tid('daily-share-card').waitFor();
      assert.match(await text('daily-share-card-title'), /^Incident #\d+$/);
      assert.ok((await page.locator('[data-testid^="daily-share-card-cell-"]').count()) >= 2, 'one cell per goal');
      step('guest: the practice incident plays offline, says "Sign in to post your score" and can be shared');
      await ctx.close();
    }

    // ---------- 2. Signed in (fake auth) ----------
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, timezoneId: 'UTC', permissions: ['clipboard-read', 'clipboard-write'] });
    const events = seedEvents();
    await ctx.addInitScript((seed) => {
      const key = 'stackopolis.progress.events.v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
    }, events);
    page = await ctx.newPage();
    watch(page);

    await page.goto(base + '/', { waitUntil: 'load' });
    await tid('start-session').waitFor();
    assert.ok((await tid('open-daily').count()) > 0 && (await tid('open-leagues').count()) > 0, 'Home links to Daily Incident and Leagues');
    await tid('tab-profile').click();
    await tid('profile').waitFor();
    assert.ok((await tid('open-achievements').count()) > 0 && (await tid('open-shop').count()) > 0, 'Profile links to Achievements and Shop');
    const seededBytes = Number(/(\d+) Bytes/.exec(await text('profile-bytes'))[1]);
    assert.equal(seededBytes, 85, 'nine first levels (45) + the 7 day streak (25) + two achievements (15)');
    step('Home and Profile link to the new screens; the seeded history is 85 Bytes');

    // Play a real level: the 10th level done unlocks "Ten levels" and the toast says so.
    await tid('tab-home').click();
    await tid('start-session').click();
    await tid('beat-label').waitFor();
    for (let guard = 0; guard < 300 && (await tid('finish').count()) === 0; guard++) {
      if ((await tid('advance').count()) > 0) await tid('advance').first().click();
      else if ((await tid('retry').count()) > 0) await tid('retry').click();
      else if ((await tid('check').count()) > 0 && (await tid('check').getAttribute('aria-disabled')) !== 'true') await tid('check').click();
      else if ((await page.locator('[data-testid^="step-"]').count()) > 0) {
        const ids = await page.locator('[data-testid^="step-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid').slice(5))));
        await tid(`step-${Math.min(...ids)}`).click();
      } else if ((await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').count()) > 0) await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').first().click();
      else if ((await tid('option-0').count()) > 0) await tid('option-0').click();
      else if ((await tid('duel-0').count()) > 0) await tid('duel-0').click();
      await page.waitForTimeout(60);
    }
    await tid('finish').waitFor();
    const seen = [];
    const end = Date.now() + 30000;
    while (!seen.includes('Ten levels') && Date.now() < end) {
      if ((await tid('achievement-toast-title').count()) > 0) {
        const t = await text('achievement-toast-title');
        if (!seen.includes(t)) {
          seen.push(t);
          if (t === 'Ten levels') await shot('01-toast');
        }
      }
      await page.waitForTimeout(150);
    }
    assert.ok(seen.includes('Ten levels'), `toast for the 10th level; saw ${JSON.stringify(seen)}`);
    assert.ok(!seen.includes('Ground broken'), 'achievements that were already unlocked do not toast again');
    step(`finishing level 10 shows an achievement toast (${seen.join(', ')})`);
    // The finish screen offers a share card.
    await tid('share-level').click();
    await tid('share-card').waitFor();
    assert.match(await text('share-card-title'), /^Built: /);
    await shot('14-level-share');
    await tid('back-to-town').click();
    await tid('start-session').waitFor();

    // Achievements.
    await tid('tab-profile').click();
    await tid('open-achievements').click();
    await tid('achievements').waitFor();
    assert.match(await text('achievements-count'), /^\d+ of \d+ unlocked$/);
    assert.match(await text('achievement-levels-10-status'), /^Unlocked \d{4}-\d{2}-\d{2}\. \+15 Bytes$/);
    assert.match(await text('achievement-first-level-status'), /^Unlocked /);
    assert.match(await text('achievement-levels-25-status'), /^Reward: 30 Bytes$/);
    assert.match(await text('achievement-levels-25'), /LOCKED[\s\S]*Finish 25 levels\./);
    await shot('02-achievements');
    await tid('share-streak-7').click();
    await tid('streak-share-card').waitFor();
    assert.match(await text('streak-share-card-title'), /^7 days in a row$/);
    step('Achievements: unlocked ones show their date and reward, locked ones a plain hint; a streak milestone can be shared');

    // Shop.
    await tid('screen-back').click();
    await tid('profile').waitFor();
    await tid('open-shop').click();
    await tid('shop').waitFor();
    const before = await bytesOf();
    assert.ok(before >= 85 + 5 + 15, `Bytes include the level and the new achievement, got ${before}`);
    assert.match(await text('freeze-holding'), /You hold 1 of 2/);
    await shot('03-shop');
    await tid('buy-streak-freeze').click();
    await page.waitForFunction((b) => /Streak Freeze bought/.test(document.querySelector('[data-testid="shop-message"]')?.textContent ?? '') && document.querySelector('[data-testid="bytes-balance"]')?.textContent?.trim() === String(b - 50), before);
    assert.match(await text('freeze-holding'), /You hold 2 of 2/);
    assert.match(await text('reason-streak-freeze'), /most freezes allowed/);
    await tid('buy-hat.beret').click();
    await tid('equip-hat.beret').waitFor();
    assert.equal(await bytesOf(), before - 50 - 40);
    assert.match(await text('reason-skin.sandstone'), /You need \d+ more Bytes\./, 'what cannot be afforded says why');
    await tid('buy-skin.sandstone').click();
    assert.match(await text('shop-message'), /You need \d+ more Bytes\./);
    assert.equal(await bytesOf(), before - 50 - 40, 'a refused purchase costs nothing');
    await tid('equip-hat.beret').click();
    await page.waitForFunction(() => /Equipped/.test(document.querySelector('[data-testid="equip-hat.beret"]')?.textContent ?? ''));
    assert.match(await page.evaluate(() => localStorage.getItem('stackopolis.equipped.v1')), /hat\.beret/);
    await shot('04-shop-bought');
    await page.reload({ waitUntil: 'load' });
    await tid('equip-hat.beret').waitFor();
    assert.match(await text('equip-hat.beret'), /Equipped/, 'the choice survives a reload');
    step('Shop: a freeze is bought with Bytes earned, the cap and a missing balance are explained, a hat is bought and equipped');
    await tid('screen-back').click().catch(() => {});

    // ---------- Daily Incident against the local server ----------
    await page.goto(base + '/', { waitUntil: 'load' });
    await tid('start-session').waitFor();
    await tid('open-daily').click();
    await tid('daily-brief').waitFor();
    assert.match(await text('daily-title'), /Lunch rush, served live/);
    assert.match(await text('daily-goal-0'), /200 ms/);
    assert.equal(await tid('daily-notice').count(), 0, 'the real puzzle, not practice');
    await shot('05-daily-brief');
    await tid('daily-start').click();
    await buildDesign();
    await shot('06-daily-build');
    await runIt();
    assert.match(await text('result-title'), /handled/);
    await shot('07-daily-result');

    // First post: the claim is changed on the way, so the server answers 422 with its own numbers.
    await page.route('**/daily-incident/submit', async (route) => {
      const body = JSON.parse(route.request().postData());
      body.claimed.costPerMonth += 100;
      await route.continue({ postData: JSON.stringify(body) });
    });
    await tid('daily-submit').click();
    await tid('daily-posted').waitFor();
    assert.match(await text('daily-submit-message'), /different numbers/);
    assert.match(await text('daily-verified-cost'), /Cost: \d+ per month/);
    assert.equal(await tid('daily-leaderboard').count(), 0, 'nothing was posted');
    await shot('08-daily-differs');
    const serverCost = Number(/(\d+)/.exec(await text('daily-verified-cost'))[1]);
    await page.unroute('**/daily-incident/submit');
    step('a claim the server cannot reproduce (422) shows the server\'s verified numbers');

    // Second post: honest.
    await tid('daily-play-again').click();
    await buildDesign();
    await runIt();
    await tid('daily-submit').click();
    await tid('daily-leaderboard').waitFor();
    assert.match(await text('daily-submit-message'), /Posted\. You are #\d+ on today's leaderboard/);
    assert.equal(Number(/(\d+)/.exec(await text('daily-verified-cost'))[1]), serverCost, 'the verified numbers are the same design, same cost');
    const rank = Number(/#(\d+)/.exec(await text('daily-my-rank'))[1]);
    assert.ok(rank >= 1 && rank <= 3, `rank ${rank}`);
    assert.ok((await page.locator('[data-testid^="board-row-"]').count()) >= 3, 'Ada, Bo and me');
    assert.match(await text(`board-row-${rank}`), /You/);
    assert.match(await tid('daily-leaderboard').innerText(), /Ada/);
    await shot('09-daily-posted');
    // The share card for the result, and the Share button (clipboard here: headless Chromium has no share sheet).
    assert.match(await text('daily-share-card-title'), /^Incident #\d+$/);
    await tid('daily-share-card-share').click();
    await page.waitForFunction(() => /Copied/.test(document.querySelector('[data-testid="daily-share-card-message"]')?.textContent ?? ''));
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(clip, /Incident #\d+/);
    assert.doesNotMatch(clip, /@|fake\./, 'no personal data in the shared text');
    step(`Daily Incident: posted and ranked #${rank} on the leaderboard; the result card is shared as text`);

    // ---------- Leagues ----------
    await tid('daily-home').click();
    await tid('start-session').waitFor();
    await tid('open-leagues').click();
    await tid('leagues-opt-in').waitFor();
    await shot('10-leagues-optin');
    await tid('league-join').click();
    await tid('leagues-standings').waitFor();
    assert.match(await text('league-tier'), /^Localhost league$/);
    assert.ok((await page.locator('[data-testid^="league-row-"]').count()) === 6, 'five others and me');
    const mine = page.locator('[data-testid^="league-row-"]', { hasText: 'You' });
    assert.equal(await mine.count(), 1);
    assert.ok(Number(/(\d+) XP this week/.exec(await text('league-my-xp'))[1]) > 0, 'my weekly XP comes from the events I synced');
    assert.match(await text('league-my-rank'), /^Rank \d+$/);
    assert.match(await text('league-time-left'), /left|closing/);
    const table = await tid('league-table').innerText();
    assert.match(table, /Moving up/);
    assert.match(table, /Safe/);
    assert.match(await text('league-explainer'), /Nobody moves down from the first league/);
    await shot('11-leagues-standings');
    step('Leagues: opt in, then tier, rank, weekly XP, zones in words and time left');
    await tid('league-leave').click();
    await tid('leagues-opt-in').waitFor();
    step('Leagues: leaving goes back to the opt-in card');

    assert.deepEqual(problems, [], 'console errors:\n' + problems.join('\n'));
    step('no console errors');
    console.log('ENGAGEMENT E2E PASSED');
  } catch (e) {
    await shot('failure').catch(() => {});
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

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
