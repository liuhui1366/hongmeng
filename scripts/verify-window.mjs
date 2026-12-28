// Replay only the recorded sample measurements. A matching log cannot prove
// which model, OS or window manager produced the input.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRuleRunner } from '../src/plugins/runner.mjs';
import { touchRule } from '../src/rules/touch.mjs';
import { overflowRule } from '../src/rules/overflow.mjs';
import { overlapRule } from '../src/rules/overlap.mjs';
import { textRule } from '../src/rules/text.mjs';

const rules = { touch: touchRule, overflow: overflowRule, overlap: overlapRule, text: textRule };
const scan = createRuleRunner(Object.values(rules));
const positive = x => Number.isFinite(x) && x > 0;

export async function verifyWindow(log) {
  assert.ok(log?.source === 'p04-window-check' && log.schemaVersion === 1, '请选择当前版窗口页保存的 JSON');
  assert.ok(['all', 'normal', 'defect'].includes(log.mode), '样例模式无效');
  assert.ok(positive(log.viewport?.width) && positive(log.viewport.height) &&
    positive(log.devicePixelRatio) && Number.isFinite(Date.parse(log.capturedAt)), '缺少有效窗口信息');
  const modes = log.mode === 'all' ? ['normal', 'defect'] : [log.mode];
  const expected = new Map();
  for (const mode of modes) {
    for (const [key, rule] of Object.entries(rules)) {
      expected.set('#' + key + '-' + mode, mode === 'defect' ? [rule.id] : []);
    }
  }
  assert.ok(Array.isArray(log.samples) && log.samples.length === expected.size, '样例不全');
  const findings = [];
  for (const sample of log.samples) {
    const { selector, bounds } = sample;
    assert.ok(expected.has(selector), '未知或重复样例 ' + selector);
    assert.ok(sample.visible === true && positive(bounds?.width) && positive(bounds.height) &&
      positive(sample.visibleBounds?.width) && positive(sample.visibleBounds.height), selector + ' 不可见');
    assert.ok(Array.isArray(sample.hitTests) && sample.hitTests.length === 5 &&
      sample.textMetrics && sample.container && typeof sample.hasText === 'boolean', selector + ' 采集不完整');
    assert.deepEqual(sample.ruleErrors, [], selector + ' 记录包含规则错误');
    const actual = await scan({ elements: [sample], viewport: log.viewport });
    assert.deepEqual(actual.ruleErrors, [], selector + ' 复算出错');
    assert.deepEqual(actual.findings, sample.findings, selector + ' 记录与复算结果不一致');
    const errors = actual.findings.filter(f => f.level !== 'info');
    assert.deepEqual(errors.map(f => f.ruleId), expected.get(selector), selector + ' 检测结果不符合样例预期');
    findings.push(...errors.map(f => ({ selector, ruleId: f.ruleId })));
    expected.delete(selector);
  }
  return { passed: true, mode: log.mode, viewport: log.viewport, devicePixelRatio: log.devicePixelRatio,
    declaredWindowMode: log.declared?.windowMode ?? 'unspecified', samples: log.samples.length, findings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('用法 npm run verify:window -- 记录1.json [记录2.json ...]');
    process.exitCode = 1;
  }
  for (const path of files) {
    try {
      const result = await verifyWindow(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')));
      console.log(path, result.viewport, result.mode, result.samples + ' 个样例，' +
        result.findings.length + ' 条缺陷，规则复算通过。设备信息需另行核实。');
    } catch (error) {
      console.error(path, error.message);
      process.exitCode = 1;
    }
  }
}
