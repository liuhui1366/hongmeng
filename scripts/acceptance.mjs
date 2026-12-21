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
const targets = {
  [touch]: '#touch-defect',
  'layout-overflow': '#overflow-defect',
  'unexpected-text-truncation': '#text-defect',
  'unexpected-overlap': '#overlap-defect'
};

// Exercise the public CLI, including its exit codes, rather than a mock reporter.
const batches = [
  { name: 'full', scenarios: demo.scenarios, exit: 0 },
  { name: 'touch-off', scenarios: [normal, defect], config: { [touch]: { enabled: false } }, exit: 0 },
  { name: 'load-failure', scenarios: [missing, defect], exit: 1 },
  { name: 'rule-error', scenarios: [defect], config: { [touch]: { minSize: 0 } }, exit: 1 }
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
    assert.equal(element('#text-defect').hasText, true);
  }
}

async function verify({ name, scenarios, config = {}, exit }) {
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
  const active = Object.keys(targets).filter(id => config[id]?.enabled !== false);
  assert.deepEqual(Object.keys(report.config).filter(id => report.config[id].enabled).sort(), active.sort());
  for (const run of report.runs) {
    const id = run.scenario.id;
    const expected = id === missing.id ? 'failed' : name === 'rule-error' ? 'partial' : 'ok';
    assert.equal(run.status, expected, name + '/' + id);
    assert.ok(html.includes('data-scenario="' + id + '" data-status="' + expected + '"'));
    if (expected === 'failed') {
      assert.equal(run.stage, 'load');
      assert.ok(run.error && !run.capture && !run.screenshot && !run.findings);
      continue;
    }
    const failedRules = expected === 'partial' ? [touch] : [];
    assert.deepEqual(run.ruleErrors.map(e => e.ruleId), failedRules);
    if (failedRules.length) {
      assert.match(run.ruleErrors[0].error, /minSize/);
      assert.match(html, /部分失败/);
    }
    const wanted = id === normal.id ? [] : active.filter(rule => !failedRules.includes(rule)).sort();
    assert.deepEqual(run.findings.map(f => f.ruleId).sort(), wanted);
    for (const finding of run.findings) {
      assert.equal(finding.selector, targets[finding.ruleId]);
      assert.notEqual(finding.level, 'info');
      assert.ok(html.includes(finding.selector));
    }
    if (!wanted.length) assert.match(html, /未发现问题/);
    await checkCapture(dir, run, html);
  }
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
