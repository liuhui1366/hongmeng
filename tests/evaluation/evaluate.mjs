// 成员 D：独立标注匹配、误报/漏报统计与五轮一致性评估脚本。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KNOWN_RULES = [
  'small-touch-target',
  'layout-overflow',
  'unexpected-overlap',
  'unexpected-text-truncation'
];

const roundRate = value => Number((value * 100).toFixed(2));
const safeRatio = (num, den) => den > 0 ? roundRate(num / den) : null;

export function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * 按「scenarioId + ruleId + selector」一对一匹配人工标签与 report.json 输出。
 * - 每个标签和每条 error 预测最多匹配一次；同一三元组的多余报警记入 duplicates。
 * - level === 'info' 单独统计到 infoFindings，不计入缺陷报警。
 * - 场景 failed、规则在 ruleErrors 中（partial）或配置 enabled === false 时，相关标签单列到 unexecuted。
 * - 若已完成规则在标签表之外的元素上报出 error finding，同样计为一次误报（unlabeledFp）。
 */
export function evaluateReport(report, labelSet, ruleIds = KNOWN_RULES) {
  const labels = Array.isArray(labelSet?.labels) ? labelSet.labels : [];
  const runsByScenario = new Map((report?.runs ?? []).map(run => [run.scenario?.id, run]));
  const config = report?.config ?? {};

  const statsByRule = Object.fromEntries(ruleIds.map(id => [id, {
    ruleId: id,
    tp: 0,
    fp: 0,
    fn: 0,
    tn: 0,
    duplicates: 0,
    infoCount: 0,
    unexecutedLabels: 0,
    labeledPositives: 0,
    labeledNegatives: 0
  }]));

  const details = {
    hits: [],
    falsePositives: [],
    falseNegatives: [],
    trueNegatives: [],
    duplicates: [],
    infoFindings: [],
    unexecuted: [],
    failedScenarios: [],
    partialScenarios: []
  };

  for (const run of report?.runs ?? []) {
    const scenarioId = run.scenario?.id;
    if (run.status === 'failed') {
      details.failedScenarios.push({ scenarioId, stage: run.stage ?? 'unknown', error: run.error ?? '' });
    } else if (run.status === 'partial') {
      details.partialScenarios.push({
        scenarioId,
        ruleErrors: (run.ruleErrors ?? []).map(e => ({ ruleId: e.ruleId, error: e.error }))
      });
    }
  }

  // 索引所有可参与评估的预测（仅来自场景非 failed 且该规则未抛错、未禁用）
  const activePredictions = new Map();
  for (const run of report?.runs ?? []) {
    const scenarioId = run.scenario?.id;
    if (!scenarioId || run.status === 'failed') continue;
    const erroredRules = new Set((run.ruleErrors ?? []).map(e => e.ruleId));

    for (const finding of run.findings ?? []) {
      const ruleId = finding.ruleId;
      if (!statsByRule[ruleId]) continue;
      if (config[ruleId]?.enabled === false || erroredRules.has(ruleId)) continue;
      if (finding.level === 'info') {
        statsByRule[ruleId].infoCount += 1;
        details.infoFindings.push({
          scenarioId, ruleId, selector: finding.selector, reason: finding.reason
        });
        continue;
      }
      const key = `${scenarioId}::${ruleId}::${finding.selector}`;
      if (!activePredictions.has(key)) {
        activePredictions.set(key, { matched: false, finding, scenarioId, ruleId });
      } else {
        statsByRule[ruleId].duplicates += 1;
        details.duplicates.push({
          scenarioId, ruleId, selector: finding.selector, reason: finding.reason
        });
      }
    }
  }

  // 逐条核对人工标签
  for (const label of labels) {
    const { id, scenarioId, ruleId, selector, expected, expectedOccluders } = label;
    const bucket = statsByRule[ruleId];
    if (!bucket) continue;
    if (expected) bucket.labeledPositives += 1;
    else bucket.labeledNegatives += 1;

    const run = runsByScenario.get(scenarioId);
    const ruleDisabled = config[ruleId]?.enabled === false;
    const ruleErrored = (run?.ruleErrors ?? []).some(e => e.ruleId === ruleId);
    if (!run || run.status === 'failed' || ruleDisabled || ruleErrored) {
      bucket.unexecutedLabels += 1;
      const reason = !run ? 'missing-scenario'
        : run.status === 'failed' ? `scenario-failed:${run.stage ?? 'unknown'}`
        : ruleDisabled ? 'rule-disabled' : 'rule-error';
      details.unexecuted.push({ labelId: id, scenarioId, ruleId, selector, expected, reason });
      continue;
    }

    const key = `${scenarioId}::${ruleId}::${selector}`;
    const pred = activePredictions.get(key);
    if (pred) {
      pred.matched = true;
      const actualOccluders = (pred.finding.measured?.occluders ?? []).map(o => o.selector);
      const occluderMatched = !Array.isArray(expectedOccluders) || !expectedOccluders.length
        || expectedOccluders.every(exp => actualOccluders.some(act => act === exp || act.startsWith(exp + ' ')));
      if (expected && occluderMatched) {
        bucket.tp += 1;
        details.hits.push({
          labelId: id, scenarioId, ruleId, selector,
          reason: pred.finding.reason, category: label.category ?? 'positive'
        });
      } else {
        bucket.fp += 1;
        details.falsePositives.push({
          labelId: id, scenarioId, ruleId, selector,
          source: expected ? 'occluder-mismatch' : 'labeled-negative',
          rationale: label.rationale,
          actualReason: pred.finding.reason
        });
      }
    } else if (expected) {
      bucket.fn += 1;
      details.falseNegatives.push({
        labelId: id, scenarioId, ruleId, selector,
        category: label.category ?? 'positive',
        rationale: label.rationale
      });
    } else {
      bucket.tn += 1;
      details.trueNegatives.push({
        labelId: id, scenarioId, ruleId, selector, category: label.category ?? 'negative'
      });
    }
  }

  // 检查未被任何人工标签覆盖的额外 error 报警，按误报计入
  for (const [, pred] of activePredictions) {
    if (pred.matched) continue;
    const bucket = statsByRule[pred.ruleId];
    bucket.fp += 1;
    details.falsePositives.push({
      labelId: null,
      scenarioId: pred.scenarioId,
      ruleId: pred.ruleId,
      selector: pred.finding.selector,
      source: 'unlabeled-element',
      rationale: '该元素在人工检查中无预期缺陷，未列入应报标签。',
      actualReason: pred.finding.reason
    });
  }

  const perRule = ruleIds.map(id => {
    const s = statsByRule[id];
    const precision = safeRatio(s.tp, s.tp + s.fp);
    const recall = safeRatio(s.tp, s.tp + s.fn);
    const f1 = (precision !== null && recall !== null && precision + recall > 0)
      ? Number(((2 * precision * recall) / (precision + recall)).toFixed(2))
      : null;
    return {
      ...s,
      // 按分工计划书定义：误报占比 = FP/(TP+FP)，漏报率 = FN/(TP+FN)；同时给出反例误报率 FP/(FP+TN)
      falseDiscoveryRatePercent: safeRatio(s.tp + s.fp > 0 ? s.fp : 0, s.tp + s.fp),
      falsePositiveRatePercent: safeRatio(s.fp, s.fp + s.tn),
      missRatePercent: safeRatio(s.fn, s.tp + s.fn),
      precisionPercent: precision,
      recallPercent: recall,
      f1Percent: f1
    };
  });

  const totals = perRule.reduce((acc, item) => ({
    tp: acc.tp + item.tp,
    fp: acc.fp + item.fp,
    fn: acc.fn + item.fn,
    tn: acc.tn + item.tn,
    duplicates: acc.duplicates + item.duplicates,
    infoCount: acc.infoCount + item.infoCount,
    unexecutedLabels: acc.unexecutedLabels + item.unexecutedLabels,
    labeledPositives: acc.labeledPositives + item.labeledPositives,
    labeledNegatives: acc.labeledNegatives + item.labeledNegatives
  }), {
    tp: 0, fp: 0, fn: 0, tn: 0, duplicates: 0, infoCount: 0,
    unexecutedLabels: 0, labeledPositives: 0, labeledNegatives: 0
  });

  const precision = safeRatio(totals.tp, totals.tp + totals.fp);
  const recall = safeRatio(totals.tp, totals.tp + totals.fn);
  const overall = {
    ...totals,
    totalLabels: labels.length,
    falseDiscoveryRatePercent: safeRatio(totals.fp, totals.tp + totals.fp),
    falsePositiveRatePercent: safeRatio(totals.fp, totals.fp + totals.tn),
    missRatePercent: safeRatio(totals.fn, totals.tp + totals.fn),
    precisionPercent: precision,
    recallPercent: recall,
    f1Percent: (precision !== null && recall !== null && precision + recall > 0)
      ? Number(((2 * precision * recall) / (precision + recall)).toFixed(2))
      : null
  };

  return { overall, perRule, details };
}

/**
 * 提取忽略时间戳与耗时波动后的稳定问题集合签名，用于多轮可复现性比对。
 */
export function stableSignature(report) {
  return (report?.runs ?? []).map(run => ({
    scenarioId: run.scenario?.id,
    status: run.status,
    viewport: run.viewport,
    ruleErrors: (run.ruleErrors ?? []).map(e => `${e.ruleId}:${e.error}`).sort(),
    findings: (run.findings ?? []).map(f => ({
      ruleId: f.ruleId,
      selector: f.selector,
      level: f.level ?? 'error',
      bounds: f.bounds
    })).sort((a, b) =>
      `${a.ruleId}::${a.selector}::${a.level}`.localeCompare(`${b.ruleId}::${b.selector}::${b.level}`)
    )
  }));
}

/**
 * 模拟修复前（提交 3e09615，未过滤 hasText === false）与修复后（876af5c+）在边界集采集快照上的回归对比。
 */
export function verifyPureGraphicRegression(captureSnapshot) {
  const target = (captureSnapshot?.elements ?? []).find(e => e.selector === '#bnd-pure-graphic');
  if (!target) return { verified: false, reason: 'missing #bnd-pure-graphic in capture' };
  const m = target.textMetrics;
  const legacyWouldAlert = Boolean(
    m && target.visible !== false &&
    m.clientWidth > 0 && m.clientHeight > 0 &&
    ((m.scrollWidth - m.clientWidth > 1 && ['hidden', 'clip'].includes(m.overflowX)) ||
     (m.scrollHeight - m.clientHeight > 1 && ['hidden', 'clip'].includes(m.overflowY)))
  );
  const fixedSuppresses = target.hasText === false;
  return {
    verified: legacyWouldAlert && fixedSuppresses,
    selector: '#bnd-pure-graphic',
    baselineCommit: '3e09615',
    fixedCommit: '876af5c',
    hasText: target.hasText,
    clientWidth: m?.clientWidth ?? null,
    scrollWidth: m?.scrollWidth ?? null,
    legacyWouldAlert,
    currentAlerts: !fixedSuppresses && legacyWouldAlert
  };
}

export async function runMultiRoundEvaluation({
  configPath = 'tests/cases/evaluation.config.json',
  labelsPath = 'tests/labels/ground-truth.json',
  outputDir = 'artifacts/evaluation',
  rounds = 5
} = {}) {
  const out = resolve(outputDir);
  await mkdir(out, { recursive: true });
  const labelSet = JSON.parse(await readFile(resolve(labelsPath), 'utf8'));
  const roundRecords = [];
  let baselineSig = null;
  let allConsistent = true;
  let firstEvaluation = null;
  let firstReport = null;
  let regression = null;

  for (let round = 1; round <= rounds; round++) {
    const roundDir = join(out, `round-${round}`);
    const res = spawnSync(process.execPath, ['scan.mjs', configPath, roundDir], {
      encoding: 'utf8',
      timeout: 120000
    });
    if (res.error) throw res.error;
    assert.equal(res.status, 0, `第 ${round} 轮扫描异常退出 (${res.status}): ${res.stderr}`);

    const report = JSON.parse(await readFile(join(roundDir, 'report.json'), 'utf8'));
    const sig = JSON.stringify(stableSignature(report));
    if (baselineSig === null) {
      baselineSig = sig;
      firstReport = report;
      firstEvaluation = evaluateReport(report, labelSet);
      const boundaryCapture = JSON.parse(
        await readFile(join(roundDir, 'captures', 'boundary-standard.json'), 'utf8')
      );
      regression = verifyPureGraphicRegression(boundaryCapture);
    } else if (sig !== baselineSig) {
      allConsistent = false;
    }

    const stageTotals = report.runs.reduce((acc, run) => {
      const t = run.timings ?? {};
      acc.loadMs += t.loadMs ?? 0;
      acc.waitMs += t.waitMs ?? 0;
      acc.collectMs += t.collectMs ?? 0;
      acc.screenshotMs += t.screenshotMs ?? 0;
      acc.rulesMs += t.rulesMs ?? 0;
      acc.sceneTotalMs += t.totalMs ?? 0;
      return acc;
    }, { loadMs: 0, waitMs: 0, collectMs: 0, screenshotMs: 0, rulesMs: 0, sceneTotalMs: 0 });

    roundRecords.push({
      round,
      batchMs: report.timings?.batchMs ?? 0,
      reportMs: report.timings?.reportMs ?? 0,
      findings: report.summary?.findings ?? 0,
      info: report.summary?.info ?? 0,
      consistentWithRound1: sig === baselineSig,
      stageSumMs: stageTotals,
      perScenarioMs: Object.fromEntries(report.runs.map(r => [r.scenario.id, r.timings?.totalMs ?? 0]))
    });
  }

  const batchTimes = roundRecords.map(r => r.batchMs);
  const summary = {
    passed: allConsistent && firstEvaluation.overall.unexecutedLabels === 0 && Boolean(regression?.verified),
    labelSetId: labelSet.labelSetId,
    configPath,
    labelsPath,
    rounds,
    environment: firstReport?.runs?.[0]?.environment ?? null,
    consistency: {
      allRoundsIdentical: allConsistent,
      jaccardSimilarity: allConsistent ? 1 : 0,
      findingsPerRound: roundRecords.map(r => r.findings),
      infoPerRound: roundRecords.map(r => r.info)
    },
    timings: {
      medianBatchMs: median(batchTimes),
      minBatchMs: Math.min(...batchTimes),
      maxBatchMs: Math.max(...batchTimes),
      medianReportMs: median(roundRecords.map(r => r.reportMs)),
      medianStageSumMs: {
        loadMs: median(roundRecords.map(r => r.stageSumMs.loadMs)),
        waitMs: median(roundRecords.map(r => r.stageSumMs.waitMs)),
        collectMs: median(roundRecords.map(r => r.stageSumMs.collectMs)),
        screenshotMs: median(roundRecords.map(r => r.stageSumMs.screenshotMs)),
        rulesMs: median(roundRecords.map(r => r.stageSumMs.rulesMs))
      },
      rounds: roundRecords
    },
    accuracy: {
      overall: firstEvaluation.overall,
      perRule: firstEvaluation.perRule
    },
    discrepancies: {
      falsePositives: firstEvaluation.details.falsePositives,
      falseNegatives: firstEvaluation.details.falseNegatives,
      duplicates: firstEvaluation.details.duplicates,
      unexecuted: firstEvaluation.details.unexecuted
    },
    regressionCheck: regression
  };

  await writeFile(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const outputDir = process.argv[2] ?? 'artifacts/evaluation';
  const rounds = Number.parseInt(process.argv[3] ?? '5', 10);
  const summary = await runMultiRoundEvaluation({ outputDir, rounds });
  console.log('评估完成:', {
    passed: summary.passed,
    totalLabels: summary.accuracy.overall.totalLabels,
    tp: summary.accuracy.overall.tp,
    fp: summary.accuracy.overall.fp,
    fn: summary.accuracy.overall.fn,
    tn: summary.accuracy.overall.tn,
    falseDiscoveryRatePercent: summary.accuracy.overall.falseDiscoveryRatePercent,
    missRatePercent: summary.accuracy.overall.missRatePercent,
    medianBatchMs: summary.timings.medianBatchMs,
    allRoundsIdentical: summary.consistency.allRoundsIdentical
  });
  if (!summary.passed) process.exitCode = 1;
}
