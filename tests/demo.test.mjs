import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launchBrowser, createCapture } from '../src/driver/browser.mjs';
import { loadConfig } from '../src/scheduler/config.mjs';
import { createScanner, overflowRule, overlapRule, touchRule } from '../scanner.mjs';

test('demo captures four pairs and isolates normal and defective targets', async t => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const dir = await mkdtemp(join(tmpdir(), 'p04-demo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options = await loadConfig('config/demo.json');
  const scan = createScanner([touchRule, overflowRule, overlapRule]);
  const { runs } = await scan({ ...options, capture: createCapture(browser, dir) });
  for (const run of runs) {
    assert.equal(run.status, 'ok', run.error);
    const elements = run.context.elements.filter(e => e.visible);
    const mode = new URL(run.scenario.url, 'file:///').searchParams.get('mode');
    const modes = mode ? [mode] : ['normal', 'defect'];
    assert.equal(elements.length, modes.length * 4);
    for (const kind of modes) {
      const target = name => elements.find(e => e.selector === '#' + name + '-' + kind);
      const defective = kind === 'defect';
      const { bounds, container } = target('overflow');
      const right = box => box.x + box.width;
      assert.equal(right(bounds) - right(container.bounds), defective ? 24 : 0);
      const hits = target('overlap').hitTests;
      assert.equal(hits.length, 5);
      assert.ok(hits.every(hit => defective ? hit.hitSelector === '#cover' : hit.withinTarget));
      const { width, height } = target('touch').bounds;
      assert.deepEqual([width, height], defective ? [32, 32] : [48, 48]);
      const metrics = target('text').textMetrics;
      assert.equal(metrics.scrollHeight > metrics.clientHeight, defective);
      if (defective) assert.equal(metrics.overflowY, 'hidden');
    }
    const issues = run.findings.map(f => f.ruleId + ':' + f.selector).sort();
    assert.deepEqual(issues, mode === 'normal' ? [] :
      ['layout-overflow:#overflow-defect', 'small-touch-target:#touch-defect', 'unexpected-overlap:#overlap-defect']);
  }
});

test('demo controls switch samples and exercise pointer blocking', async t => {
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  await page.goto(new URL('../demo/index.html', import.meta.url).href);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.locator('#overlap-normal').click();
  assert.equal(await page.locator('#overlap-normal').textContent(), '已领取');
  const box = await page.locator('#overlap-defect').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  assert.equal(await page.locator('#overlap-defect').textContent(), '领取票券');
  for (const button of await page.locator('.star').all()) {
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
  }
  for (const mode of ['normal', 'defect', 'all']) {
    await page.locator('[data-mode="' + mode + '"]').click();
    assert.equal(await page.locator('[data-sample]:visible').count(), mode === 'all' ? 8 : 4);
  }
});
