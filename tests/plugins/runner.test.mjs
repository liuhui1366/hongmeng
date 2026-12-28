import assert from 'node:assert/strict';
import test from 'node:test';
import { createRuleRunner } from '../../src/plugins/runner.mjs';
import { runScenarios } from '../../src/scheduler/run.mjs';
import { exampleDisabledRule } from '../../docs/examples/plugins/example-rule.mjs';
import { createScanner } from '../../scanner.mjs';

test('public scanner runs all four rules by default and honors explicit plugins and text opt-out', async () => {
  const bounds = { x: 0, y: 0, width: 28, height: 28 };
  const element = {
    selector: '#cta', interactive: true, visible: true, bounds,
    container: { selector: '#wrap', bounds: { ...bounds, width: 20 } },
    hitTests: [{ x: 12, y: 12, hitSelector: '#layer', withinTarget: false }],
    hasText: true, textMetrics: { clientWidth: 28, clientHeight: 28, scrollWidth: 60,
      scrollHeight: 28, overflowX: 'hidden', whiteSpace: 'nowrap' }
  };
  const options = { scenarios: [{ id: 'one' }], capture: () => ({ elements: [element] }) };
  const scan = createScanner();
  const { runs: [full] } = await scan(options);
  assert.deepEqual(full.findings.map(f => f.ruleId), ['small-touch-target', 'layout-overflow',
    'unexpected-overlap', 'unexpected-text-truncation']);
  assert.ok(full.findings.every(f => f.level === 'error'));
  const { runs: [off] } = await scan({ ...options, config: { 'unexpected-text-truncation': { enabled: false } } });
  assert.deepEqual(off.findings, full.findings.slice(0, 3));
  assert.deepEqual((await createScanner([])(options)).runs[0].findings, []);
});

const finding = (selector, extra = {}) => ({
  selector,
  bounds: { x: 1, y: 2, width: 3, height: 4 },
  measured: { width: 3, height: 4 },
  reason: 'demo',
  ...extra
});

test('validates plugins at registration', () => {
  assert.throws(() => createRuleRunner(null), /plugins/);
  assert.throws(() => createRuleRunner([null]), /Invalid rule/);
  assert.throws(() => createRuleRunner([{}]), /id/);
  assert.throws(() => createRuleRunner([{ id: '  ', run() { return []; } }]), /id/);
  assert.throws(() => createRuleRunner([{ id: 'x' }]), /run/);
  assert.throws(() => createRuleRunner([{ id: 'x', run: true }]), /run/);
  assert.throws(() => createRuleRunner([
    { id: 'x', run: () => [] },
    { id: 'x', run: () => [] }
  ]), /Duplicate rule id: x/);
});

test('adds ruleId to each finding without mutating the rule result', async () => {
  const original = finding('#x', { ruleId: 'spoofed' });
  const rule = {
    id: 'demo-rule',
    run(context, options) {
      assert.equal(options.tolerance, 3);
      return [original];
    }
  };
  const runRules = createRuleRunner([rule]);
  const { findings, ruleErrors } = await runRules({}, { 'demo-rule': { tolerance: 3 } });
  assert.deepEqual(ruleErrors, []);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, 'demo-rule');
  assert.equal(findings[0].selector, '#x');
  assert.equal(original.ruleId, 'spoofed');
});

test('enabled:false skips a rule and records no error', async () => {
  const calls = [];
  const off = { id: 'off', run() { calls.push('off'); return [finding('#off')]; } };
  const on = { id: 'on', run() { calls.push('on'); return [finding('#on')]; } };
  const runRules = createRuleRunner([off, on]);
  const result = await runRules({}, { off: { enabled: false } });
  assert.deepEqual(calls, ['on']);
  assert.deepEqual(result.findings.map(item => item.ruleId), ['on']);
  assert.deepEqual(result.ruleErrors, []);
});

test('a failing rule is recorded and later rules still run', async () => {
  const good = { id: 'good', run() { return [finding('#good')]; } };
  const bad = { id: 'bad', run() { throw new Error('boom'); } };
  const asyncBad = { id: 'async-bad', async run() { throw 'plain failure'; } };
  const late = { id: 'late', async run() { return [finding('#late')]; } };
  const runRules = createRuleRunner([good, bad, asyncBad, late]);
  const { findings, ruleErrors } = await runRules({}, {});
  assert.deepEqual(findings.map(item => item.ruleId), ['good', 'late']);
  assert.deepEqual(ruleErrors, [
    { ruleId: 'bad', error: 'boom' },
    { ruleId: 'async-bad', error: 'plain failure' }
  ]);
});

test('non-array or malformed rule results become ruleErrors', async () => {
  const undefinedRule = { id: 'returns-undefined', run() {} };
  const objectRule = { id: 'returns-object', run() { return { findings: [] }; } };
  const malformedRule = { id: 'malformed', run() { return [null]; } };
  const ok = { id: 'ok', run() { return [finding('#ok')]; } };
  const { findings, ruleErrors } = await createRuleRunner([undefinedRule, objectRule, malformedRule, ok])({});
  assert.deepEqual(findings.map(item => item.ruleId), ['ok']);
  assert.deepEqual(ruleErrors.map(item => item.ruleId), ['returns-undefined', 'returns-object', 'malformed']);
  assert.match(ruleErrors[0].error, /必须返回问题数组/);
  assert.match(ruleErrors[2].error, /必须是对象/);
});

test('C can copy the example plugin into createRuleRunner and receive ruleId', async () => {
  const context = {
    elements: [
      { selector: '#demo-disabled', visible: true, disabled: true, bounds: { x: 10, y: 10, width: 120, height: 44 } },
      { selector: '#demo-enabled', visible: true, disabled: false, bounds: { x: 10, y: 70, width: 120, height: 44 } },
      { selector: '#demo-hidden', visible: false, disabled: true, bounds: { x: 0, y: 0, width: 0, height: 0 } }
    ]
  };
  const { findings, ruleErrors } = await createRuleRunner([exampleDisabledRule])(context, {
    'example-disabled-control': { label: '自定义标签' }
  });
  assert.deepEqual(ruleErrors, []);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].selector, '#demo-disabled');
  assert.equal(findings[0].ruleId, 'example-disabled-control');
  assert.match(findings[0].reason, /自定义标签/);
  assert.deepEqual(findings[0].measured, { width: 120, height: 44 });
});

test('scheduler marks a scene partial and keeps successful findings', async () => {
  const runRules = createRuleRunner([
    { id: 'good', run: () => [finding('#good')] },
    { id: 'bad', run: () => { throw new Error('boom'); } }
  ]);
  const { runs } = await runScenarios({
    scenarios: [{ id: 'scene' }],
    capture: async () => ({ elements: [] })
  }, runRules);
  assert.equal(runs[0].status, 'partial');
  assert.deepEqual(runs[0].findings.map(item => item.ruleId), ['good']);
  assert.deepEqual(runs[0].ruleErrors, [{ ruleId: 'bad', error: 'boom' }]);
});
