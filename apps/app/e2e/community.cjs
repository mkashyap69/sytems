// End-to-end for the community screens (Phase 3-4) on web in headless Chromium.
//  1. A guest (the plain export, no backend): every screen says "Sign in" in plain words, Plans still shows free versus
//     Pro, the Sandbox still builds and runs, and Save asks to sign in.
//  2. Signed in (an export with fake auth against a local server running services/api's real handler with the community
//     routes on in-memory repositories), with several players in separate browser contexts:
//     Sandbox save (with a 402 pro_required answer shown as an upsell), Gallery share and a signed-out shared view,
//     Remix by another player, a seasonal event submit and leaderboard, a friend request accepted, a guild joined,
//     a review with a rejected link and then a valid one, a team invite accepted and the admin dashboard,
//     and export then delete in Your data.
// Run with: pnpm --filter @stackopolis/app e2e:community   (after build:web; it builds its own export, dist-community, with
// fake auth, a local API URL and a checkout URL, unless E2E_SKIP_BUILD is set).
const { execSync, spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..', '..');
const PLAIN = path.join(APP, 'dist');
const SYNC = path.join(APP, 'dist-community');
const SHOTS = path.join(APP, 'e2e-screenshots');
// Its own port and export folder, so it can run next to the other e2e scripts (or another checkout's) without clashing.
const PORT = Number(process.env.COMMUNITY_PORT ?? 54341);
const API = `http://127.0.0.1:${PORT}`;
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

/** tsx starts the server as a child process of its own, so the whole process group is stopped. */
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
    child.on('exit', (code) => reject(new Error(`community server exited early (${code})`)));
  });
}

async function main() {
  assert.ok(fs.existsSync(path.join(PLAIN, 'index.html')), 'run build:web first');
  if (!process.env.E2E_SKIP_BUILD) {
    // --clear: Expo inlines EXPO_PUBLIC_* at transform time, so a cache from a build without them must not be reused.
    execSync('npx expo export --platform web --output-dir dist-community --clear', {
      cwd: APP,
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_SYNC_URL: API, EXPO_PUBLIC_CHECKOUT_URL: 'https://checkout.example/pro' },
    });
  }
  assert.ok(fs.existsSync(path.join(SYNC, 'index.html')), 'dist-community is missing');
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
      // Refusals are answered with 4xx on purpose (Pro gate, no team plan yet, moderation); the browser logs each one.
      if (m.type() === 'error' && !/status of (402|409|422)/.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    if (process.env.E2E_TRACE) page.on('response', (r) => console.log(`    ${r.request().method()} ${r.status()} ${r.url()}`));
    if (process.env.E2E_TRACE) page.on('requestfailed', (r) => console.log(`    FAILED ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  };
  const step = (msg) => console.log(`  ok  ${msg}`);
  const contexts = [];
  const newUser = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, timezoneId: 'UTC', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
    contexts.push(ctx);
    if (opts.signedOut) await ctx.addInitScript(() => localStorage.setItem('stackopolis.account.signedOut.v1', '1'));
    // An onboarded player, so Home does not send them to onboarding.
    if (opts.onboarded) {
      await ctx.addInitScript((id) => {
        const key = 'stackopolis.progress.events.v1';
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([{ id, at: Date.now() - 86_400_000, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 }]));
      }, crypto.randomUUID());
    }
    const p = await ctx.newPage();
    watch(p);
    return p;
  };
  let page;
  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const starts = (prefix) => page.locator(`[data-testid^="${prefix}"]`);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `community-${name}.png`) });
  const text = async (id) => (await tid(id).innerText()).trim();
  /** Waits until the element's text matches (screens fill in after a call). */
  const until = async (id, re, timeout = 20000) => {
    await page.waitForFunction(([i, src]) => new RegExp(src).test(document.querySelector(`[data-testid="${i}"]`)?.textContent ?? ''), [id, re.source], { timeout });
  };
  const idAfter = async (prefix) => (await starts(prefix).first().getAttribute('data-testid')).slice(prefix.length);
  const open = async (b, route) => {
    await page.goto(b + route, { waitUntil: 'load' });
  };
  const userIdOf = () => page.evaluate(() => JSON.parse(localStorage.getItem('stackopolis.fakeauth.v1')).userId);
  const apiAs = async (userId, method, route, body) => {
    const r = await fetch(API + route, { method, headers: { authorization: `Bearer fake.${userId}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };

  const prepare = async () => {
    await tid('run').waitFor({ timeout: 30000 });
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
  /** Sandbox: a kitchen and a storeroom behind the crowd. */
  const buildSandboxDesign = async () => {
    await prepare();
    await place('server');
    await place('database');
    await tid('view-list').click();
    await connect('client', 'kitchen');
    await connect('kitchen', 'storeroom');
    await tid('view-city').click();
  };
  /** Events and the Daily Incident: a ready shelf between the kitchen and the storeroom. */
  const buildShelfDesign = async () => {
    await prepare();
    await place('cache');
    await tid('view-list').click();
    await connect('kitchen', 'shelf');
    await connect('shelf', 'storeroom');
    await tid('view-city').click();
  };
  const runIt = async () => {
    await tid('run').click();
    await tid('result-panel').waitFor({ timeout: 60000 });
  };

  try {
    // ---------- 1. A guest, no backend ----------
    {
      page = await newUser();
      await open(plainBase, '/community');
      await tid('community').waitFor();
      for (const id of ['sandbox', 'gallery', 'events', 'friends', 'guild', 'reviews', 'teams', 'plans', 'your-data']) assert.equal(await tid(`community-open-${id}`).count(), 1, `hub links to ${id}`);
      await shot('01-hub');
      step('Community hub links to every screen');

      await open(plainBase, '/gallery');
      await tid('failure-sign-in').waitFor();
      assert.match(await text('failure-message'), /Sign in to use this/);
      step('guest: the gallery says to sign in');

      await open(plainBase, '/plans');
      await tid('plan-table').waitFor();
      assert.match(await text('plan-detail'), /Sign in/);
      const table = await tid('plan-table').innerText();
      for (const t of ['AI mock interviews', 'Expeditions', 'Unlimited streak freezes', 'Sprint mode', 'Higher AI limits', 'free forever']) assert.ok(table.includes(t), `plans lists ${t}`);
      await tid('upgrade-pro').click();
      assert.match(await text('upgrade-message'), /Checkout is not switched on yet/);
      await shot('02-plans-guest');
      step('guest: Plans shows free versus Pro; Upgrade without a checkout URL says so and charges nothing');

      for (const route of ['/friends', '/guild', '/reviews', '/teams', '/events', '/your-data']) {
        await open(plainBase, route);
        if (route === '/your-data') {
          await tid('export-data').click();
          await tid('export-failure-sign-in').waitFor();
        } else await tid('failure-sign-in').first().waitFor();
      }
      await open(plainBase, '/shared/abcdefghijklmnopqrstuvwxyz012345');
      await tid('failure-sign-in').waitFor();
      step('guest: friends, guild, reviews, teams, events, shared links and Your data all ask to sign in');

      await open(plainBase, '/sandbox');
      await buildSandboxDesign();
      await runIt();
      await tid('save-design-open').click();
      await tid('save-design-submit').click();
      await tid('save-design-failure-sign-in').waitFor();
      assert.match(await text('save-design-failure-message'), /Sign in/);
      await shot('03-sandbox-guest');
      step('guest: the Sandbox builds and runs offline; Save says to sign in');
      await page.context().close();
    }

    // ---------- 2. Ada: Sandbox, Gallery, share ----------
    const ada = await newUser({ onboarded: true });
    page = ada;
    await open(base, '/');
    await tid('start-session').waitFor();
    assert.equal(await tid('open-community').count(), 1, 'Home links to Community');
    await tid('tab-profile').click();
    await tid('profile').waitFor();
    assert.ok((await tid('open-plans').count()) > 0 && (await tid('open-your-data').count()) > 0 && (await tid('open-community-profile').count()) > 0, 'Profile links to Community, Plans and Your data');
    step('Home and Profile link to the new screens');

    await open(base, '/sandbox');
    await tid('scenario-blurb').waitFor();
    assert.equal(await starts('scenario-').count(), 5, 'four scenarios and the blurb');
    await tid('scenario-crash').click();
    assert.match(await text('scenario-blurb'), /crash/i);
    await tid('scenario-zone').click();
    assert.match(await text('scenario-blurb'), /zone/i);
    await buildSandboxDesign();
    for (const kind of ['cdn', 'rateLimiter', 'loadBalancer', 'server', 'queue', 'worker', 'cache', 'database', 'shard', 'readReplica', 'objectStore', 'searchIndex']) {
      assert.equal(await tid(`palette-${kind}`).count(), 1, `palette offers ${kind}`);
    }
    await runIt();
    assert.match(await text('sandbox-summary'), /per month/);
    await shot('04-sandbox-result');
    // The server answers 402 pro_required once: the friendly upsell shows, then the save goes through.
    await page.route('**/blueprints', async (route) => {
      if (route.request().method() === 'POST') await route.fulfill({ status: 402, contentType: 'application/json', body: JSON.stringify({ error: 'pro_required', message: 'raw server text' }) });
      else await route.continue();
    });
    await tid('save-design-open').click();
    await tid('save-design-title').fill('Two-room town');
    await tid('save-design-submit').click();
    await tid('save-design-failure-plans').waitFor();
    assert.match(await text('save-design-failure-message'), /Stackopolis Pro.*free forever/);
    await shot('05-upsell');
    await tid('save-design-failure-plans').waitFor();
    await page.unroute('**/blueprints');
    step('402 pro_required becomes a friendly upsell with a button to Plans');
    await tid('save-design-submit').click();
    await tid('save-design-done').waitFor().catch(async (e) => {
      throw new Error(`save did not finish: ${(await tid('save-design-failure-message').innerText().catch(() => '(no failure card)'))}\n${e.message}`);
    });
    step('Sandbox: built with the full palette, tested against a scenario and saved to the gallery');

    // A second design made through the API, so deleting one can be tested.
    const adaId = await userIdOf();
    const seeded = await apiAs(adaId, 'POST', '/blueprints', { title: 'Scratch design', origin: 'sandbox', graph: { nodes: [{ id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients', capacityRps: 1000000, baseLatencyMs: 0 }], edges: [] } });
    assert.equal(seeded.status, 201);

    await open(base, '/gallery');
    await tid('gallery').waitFor();
    await starts('design-title-').first().waitFor();
    assert.equal(await starts('design-title-').count(), 2);
    const mineId = (await starts('design-title-').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid').slice(13), e.textContent]))).find(([, t]) => t === 'Two-room town')[0];
    const scratchId = seeded.body.id;
    assert.match(await text(`design-status-${mineId}`), /Private/);
    await shot('06-gallery');
    await tid(`design-delete-${scratchId}`).click();
    await tid(`design-delete-yes-${scratchId}`).click();
    await tid(`design-${scratchId}`).waitFor({ state: 'detached' });
    assert.equal(await starts('design-title-').count(), 1);
    step('Gallery: designs listed with their status; one is deleted after a confirmation');

    await tid(`design-share-${mineId}`).click();
    await tid(`design-link-text-${mineId}`).waitFor();
    let link = await text(`design-link-text-${mineId}`);
    assert.match(link, new RegExp(`^${base}/shared/[A-Za-z0-9_-]{20,}$`));
    await tid(`design-copy-${mineId}`).click();
    await until(`design-message-${mineId}`, /Link copied/);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
    await shot('07-gallery-shared');
    // Stop sharing, share again.
    await page.reload({ waitUntil: 'load' });
    await tid(`design-unshare-${mineId}`).click();
    await until(`design-message-${mineId}`, /Sharing stopped/);
    await page.reload({ waitUntil: 'load' });
    await tid(`design-share-${mineId}`).click();
    await tid(`design-link-text-${mineId}`).waitFor();
    link = await text(`design-link-text-${mineId}`);
    step('Gallery: share copies a link; stop sharing and share again make a working link');

    // ---------- 3. A signed-out visitor and a remixer ----------
    page = await newUser({ signedOut: true });
    await open('', link);
    await tid('shared-title').waitFor();
    assert.equal(await text('shared-title'), 'Two-room town');
    assert.match(await text('shared-byline'), /^By Player \d+$/);
    assert.match(await text('shared-buildings'), /Kitchen/);
    await tid('shared-remix').click();
    await tid('shared-failure-sign-in').waitFor();
    await shot('08-shared-signed-out');
    step('a shared link opens signed out; Remix asks to sign in');
    await page.context().close();

    const bo = await newUser();
    page = bo;
    await open('', link);
    await tid('shared-title').waitFor();
    await tid('shared-report').click();
    await tid('shared-report-spam').click();
    await until('shared-report-done', /Thank you/);
    await tid('shared-remix').click();
    await page.waitForURL(/\/sandbox\?from=/);
    await until('build-prompt', /Opened "Remix of Two-room town"/);
    await shot('09-remix-opened');
    await prepare();
    await runIt();
    await open(base, '/gallery');
    await starts('design-title-').first().waitFor();
    assert.ok((await page.getByText('Remixed from Player').count()) === 1, 'the remix credits the author');
    await shot('10-gallery-remix');
    step('a signed-in player reports and remixes the design; the copy credits the author and opens to run');

    // ---------- 4. Seasonal event ----------
    await open(base, '/events');
    await tid('event-winter-rush').waitFor();
    assert.match(await text('event-name-winter-rush'), /Winter Rush/);
    assert.match(await tid('event-winter-rush').innerText(), /3 days left/i);
    assert.match(await tid('event-winter-rush').innerText(), /100 Bytes/);
    await shot('11-events');
    await tid('event-play-winter-rush').click();
    await tid('event-brief').waitFor();
    assert.match(await text('event-title'), /Winter rush, served live/);
    await tid('event-start').click();
    await buildShelfDesign();
    await runIt();
    assert.match(await text('result-title'), /handled/);
    await tid('event-submit').click();
    await tid('event-posted').waitFor();
    assert.match(await text('event-submit-message'), /Posted\. You are #\d+ on the event leaderboard/);
    const rank = Number(/#(\d+)/.exec(await text('event-my-rank'))[1]);
    assert.ok(rank >= 1 && rank <= 3, `rank ${rank}`);
    assert.ok((await starts('event-row-').count()) >= 3, 'Ada, Cy and me');
    assert.match(await text('event-reward-line'), /Reward earned: 100 Bytes and the winter rush badge/);
    assert.match(await tid('event-leaderboard').innerText(), /Ada/);
    await shot('12-event-posted');
    await tid('event-back').click();
    await tid('event-mine-winter-rush').waitFor();
    await tid('event-board-winter-rush').click();
    await tid('event-winter-rush-leaderboard').waitFor();
    assert.match(await tid('event-winter-rush-leaderboard').innerText(), /Ada[\s\S]*You|You[\s\S]*Ada/);
    await shot('13-event-board');
    step(`event: joined, played with its own scenario, posted (verified by the server) and ranked #${rank}`);

    // ---------- 5. Friends ----------
    page = ada;
    await open(base, '/friends');
    await tid('friend-code').waitFor();
    const code = await text('friend-code');
    assert.match(code, /^[A-Z2-9]{8}$/);
    page = bo;
    await open(base, '/friends');
    await tid('friend-add-input').fill('abc');
    await tid('friend-add').click();
    assert.match(await text('friends-message'), /shorter/);
    await tid('friend-add-input').fill(code.toLowerCase());
    await tid('friend-add').click();
    await until('friends-message', /Request sent/);
    page = ada;
    await open(base, '/friends');
    await starts('request-accept-').first().waitFor();
    await shot('14-friend-request');
    await starts('request-accept-').first().click();
    await until('friends-message', /now friends/);
    await starts('friend-remove-').first().waitFor();
    assert.match(await tid('friend-list').innerText(), /Player \d+\s+\d+ XP this week, \d+ days? streak/);
    await shot('15-friends');
    page = bo;
    await open(base, '/friends');
    await starts('friend-remove-').first().waitFor();
    assert.match(await tid('friend-list').innerText(), /Player \d+/);
    step('friends: a request by code is sent, accepted, and both sides see each other with weekly XP and streak');
    page = ada;
    await starts('friend-block-').first().click();
    await tid('block-list').waitFor();
    await shot('16-blocked');
    await starts('unblock-').first().click();
    await tid('block-list').waitFor({ state: 'detached' });
    step('friends: block and unblock');

    // ---------- 6. Guild ----------
    page = ada;
    await open(base, '/guild');
    await tid('guild-create-name').fill('Night Owls');
    await tid('guild-create').click();
    await tid('guild-name').waitFor();
    assert.equal(await text('guild-name'), 'Night Owls');
    const guildCode = await text('guild-code');
    page = bo;
    await open(base, '/guild');
    await tid('guild-join-code').fill(guildCode);
    await tid('guild-join').click();
    await tid('guild-board').waitFor();
    assert.match(await text('guild-size'), /^2 of 30 members$/);
    assert.equal(await starts('guild-row-').count(), 2);
    assert.match(await tid('guild-board').innerText(), /You[\s\S]*Owner|Owner[\s\S]*You/);
    await shot('17-guild');
    await tid('guild-leave').click();
    assert.match(await text('guild-leave-confirm'), /join again with its code/);
    await tid('guild-leave-yes').click();
    await tid('guild-join-card').waitFor();
    step('guild: created, joined by code, members board with weekly XP, left after a confirmation');

    // ---------- 7. Community reviews ----------
    page = ada;
    await open(base, '/gallery');
    await starts('design-title-').first().waitFor();
    await starts('design-review-').first().click();
    await tid(`ask-note-${mineId}`).waitFor();
    await tid(`ask-note-${mineId}`).fill('Please look at www.spam.com');
    await tid(`ask-send-${mineId}`).click();
    await tid(`ask-failure-${mineId}-message`).waitFor();
    assert.match(await text(`ask-failure-${mineId}-message`), /Links and email addresses are not allowed/);
    await tid(`ask-note-${mineId}`).fill('Is the kitchen a weak spot?');
    await tid(`ask-send-${mineId}`).click();
    await until(`ask-message-${mineId}`, /Asked/);
    page = bo;
    await open(base, '/reviews');
    await starts('open-review-').first().waitFor();
    assert.match(await text('open-card'), /Two-room town/);
    await shot('18-reviews-open');
    const requestId = await idAfter('open-review-');
    await starts('open-review-').first().click();
    for (const [c, n] of [['clarity', 4], ['scalability', 3], ['reliability', 2], ['cost', 5]]) await tid(`rate-${c}-${n}`).click();
    await tid('review-submit').click();
    assert.match(await text('review-problem'), /at least 10 characters/);
    await tid('review-text').fill('Read https://spam.example for the better answer.');
    await tid('review-submit').click();
    await tid('review-failure-message').waitFor();
    assert.match(await text('review-failure-message'), /Links and email addresses are not allowed here/);
    await shot('19-review-rejected');
    await tid('review-text').fill('One kitchen is a weak spot: add a second and a gate in front.');
    await tid('review-submit').click();
    await tid(`review-form-${requestId}`).waitFor({ state: 'detached' });
    assert.match(await tid('open-card').innerText(), /You reviewed this/);
    page = ada;
    await open(base, '/reviews');
    await starts('review-text-').first().waitFor();
    assert.match(await tid('mine-card').innerText(), /One kitchen is a weak spot/);
    assert.match(await tid('mine-card').innerText(), /Clarity 4, Scalability 3, Reliability 2, Cost 5/);
    await shot('20-reviews-mine');
    const reviewId = await idAfter('review-text-');
    await tid(`review-report-${reviewId}`).click();
    await tid(`review-report-${reviewId}-offensive`).click();
    await until(`review-report-${reviewId}-done`, /Thank you/);
    step('reviews: a link is refused in plain words, then a valid review is accepted and shows on my design; report works');

    // ---------- 8. Teams ----------
    page = ada;
    await open(base, '/teams');
    await tid('team-create-name').fill('Acme Study Group');
    await tid('team-create').click();
    await tid('team-title').waitFor();
    await tid('invite-email').fill('bo@example.com');
    await tid('invite-send').click();
    await tid('invite-failure-message').waitFor();
    assert.match(await text('invite-failure-message'), /no active plan/i);
    await fetch(`${API}/__e2e/grant-team-plan`, { method: 'POST' });
    await tid('invite-send').click();
    await tid('invite-link').waitFor();
    const inviteUrl = await text('invite-link');
    assert.match(inviteUrl, new RegExp(`^${base}/team-invite/[A-Za-z0-9_-]{20,}$`));
    assert.match(await text('invite-message'), /cannot send email yet.*only once/);
    await shot('21-team-invite');
    page = bo;
    await open('', inviteUrl);
    await tid('invite-accept').click();
    await tid('invite-joined-name').waitFor();
    assert.equal(await text('invite-joined-name'), 'You joined Acme Study Group.');
    await shot('22-team-joined');
    page = ada;
    await page.reload({ waitUntil: 'load' });
    await tid('dashboard').waitFor();
    await starts('dash-member-').first().waitFor();
    assert.equal(await starts('dash-member-').count(), 2);
    assert.match(await text('dash-members'), /Members: 2/);
    assert.match(await tid('dashboard').innerText(), /Readiness \d+ of 100/);
    await shot('23-team-dashboard');
    page = bo;
    await open(base, '/teams');
    await starts('team-open-').first().click();
    await tid('members').waitFor();
    assert.equal(await tid('dashboard').count(), 0, 'members do not get the admin dashboard');
    assert.equal(await tid('members-admin-only').count(), 1, 'members are told the list is for admins');
    step('teams: created, invite refused until a plan exists, one-time link shown, accepted, admin dashboard lists both');

    // ---------- 9. Plans for a signed-in free player ----------
    // Bo holds a seat on the team that now has a plan, so Bo has Pro through the team; nothing to upgrade.
    await open(base, '/plans');
    await until('plan-headline', /You have Stackopolis Pro/);
    assert.match(await text('plan-detail'), /Through your team/);
    assert.equal(await tid('upgrade-pro').count(), 0, 'no Upgrade button for Pro');
    await shot('24-plans-pro');
    page = await newUser();
    await open(base, '/plans');
    await until('plan-headline', /You are on the free plan/);
    const popup = page.context().waitForEvent('page');
    await page.context().route('https://checkout.example/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'checkout' }));
    await tid('upgrade-pro').click();
    const opened = await popup;
    await opened.waitForLoadState().catch(() => {});
    assert.match(opened.url(), /^https:\/\/checkout\.example\/pro/);
    await opened.close();
    await shot('25-plans-free');
    step('plans: a team seat gives Pro (no Upgrade button); a free player sees the free plan and Upgrade opens the configured checkout URL');

    // ---------- 10. Your data: export, then delete ----------
    page = await newUser();
    await open(base, '/your-data');
    await tid('export-data').waitFor();
    await page.waitForTimeout(1500);
    const userId = await userIdOf();
    const [download] = await Promise.all([page.waitForEvent('download'), tid('export-data').click()]);
    assert.match(download.suggestedFilename(), /^stackopolis-my-data-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert.equal(exported.format, 1);
    assert.ok('progress' in exported && 'blueprints' in exported, 'export holds the player\'s data');
    await until('export-message', /downloaded/);
    await shot('26-your-data');
    assert.match(await text('delete-card'), /This cannot be undone/);
    assert.match(await text('delete-card'), /gallery/);
    assert.equal(await tid('delete-account').getAttribute('aria-disabled'), 'true', 'delete is off until the phrase is typed');
    await tid('delete-confirm-input').fill('delete my account');
    assert.equal(await tid('delete-account').getAttribute('aria-disabled'), 'true', 'the phrase must match exactly');
    await tid('delete-confirm-input').fill('DELETE MY ACCOUNT');
    await tid('delete-account').click();
    await tid('deleted').waitFor();
    await shot('27-deleted');
    assert.equal((await apiAs(userId, 'GET', '/account/export')).status, 401, 'the server no longer knows this account');
    step('your data: exported as a JSON download; deleting needs the typed phrase and removes the account');

    assert.deepEqual(problems, [], 'console errors:\n' + problems.join('\n'));
    step('no console errors');
    console.log('COMMUNITY E2E PASSED');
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
