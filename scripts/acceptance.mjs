import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const output = resolve(process.argv[2] ?? 'artifacts/acceptance');
const json = value => JSON.stringify(value, null, 2) + '\n';
const demo = JSON.parse(await readFile('config/demo.json', 'utf8'));
const normal = demo.scenarios.find(s => s.id === 'normal-only');
const defect = demo.scenarios.find(s => s.id === 'defect-only');
const missing = { id: 'missing-page', url: 'fixtures/acceptance-missing.html' };
const touch = 'small-touch-target';
const overlap = 'unexpected-overlap';
const targets = {
  [touch]: '#touch-defect',
  'layout-overflow': '#overflow-defect',
  'unexpected-text-truncation': '#text-defect',
  [overlap]: '#overlap-defect'
};

// Exercise the public CLI, including its exit codes, rather than a mock reporter.
const batches = [
  { name: 'full', scenarios: demo.scenarios, exit: 0 },
  { name: 'touch-off', scenarios: [normal, defect], config: { [touch]: { enabled: false } }, exit: 0 },
  { name: 'load-failure', scenarios: [missing, defect], exit: 1 },
  {
    name: 'rule-error', scenarios: [defect], config: { [touch]: { minSize: 0 } }, exit: 1,
    failure: { rule: touch, parameter: /minSize/ }
  },
  { name: 'overlap-off', scenarios: [normal, defect], config: { [overlap]: { enabled: false } }, exit: 0 },
  {
    name: 'overlap-error', scenarios: [defect], config: { [overlap]: { minBlockedRatio: 2 } }, exit: 1,
    failure: { rule: overlap, parameter: /minBlockedRatio/ }
  },
  {
    name: 'overlap-allowed', scenarios: [defect], exit: 0,
    config: { [overlap]: { allowedOccluders: ['#cover'] } }, exempt: overlap
  }
];

async function readEvidence(path) {
  const text = await readFile(path, 'utf8');
  assert.doesNotMatch(text, /file:\/\/\/|[A-Za-z]:[\\/]|\/(?:Users|home|private|tmp)\//,
    '验收文件不能包含本机绝对路径');
  return text;
}

async function checkCapture(dir, run, html) {
  const id = run.scenario.id;
  assert.equal(run.capture, 'captures/' + id + '.json');
  assert.equal(run.screenshot, 'screenshots/' + id + '.png');
  assert.ok(html.includes('href="' + run.capture + '"') && html.includes('src="' + run.screenshot + '"'));
  const capture = JSON.parse(await readEvidence(join(dir, run.capture)));
  assert.deepEqual(capture.scenario, run.scenario);
  assert.deepEqual(capture.viewport, run.scenario.viewport);
  assert.equal(capture.screenshot, run.screenshot);
  const png = await readFile(join(dir, run.screenshot));
  assert.equal(png.readUInt32BE(0), 0x89504e47);
  assert.equal(png.readUInt32BE(16), capture.viewport.width);
  assert.equal(png.readUInt32BE(20), capture.viewport.height);

  // Verify the raw hit-test input that the fourth rule (unexpected-overlap) consumes.
  const element = selector => capture.elements.find(e => e.selector === selector);
  if (id !== 'defect-only') {
    const hits = element('#overlap-normal').hitTests;
    assert.equal(hits.length, 5);
    assert.ok(hits.every(hit => hit.withinTarget));
  }
  if (id !== 'normal-only') {
    const covered = element('#overlap-defect');
    assert.equal(covered.pointerEvents, 'auto');
    assert.equal(covered.hitTests.length, 5);
    for (const { x, y, hitSelector, hitBounds: box, withinTarget } of covered.hitTests) {
      assert.equal(hitSelector, '#cover');
      assert.equal(withinTarget, false);
      assert.ok(box && x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height);
    }
    // The same raw hits must survive disabling the rule, a bad threshold or an exemption.
    const finding = run.findings.find(f => f.ruleId === overlap);
    if (finding) {
      const { measured } = finding;
      assert.equal(measured.sampledPoints, 5);
      assert.equal(measured.blockedPoints, 5);
      assert.equal(measured.blockedRatio, 1);
      assert.equal(measured.occluders.length, 1);
      assert.equal(measured.occluders[0].selector, '#cover');
      assert.deepEqual(measured.occluders[0].bounds, covered.hitTests[0].hitBounds);
      assert.deepEqual(measured.affectedPoints, covered.hitTests.map(({ x, y, hitSelector }) => ({ x, y, hitSelector })));
    }
    assert.equal(element('#text-defect').hasText, true);
  }
}

async function verify({ name, scenarios, config = {}, exit, failure, exempt }) {
  const dir = join(output, name);
  await mkdir(dir, { recursive: true });
  const input = join(dir, 'config.json');
  await writeFile(input, json({ defaults: demo.defaults, scenarios, config }));
  const result = spawnSync(process.execPath, ['scan.mjs', input, dir], { encoding: 'utf8', timeout: 90000 });
  if (result.error) throw result.error;
  assert.equal(result.status, exit, name + ' 退出码异常 ' + result.stderr);
  const report = JSON.parse(await readEvidence(join(dir, 'report.json')));
  const html = await readEvidence(join(dir, 'index.html'));
  assert.deepEqual(report.runs.map(r => r.scenario.id), scenarios.map(s => s.id));
  const effective = Object.fromEntries(Object.keys(targets).map(id => [id, { enabled: true, ...config[id] }]));
  assert.deepEqual(report.config, effective);
  const active = Object.keys(effective).filter(id => effective[id].enabled);
  const expectedSummary = {
    scenarios: scenarios.length, ok: 0, partial: 0, failed: 0, findings: 0, info: 0, byRule: {}
  };
  for (const run of report.runs) {
    const id = run.scenario.id;
    const expected = id === missing.id ? 'failed' : failure ? 'partial' : 'ok';
    expectedSummary[expected]++;
    assert.equal(run.status, expected, name + '/' + id);
    assert.ok(html.includes('data-scenario="' + id + '" data-status="' + expected + '"'));
    if (expected === 'failed') {
      assert.equal(run.stage, 'load');
      assert.ok(run.error && !run.capture && !run.screenshot && !run.findings);
      continue;
    }
    assert.deepEqual(run.ruleErrors.map(e => e.ruleId), failure ? [failure.rule] : []);
    if (failure) {
      assert.match(run.ruleErrors[0].error, failure.parameter);
      assert.match(html, /部分失败/);
    }
    const wanted = id === normal.id ? [] : active.filter(rule => rule !== failure?.rule && rule !== exempt).sort();
    assert.deepEqual(run.findings.map(f => f.ruleId).sort(), wanted);
    expectedSummary.findings += wanted.length;
    for (const rule of wanted) {
      expectedSummary.byRule[rule] = (expectedSummary.byRule[rule] ?? 0) + 1;
    }
    for (const finding of run.findings) {
      assert.equal(finding.selector, targets[finding.ruleId]);
      assert.notEqual(finding.level, 'info');
      assert.ok(html.includes(finding.selector));
    }
    if (!wanted.length) assert.match(html, /未发现问题/);
    await checkCapture(dir, run, html);
  }
  assert.deepEqual(report.summary, expectedSummary);
  console.log(name, '通过', report.runs.map(r => r.scenario.id + '=' + r.status).join(' '));
  return {
    name, exitCode: result.status, config: name + '/config.json', html: name + '/index.html',
    report: name + '/report.json', summary: report.summary, timings: report.timings
  };
}

await mkdir(output, { recursive: true });
const summary = join(output, 'summary.json');
const results = [];
await writeFile(summary, json({ passed: false }));
for (const batch of batches) results.push(await verify(batch));
await writeFile(summary, json({ passed: true, registeredRules: Object.keys(targets), batches: results }));
