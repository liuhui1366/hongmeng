// Supplemental breakpoint checks use a separate fixture and expected outcomes.
// Keep the original independent labels and five-round benchmark unchanged.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { evaluateReport, KNOWN_RULES } from '../tests/evaluation/evaluate.mjs';

const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const configPath = 'tests/breakpoints/scenarios.json';
const labelsPath = 'tests/breakpoints/expectations.json';
const output = resolve(process.argv[2] ?? 'artifacts/breakpoints');
const { scenarios } = await readJson(configPath);
const { cases, expected } = await readJson(labelsPath);
assert.deepEqual(Object.keys(expected).sort(), scenarios.map(s => s.id).sort());
assert.deepEqual(cases.map(c => c.ruleId).sort(), [...KNOWN_RULES].sort());

const labels = scenarios.flatMap(({ id, viewport }) => {
  const row = expected[id];
  assert.equal(row.length, cases.length, id);
  return cases.map(({ ruleId, selector, basis, expectedOccluders }, i) => ({
    id: id + '-' + i, scenarioId: id, viewport, selector, ruleId,
    expected: row[i], expectedOccluders, rationale: basis
  }));
});

execFileSync(process.execPath, ['scan.mjs', configPath, output], { stdio: 'inherit', timeout: 120000 });
const report = await readJson(join(output, 'report.json'));
assert.deepEqual(report.runs.map(run => run.scenario.id), scenarios.map(s => s.id));
const results = [];
for (const run of report.runs) {
  assert.equal(run.status, 'ok', run.scenario.id);
  assert.deepEqual(run.viewport, run.scenario.viewport);
  assert.equal(run.devicePixelRatio, 1);
  const { elements } = await readJson(join(output, run.capture));
  run.capturedSelectors = new Set(elements.filter(e => e.visible).map(e => e.selector));
  const errors = run.findings.filter(f => f.level !== 'info');
  results.push({
    scenarioId: run.scenario.id, viewport: run.viewport,
    expected: expected[run.scenario.id],
    observed: cases.map(c => errors.some(f => c.ruleId === f.ruleId && c.selector === f.selector))
  });
}

const { overall, perRule, details } = evaluateReport(report, { labels });
const passed = overall.fp === 0 && overall.fn === 0 && overall.duplicates === 0 &&
  overall.unexecutedLabels === 0 && overall.tp + overall.tn === 24;
const summary = {
  configPath, labelsPath, environment: report.runs[0].environment, passed,
  results, overall, perRule, ...(passed ? {} : { details })
};
await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log({ passed, ...overall });
if (!passed) process.exitCode = 1;
