// End-to-end on web in headless Chromium: first launch through onboarding, the nightly session (first W0 level from Start session), the ready shelf
// level in full, then Home, Path, Morning Rounds (with a moved clock) and Profile.
// Run with: pnpm --filter @stackopolis/app e2e   (builds the web export first)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = path.join(__dirname, '..', 'e2e-screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };

// Static server with single-page fallback: unknown paths get index.html.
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
  fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  const step = (msg) => console.log(`  ok  ${msg}`);
  const label = async () => (await tid('beat-label').innerText()).trim();
  // Plays any level that has no build beat: tap through, solve sequences and sorts (retrying), answer quizzes.
  const playGeneric = async () => {
    let sortRound = 0;
    for (let guard = 0; guard < 200; guard++) {
      if ((await tid('finish').count()) > 0) return;
      if ((await tid('advance').count()) > 0) await tid('advance').first().click();
      else if ((await tid('retry').count()) > 0) {
        sortRound++;
        await tid('retry').click();
      } else if ((await tid('check').count()) > 0 && (await tid('check').getAttribute('aria-disabled')) !== 'true') await tid('check').click();
      else if ((await page.locator('[data-testid^="step-"]').count()) > 0) {
        // Tap the remaining steps in their true order (the lowest index first).
        const ids = await page.locator('[data-testid^="step-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid').slice(5))));
        await tid(`step-${Math.min(...ids)}`).click();
      } else if ((await page.locator('[data-testid^="sort-item-"]').count()) > 0) {
        const nb = await page.locator('[data-testid^="sort-bucket-"]').count();
        await page.locator('[data-testid^="sort-item-"]').first().click();
        await tid(`sort-bucket-${sortRound % nb}`).click();
      } else if ((await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').count()) > 0) {
        await page.locator('[data-testid^="quiz-choice-"]:not([aria-disabled="true"])').first().click();
      } else if ((await tid('option-0').count()) > 0) await tid('option-0').click();
      else if ((await tid('duel-0').count()) > 0) await tid('duel-0').click();
      await page.waitForTimeout(60);
    }
    throw new Error('generic level did not finish');
  };
  // Opens a level by deep link (dev override) and taps Continue until the selector shows.
  const gotoBeat = async (levelId, selector) => {
    await page.goto(`${base}/level/${levelId}?dev=1`, { waitUntil: 'load' });
    await tid('beat-label').waitFor();
    for (let guard = 0; guard < 60; guard++) {
      if ((await page.locator(selector).count()) > 0) return;
      if ((await tid('advance').count()) > 0) await tid('advance').click();
      else if ((await tid('option-0').count()) > 0) await tid('option-0').click();
      else if ((await tid('duel-0').count()) > 0) await tid('duel-0').click();
      await page.waitForTimeout(60);
    }
    throw new Error(`never reached ${selector} in ${levelId}`);
  };
  const content = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'generated', 'content.json'), 'utf8'));
  // A level with no build beat whose first scored beat is of this type (so Continue alone reaches it).
  const levelWith = (type) =>
    Object.values(content.level).find((l) => {
      if (l.beats.some((b) => b.type === 'build')) return false;
      const first = l.beats.find((b) => ['quiz', 'sortIt', 'sequenceIt'].includes(b.type));
      return first?.type === type;
    });

  try {
    // First launch: Home sends a fresh player to onboarding.
    await page.goto(base + '/', { waitUntil: 'load' });
    await tid('onboarding').waitFor();
    assert.match(page.url(), /\/onboarding$/);
    assert.match(await tid('onb-step').innerText(), /Step 1 of 5/);
    assert.ok((await tid('onb-skip').count()) > 0, 'Skip is on the first step');

    // (a) the hook: one kitchen drops orders, a second kitchen fixes it.
    await page.waitForTimeout(1200); // let the 3D scene render
    await tid('hook-status').waitFor();
    await page.waitForFunction(() => /of orders failed/.test(document.querySelector('[data-testid="hook-status"]')?.textContent ?? ''), null, { timeout: 30000 });
    assert.match(await tid('hook-chip-kitchens').innerText(), /1/);
    assert.doesNotMatch(await tid('hook-chip-errors').innerText(), /\b0%/);
    await shot('30-onb-hook-one-kitchen');
    await tid('hook-add-kitchen').click();
    await page.waitForFunction(() => /Handled/.test(document.querySelector('[data-testid="hook-status"]')?.textContent ?? ''), null, { timeout: 30000 });
    assert.match(await tid('hook-chip-kitchens').innerText(), /2/);
    assert.match(await tid('hook-chip-errors').innerText(), /0%/);
    await shot('31-onb-hook-two-kitchens');
    step('onboarding hook: one kitchen fails orders, the second kitchen handles them');
    await tid('onb-next').click();

    // (b) why are you here.
    assert.match(await tid('onb-step').innerText(), /Step 2 of 5/);
    await tid('onb-why-interview').click();
    await shot('32-onb-why');
    await tid('onb-next').click();

    // (c) daily goal: Regular.
    assert.match(await tid('onb-step').innerText(), /Step 3 of 5/);
    await tid('onb-goal-10').click();
    await shot('33-onb-goal');
    await tid('onb-next').click();

    // (d) adaptive placement: every question answered "not sure", so the start is the first chapter. 6 to 10 questions are asked.
    assert.match(await tid('onb-step').innerText(), /Step 4 of 5/);
    let asked = 0;
    while ((await tid('placement-result').count()) === 0) {
      await tid('placement-progress').waitFor();
      assert.match(await tid('placement-progress').innerText(), new RegExp(`Question ${asked + 1} of up to 10`));
      if (asked === 1) await shot('34-onb-placement-question');
      await tid('place-unsure').click();
      asked++;
      await page.waitForFunction(
        (n) => !!document.querySelector('[data-testid="placement-result"]') || new RegExp(`Question ${n + 1} of`).test(document.querySelector('[data-testid="placement-progress"]')?.textContent ?? ''),
        asked,
      );
      assert.ok(asked <= 10, 'placement stops by 10 questions');
    }
    assert.ok(asked >= 6, `placement asks at least 6 questions (asked ${asked})`);
    assert.match(await tid('placement-result').innerText(), /What is a system\?/);
    await shot('35-onb-placement-result');
    await tid('onb-next').click();

    // (e) reminder time, then finish.
    assert.match(await tid('onb-step').innerText(), /Step 5 of 5/);
    await tid('onb-remind-1900').click();
    await shot('36-onb-reminder');
    await tid('onb-finish').click();
    await tid('start-session').waitFor();
    assert.doesNotMatch(page.url(), /onboarding/);
    assert.match(await tid('goal-text').innerText(), /0 of 40 XP/, 'the Regular goal chosen in onboarding');
    step('onboarding finished: Home shows the chosen goal');

    // A second visit does not go back to onboarding.
    await page.reload({ waitUntil: 'load' });
    await tid('start-session').waitFor();
    step('onboarding is not shown again');

    assert.match(await tid('graphics-toggle').innerText(), /Graphics: Auto/);
    await tid('graphics-toggle').click();
    assert.match(await tid('graphics-toggle').innerText(), /Graphics: High/);
    await tid('graphics-toggle').click();
    await tid('graphics-toggle').click();
    assert.match(await tid('graphics-toggle').innerText(), /Graphics: Auto/);
    assert.match(await tid('session-timer').innerText(), /12:00/);
    await shot('01-home');
    step('home shows Start session with 12:00');

    // Fresh player: no streak, Regular goal of 40 XP, first W0 level is next.
    assert.equal((await tid('streak').innerText()).trim(), '0');
    assert.match(await tid('player-level').innerText(), /Level 1/);
    assert.match(await tid('goal-text').innerText(), /0 of 40 XP/);
    assert.match(await tid('next-level').innerText(), /The order slip/);
    assert.match(await tid('due-card').innerText(), /nothing due/);
    await shot('20-home-fresh');
    step('fresh home: streak 0, Level 1, goal 0 of 40, next is The order slip');

    // Start session opens the first W0 level, which has no build beat and is played generically.
    await tid('start-session').click();
    await tid('beat-label').waitFor();
    assert.match(page.url(), /\/level\/w0\.order-slip$/);
    await playGeneric();
    await tid('finish').waitFor();
    // Stars come from first-try answers now: the generic player gets the sequence right first time.
    const xp1 = Number(/\+(\d+) XP/.exec(await tid('xp').innerText())[1]);
    assert.ok([30, 40, 50].includes(xp1), `unexpected XP ${xp1}`);
    await shot('21-order-slip-finish');
    await tid('back-to-town').click();
    await tid('start-session').waitFor();
    assert.match(await tid('xp-total').innerText(), new RegExp(`^${xp1} XP`));
    assert.match(await tid('goal-text').innerText(), xp1 >= 40 ? /Goal met/ : new RegExp(`${xp1} of 40 XP`));
    assert.match(await tid('next-level').innerText(), /Window, kitchen and storeroom/);
    step(`Start session played The order slip: +${xp1} XP, next level advanced`);

    // The ready shelf, in full (a deep link with ?dev=1: W1 is still closed on the Path).
    await page.goto(base + '/level/w1.ready-shelf?dev=1', { waitUntil: 'load' });
    await tid('beat-label').waitFor();

    // Beats 1 to 3: story, picture cards, name it. Tap through every line and card.
    const names = ['02-hook', '03-picture', '04-name-it'];
    for (let b = 0; b < 3; b++) {
      assert.match(await label(), new RegExp(`^${b + 1} of 7`));
      let shotDone = b < 2;
      if (b < 2) await shot(names[b]);
      while ((await label()).startsWith(`${b + 1} of 7`)) {
        if (b === 2 && (await tid('reveal').count()) > 0 && !shotDone) {
          await shot(names[b]);
          shotDone = true;
          const t = await tid('reveal').first().innerText();
          assert.match(t, /Ready shelf/i);
          assert.match(t, /Cache/);
        }
        await tid('advance').click();
        await page.waitForTimeout(60);
      }
    }
    step('story, picture and name-it beats advance');

    // Beat 4: build.
    assert.match(await label(), /^4 of 7/);
    await tid('run').waitFor();
    await page.waitForTimeout(1500); // let the 3D scene render
    // Headless Chromium uses software WebGL, so the tier benchmark finds the low tier and offers the Map.
    try {
      await tid('map-banner').waitFor({ timeout: 8000 });
      await shot('04b-map-banner');
      await tid('banner-keep').click();
      await tid('map-banner').waitFor({ state: 'detached' });
      step('low-tier banner shown and dismissed with Keep City');
    } catch {
      step('low-tier banner not shown (fast GPU)');
    }
    await shot('05-build-empty');

    // First run without the cache must fail and mention the Storeroom.
    await tid('run').click();
    await page.waitForTimeout(1800);
    await shot('06-run-without-cache-playing');
    await tid('result-panel').waitFor({ timeout: 40000 });
    assert.match(await tid('result-title').innerText(), /better of the town/);
    const lines = (await tid('explain-line').allInnerTexts()).join(' | ');
    assert.match(lines, /Storeroom/);
    const goals = await tid('goal-0').innerText();
    assert.match(goals, /Fail/);
    await shot('07-result-fail');
    step(`run without the cache fails: ${lines.slice(0, 90)}...`);
    await tid('try-again').click();

    // Place the cache: pick it from the palette, then the empty lot.
    await tid('palette-cache').click();
    await page.waitForTimeout(500);
    await shot('08-lot-highlighted');
    await tid('view-map').click();
    await page.waitForTimeout(500);
    await shot('09-map-lot');
    await tid('view-city').click();
    await tid('place-here').click();
    await page.waitForTimeout(800);
    await shot('10-cache-placed');
    assert.match(await tid('note').innerText(), /placed/i);

    // The new shelf has no roads yet: running now still fails. Wire it into the path in List mode (kitchen to shelf to storeroom).
    await tid('view-list').click();
    await tid('list-from-kitchen').click();
    await tid('list-to-shelf').click();
    await tid('list-connect').click();
    await tid('list-from-shelf').click();
    await tid('list-to-storeroom').click();
    await tid('list-connect').click();
    await tid('list-edge-shelf-storeroom').waitFor();
    await tid('view-city').click();

    await tid('view-map').click();
    await tid('run').click();
    await page.waitForTimeout(2800);
    await shot('11-run-map-playing');
    await tid('view-city').click();
    await page.waitForTimeout(1500);
    await shot('12-run-city-playing');
    await tid('result-panel').waitFor({ timeout: 40000 });
    assert.match(await tid('result-title').innerText(), /handled/);
    const stars = await tid('stars').getAttribute('aria-label');
    const n = Number(/^(\d)/.exec(stars)?.[1]);
    assert.ok(n >= 1, `expected at least 1 star, got "${stars}"`);
    await shot('13-result-pass');
    step(`run with the cache passes with ${n} star(s)`);
    await tid('continue').click();

    // Beats 5 to 7.
    assert.match(await label(), /^5 of 7/);
    await tid('option-0').click();
    await shot('14-gremlin');
    await tid('advance').click();
    assert.match(await label(), /^6 of 7/);
    await tid('duel-0').click();
    await shot('15-duel');
    await tid('advance').click();
    assert.match(await label(), /^7 of 7/);
    await shot('16-pocket-it');
    await tid('advance').click();

    await tid('finish').waitFor();
    const xp = await tid('xp').innerText();
    assert.equal(xp.trim(), `+${n * 10 + 20} XP`);
    await shot('17-finish');
    step(`finish screen shows ${xp.trim()}`);

    await tid('back-to-town').click();
    await tid('start-session').waitFor();
    const timer = await tid('session-timer').innerText();
    assert.doesNotMatch(timer, /12:00/);
    step(`back home, timer counted down: ${timer.replace(/\n/g, ' ')}`);

    // Home after two levels: XP and streak (the 40 XP goal is met).
    const total = xp1 + n * 10 + 20;
    assert.match(await tid('xp-total').innerText(), new RegExp(`^${total} XP`));
    const streakNow = '1'; // first day: a double-goal day must not invent a repaired day before it
    assert.equal((await tid('streak').innerText()).trim(), streakNow);
    assert.match(await tid('goal-text').innerText(), /Goal met/);
    await shot('22-home-streak');
    step(`home shows ${total} XP, streak ${streakNow} and the goal met`);

    // Path: both levels are completed, the next W0 level is ready, a later one is locked.
    await tid('tab-path').click();
    await tid('path').waitFor();
    assert.match(await tid('status-w0.order-slip').innerText(), /Completed/);
    assert.match(await tid('status-w1.ready-shelf').innerText(), /Completed/);
    assert.match(await tid('status-w0.three-rooms').innerText(), /Ready/);
    assert.match(await tid('status-w0.lemonade-online').innerText(), /Locked/);
    await shot('23-path');
    await tid('level-w0.lemonade-online').click({ force: true }).catch(() => {});
    assert.doesNotMatch(page.url(), /lemonade-online/, 'a locked level must not open');
    step('path shows completed, ready and locked levels; locked does not open');

    // A deep link to a locked level shows the friendly screen, with a way to the open level.
    await page.goto(base + '/level/w0.lemonade-online', { waitUntil: 'load' });
    await tid('level-locked').waitFor();
    assert.match(await tid('level-locked').innerText(), /Not yet/);
    assert.match(await tid('level-locked').innerText(), /Finish ".+" first/);
    assert.equal(await tid('beat-label').count(), 0);
    await shot('37-level-locked');
    await tid('locked-go-next').click();
    await tid('beat-label').waitFor();
    assert.match(page.url(), /\/level\/w0\.three-rooms$/);
    step('locked deep link shows Not yet and leads to the open level; ?dev=1 opens it anyway');
    await page.goto(base + '/level/w0.lemonade-online?dev=1', { waitUntil: 'load' });
    await tid('beat-label').waitFor();

    // Polished mission screens, each reached by a dev deep link.
    // Sequence It: a wrong order first, then Undo and the right order.
    const seqLevel = levelWith('sequenceIt');
    const seqBeat = seqLevel.beats.find((b) => b.type === 'sequenceIt');
    await gotoBeat(seqLevel.id, '[data-testid^="step-"]');
    await shot('40-sequenceit-start');
    await tid('step-1').click();
    await tid('step-0').click();
    for (let i = 2; i < seqBeat.steps.length; i++) await tid(`step-${i}`).click();
    await tid('undo').click();
    await tid(`step-${seqBeat.steps.length === 2 ? 0 : seqBeat.steps.length - 1}`).click();
    await tid('check').click();
    await tid('sequence-feedback').waitFor();
    assert.match(await tid('sequence-feedback').innerText(), /Not quite/);
    await shot('41-sequenceit-wrong');
    await tid('retry').click();
    for (let i = 0; i < seqBeat.steps.length; i++) if ((await tid(`step-${i}`).count()) > 0) await tid(`step-${i}`).click();
    await tid('check').click();
    assert.match(await tid('sequence-feedback').innerText(), /Right/);
    await shot('42-sequenceit-right');
    await tid('advance').waitFor();

    // Sort It: pick an item (highlighted), put everything in the first bucket, retry the wrong ones.
    const sortLevel = levelWith('sortIt');
    const sortBeat = sortLevel.beats.find((b) => b.type === 'sortIt');
    await gotoBeat(sortLevel.id, '[data-testid^="sort-item-"]');
    await tid('sort-item-0').click();
    await shot('43-sortit-picked');
    for (let i = 0; i < sortBeat.items.length; i++) {
      if (i > 0) await tid(`sort-item-${i}`).click();
      await tid('sort-bucket-0').click();
    }
    await tid('check').click();
    await tid('sort-feedback').waitFor();
    assert.match(await tid('sort-feedback').innerText(), /Not quite/);
    await shot('44-sortit-wrong');
    await tid('retry').click();
    for (let i = 0; i < sortBeat.items.length; i++) {
      if ((await tid(`sort-item-${i}`).count()) === 0) continue;
      await tid(`sort-item-${i}`).click();
      await tid(`sort-bucket-${sortBeat.buckets.indexOf(sortBeat.items[i].bucket)}`).click();
    }
    await tid('check').click();
    assert.match(await tid('sort-feedback').innerText(), /Right/);
    await shot('45-sortit-right');
    await tid('advance').waitFor();

    // Quiz: a wrong choice first (greyed out, explanation, retry), then the right one.
    const quizLevel = levelWith('quiz');
    const quizBeat = quizLevel.beats.find((b) => b.type === 'quiz');
    await gotoBeat(quizLevel.id, '[data-testid^="quiz-choice-"]');
    const wrong = quizBeat.answerIndex === 0 ? 1 : 0;
    await tid(`quiz-choice-${wrong}`).click();
    await tid('quiz-feedback').waitFor();
    assert.match(await tid('quiz-feedback').innerText(), /Not quite/);
    assert.equal(await tid('advance').count(), 0, 'a wrong answer does not continue');
    await shot('46-quiz-wrong');
    await tid('retry').click();
    await tid(`quiz-choice-${quizBeat.answerIndex}`).click();
    assert.match(await tid('quiz-feedback').innerText(), /Right/);
    await shot('47-quiz-right');
    await tid('advance').waitFor();
    step('sequence it, sort it and quiz: wrong answers get feedback and a retry, right answers continue');
    await page.goto(base + '/', { waitUntil: 'load' });
    await tid('start-session').waitFor();
    await tid('tab-path').click();
    await tid('path').waitFor();

    // Review: nothing is due today.
    await tid('tab-review').click();
    await tid('review-empty').waitFor();
    assert.match(await tid('review-empty').innerText(), /Nothing to review\. Come back tomorrow\./);
    await shot('24-review-empty');
    step('review is empty on the first day');

    // Move the clock two days ahead (query parameter, kept in local storage). Cards come due.
    const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;
    await page.goto(`${base}/?clockOffsetMs=${TWO_DAYS}`, { waitUntil: 'load' });
    await tid('start-session').waitFor();
    assert.match(await tid('due-card').innerText(), /6 due/);
    assert.match(await tid('streak-at-risk').innerText(), /At risk\. Earn \d+ XP today to repair it\./);
    assert.equal((await tid('streak').innerText()).trim(), streakNow, 'a pending repair shows the old streak, not 0');
    await shot('25-home-repair');
    step('two days later: 6 cards due, the old streak shown as at risk with repair XP');

    await tid('tab-review').click();
    await tid('review-card').waitFor();
    let graded = 0;
    const modes = new Set();
    while ((await tid('review-card').count()) > 0) {
      assert.ok((await tid('review-prompt').innerText()).length > 10);
      if (graded === 0) await shot('26-review-card');
      if ((await tid('review-option-0').count()) > 0) {
        modes.add('choice');
        assert.equal(await page.locator('[data-testid^="review-option-"]').count(), 3);
        await tid('review-option-0').click();
      } else {
        modes.add('recall');
        await tid('review-reveal').click();
        assert.ok((await tid('review-term').innerText()).length > 1);
        await tid('review-recall').click();
      }
      await tid('review-feedback').waitFor();
      assert.match(await tid('review-reveal-term').innerText(), /The real term: .+/);
      if (graded === 0) await shot('27-review-answered');
      graded++;
      await tid('review-next').click();
      await page.waitForTimeout(40);
    }
    await tid('review-done').waitFor();
    assert.equal(graded, 6);
    assert.ok(modes.has('choice') && modes.has('recall'), 'both question modes appear');
    await shot('28-review-done');
    step('graded 6 cards in choice and recall modes');

    await tid('review-home').click();
    await tid('start-session').waitFor();
    assert.match(await tid('due-card').innerText(), /nothing due/);
    assert.match(await tid('xp-total').innerText(), new RegExp(`^${total + 12} XP`));
    step('after Morning Rounds: nothing due, +12 XP');

    // Profile.
    await tid('tab-profile').click();
    await tid('profile').waitFor();
    assert.match(await tid('profile-xp').innerText(), new RegExp(`${total + 12} XP`));
    assert.equal((await tid('profile-longest').innerText()).trim(), streakNow);
    assert.match(await tid('mastery-cache').innerText(), /Learning/);
    assert.match(await tid('mastery-bottleneck').innerText(), /New/);
    assert.match(await tid('goal-current').innerText(), /Regular: 10 minutes, 40 XP/);
    await tid('goal-15').click();
    await page.waitForFunction(() => /Serious: 15 minutes, 60 XP/.test(document.querySelector('[data-testid="goal-current"]')?.textContent ?? ''));
    await shot('29-profile');
    await page.reload({ waitUntil: 'load' });
    await tid('profile').waitFor();
    assert.match(await tid('goal-current').innerText(), /Serious: 15 minutes, 60 XP/, 'the goal survives a reload');
    step('profile shows XP, longest streak, mastery; the goal picker saves and persists');

    // No env vars: sync is off, so the player is an offline guest, and the analytics toggle persists.
    assert.equal((await tid('sync-status').innerText()).trim(), 'Offline guest');
    assert.equal(await tid('save-progress').count(), 0, 'no account section without a backend');
    assert.match(await tid('analytics-toggle').innerText(), /usage data: On/);
    await tid('analytics-toggle').click();
    assert.match(await tid('analytics-toggle').innerText(), /usage data: Off/);
    await page.reload({ waitUntil: 'load' });
    await tid('analytics-toggle').waitFor();
    assert.match(await tid('analytics-toggle').innerText(), /usage data: Off/, 'the analytics choice survives a reload');
    await tid('analytics-toggle').click();
    assert.match(await tid('analytics-toggle').innerText(), /usage data: On/);
    // Event ids written to the local log are UUIDs.
    const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('stackopolis.progress.events.v1') ?? '[]').map((e) => e.id));
    assert.ok(ids.length > 0 && ids.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)), 'every stored event id is a UUID');
    step('profile shows Offline guest; the analytics toggle persists; event ids are UUIDs');

    await page.goto(base + '/map', { waitUntil: 'load' });
    await page.waitForSelector('svg');
    await page.waitForTimeout(500);
    await shot('18-map-screen');

    // Direct link works thanks to the single-page fallback.
    await page.goto(base + '/level/w1.ready-shelf?dev=1', { waitUntil: 'load' });
    await tid('beat-label').waitFor();
    step('deep link to the level loads');

    assert.deepEqual(problems, [], 'console errors:\n' + problems.join('\n'));
    step('no console errors');
    console.log('E2E PASSED');
  } catch (e) {
    await shot('failure').catch(() => {});
    console.error(e);
    if (problems.length) console.error('Problems seen:\n' + problems.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
