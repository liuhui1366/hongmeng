import assert from 'node:assert/strict';
import { test } from 'node:test';
import { touchRule } from '../../src/rules/touch.mjs';

const element = (width, height, extra = {}) => ({
  selector: '#target', interactive: true, visible: true, disabled: false,
  bounds: { x: 0, y: 0, width, height }, ...extra
});
const run = (width, height, extra) => touchRule.run({ elements: [element(width, height, extra)] });

test('keeps the 44 CSS px boundary on either axis', () => {
  assert.equal(run(43, 44).length, 1);
  assert.equal(run(44, 44).length, 0);
  assert.equal(run(44, 43).length, 1);
  assert.equal(run(43, 44)[0].kind, 'width');
  assert.equal(run(44, 43)[0].kind, 'height');
  assert.equal(run(32, 32)[0].kind, 'both');
});

test('ignores hidden, disabled and non-interactive elements', () => {
  assert.equal(run(10, 10, { visible: false }).length, 0);
  assert.equal(run(10, 10, { disabled: true }).length, 0);
  assert.equal(run(10, 10, { interactive: false }).length, 0);
});

test('reports measured size, threshold and trigger axis in CSS px', () => {
  const [finding] = run(32, 44);
  assert.deepEqual(finding.measured, { width: 32, height: 44 });
  assert.equal(finding.threshold, 44);
  assert.equal(finding.unit, 'CSS px');
  assert.equal(finding.kind, 'width');
  assert.equal(finding.level, 'error');
  assert.match(finding.reason, /宽度/);
  assert.equal(finding.ruleId, undefined);
});

test('applies a custom threshold and rejects invalid values', () => {
  assert.equal(touchRule.run({ elements: [element(47, 50)] }, { minSize: 48 }).length, 1);
  assert.equal(touchRule.run({ elements: [element(48, 48)] }, { minSize: 48 }).length, 0);
  assert.throws(() => touchRule.run({ elements: [] }, { minSize: 0 }), /minSize/);
  assert.throws(() => touchRule.run({ elements: [] }, { minSize: '44' }), /minSize/);
});
