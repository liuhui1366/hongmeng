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
  outputDir = await mkdtemp(join(tmpdir(), 'p04-overlap-'));
  capture = createCapture(browser, outputDir);
});

after(async () => {
  await browser?.close();
  if (outputDir) await rm(outputDir, { recursive: true, force: true });
});

test('demo: unexpected-overlap flags only #overlap-defect across viewports and keeps normal clean', async () => {
  const options = await loadConfig('config/demo.json');
  const { runs } = await createScanner()({ ...options, capture });
  assert.deepEqual(runs.map(run => run.status), ['ok', 'ok', 'ok', 'ok']);
  for (const run of runs) {
    const findings = run.findings.filter(finding => finding.ruleId === 'unexpected-overlap');
    if (run.scenario.id === 'normal-only') {
      assert.deepEqual(findings, [], run.scenario.id);
      continue;
    }
    assert.deepEqual(findings.map(finding => finding.selector), ['#overlap-defect'], run.scenario.id);
    const [finding] = findings;
    assert.equal(finding.level, 'error');
    assert.equal(finding.measured.sampledPoints, 5);
    assert.equal(finding.measured.blockedPoints, 5);
    assert.equal(finding.measured.blockedRatio, 1);
    assert.deepEqual(finding.measured.occluders.map(occ => occ.selector), ['#cover']);
    assert.equal(finding.measured.occluders[0].hitPoints, 5);
    assert.deepEqual(finding.measured.occluders[0].intersection, finding.visibleBounds);
    assert.equal(finding.measured.affectedPoints.length, 5);
    assert.ok(finding.measured.affectedPoints.every(point => point.hitSelector === '#cover'));
    assert.match(finding.reason, /#cover/);
  }
});

test('allowed modal layer is excluded; the same capture reports it when no allow list is given', async () => {
  const options = await loadConfig('config/overlap.json');
  const allowed = await createScanner()({ ...options, capture });
  assert.deepEqual(allowed.runs.map(run => run.status), ['ok']);
  assert.deepEqual(allowed.runs[0].findings, []);

  const strictConfig = { ...options.config, 'unexpected-overlap': { enabled: true } };
  const strict = await createScanner()({ ...options, capture, config: strictConfig });
  assert.equal(strict.runs[0].status, 'ok');
  const findings = strict.runs[0].findings.filter(finding => finding.ruleId === 'unexpected-overlap');
  assert.deepEqual(findings.map(finding => finding.selector).sort(),
    ['#background-action', '#background-action-2']);
  for (const finding of findings) {
    assert.equal(finding.measured.blockedPoints, 5);
    assert.ok(finding.measured.occluders.some(occ =>
      occ.selector === '#modal-layer' || occ.selector.startsWith('#modal-layer > ')));
    assert.ok(finding.measured.occluders.every(occ =>
      occ.selector === '#modal-layer' || occ.selector.startsWith('#modal-layer > ')));
  }
  const modalOwnButtons = strict.runs[0].findings
    .filter(finding => finding.selector === '#modal-cancel' || finding.selector === '#modal-confirm');
  assert.deepEqual(modalOwnButtons, []);

  const allowedAgain = await createScanner()({
    ...options, capture,
    config: { ...options.config, 'unexpected-overlap': { enabled: true, allowedOccluders: ['#modal-layer'] } }
  });
  assert.deepEqual(allowedAgain.runs[0].findings, []);
});
