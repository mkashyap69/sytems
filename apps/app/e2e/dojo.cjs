// End-to-end for the Interview Dojo, the new mission types and Fast-Track Gates, on web in headless Chromium.
//  A. Plain export (no backend):
//     1. play the example level (practice-window-under-load) through all five new beats: Follow Pip, Speed Round, Config Puzzle,
//        Spot the Flaw, Estimation Sprint, and see the stars and the recorded answers
//     2. the URL shortener drill through the seven doors, scorecard and model answers, and the Profile readiness
//     3. the Estimation Gym
//     4. a failed Fast-Track Gate (nothing recorded), then a passed W0 gate and W0 marked tested out on the Path
//     5. the AI mock interview as a guest ("Sign in") and the pro-gate note
//     6. onboarding with the adaptive placement path
//  B. Fake-auth export against a local server (services/api's real AI handler with a scripted FakeLlmClient):
//     a free player takes a turn and gets a scorecard, then hits the daily allowance; a second player sees Wren unavailable
//     (fallback); a third goes offline and retries.
// Run with: pnpm --filter @stackopolis/app e2e:dojo   (after build:web; it builds its own export, dist-dojo, with fake auth and a
// local API URL, unless E2E_SKIP_BUILD is set).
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
const AUTH = path.join(APP, 'dist-dojo');
const SHOTS = path.join(APP, 'e2e-screenshots');
const PORT = Number(process.env.DOJO_PORT ?? 54371);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };
const CONTENT = JSON.parse(fs.readFileSync(path.join(APP, 'generated', 'content.json'), 'utf8'));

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
  const child = spawn(process.execPath, [tsx, path.join(__dirname, 'dojo-server.ts')], { cwd: APP, env: { ...process.env, DOJO_PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      if (/READY \d+/.test(buf)) resolve(child);
    });
    child.on('exit', (code) => reject(new Error(`dojo server exited early (${code})`)));
  });
}

// The Dojo opens after World 3 (see features/dojo/unlock.ts), so a seeded player has finished every W3 level when the content has that world.
const w3Done = () =>
  Object.keys(CONTENT.level ?? {})
    .filter((id) => CONTENT.level[id].world === 'w3')
    .map((levelId) => ({ id: crypto.randomUUID(), at: Date.now() - 86_000_000, type: 'LevelCompleted', levelId, stars: 2, xp: 40 }));
const onboarded = () => [{ id: crypto.randomUUID(), at: Date.now() - 86_400_000, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 }, ...w3Done()];

async function main() {
  assert.ok(fs.existsSync(path.join(PLAIN, 'index.html')), 'run build:web first');
  if (!process.env.E2E_SKIP_BUILD) {
    execSync('npx expo export --platform web --output-dir dist-dojo --clear', {
      cwd: APP,
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_SYNC_URL: `http://127.0.0.1:${PORT}` },
    });
  }
  assert.ok(fs.existsSync(path.join(AUTH, 'index.html')), 'dist-dojo is missing');
  fs.mkdirSync(SHOTS, { recursive: true });

  const api = await startApi();
  const plainServer = await serve(PLAIN);
  const authServer = await serve(AUTH);
  const plainBase = `http://127.0.0.1:${plainServer.address().port}`;
  const authBase = `http://127.0.0.1:${authServer.address().port}`;
  const browser = await chromium.launch();
  const problems = [];
  const watch = (page) => {
    page.on('console', (m) => {
      // A 429 (daily allowance) and the offline retry are answered on purpose; the browser logs failed requests as errors.
      if (m.type() === 'error' && !/status of 429|Failed to load resource|net::ERR/.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  };
  const step = (msg) => console.log(`  ok  ${msg}`);
  let page;
  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `dojo-${name}.png`) });
  const text = async (id) => (await tid(id).innerText()).trim();
  const label = async () => (await tid('beat-label').innerText()).trim();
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
  const newContext = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 }, timezoneId: 'UTC', ...opts });
    if (opts.seed !== false)
      await ctx.addInitScript((seed) => {
        const key = 'stackopolis.progress.events.v1';
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
      }, onboarded());
    return ctx;
  };
  const enabled = async (id) => {
    await tid(id).waitFor();
    await page.waitForFunction((t) => document.querySelector(`[data-testid="${t}"]`)?.getAttribute('aria-disabled') !== 'true', id);
  };

  try {
    // ---------- A1. The example level, all five new beats ----------
    {
      const ctx = await newContext();
      page = await ctx.newPage();
      watch(page);
      await page.goto(plainBase + '/level/w2.practice-window-under-load?dev=1', { waitUntil: 'load' });
      await tid('beat-label').waitFor();
      assert.match(await label(), /^1 of 7/);
      while (!/^2 of 7/.test(await label())) {
        await tid('advance').first().click();
        await page.waitForTimeout(40);
      }

      // Follow Pip: a wrong pick at the Kitchen, right everywhere else.
      assert.match(await label(), /Ride along with Pip/);
      assert.match(await text('fp-request'), /READ request/);
      await tid('fp-diagram').waitFor();
      await shot('level-1-follow-pip');
      await tid('fp-option-hostgate').click();
      assert.match(await text('fp-next-result'), /^Right/);
      await tid('fp-next-hop').click();
      await tid('fp-option-kitchen').click();
      await tid('fp-latency-21').click();
      assert.match(await text('fp-latency-result'), /Right: about 21 ms so far/);
      await tid('fp-next-hop').click();
      await tid('fp-option-storeroom').click(); // wrong: the Kitchen asks the shelf first
      await tid('fp-latency-34').click();
      assert.match(await text('fp-next-result'), /Not quite: the next stop is the Ready shelf/);
      await shot('level-2-follow-pip-feedback');
      await tid('fp-next-hop').click();
      assert.match(await text('fp-question'), /The shelf has a copy/);
      assert.match(await text('fp-summary'), /You got 4 of 5 right/);
      await tid('advance').click();
      step('Follow Pip: hop by hop, a wrong pick explained, the latency so far checked, 4 of 5 right');

      // Speed Round: Name it.
      assert.match(await label(), /^3 of 7/);
      await tid('sr-start').waitFor();
      assert.match(await text('sr-rules'), /5 quick questions, 45 seconds/);
      await tid('sr-start').click();
      await tid('sr-clock').waitFor();
      assert.match(await text('sr-clock'), /Time left 0:4\d/);
      for (const t of ['sr-true', 'sr-false', 'sr-choice-1', 'sr-true', 'sr-choice-1']) await tid(t).click();
      await tid('sr-result').waitFor();
      assert.match(await text('sr-score'), /5 of 5 right \(100%\)/);
      const pts = /(\d+) points: 500 for answers \+ (\d+) time bonus/.exec(await text('sr-points'));
      assert.ok(pts && Number(pts[2]) > 0, 'finishing early earns a time bonus');
      await shot('level-3-speed-round');
      await tid('advance').click();
      step(`Speed Round: timer, five quick items, 500 points plus a ${pts[2]} point time bonus`);

      // Config Puzzle: Play. The starting settings fail; fix them.
      assert.match(await label(), /^4 of 7/);
      await enabled('cfg-run');
      await tid('cfg-run').click();
      await tid('cfg-result').waitFor();
      assert.match(await text('cfg-result'), /Not there yet/);
      assert.match(await text('cfg-goal-0'), /Missed|Met/);
      assert.match(await text('cfg-result'), /Missed: /);
      await shot('level-4-config-fail');
      await tid('cfg-retry').click();
      await tid('cfg-shelf-life-2').click();
      await tid('cfg-cooks-2').click();
      assert.match(await text('cfg-changed'), /2 of 2 controls changed/);
      await tid('cfg-run').click();
      await tid('cfg-result').waitFor();
      assert.match(await text('cfg-result'), /Every goal met/);
      assert.doesNotMatch(await text('cfg-result'), /Missed: /);
      await shot('level-5-config-pass');
      await tid('advance').click();
      step('Config Puzzle: the first settings fail the goals, retry with a longer shelf life and more cooks, every goal met');

      // Spot the Flaw: Break it. The three flaws plus a decoy.
      assert.match(await label(), /^5 of 7/);
      assert.match(await text('sf-vex'), /Two buildings, no waste/);
      for (const k of ['node:kitchen', 'node:storeroom', 'edge:kitchen>storeroom', 'node:client']) await tid(`sf-suspect-${k}`).click();
      await shot('level-6-spot-picks');
      await tid('sf-reveal').click();
      await tid('sf-results').waitFor();
      assert.match(await text('sf-score'), /You found 3 of 3 flaws, and 1 pick was not a flaw/);
      assert.match(await text('sf-flaw-one-kitchen'), /Found[\s\S]*If the one kitchen closes[\s\S]*Real term: Single point of failure[\s\S]*Fix: Add a second kitchen/);
      assert.match(await text('sf-wrong-node:client'), /Customers are not part of the design you control/);
      await shot('level-7-spot-reveal');
      await tid('advance').click();
      step('Spot the Flaw: three flaws revealed plain, then real, then the fix; the decoy counted as a wrong pick');

      // Estimation Sprint: Choose. The slider moves; one answer is 4x too high.
      assert.match(await label(), /^6 of 7/);
      await tid('est-peak-qps-up').click();
      assert.notEqual(await tid('est-peak-qps-input').inputValue(), '', 'Higher sets a value on the slider');
      await tid('est-avg-qps-input').fill('464');
      await tid('est-peak-qps-input').fill('0.35k');
      await tid('es-check').click();
      assert.match(await text('es-avg-qps-feedback'), /Too high by about 4x/);
      assert.match(await text('es-peak-qps-feedback'), /Full credit/);
      assert.match(await text('es-score'), /1 of 2 in the right range/);
      await shot('level-8-estimation');
      await tid('advance').click();
      step('Estimation Sprint: slider and typed numbers, "too high by about 4x", steps shown');

      // Pocket it, then the finish.
      for (let i = 0; i < 6 && (await tid('finish').count()) === 0; i++) {
        if ((await tid('advance').count()) > 0) await tid('advance').first().click();
        await page.waitForTimeout(80);
      }
      await tid('finish').waitFor();
      const stars = await tid('finish-stars').getAttribute('aria-label');
      assert.equal(stars, '1 of 3 stars', 'three beats with a slip (Follow Pip, Config Puzzle, Spot the Flaw, Estimation) are more than one retry');
      await shot('level-9-finish');
      const ev = await eventsOf();
      const answered = ev.filter((e) => e.type === 'BeatAnswered');
      assert.ok(answered.length >= 5 + 5 + 2 + 4 + 2, `a BeatAnswered per scored item (got ${answered.length})`);
      assert.ok(answered.some((e) => !e.correct) && answered.some((e) => e.correct));
      assert.ok(answered.some((e) => e.conceptId === 'requests-per-second'), 'speed items count toward their own concept');
      assert.equal(ev.filter((e) => e.type === 'LevelCompleted' && e.levelId === 'w2.practice-window-under-load').length, 1);
      step(`level finished with 1 star; ${answered.length} BeatAnswered recorded`);
      await ctx.close();
    }

    // ---------- A2 to A5 in one player's session ----------
    const ctx = await newContext();
    page = await ctx.newPage();
    watch(page);
    await page.goto(plainBase + '/', { waitUntil: 'load' });
    await tid('start-session').waitFor();
    await tid('open-dojo').click();
    await tid('dojo-home').waitFor();
    await tid('dojo-drill-dojo.url-shortener').waitFor();
    assert.match(await text('dojo-readiness-overall'), /^0%: Just starting/);
    await shot('home');
    step('Home opens the Dojo: the drill, the gym and Wren, and readiness starts at 0%');

    // ---- the URL shortener drill ----
    await tid('dojo-drill-dojo.url-shortener').click();
    await tid('drill').waitFor();
    const drill = CONTENT.dojoDrill['dojo.url-shortener'];
    for (const door of drill.doors) {
      assert.match(await text('drill-door-title'), new RegExp(`Door ${door.door} of 7: ${door.name}`));
      assert.equal(await text('drill-prompt'), door.prompt);
      if (door.door === 1) await shot('drill-1-write');
      await tid('drill-notes').fill(`My notes for ${door.name}: ${door.modelAnswer[0]}`);
      await tid('drill-done-writing').click();
      assert.match(await text('drill-notes-recap'), new RegExp(`My notes for ${door.name}`));
      // Doors 1 to 4 covered fully; door 5 not at all; doors 6 and 7 only the first item.
      const ids = door.door <= 4 ? door.checklist.map((c) => c.id) : door.door === 5 ? [] : [door.checklist[0].id];
      for (const id of ids) await tid(`drill-check-${id}`).click();
      if (door.door === 1) await shot('drill-2-assess');
      await tid('drill-next').click();
    }
    await tid('drill-summary').waitFor();
    assert.match(await text('drill-door-1-score'), /^3 of 3: Strong/);
    assert.match(await text('drill-door-5-score'), /^0 of 3: Skipped/);
    assert.match(await text('drill-readiness'), /^\d+%: /);
    for (const door of drill.doors) {
      const model = await text(`drill-model-${door.door}`);
      assert.match(model, /Model answer outline/);
    }
    await tid('drill-model-1-toggle').click(); // model answers sit in a collapsible panel
    assert.match(await text('drill-door-1'), new RegExp(drill.doors[0].modelAnswer[0].slice(0, 25).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await shot('drill-3-scorecard');
    const readyText = await text('drill-readiness');
    const readyPct = Number(/^(\d+)%/.exec(readyText)[1]);
    const scored = (await eventsOf()).filter((e) => e.type === 'InterviewScored');
    assert.equal(scored.length, 1, 'one InterviewScored for the drill');
    assert.deepEqual(scored[0].conceptIds, ['drill:dojo.url-shortener']);
    assert.ok(Math.abs(scored[0].score * 100 - readyPct) <= 1);
    step(`URL shortener drill through the seven doors: ${readyText}, model answers shown, InterviewScored recorded`);
    await tid('drill-done').click();
    await tid('dojo-home').waitFor();
    assert.match(await text('dojo-readiness-overall'), /^\d+%: /);
    assert.match(await text('dojo-best-dojo.url-shortener'), new RegExp(`Best drill: ${readyPct}%`));
    assert.match(await text('dojo-drill-card-dojo.url-shortener'), /Your readiness on this system: \d+%/);

    // ---- Profile readiness ----
    await page.goto(plainBase + '/profile', { waitUntil: 'load' });
    await tid('profile-readiness').waitFor();
    assert.match(await text('readiness-dojo.url-shortener'), /URL shortener: \d+% ready/);
    assert.ok(Number(/(\d+)%/.exec(await text('readiness-overall'))[1]) > 0);
    await shot('profile-readiness');
    step('Profile shows overall and per-system readiness from the drill');

    // ---- the Estimation Gym ----
    await page.goto(plainBase + '/dojo', { waitUntil: 'load' });
    await tid('dojo-gym-dojo.estimation-gym-1').click();
    await tid('gym').waitFor();
    const gym = CONTENT.estimationDrill['dojo.estimation-gym-1'];
    for (const [i, item] of gym.items.entries()) {
      assert.equal(await text('gym-scenario'), item.scenario);
      assert.match(await text('gym-count'), new RegExp(`${i + 1} of ${gym.items.length}`));
      await tid(`est-${item.id}-input`).fill(String(i === 0 ? item.answer * 1000 : item.answer));
      await tid('gym-check').click();
      if (i === 0) {
        assert.match(await text('gym-feedback'), /Too high by about 3 orders of magnitude/);
        await shot('gym-1-feedback');
      } else assert.match(await text('gym-feedback'), /FULL CREDIT/);
      await tid('gym-next').click();
    }
    await tid('gym-summary').waitFor();
    assert.equal(await text('gym-full'), `${gym.items.length - 1} of ${gym.items.length} in the right range.`);
    assert.ok(await tid('gym-numbers').count());
    assert.ok(await tid('gym-weakest').count(), 'the weakest kind of sum is named');
    await shot('gym-2-summary');
    assert.ok((await eventsOf()).some((e) => e.type === 'InterviewScored' && e.conceptIds[0] === 'gym:dojo.estimation-gym-1'));
    step('Estimation Gym: a log-scale guess per sum, "too high by about 3 orders of magnitude", summary and numbers to remember');

    // ---- Fast-Track Gate: fail once, then pass ----
    const gate = CONTENT.gate['gate.w0'];
    const answerGate = async (right) => {
      for (const q of gate.questions) {
        await tid('gate-progress').waitFor();
        if (q.kind === 'trueFalse') await tid(`gq-${(q.answer === right) ? 'true' : 'false'}`).click();
        else if (q.kind === 'quiz') await tid(`gq-choice-${right ? q.answerIndex : (q.answerIndex + 1) % q.choices.length}`).click();
        else {
          await tid(`est-gq-${q.id}-input`).fill(String(right ? q.answer : q.answer * 1000));
          await tid('gq-answer').click();
        }
      }
    };
    await page.goto(plainBase + '/path', { waitUntil: 'load' });
    await tid('testout-world-w0').waitFor();
    assert.equal(await tid('tested-out-w0').count(), 0);
    await shot('path-1-before');
    await tid('testout-world-w0').click();
    await tid('gate').waitFor();
    await answerGate(false);
    await tid('gate-result').waitFor();
    assert.equal(await text('gate-verdict'), 'Not this time');
    assert.ok(await tid('gate-review').count());
    assert.equal((await eventsOf()).filter((e) => e.type === 'ChapterTestedOut').length, 0, 'a failed gate records nothing');
    await shot('gate-1-failed');
    await tid('gate-again').click();
    await tid('gate').waitFor();
    await answerGate(true);
    await tid('gate-result').waitFor();
    assert.equal(await text('gate-verdict'), 'Tested out');
    assert.match(await text('gate-feedback'), /Passed with 100%/);
    await shot('gate-2-passed');
    const tested = (await eventsOf()).filter((e) => e.type === 'ChapterTestedOut');
    assert.deepEqual(tested.map((e) => e.chapterId).sort(), ['counting-things', 'going-live', 'inside-the-machine', 'what-is-a-system']);
    await tid('gate-done').click();
    await tid('tested-out-w0').waitFor();
    assert.match(await text('status-w0.order-slip'), /Tested out/);
    assert.doesNotMatch(await text('status-w0.lemonade-online'), /Tested out/, 'the capstone is never skipped');
    assert.equal(await tid('testout-world-w0').count(), 0, 'no Test out button once tested out');
    await shot('path-2-tested-out');
    step('Fast-Track Gate: a miss records nothing, a pass marks W0 tested out on the Path (the capstone stays to play)');

    // ---- AI interview as a guest ----
    await page.goto(plainBase + '/dojo/interview/url-shortener', { waitUntil: 'load' });
    await tid('ai-intro').waitFor();
    assert.match(await text('ai-plan-note'), /Sign in to start a mock interview/);
    await tid('ai-start').click();
    await tid('ai-problem-guest').waitFor();
    assert.match(await text('ai-problem-body'), /Seven Doors drills work without one/);
    await shot('ai-0-guest');
    await tid('ai-use-drill').click();
    await tid('drill').waitFor();
    step('mock interview as a guest: "Sign in to meet Wren", with the drill as the way to practice offline');
    await ctx.close();

    // ---- Onboarding with adaptive placement ----
    {
      const c2 = await newContext({ seed: false });
      page = await c2.newPage();
      watch(page);
      await page.goto(plainBase + '/', { waitUntil: 'load' });
      await tid('onboarding').waitFor();
      await tid('onb-next').click(); // hook
      await tid('onb-why-curious').click();
      await tid('onb-next').click();
      await tid('onb-next').click(); // goal
      assert.match(await text('onb-step'), /Step 4 of 5/);
      const asked = [];
      const askedPositions = [];
      while ((await tid('placement-result').count()) === 0) {
        await tid('gq-prompt').waitFor();
        const prompt = await text('gq-prompt');
        const q = gate_questions().find((x) => (x.kind === 'trueFalse' ? x.statement : x.prompt) === prompt);
        assert.ok(q, `placement asks a gate question (${prompt})`);
        askedPositions.push(placementPosition(q));
        // Question ids repeat across gates (q1 in every gate); the prompt is what tells two questions apart.
        asked.push(prompt);
        const n = asked.length;
        if (n === 3) await shot('onb-placement-question');
        if (q.kind === 'trueFalse') await tid(q.answer ? 'gq-true' : 'gq-false').click();
        else if (q.kind === 'quiz') await tid(`gq-choice-${q.answerIndex}`).click();
        else {
          await tid(`est-gq-${q.id}-input`).fill(String(q.answer));
          await tid('gq-answer').click();
        }
        await page.waitForFunction((k) => !!document.querySelector('[data-testid="placement-result"]') || new RegExp(`Question ${k + 1} of`).test(document.querySelector('[data-testid="placement-progress"]')?.textContent ?? ''), n);
        assert.ok(n <= 10);
      }
      assert.ok(asked.length >= 6 && asked.length <= 10, `6 to 10 adaptive questions (asked ${asked.length})`);
      assert.equal(new Set(asked).size, asked.length, 'no question twice');
      assert.match(await text('placement-result'), /WE SUGGEST STARTING AT/);
      await shot('onb-placement-result');
      await tid('onb-next').click();
      assert.match(await text('onb-step'), /Step 5 of 5/);
      await tid('onb-remind-none').click();
      await tid('onb-finish').click();
      await tid('start-session').waitFor();
      const placed = (await eventsOf()).filter((e) => e.type === 'PlacementCompleted');
      assert.equal(placed.length, 1);
      // Every answer was right, so placement starts one chapter past the furthest chapter it asked about (packages/dojo recommendStart).
      const chapters = placementChapters();
      const expected = chapters[Math.min(chapters.length - 1, Math.max(...askedPositions) + 1)];
      assert.equal(placed[0].worldId, expected.worldId, 'placed in the world after the furthest question answered right');
      assert.equal(placed[0].chapterId, expected.chapterId, 'placed in the chapter after the furthest question answered right');
      step(`onboarding placement: ${asked.length} adaptive questions, PlacementCompleted recorded (${placed[0].worldId}/${placed[0].chapterId})`);
      await c2.close();
    }

    // ---------- B. The AI mock interview against the local server ----------
    const script = (steps) => fetch(`http://127.0.0.1:${PORT}/__script`, { method: 'POST', body: JSON.stringify({ steps }) });
    {
      // Player 1: a turn, the scorecard, then the daily allowance.
      const c = await newContext();
      page = await c.newPage();
      watch(page);
      await script(['turn', 'scorecard']);
      await page.goto(authBase + '/dojo/interview/url-shortener', { waitUntil: 'load' });
      await tid('ai-intro').waitFor();
      await page.waitForFunction(() => /Free plan/.test(document.querySelector('[data-testid="ai-plan-note"]')?.textContent ?? ''), null, { timeout: 15000 });
      assert.match(await text('ai-plan-note'), /Free plan: one mock interview a day, as a taste. Pro unlocks more/);
      await shot('ai-1-intro');
      await tid('ai-start').click();
      await tid('ai-chat').waitFor();
      assert.match(await text('ai-wren'), /Hi, I'm Wren/);
      assert.match(await text('ai-door'), /Door 1 of 7: Clarify/);
      await tid('ai-input').fill('It should create short links and redirect fast. I would ask about scale and expiry.');
      await tid('ai-send').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="ai-wren"]').length === 2, null, { timeout: 15000 });
      assert.match(await tid('ai-wren').nth(1).innerText(), /Roughly how many links/);
      assert.match(await text('ai-you'), /create short links/);
      assert.match(await text('ai-turns'), /39 answers left/);
      await shot('ai-2-turn');
      await tid('ai-finish').click();
      await tid('ai-scorecard').waitFor();
      assert.match(await text('ai-readiness'), /^62%: Getting ready/);
      assert.match(await text('ai-door-score-1'), /3 of 3: Strong/);
      assert.match(await text('ai-door-score-7'), /1 of 3: Partial/);
      await shot('ai-3-scorecard');
      const interview = (await eventsOf()).filter((e) => e.type === 'InterviewScored');
      assert.equal(interview.length, 1);
      assert.ok(interview[0].conceptIds.includes('ai:url-shortener'), 'the interview marker');
      // Every concept the URL shortener drill lists is credited (read from the content, which may change).
      for (const c of CONTENT.dojoDrill['dojo.url-shortener'].concepts) assert.ok(interview[0].conceptIds.includes(c), `credits concept ${c}`);
      assert.equal(interview[0].score, 0.62);
      step('AI mock interview against the fake model: Wren speaks, one turn, a scorecard of seven doors, InterviewScored recorded');

      await page.goto(authBase + '/dojo/interview/url-shortener', { waitUntil: 'load' });
      await tid('ai-start').click();
      await tid('ai-problem-quota').waitFor();
      assert.match(await text('ai-problem-body'), /resets at 00:00 UTC/);
      assert.match(await text('ai-problem-body'), /Pro gives more/);
      await shot('ai-4-quota');
      step('the daily allowance is used up: plain words, when it resets, Pro mentioned, drill offered');
      await c.close();
    }
    {
      // Player 2: Wren cannot answer (the model refuses): the fallback.
      const c = await newContext();
      page = await c.newPage();
      watch(page);
      await script(['refusal']);
      await page.goto(authBase + '/dojo/interview/url-shortener', { waitUntil: 'load' });
      await tid('ai-start').click();
      await tid('ai-chat').waitFor();
      await tid('ai-input').fill('Create links and redirect.');
      await tid('ai-send').click();
      await tid('ai-problem-fallback').waitFor();
      assert.match(await text('ai-problem-body'), /Your answer is safe/);
      assert.equal(await tid('ai-input').inputValue(), 'Create links and redirect.', 'what was typed is kept');
      assert.ok(await tid('ai-use-drill').count());
      await shot('ai-5-fallback');
      step('the model gave no usable answer: a plain fallback, the answer kept, the drill offered');
      await c.close();
    }
    {
      // Player 3: offline, then back online.
      const c = await newContext();
      page = await c.newPage();
      watch(page);
      await page.goto(authBase + '/dojo/interview/url-shortener', { waitUntil: 'load' });
      await tid('ai-start').waitFor();
      await page.waitForFunction(() => /Free plan/.test(document.querySelector('[data-testid="ai-plan-note"]')?.textContent ?? ''), null, { timeout: 15000 });
      await c.setOffline(true);
      await tid('ai-start').click();
      await tid('ai-problem-offline').waitFor({ timeout: 30000 });
      assert.match(await text('ai-problem-body'), /You are offline|offline/i);
      await shot('ai-6-offline');
      await c.setOffline(false);
      await tid('ai-retry').click();
      await tid('ai-chat').waitFor({ timeout: 30000 });
      step('offline: plain words and a retry that works once the network is back');
      await c.close();
    }
  } finally {
    await browser.close();
    plainServer.close();
    authServer.close();
    killApi(api);
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    throw new Error(`${problems.length} browser problem(s)`);
  }
  console.log('dojo e2e ok');
}

function gate_questions() {
  return Object.values(CONTENT.gate).flatMap((g) => g.questions.map((q) => ({ ...q, gate: g })));
}

/** Every chapter in teaching order, as the app's curriculum lists them (features/progress/curriculum.ts). */
function placementChapters() {
  const worlds = Object.values(CONTENT.world).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  return worlds.flatMap((w) => w.chapters.map((c) => ({ worldId: w.id, chapterId: c.id })));
}

/** The chapter a gate question places at: the gate's own chapter, or the first chapter of its world teaching the concept. */
function placementPosition(q) {
  const g = q.gate;
  let chapterId = g.chapter;
  if (!chapterId) {
    const world = CONTENT.world[g.world];
    const levels = Object.values(CONTENT.level);
    chapterId = world.chapters.find((c) => levels.some((l) => l.world === g.world && l.chapter === c.id && l.concepts.includes(q.concept)))?.id;
  }
  const pos = placementChapters().findIndex((c) => c.worldId === g.world && c.chapterId === chapterId);
  assert.ok(pos >= 0, `gate question ${g.id}/${q.id} maps to a chapter`);
  return pos;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
