import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  evaluateReport,
  runMultiRoundEvaluation,
  stableSignature,
  verifyPureGraphicRegression
} from './evaluate.mjs';

test('evaluator calibrates hit, false positive, miss, duplicate, info and failed/partial states', () => {
  const labelSet = {
    labelSetId: 'calibration-hand-check',
    labels: [
      { id: 'C1', scenarioId: 's-ok', ruleId: 'small-touch-target', selector: '#hit-btn', expected: true },
      { id: 'C2', scenarioId: 's-ok', ruleId: 'small-touch-target', selector: '#normal-btn', expected: false },
      { id: 'C3', scenarioId: 's-ok', ruleId: 'layout-overflow', selector: '#missed-card', expected: true },
      { id: 'C4', scenarioId: 's-ok', ruleId: 'unexpected-text-truncation', selector: '#ellipsis', expected: false },
      { id: 'C5', scenarioId: 's-fail', ruleId: 'small-touch-target', selector: '#unreached', expected: true },
      { id: 'C6', scenarioId: 's-partial', ruleId: 'unexpected-overlap', selector: '#errored-rule', expected: true }
    ]
  };

  const report = {
    config: {
      'small-touch-target': { enabled: true },
      'layout-overflow': { enabled: true },
      'unexpected-overlap': { enabled: true },
      'unexpected-text-truncation': { enabled: true }
    },
    runs: [
      {
        scenario: { id: 's-ok' },
        status: 'ok',
        ruleErrors: [],
        findings: [
          // 1 次命中 + 1 次同一元素重复报警
          { ruleId: 'small-touch-target', selector: '#hit-btn', level: 'error', reason: '32x32' },
          { ruleId: 'small-touch-target', selector: '#hit-btn', level: 'error', reason: 'duplicate' },
          // 1 次多报（误报）
          { ruleId: 'small-touch-target', selector: '#normal-btn', level: 'error', reason: 'pseudo' },
          // 1 条设计允许的 info，不计入缺陷报警
          { ruleId: 'unexpected-text-truncation', selector: '#ellipsis', level: 'info', reason: 'ellipsis' }
        ]
      },
      {
        scenario: { id: 's-fail' },
        status: 'failed',
        stage: 'load',
        error: 'HTTP 404'
      },
      {
        scenario: { id: 's-partial' },
        status: 'partial',
        ruleErrors: [{ ruleId: 'unexpected-overlap', error: 'bad option' }],
        findings: []
      }
    ]
  };

  const res = evaluateReport(report, labelSet);
  assert.equal(res.overall.tp, 1);
  assert.equal(res.overall.fp, 1);
  assert.equal(res.overall.fn, 1);
  assert.equal(res.overall.tn, 1);
  assert.equal(res.overall.duplicates, 1);
  assert.equal(res.overall.infoCount, 1);
  assert.equal(res.overall.unexecutedLabels, 2);
  assert.equal(res.overall.falseDiscoveryRatePercent, 50);
  assert.equal(res.overall.missRatePercent, 50);
});

test('independent ground-truth suite evaluates four rules consistently across two browser rounds', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'p04-eval-'));
  try {
    const summary = await runMultiRoundEvaluation({ outputDir: dir, rounds: 2 });
    assert.equal(summary.passed, true);
    assert.equal(summary.consistency.allRoundsIdentical, true);
    assert.equal(summary.accuracy.overall.totalLabels, 48);
    assert.equal(summary.accuracy.overall.unexecutedLabels, 0);
    assert.equal(summary.accuracy.overall.duplicates, 0);

    // 核对 21 个缺陷正例命中 20 个、漏报 1 个（5 点采样边缘盲区）；27 个反例正确排除 24 个、已知边界误报 3 个
    assert.equal(summary.accuracy.overall.tp, 20);
    assert.equal(summary.accuracy.overall.fp, 3);
    assert.equal(summary.accuracy.overall.fn, 1);
    assert.equal(summary.accuracy.overall.tn, 24);
    assert.equal(summary.regressionCheck.verified, true);

    const round1Report = JSON.parse(await readFile(join(dir, 'round-1', 'report.json'), 'utf8'));
    const round2Report = JSON.parse(await readFile(join(dir, 'round-2', 'report.json'), 'utf8'));
    assert.deepEqual(stableSignature(round1Report), stableSignature(round2Report));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
