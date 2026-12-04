// Every build level in the compiled content, solved through the app's List mode on web in headless Chromium.
// For each level with a build beat: open it (?dev=1), tap through to the build beat, run the starter (it must fail),
// then rebuild the level's reference solution with the List controls (Add, then Build the road), run, and expect a
// pass with at least 1 star. Levels come from generated/content.json, so new levels are covered automatically.
// Run after play-level.cjs (that script clears e2e-screenshots). Needs the web export: pnpm build:web.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const DIST = path.join(__dirname, '..', 'dist');
const SHOTS = path.join(__dirname, '..', 'e2e-screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.css': 'text/css', '.ttf': 'font/ttf' };
// Levels that also get City and List screenshots, mid-build and solved.
const SHOT_LEVELS = new Set(['w0.chef-and-roads', 'w1.ready-shelf', 'w2.the-endless-window']);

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
  const content = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'generated', 'content.json'), 'utf8'));
  const levels = Object.values(content.level)
    .map((l) => ({ id: l.id, build: l.beats.find((b) => b.type === 'build') }))
    .filter((l) => l.build);
  assert.ok(levels.length > 0, 'no build levels in the content');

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
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `build-${name}.png`) });
  const nodeIds = async () =>
    page.locator('[data-testid^="list-node-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice('list-node-'.length)));

  // Opens the level and taps Continue through the story and picture beats until the Run button shows.
  const reachBuild = async (id) => {
    await page.goto(`${base}/level/${id}?dev=1`, { waitUntil: 'load' });
    await tid('beat-label').waitFor();
    for (let guard = 0; guard < 80; guard++) {
      if ((await tid('run').count()) > 0) return;
      if ((await tid('advance').count()) > 0) await tid('advance').click();
      await page.waitForTimeout(50);
    }
    throw new Error(`never reached the build beat in ${id}`);
  };
  // Runs rush hour, skips the playback and returns the result panel's summary.
  const runAndRead = async () => {
    await tid('run').click();
    await tid('skip').click({ timeout: 5000 }).catch(() => {});
    await tid('result-panel').waitFor({ timeout: 60000 });
    const title = await tid('result-title').innerText();
    const label = (await tid('stars').getAttribute('aria-label')) ?? '';
    return { passed: /handled/.test(title), stars: Number(/^(\d)/.exec(label)?.[1] ?? 0), lines: await tid('explain-line').allInnerTexts() };
  };

  const results = [];
  const failures = [];
  try {
    for (const { id, build } of levels) {
     try {
      const withShots = SHOT_LEVELS.has(id);
      const starterIds = new Set(build.starter.nodes.map((n) => n.id));
      await reachBuild(id);
      // Work in List mode: no WebGL needed. (The City is opened only for the screenshots.)
      await tid('view-list').click();
      await tid('list-view').waitFor();

      // The starter alone must fail.
      const first = await runAndRead();
      assert.equal(first.passed, false, `${id}: the starter alone should not pass`);
      await tid('try-again').click();

      // The model refuses a road that runs the wrong way, in plain words, and keeps nothing.
      const client = build.starter.nodes.find((n) => n.kind === 'client');
      const other = build.starter.nodes.find((n) => n.kind !== 'client');
      await tid(`list-from-${other.id}`).click();
      await tid(`list-to-${client.id}`).click();
      await tid('list-connect').click();
      assert.match(await tid('note').innerText(), /wrong way|sideways|forward/i, `${id}: backwards road is refused with a reason`);

      // Add every solution building, mapping the solution's ids to the ids the app gave them.
      const idMap = new Map([...starterIds].map((n) => [n, n]));
      for (const node of build.solution.nodes) {
        const before = new Set(await nodeIds());
        await tid(`list-add-${node.kind}`).click();
        const created = (await nodeIds()).filter((n) => !before.has(n));
        assert.equal(created.length, 1, `${id}: adding ${node.kind} adds one building`);
        idMap.set(node.id, created[0]);
        await tid(`list-node-${created[0]}`).waitFor();
      }
      const total = build.starter.nodes.length + build.solution.nodes.length;
      assert.equal((await nodeIds()).length, total);

      // Undo and redo the last add, to prove the history works in the app.
      if (build.solution.nodes.length > 0) {
        await tid('undo').click();
        assert.equal((await nodeIds()).length, total - 1, `${id}: undo takes the last building away`);
        await tid('redo').click();
        assert.equal((await nodeIds()).length, total, `${id}: redo brings it back`);
      }

      if (withShots) {
        await shot(`${id}-1-mid-list`);
        await tid('view-city').click();
        await page.waitForTimeout(1500);
        try { await tid('banner-keep').click({ timeout: 1500 }); } catch {}
        await shot(`${id}-2-mid-city`);
        await tid('view-map').click();
        await page.waitForTimeout(500);
        await shot(`${id}-2b-mid-map`);
        await tid('view-list').click();
      }

      for (const e of build.solution.edges) {
        const a = idMap.get(e.from);
        const b = idMap.get(e.to);
        await tid(`list-from-${a}`).click();
        await tid(`list-to-${b}`).click();
        await tid('list-connect').click();
        await tid(`list-edge-${a}-${b}`).waitFor({ timeout: 5000 });
      }

      const solved = await runAndRead();
      if (withShots) {
        await shot(`${id}-3-solved-list`);
        await tid('view-city').click();
        await page.waitForTimeout(1200);
        await shot(`${id}-4-solved-city`);
        await tid('view-list').click();
      }
      assert.equal(solved.passed, true, `${id}: the reference solution should pass. ${solved.lines.join(' | ')}`);
      assert.ok(solved.stars >= 1, `${id}: expected at least 1 star, got ${solved.stars}`);
      results.push({ id, stars: solved.stars });
      console.log(`  ok  ${id}: starter fails, solution (${build.solution.nodes.length} buildings, ${build.solution.edges.length} roads) passes with ${solved.stars} star(s)`);
     } catch (e) {
      // Keep going: collect every failing level, then fail the run at the end.
      failures.push({ id, message: String(e.message ?? e).split('\n')[0] });
      console.error(`  FAIL ${id}: ${failures[failures.length - 1].message}`);
     }
    }

    if (failures.length) {
      console.error(`\n${failures.length} of ${levels.length} build levels FAILED:\n` + failures.map((f) => `- ${f.id}: ${f.message}`).join('\n'));
      process.exitCode = 1;
    }

    // Tap flow on the Map (the same taps as the City, which needs real WebGL): pick a block, tap its free lot twice to
    // place it, remove it again, place it again, build a road in Connect mode, and pass.
    const chef = levels.find((l) => l.id === 'w0.chef-and-roads');
    if (chef) {
      await reachBuild(chef.id);
      await tid('view-map').click();
      await tid('palette-server').click();
      await tid('map-lot-server').click();
      assert.match(await tid('note').innerText(), /placed/i, 'a second tap on the lot places the building');
      assert.ok((await tid('map-node-kitchen-2').count()) > 0, 'Kitchen 2 appears on the Map');
      assert.ok((await tid('remove-selected').count()) > 0, 'the new building is selected, so Remove shows');
      await tid('remove-selected').click();
      assert.equal(await tid('map-node-kitchen-2').count(), 0);
      await tid('place-here').click();
      assert.ok((await tid('map-node-kitchen-2').count()) > 0, 'the Place button puts it back');
      await shot('map-tap-placed');
      await tid('connect-toggle').click();
      await tid('map-node-kitchen').click();
      await tid('map-node-kitchen-2').click();
      assert.match(await tid('note').innerText(), /sideways/i, 'kitchen to kitchen is refused in plain words');
      await tid('map-node-kitchen').click(); // tapping the source again cancels the road
      assert.match(await tid('note').innerText(), /cancelled/i);
      await tid('map-node-customers').click();
      await tid('map-node-kitchen-2').click();
      assert.match(await tid('note').innerText(), /Road built/);
      await shot('map-tap-connected');
      const tapped = await runAndRead();
      assert.equal(tapped.passed, true, 'the tap-built town passes');
      console.log('  ok  Map taps: pick, lot, place, remove, connect, run');
    }

    // Hard Mode hides the hints and the missing list; the model keeps working.
    await reachBuild(levels[0].id);
    assert.ok((await tid('missing-btn').count()) > 0 && (await tid('hint-btn').count()) > 0, 'hints and the missing helper show by default');
    await tid('missing-btn').click();
    assert.ok((await tid('missing-list').count()) > 0);
    await tid('hard-toggle').click();
    assert.equal(await tid('missing-btn').count(), 0, 'Hard Mode hides the missing helper');
    assert.equal(await tid('hint-btn').count(), 0, 'Hard Mode hides the hint button');
    assert.equal(await tid('missing-list').count(), 0);
    await shot('hard-mode');
    console.log('  ok  Hard Mode hides hints and the missing helper');

    assert.deepEqual(problems, [], 'console errors:\n' + problems.join('\n'));
    assert.equal(failures.length, 0, `${failures.length} build levels failed`);
    console.log(`BUILD LEVELS PASSED (${results.length} levels): ${results.map((r) => `${r.id} ${r.stars}*`).join(', ')}`);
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
