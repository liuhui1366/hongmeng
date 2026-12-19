import assert from 'node:assert/strict';
import test from 'node:test';
import { createScanner, overflowRule } from '../../scanner.mjs';

const box = (x, y, width, height) => ({ x, y, width, height });

function makeContainer(overrides = {}) {
  return {
    selector: '#panel',
    bounds: box(0, 80, 320, 200),
    clientWidth: 320,
    clientHeight: 200,
    scrollWidth: 320,
    scrollHeight: 200,
    overflowX: 'visible',
    overflowY: 'visible',
    scrollLeft: 0,
    scrollTop: 0,
    ...overrides
  };
}

function makeContext({ bounds = box(0, 100, 344, 64), container = {} } = {}) {
  const parent = makeContainer(container);
  return {
    viewport: { width: 360, height: 480 },
    elements: [
      { selector: '#panel', visible: true, bounds: { ...parent.bounds }, container: null },
      { selector: '#card', visible: true, bounds, container: parent }
    ]
  };
}

test('reports the 24 CSS px right overflow with element, container, direction and measured values', () => {
  const findings = overflowRule.run(makeContext());
  assert.equal(findings.length, 1);
  const [finding] = findings;
  assert.equal(finding.selector, '#card');
  assert.deepEqual(finding.bounds, { x: 0, y: 100, width: 344, height: 64 });
  assert.deepEqual(finding.measured.overflow, { top: 0, right: 24, bottom: 0, left: 0 });
  assert.deepEqual(finding.measured.directions, ['right']);
  assert.equal(finding.measured.maxOverflow, 24);
  assert.equal(finding.measured.unit, 'CSS px');
  assert.equal(finding.measured.tolerance, 0);
  assert.equal(finding.measured.boundary, 'container');
  assert.equal(finding.measured.container.selector, '#panel');
  assert.deepEqual(finding.measured.container.bounds, { x: 0, y: 80, width: 320, height: 200 });
  assert.equal(finding.threshold, 0);
  assert.equal(finding.unit, 'CSS px');
  assert.match(finding.reason, /右侧溢出 24 CSS px/);
  assert.match(finding.reason, /#panel/);
});

test('aligning the right edge to 320 removes the alert', () => {
  const findings = overflowRule.run(makeContext({ bounds: box(0, 100, 320, 64) }));
  assert.deepEqual(findings, []);
});

test('reports each side once and respects the configured tolerance', () => {
  const context = {
    viewport: { width: 360, height: 480 },
    elements: [{
      selector: '#card',
      visible: true,
      bounds: box(80, 90, 250, 130),
      container: {
        ...makeContainer(),
        selector: '#frame',
        bounds: box(100, 100, 200, 100),
        clientWidth: 200,
        clientHeight: 100
      }
    }]
  };
  const [finding] = overflowRule.run(context);
  assert.deepEqual(finding.measured.overflow, { top: 10, right: 30, bottom: 20, left: 20 });
  assert.deepEqual(finding.measured.directions, ['top', 'right', 'bottom', 'left']);
  assert.equal(finding.measured.maxOverflow, 30);
  assert.match(finding.reason, /上侧溢出 10 CSS px，右侧溢出 30 CSS px，下侧溢出 20 CSS px，左侧溢出 20 CSS px/);

  const near = makeContext({ bounds: box(0, 100, 344.4, 64) });
  assert.equal(overflowRule.run(near, { tolerance: 0 }).length, 1);
  assert.equal(overflowRule.run(near, { tolerance: 24.4 }).length, 0);
  assert.equal(overflowRule.run(near, { tolerance: 24.39 }).length, 1);
  assert.equal(overflowRule.run(makeContext(), { tolerance: 24 }).length, 0);
  assert.equal(overflowRule.run(makeContext(), { tolerance: 23.5 }).length, 1);

  for (const tolerance of [-1, NaN, Infinity, '1']) {
    assert.throws(() => overflowRule.run(makeContext(), { tolerance }), /tolerance/);
  }
});

test('design-allowed scrolling suppresses only the scrollable axis', () => {
  assert.deepEqual(overflowRule.run(makeContext({ container: { overflowX: 'auto', scrollWidth: 344 } })), []);
  assert.deepEqual(overflowRule.run(makeContext({ container: { overflowX: 'scroll', scrollWidth: 400 } })), []);
  assert.equal(overflowRule.run(makeContext({ container: { overflowX: 'auto', scrollWidth: 320 } })).length, 1);
  assert.equal(overflowRule.run(makeContext({ container: { overflowX: 'hidden' } })).length, 1);
  assert.equal(overflowRule.run(makeContext({ container: { overflowX: 'clip' } })).length, 1);

  const yContext = makeContext({
    bounds: box(0, 100, 320, 240),
    container: { overflowY: 'auto', scrollHeight: 260 }
  });
  assert.deepEqual(overflowRule.run(yContext), []);

  const mixed = makeContext({
    bounds: box(0, 100, 344, 240),
    container: { overflowX: 'auto', scrollWidth: 344 }
  });
  const [finding] = overflowRule.run(mixed);
  assert.deepEqual(finding.measured.directions, ['bottom']);
  assert.equal(finding.measured.overflow.right, 0);
  assert.equal(finding.measured.overflow.bottom, 60);
  assert.deepEqual(finding.measured.container.scrollableAxes, ['x']);
});

test('ignores invisible, zero-size, orphan and empty inputs', () => {
  const context = makeContext();
  const container = context.elements[1].container;
  context.elements.push(
    { selector: '#hidden', visible: false, bounds: box(-50, 100, 500, 64), container },
    { selector: '#zero', visible: true, bounds: box(0, 100, 0, 64), container },
    { selector: '#orphan', visible: true, bounds: box(-50, 100, 500, 64), container: null }
  );
  assert.deepEqual(overflowRule.run(context).map(item => item.selector), ['#card']);
  assert.deepEqual(overflowRule.run({ elements: [] }), []);
  assert.deepEqual(overflowRule.run(null), []);
});

test('createScanner registers overflowRule and keeps its finding when a sibling rule throws', async () => {
  const broken = { id: 'broken-rule', run() { throw new Error('boom'); } };
  const { runs } = await createScanner([overflowRule, broken])({
    scenarios: [{ id: 'mock' }],
    capture: async () => makeContext()
  });
  assert.equal(runs[0].status, 'partial');
  assert.equal(runs[0].findings.length, 1);
  assert.equal(runs[0].findings[0].ruleId, 'layout-overflow');
  assert.equal(runs[0].findings[0].selector, '#card');
  assert.deepEqual(runs[0].ruleErrors, [{ ruleId: 'broken-rule', error: 'boom' }]);
});

test('config can disable layout-overflow', async () => {
  const { runs } = await createScanner([overflowRule])({
    scenarios: [{ id: 'mock' }],
    capture: async () => makeContext(),
    config: { 'layout-overflow': { enabled: false } }
  });
  assert.equal(runs[0].status, 'ok');
  assert.deepEqual(runs[0].findings, []);
});
