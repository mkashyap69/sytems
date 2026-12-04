// Second e2e pass: the web app built WITH sync configured (fake auth, no cloud backend) against a tiny local server that
// implements the sync contract using services/api's handler and its in-memory repository.
// Proves: events reach the server, every id is a UUID, nothing is sent twice, a guest upgrade keeps the user id.
// Run with: pnpm --filter @stackopolis/app e2e:sync   (builds its own export into dist-sync)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createSyncRequestHandler, InMemoryRepository } from '@stackopolis/api';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const APP = path.resolve(__dirname, '..');
const DIST = path.join(APP, 'dist-sync');
const SYNC_PORT = 54329;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };

const repo = new InMemoryRepository();
/** Event ids per POST, in arrival order, with the user that sent them. */
const posts: { userId: string; ids: string[] }[] = [];

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };

const handler = createSyncRequestHandler({
  repo,
  now: () => Date.now(),
  async authenticate(authorization) {
    const m = /^Bearer fake\.(.+)$/.exec(authorization ?? '');
    return m ? m[1]! : null;
  },
});

function listen(server: http.Server, port: number): Promise<void> {
  return new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
}

function startSyncServer(): http.Server {
  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    // Profile previews the league; this server only knows sync, so the player is simply not in one.
    if (req.method === 'GET' && new URL(req.url ?? '/', 'http://x').pathname === '/league') {
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ optedIn: false, weekStart: '2026-01-05', tier: null, tierName: null, standings: [], me: null, promoteCount: 0, demoteCount: 0 }));
      return;
    }
    const r = new Request(`http://x${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'POST' ? body : undefined });
    const out = await handler(r);
    if (req.method === 'POST' && out.status === 200) {
      const m = /^Bearer fake\.(.+)$/.exec(req.headers.authorization ?? '');
      const parsed = JSON.parse(body.toString()) as { events: { id: string }[] };
      posts.push({ userId: m![1]!, ids: parsed.events.map((e) => e.id) });
    }
    res.writeHead(out.status, { ...CORS, 'content-type': 'application/json' }).end(await out.text());
  });
  return server;
}

function startStatic(): Promise<{ server: http.Server; base: string }> {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    let file = path.join(DIST, url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` })));
}

async function until<T>(what: string, fn: () => T | Promise<T>, ms = 20_000): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Plays the open level generically: tap through, answer whatever is asked, stop on the finish screen. */
async function playToFinish(page: Page): Promise<void> {
  const tid = (id: string) => page.locator(`[data-testid="${id}"]`);
  await tid('beat-label').waitFor();
  for (let guard = 0; guard < 300 && (await tid('finish').count()) === 0; guard++) {
    if ((await tid('advance').count()) > 0) await tid('advance').first().click();
    else if ((await tid('retry').count()) > 0) await tid('retry').click();
    else if ((await tid('check').count()) > 0 && (await tid('check').getAttribute('aria-disabled')) !== 'true') await tid('check').click();
    else if ((await page.locator('[data-testid^="step-"]').count()) > 0) {
      const ids = await page.locator('[data-testid^="step-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.slice(5))));
      await tid(`step-${Math.min(...ids)}`).click();
    } else if ((await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').count()) > 0) await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').first().click();
    else if ((await tid('option-0').count()) > 0) await tid('option-0').click();
    else if ((await tid('duel-0').count()) > 0) await tid('duel-0').click();
    await page.waitForTimeout(60);
  }
  await tid('finish').waitFor();
}

const allSentIds = () => posts.flatMap((p) => p.ids);

describe('web app with sync configured (fake auth, local sync server)', () => {
  const servers: http.Server[] = [];
  let browser: Browser;
  let page: Page;
  let base = '';
  const problems: string[] = [];
  const tid = (id: string) => page.locator(`[data-testid="${id}"]`);

  beforeAll(async () => {
    if (!process.env.E2E_SKIP_BUILD) {
      // --clear: Expo inlines EXPO_PUBLIC_* at transform time, so do not reuse a cache from a build without them.
      execSync('npx expo export --platform web --output-dir dist-sync --clear', {
        cwd: APP,
        stdio: 'inherit',
        env: { ...process.env, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_API_URL: `http://127.0.0.1:${SYNC_PORT}` },
      });
    }
    const sync = startSyncServer();
    await listen(sync, SYNC_PORT);
    servers.push(sync);
    const s = await startStatic();
    servers.push(s.server);
    base = s.base;
    browser = await chromium.launch();
    page = await (await browser.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`console: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  });

  afterAll(async () => {
    await browser?.close();
    for (const s of servers) s.close();
  });

  it('sends onboarding events, a played level and a guest upgrade without ever resending an event', async () => {
    await page.goto(base + '/onboarding', { waitUntil: 'load' });
    await tid('onboarding').waitFor();
    for (let i = 0; i < 5; i++) await tid('onb-skip').click();
    await tid('start-session').waitFor();

    // The first flush on start sends the timezone; finishing onboarding flushes the rest.
    await until('first sync', () => [...repo.events.values()].some((r) => r.event.type === 'OnboardingCompleted'));
    const types = () => [...repo.events.values()].map((r) => r.event.type);
    expect(types()).toContain('OnboardingCompleted');
    expect(types()).toContain('TimezoneChanged');

    // Play the first level generically: tap through, answer whatever is asked.
    await tid('start-session').click();
    await playToFinish(page);
    // Finishing a level flushes straight away.
    await until('level synced', () => types().includes('LevelCompleted'));
    await tid('back-to-town').click();

    // Profile: synced, and the player is still the same fake guest user.
    await tid('tab-profile').click();
    await until('Synced status', async () => /^Synced/.test(await tid('sync-status').innerText()));
    const guestId = posts[0]!.userId;
    expect(posts.every((p) => p.userId === guestId)).toBe(true);

    // Upgrade the guest with email + password: same user id, nothing resent.
    const before = allSentIds().length;
    await tid('account-email').fill('player@example.com');
    await tid('account-password').fill('correct horse battery');
    await tid('save-password').click();
    await tid('account-card').waitFor();
    expect(await tid('account-email-shown').innerText()).toBe('player@example.com');
    await until('upgrade flush settled', async () => /^Synced/.test(await tid('sync-status').innerText()));
    expect(allSentIds().length).toBe(before); // everything was already on the server: no event goes out twice
    expect(posts.every((p) => p.userId === guestId)).toBe(true);

    // A change made now waits for the next flush; the next app start sends it, and only it.
    await tid('goal-15').click();
    const afterGoal = allSentIds().length;
    await page.reload({ waitUntil: 'load' });
    await tid('sync-status').waitFor();
    await until('goal change synced on the next start', () =>
      [...repo.events.values()].some((r) => r.event.type === 'DailyGoalChanged' && (r.event as { dailyGoalMinutes?: number }).dailyGoalMinutes === 15),
    );
    expect(allSentIds().length).toBeGreaterThan(afterGoal);
    // Reloading the instant the server has the event can beat the client recording the acknowledgement, which would resend the
    // event on purpose (the server ignores repeats). Wait for the client to show nothing pending before the next start.
    await until('goal change acknowledged', async () => /^Synced/.test(await tid('sync-status').innerText()));
    await page.reload({ waitUntil: 'load' });
    await tid('sync-status').waitFor();
    await new Promise((r) => setTimeout(r, 1500));

    const sent = allSentIds();
    expect(new Set(sent).size).toBe(sent.length); // no duplicates across every request
    expect(sent.every((id) => UUID.test(id))).toBe(true);
    // After the upgrade the log lives in the member's own slot, named by the (unchanged) user id.
    const local = (await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), `stackopolis.progress.events.v1.u.${guestId}`)) as { id: string }[];
    expect(local.length).toBeGreaterThan(0);
    for (const e of local) expect(repo.events.has(`${guestId}:${e.id}`)).toBe(true); // the server has the whole local log
    expect(problems).toEqual([]);
  });

  it('signing in to a different account swaps the local log and the outbox: nothing crosses between accounts', async () => {
    // A fresh browser profile, because the fake auth keeps its accounts in memory and the first test reloads the page.
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
    const p = await ctx.newPage();
    const t = (id: string) => p.locator(`[data-testid="${id}"]`);
    const errors: string[] = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const profileXp = async () => {
      await t('tab-profile').click();
      await t('profile-xp').waitFor();
      return Number(/^(\d+) XP/.exec(await t('profile-xp').innerText())![1]);
    };
    const skipOnboarding = async () => {
      await t('onboarding').waitFor();
      for (let i = 0; i < 5; i++) await t('onb-skip').click();
      await t('start-session').waitFor();
    };
    const slotIds = (key: string) =>
      p.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '[]') as { id: string; type: string }[]).filter((e) => e.type === 'LevelCompleted').map((e) => e.id), key);
    const keys = () => p.evaluate(() => Object.keys(localStorage));

    // Account B: made from a first guest who only finished onboarding (so B has no XP).
    await p.goto(base + '/onboarding', { waitUntil: 'load' });
    await skipOnboarding();
    await t('tab-profile').click();
    await t('account-email').fill('b@example.com');
    await t('account-password').fill('password-for-b');
    await t('save-password').click();
    await t('account-card').waitFor();
    const bUser = (await until('B user', () => posts.at(-1)?.userId))!;
    const xpB = await profileXp();

    // Sign out and continue as a new guest, who plays a level and earns XP.
    await t('sign-out').click();
    await t('continue-guest').click();
    await t('tab-home').click();
    await skipOnboarding();
    await t('start-session').click();
    await playToFinish(p);
    await t('back-to-town').click();
    const xpGuest = await profileXp();
    expect(xpGuest).toBeGreaterThan(xpB);
    const guestLevelIds = await slotIds('stackopolis.progress.events.v1');
    expect(guestLevelIds).toHaveLength(1);
    await until('guest level synced', () => allSentIds().includes(guestLevelIds[0]!));
    const guestUser = posts.find((x) => x.ids.includes(guestLevelIds[0]!))!.userId;
    expect(guestUser).not.toBe(bUser);
    // Both players finished onboarding with the same fixed event names: neither copy may be dropped as a duplicate.
    await until('both onboarded on the server', () => repo.states.get(bUser)?.settings.onboarded === true && repo.states.get(guestUser)?.settings.onboarded === true);
    expect(repo.states.get(bUser)?.settings.onboarded).toBe(true);
    expect(repo.states.get(guestUser)?.settings.onboarded).toBe(true);

    // Sign in to B on this device, straight from the guest's Profile.
    await t('show-signin').click();
    await t('signin-email').fill('b@example.com');
    await t('signin-password').fill('password-for-b');
    await t('signin-go').click();
    await t('account-card').waitFor();
    expect(await profileXp()).toBe(xpB); // B's own XP, not the guest's
    await new Promise((r) => setTimeout(r, 1500)); // give any wrong flush time to happen
    expect(posts.filter((x) => x.userId === bUser).flatMap((x) => x.ids)).not.toContain(guestLevelIds[0]);
    expect(await slotIds(`stackopolis.progress.events.v1.u.${bUser}`)).toEqual([]);
    expect(await keys()).toContain('stackopolis.progress.events.v1'); // the guest log is kept, only not shown

    // Sign out and continue as a guest: the guest's progress is back.
    await t('sign-out').click();
    await t('continue-guest').click();
    expect(await profileXp()).toBe(xpGuest);
    expect(await slotIds('stackopolis.progress.events.v1')).toEqual(guestLevelIds);
    await until('settled', async () => /^Synced/.test(await t('sync-status').innerText()));
    expect(posts.filter((x) => x.userId === bUser).flatMap((x) => x.ids)).not.toContain(guestLevelIds[0]);
    expect(errors).toEqual([]);
    await ctx.close();
  });
  it('restores progress on a new device: a fresh browser signs into the same account and sees the same XP and levels', async () => {
    const readXp = async (p: Page) => {
      await p.locator('[data-testid="tab-profile"]').last().click();
      await p.locator('[data-testid="profile-xp"]').waitFor();
      return Number(/^(\d+) XP/.exec(await p.locator('[data-testid="profile-xp"]').innerText())![1]);
    };
    const skipOnboarding = async (p: Page) => {
      await p.locator('[data-testid="onboarding"]').waitFor();
      for (let i = 0; i < 5; i++) await p.locator('[data-testid="onb-skip"]').click();
      await p.locator('[data-testid="start-session"]').waitFor();
    };

    // Device A: play a level, then save the progress under an email account.
    const ctxA = await browser.newContext({ viewport: { width: 1100, height: 800 } });
    const a = await ctxA.newPage();
    const errors: string[] = [];
    a.on('pageerror', (e) => errors.push(`A: ${e.message}`));
    await a.goto(base + '/onboarding', { waitUntil: 'load' });
    await skipOnboarding(a);
    await a.locator('[data-testid="start-session"]').click();
    await playToFinish(a);
    await a.locator('[data-testid="back-to-town"]').click();
    await a.locator('[data-testid="tab-profile"]').last().click();
    await until('A synced before saving', async () => /^Synced/.test(await a.locator('[data-testid="sync-status"]').innerText()));
    await a.locator('[data-testid="account-email"]').fill('device@example.com');
    await a.locator('[data-testid="account-password"]').fill('password-for-device');
    await a.locator('[data-testid="save-password"]').click();
    await a.locator('[data-testid="account-card"]').waitFor();
    const level = await until('level on the server', () => [...repo.events.values()].map((r) => r.event).find((e) => e.type === 'LevelCompleted') as { levelId: string } | undefined);
    await until('A synced', async () => /^Synced/.test(await a.locator('[data-testid="sync-status"]').innerText()));
    const xpA = await readXp(a);
    expect(xpA).toBeGreaterThan(0);
    const levelsA = await a.locator('[data-testid="profile-levels"]').innerText();
    const directory = await a.evaluate(() => localStorage.getItem('stackopolis.fakeauth.accounts.v1'));
    expect(directory).toContain('device@example.com');
    const aUser = posts.at(-1)!.userId;

    await until('A settled', async () => /^Synced/.test(await a.locator('[data-testid="sync-status"]').innerText()));
    await new Promise((r) => setTimeout(r, 800));
    const sentBefore = posts.filter((x) => x.userId === aUser).length;

    // Device B: a brand new browser profile (no local progress). The account directory stands in for the auth server.
    const ctxB = await browser.newContext({ viewport: { width: 1100, height: 800 } });
    await ctxB.addInitScript((dir: string) => localStorage.setItem('stackopolis.fakeauth.accounts.v1', dir), directory!);
    const b = await ctxB.newPage();
    b.on('pageerror', (e) => errors.push(`B: ${e.message}`));
    await b.goto(base + '/onboarding', { waitUntil: 'load' });
    await skipOnboarding(b);
    expect(await readXp(b)).toBe(0); // a new device starts empty as a guest
    await b.locator('[data-testid="show-signin"]').click();
    await b.locator('[data-testid="signin-email"]').fill('device@example.com');
    await b.locator('[data-testid="signin-password"]').fill('password-for-device');
    await b.locator('[data-testid="signin-go"]').click();
    await b.locator('[data-testid="account-card"]').waitFor();
    await until('B shows the restored XP', async () => (await b.locator('[data-testid="profile-xp"]').innerText()).startsWith(`${xpA} XP`));
    expect(await b.locator('[data-testid="profile-levels"]').innerText()).toBe(levelsA);
    await until('restoring finished', async () => (await b.locator('[data-testid="restoring"]').count()) === 0);

    // The same level shows as completed on the Path, and it is saved in B's own member slot.
    await b.locator('[data-testid="tab-town"]').last().click();
    await b.locator('[data-testid="city-seg-path"]').last().click();
    await until('level completed on B', async () => /Completed|Tested out/.test(await b.locator(`[data-testid="status-${level.levelId}"]`).innerText()));
    const slot = (await b.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), `stackopolis.progress.events.v1.u.${aUser}`)) as { type: string }[];
    expect(slot.some((e) => e.type === 'LevelCompleted')).toBe(true);
    // Restoring sends nothing that the server already has.
    await new Promise((r) => setTimeout(r, 1000));
    // The restore only reads: the account's own sends are the same count as before device B signed in.
    expect(posts.filter((x) => x.userId === aUser).length).toBe(sentBefore);
    expect(errors).toEqual([]);
    await ctxA.close();
    await ctxB.close();
  });
});
