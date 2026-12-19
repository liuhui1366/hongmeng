import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScanner } from '../../scanner.mjs';
import { launchBrowser, createCapture } from '../../src/driver/browser.mjs';
import { loadConfig } from '../../src/scheduler/config.mjs';

let browser;
let outputDir;
let capture;

before(async () => {
  browser = await launchBrowser();
  outputDir = await mkdtemp(join(tmpdir(), 'p04-layout-'));
  capture = createCapture(browser, outputDir);
});

after(async () => {
  await browser?.close();
  if (outputDir) await rm(outputDir, { recursive: true, force: true });
});

test('real captures: defect reports 24 CSS px; fit and allowed scroll report nothing', async () => {
  const options = await loadConfig('config/layout.json');
  const { runs } = await createScanner()({ ...options, capture });
  assert.deepEqual(runs.map(run => run.status), ['ok', 'ok', 'ok']);
  const [defect, fit, scroll] = runs;

  assert.deepEqual(defect.findings.map(item => item.ruleId), ['layout-overflow']);
  assert.deepEqual(defect.findings.map(item => item.selector), ['#overflow-card']);
  const [finding] = defect.findings;
  assert.equal(finding.measured.overflow.right, 24);
  assert.deepEqual(finding.measured.directions, ['right']);
  assert.equal(finding.measured.container.selector, '#layout-overflow-container');
  assert.equal(finding.threshold, 0);
  assert.equal(finding.unit, 'CSS px');

  assert.deepEqual(fit.findings, []);
  assert.deepEqual(scroll.findings, []);

  const list = scroll.context.elements.find(element => element.selector === '#overflow-list');
  assert.ok(list, 'should capture the overflowing list inside its scroll container');
  assert.equal(list.container.overflowX, 'auto');
  assert.ok(list.container.scrollWidth > list.container.clientWidth);
  assert.ok(list.bounds.x + list.bounds.width >
    list.container.bounds.x + list.container.bounds.width,
  'the list really overflows its container box; the rule must suppress it because that axis is scrollable');
});
