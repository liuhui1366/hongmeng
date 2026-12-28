import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  evaluateReport,
  jaccard,
  median,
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

test('rejects duplicate labels, excludes missing targets, and accounts for a wrong blocker', () => {
  const base = { scenarioId: 's', ruleId: 'unexpected-overlap', selector: '#cta', expected: true,
    expectedOccluders: ['#panel'] };
  const report = { runs: [{ scenario: { id: 's' }, status: 'ok', capturedSelectors: new Set(['#cta']),
    findings: [{ ruleId: base.ruleId, selector: '#cta', measured: { occluders: [{ selector: '#wrong' }] } }] }] };
  assert.throws(() => evaluateReport(report, { labels: [base, base] }), /重复/);
  const result = evaluateReport(report, { labels: [base, { ...base, selector: '#omitted', expected: false }] });
  assert.equal(result.overall.unexecutedLabels, 1);
  assert.equal(result.overall.tn, 0);
  assert.equal(result.overall.fp, 1);
  assert.equal(result.overall.fn, 1);
  assert.equal(result.overall.f1Percent, 0);
});

test('measures non-binary Jaccard similarity, even medians and invalid round counts', async () => {
  const make = (...selectors) => ({ runs: [{ scenario: { id: 's' }, findings:
    selectors.map(selector => ({ ruleId: 'layout-overflow', selector })) }] });
  assert.equal(jaccard(make('#a', '#b'), make('#b', '#c')), 1 / 3);
  assert.equal(jaccard(make(), make()), 1);
  assert.equal(median([2, 8, 3, 1]), 2.5);
  await assert.rejects(runMultiRoundEvaluation({ rounds: 0 }), /rounds/);
});

test('requires a real positive text control and no graphic warning in the current report', () => {
  const snapshot = { elements: [{ selector: '#bnd-pure-graphic', hasText: false,
    textMetrics: { clientWidth: 80, scrollWidth: 99, clientHeight: 20, scrollHeight: 20, overflowX: 'hidden' } }] };
  const run = { status: 'ok', findings: [] };
  assert.equal(verifyPureGraphicRegression(snapshot, run).verified, false);
  for (const selector of ['#bnd-text-clip-css', '#bnd-text-vclip']) {
    run.findings.push({ ruleId: 'unexpected-text-truncation', selector });
  }
  assert.equal(verifyPureGraphicRegression(snapshot, run).verified, true);
  run.findings.push({ ruleId: 'unexpected-text-truncation', selector: '#bnd-pure-graphic' });
  assert.equal(verifyPureGraphicRegression(snapshot, run).verified, false);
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

    // Keep the original independent labels unchanged as a regression target.
    assert.equal(summary.accuracy.overall.tp, 21);
    assert.equal(summary.accuracy.overall.fp, 0);
    assert.equal(summary.accuracy.overall.fn, 0);
    assert.equal(summary.accuracy.overall.tn, 27);
    assert.equal(summary.accuracy.overall.infoCount, 4);
    assert.equal(summary.consistency.jaccardSimilarity, 1);
    assert.ok(summary.timings.rounds.every(r => r.passed));
    assert.equal(summary.regressionCheck.verified, true);

    const round1Report = JSON.parse(await readFile(join(dir, 'round-1', 'report.json'), 'utf8'));
    const round2Report = JSON.parse(await readFile(join(dir, 'round-2', 'report.json'), 'utf8'));
    assert.deepEqual(stableSignature(round1Report), stableSignature(round2Report));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
