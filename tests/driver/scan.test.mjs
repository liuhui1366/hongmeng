import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createScanner, touchRule } from '../../scanner.mjs';
import { launchBrowser, createCapture } from '../../src/driver/browser.mjs';
import { loadConfig, validateConfig } from '../../src/scheduler/config.mjs';
import { writeReport } from '../../src/report/report.mjs';
import { runScenarios } from '../../src/scheduler/run.mjs';

let browser, outputDir, capture;
before(async () => {
  browser = await launchBrowser();
  outputDir = await mkdtemp(join(tmpdir(), 'p04-test-'));
  capture = createCapture(browser, outputDir);
});
after(async () => {
  await browser?.close();
  if (outputDir) await rm(outputDir, { recursive: true, force: true });
});

test('rejects invalid addresses, dimensions, timing, IDs and rule toggles', () => {
  const scene = { id: 'one', url: 'fixtures/save.html', waitFor: '#save', viewport: { width: 599, height: 480 } };
  for (const patch of [
    { url: ' ' }, { url: 'javascript:alert(1)' }, { url: 'https://' }, { waitFor: undefined },
    { viewport: { width: 0, height: 300 } }, { timeoutMs: -1 }, { stableMs: 10000 },
    { deviceScaleFactor: 0 }, { id: '../one' }, { id: 'NUL' }, { selectors: ' ' }
  ]) assert.throws(() => validateConfig({ scenarios: [{ ...scene, ...patch }] }));
  assert.throws(() => validateConfig({ scenarios: [scene, { ...scene, id: 'ONE' }] }));
  assert.throws(() => validateConfig({ scenarios: [scene], config: { touch: { enabled: 'false' } } }));
});

test('599/601: actual geometry, touch rule, relative PNG and offline report', async () => {
  const started = performance.now();
  const options = await loadConfig('config/save.json');
  const report = ({ runs }) => writeReport({ runs, config: options.config, outputDir, started });
  const result = await createScanner()({ ...options, capture, report });
  assert.deepEqual(result.runs.map(r => r.status), ['ok', 'ok']);
  assert.deepEqual(result.runs.map(r => r.findings.length), [1, 0]);
  assert.equal(result.runs[0].findings[0].ruleId, touchRule.id);
  for (const [i, run] of result.runs.entries()) {
    const data = JSON.parse(await readFile(join(outputDir, run.capture), 'utf8'));
    assert.equal(data.scenario.id, ['save-narrow', 'save-wide'][i]);
    assert.deepEqual(data.viewport, run.scenario.viewport);
    assert.equal(data.elements[0].selector, '#save');
    assert.equal(data.elements[0].bounds.width, [32, 48][i]);
    assert.equal(data.elements[0].bounds.height, 44);
    assert.deepEqual(touchRule.run(data, { minSize: 32 }), []);
    const png = await readFile(join(outputDir, run.screenshot));
    assert.equal(png.readUInt32BE(16), run.viewport.width);
    assert.equal(png.readUInt32BE(20), run.viewport.height);
    for (const key of ['loadMs', 'waitMs', 'collectMs', 'screenshotMs', 'rulesMs', 'totalMs']) {
      assert.ok(run.timings[key] >= 0);
    }
  }
  assert.deepEqual(JSON.parse(await readFile(join(outputDir, 'report.json'), 'utf8')), result);
  const page = await browser.newPage();
  try {
    await page.goto(pathToFileURL(join(outputDir, 'index.html')).href);
    assert.deepEqual(await page.locator('img').evaluateAll(imgs => imgs.map(img => img.naturalWidth)), [599, 601]);
    assert.match(await page.locator('body').innerText(), /#save/);
  } finally {
    await page.close();
  }
});

test('600: missing target times out, scroll uses CSS pixels at DPR 2, delayed target settles', async () => {
  const options = await loadConfig('config/recovery.json');
  const { runs } = await createScanner()({ ...options, capture });
  assert.deepEqual(runs.map(r => r.status), ['ok', 'failed', 'ok', 'ok']);
  const [before, failed, after, delayed] = runs;
  assert.equal(failed.stage, 'wait');
  assert.match(failed.error, /#missing/);
  assert.equal(failed.findings, undefined);
  assert.equal(after.context.devicePixelRatio, 2);
  assert.equal(after.context.image.width, 600);
  assert.equal(after.context.scroll.y, 100);
  const bounds = run => run.context.elements[0].bounds;
  assert.equal(bounds(before).y - bounds(after).y, 100);
  assert.equal(bounds(delayed).width, 48);
  assert.ok(delayed.timings.waitMs >= delayed.scenario.stableMs);
  // The temporary transform moves the button 40 px away from its final right edge.
  const parent = delayed.context.elements[0].container.bounds;
  assert.equal(bounds(delayed).x + bounds(delayed).width, parent.x + parent.width);
  assert.equal(browser.contexts().length, 0);
});

test('load failure and rule errors keep their stage and do not stop later scenes', async () => {
  const { scenarios } = await loadConfig('config/save.json');
  const [first, second] = scenarios;
  const config = {
    [touchRule.id]: { enabled: false }, 'layout-overflow': { enabled: false },
    'unexpected-overlap': { enabled: false }
  };
  const started = performance.now();
  const { runs } = await createScanner()({
    scenarios: [{ ...second, url: 'fixtures/does-not-exist.html' }, first], capture, config,
    report: ({ runs }) => writeReport({ runs, config, outputDir, started })
  });
  assert.equal(runs[0].stage, 'load');
  assert.equal(runs[1].status, 'ok');
  assert.deepEqual(runs[1].findings, []);
  const html = await readFile(join(outputDir, 'index.html'), 'utf8');
  assert.match(html, /规则已停用/);
  assert.doesNotMatch(html, /未发现问题/);
  assert.equal(browser.contexts().length, 0);
  const result = await runScenarios({ scenarios: [1, 2], capture: async n => ({ n }) }, ({ n }) => {
    if (n === 1) throw Error('invalid rule');
    return { findings: [{ ruleId: 'valid' }], ruleErrors: [{ ruleId: 'other', error: 'test' }] };
  });
  assert.equal(result.runs[0].stage, 'rules');
  assert.equal(result.runs[1].status, 'partial');
  assert.equal(result.runs[1].findings[0].ruleId, 'valid');
  assert.equal(result.runs[1].ruleErrors[0].ruleId, 'other');
});

test('concurrency is bounded, opt-in and preserves order after a failure', async () => {
  const scene = { id: 'one', url: 'fixtures/save.html', waitFor: '#save', viewport: { width: 600, height: 480 } };
  assert.equal(validateConfig({ scenarios: [scene] }).concurrency, 1);
  for (const concurrency of [0, 5, 1.5, '2', null]) {
    assert.throws(() => validateConfig({ scenarios: [scene], concurrency }), /concurrency/);
    await assert.rejects(runScenarios({ scenarios: [], concurrency }, () => []), /concurrency/);
  }

  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  let active = 0;
  let peak = 0;
  const finished = [];
  const capture = async id => {
    peak = Math.max(peak, ++active);
    try {
      if (id === 1) await barrier;
      if (id === 2) throw new Error('expected failure');
      if (id === 3) release();
      return { id };
    } finally {
      finished.push(id);
      active--;
    }
  };
  const result = await runScenarios({ scenarios: [1, 2, 3], capture, concurrency: 2 }, () => []);
  assert.equal(peak, 2);
  assert.deepEqual(finished, [2, 3, 1]);
  assert.deepEqual(result.runs.map(r => r.scenario), [1, 2, 3]);
  assert.deepEqual(result.runs.map(r => r.status), ['ok', 'failed', 'ok']);
  assert.match(result.runs[1].error, /expected failure/);
});

test('offline report fits narrow screens and filters findings, counts and highlights together', async () => {
  const dir = join(outputDir, 'demo-report');
  execFileSync(process.execPath, ['scan.mjs', 'config/demo.json', dir], { timeout: 90000 });
  const page = await browser.newPage();
  try {
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(join(dir, 'index.html')).href);
    const cards = page.locator('.card:visible');
    const issues = page.locator('.finding:visible');
    const boxes = page.locator('.box:visible');
    assert.equal(await cards.count(), 4);
    assert.equal(await issues.count(), 12);
    assert.equal(await boxes.count(), 12);
    await page.locator('.config summary').click();
    for (const width of [320, 390, 480, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const within = await page.locator('#filter-rule').evaluate(select =>
        select.getBoundingClientRect().right <= select.closest('.filters').getBoundingClientRect().right);
      assert.ok(within, 'rule picker extends beyond the filters at ' + width);
    }
    await page.locator('.config summary').click();
    await page.selectOption('#filter-rule', 'unexpected-overlap');
    assert.deepEqual(await cards.evaluateAll(rows => rows.map(row => row.dataset.scenario)),
      ['desktop-pairs', 'mobile-pairs', 'defect-only']);
    assert.equal(await issues.count(), 3);
    assert.equal(await boxes.count(), 3);
    for (const title of await boxes.evaluateAll(nodes => nodes.map(node => node.title))) {
      assert.match(title, /unexpected-overlap.*#overlap-defect/);
    }
    for (const text of await issues.allTextContents()) assert.match(text, /#overlap-defect/);
    await page.selectOption('#filter-scenario', 'mobile-pairs');
    assert.equal(await cards.count(), 1);
    assert.equal(await issues.count(), 1);
    assert.equal(await boxes.count(), 1);
    assert.equal(await cards.locator('.badge').innerText(), '1 / 4 条问题');
    assert.equal(await cards.locator('img').evaluate(img => img.naturalWidth), 390);
    await page.selectOption('#filter-scenario', 'normal-only');
    assert.equal(await cards.count(), 0);
    assert.equal(await page.locator('#empty-note').isVisible(), true);
    await page.selectOption('#filter-scenario', '');
    await page.selectOption('#filter-rule', '');
    assert.equal(await issues.count(), 12);
    assert.equal(await boxes.count(), 12);
    assert.equal(await cards.first().locator('.badge').innerText(), '4 条问题');
    assert.equal(await page.locator('#empty-note').isVisible(), false);
  } finally {
    await page.close();
  }
});
