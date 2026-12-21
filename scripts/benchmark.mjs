import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const config = 'config/demo.json';
const demo = JSON.parse(await readFile(config, 'utf8'));
const output = process.argv[2] ?? 'artifacts/benchmark';
const summary = join(output, 'summary.json');
const json = value => JSON.stringify(value, null, 2) + '\n';
const measurements = [];
let baseline;

await mkdir(output, { recursive: true });
await writeFile(summary, json({ passed: false }));
for (let round = 1; round <= 5; round++) {
  // Alternate the order to reduce the effect of system warm-up.
  for (const concurrency of round % 2 ? [1, 2] : [2, 1]) {
    const dir = join(output, 'round-' + round + '-c' + concurrency);
    await mkdir(dir, { recursive: true });
    const input = join(dir, 'config.json');
    await writeFile(input, json({ ...demo, concurrency }));
    const result = spawnSync(process.execPath, ['scan.mjs', input, dir], { encoding: 'utf8', timeout: 90000 });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, dir + ' ' + result.stdout + result.stderr);
    const report = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
    assert.deepEqual(report.runs.map(r => r.scenario.id), demo.scenarios.map(s => s.id));
    assert.ok(report.runs.every(r => r.status === 'ok' && r.ruleErrors.length === 0));
    // Each rule must fire on both paired views and the defects-only page.
    // Identical but incomplete runs should not pass the performance check.
    assert.deepEqual(report.summary.byRule, {
      'small-touch-target': 3, 'layout-overflow': 3, 'unexpected-overlap': 3,
      'unexpected-text-truncation': 3
    });
    // Compare the actual findings, geometry and environment, excluding timing noise.
    const comparable = report.runs.map(({ timings, ...run }) => run);
    baseline ??= comparable;
    assert.deepEqual(comparable, baseline, dir + ' 场景、环境或检测结果变化');
    const { batchMs, reportMs } = report.timings;
    measurements.push({
      round, concurrency, batchMs, reportMs,
      sceneMs: Object.fromEntries(report.runs.map(r => [r.scenario.id, r.timings.totalMs]))
    });
    console.log(dir, batchMs + ' ms', report.summary.findings + ' 条问题');
  }
}

function median(concurrency) {
  const times = measurements.filter(m => m.concurrency === concurrency).map(m => m.batchMs);
  return times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
}
const serialMs = median(1);
const parallelMs = median(2);
const reductionPercent = Number(((1 - parallelMs / serialMs) * 100).toFixed(1));
await writeFile(summary, json({
  passed: true, config, environment: baseline[0].environment,
  scenarios: baseline.map(r => ({
    id: r.scenario.id, viewport: r.viewport, status: r.status,
    findings: r.findings.map(({ ruleId, selector }) => ({ ruleId, selector }))
  })),
  measurements, medianBatchMs: { serialMs, parallelMs }, reductionPercent
}));
console.log({ serialMs, parallelMs, reductionPercent });
