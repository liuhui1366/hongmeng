import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createScanner, overlapRule } from '../../scanner.mjs';

const box = (x, y, width, height) => ({ x, y, width, height });
const sample = (area, hitSelector, withinTarget, hitBounds = null) => {
  const points = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  return points.map(([fx, fy]) => ({
    x: area.x + area.width * fx,
    y: area.y + area.height * fy,
    hitSelector,
    hitBounds,
    withinTarget
  }));
};

function target(overrides = {}) {
  const bounds = overrides.bounds ?? box(0, 0, 100, 100);
  return {
    selector: '#button',
    interactive: true,
    visible: true,
    disabled: false,
    pointerEvents: 'auto',
    bounds,
    visibleBounds: bounds,
    hitTests: sample(bounds, '#button', true, bounds),
    ...overrides
  };
}

test('reports an interactive target hit by its overlay, with sampled proof and intersection range', () => {
  const area = box(100, 100, 100, 100);
  const cover = box(100, 100, 100, 100);
  const hitTests = sample(area, '#cover', false, cover);
  const [finding] = overlapRule.run({ elements: [target({ bounds: area, hitTests })] });

  assert.equal(finding.selector, '#button');
  assert.equal(finding.level, 'error');
  assert.equal(finding.unit, 'CSS px');
  assert.equal(finding.threshold, 0);
  assert.deepEqual(finding.bounds, area);
  assert.deepEqual(finding.visibleBounds, area);
  assert.equal(finding.measured.sampledPoints, 5);
  assert.equal(finding.measured.blockedPoints, 5);
  assert.equal(finding.measured.blockedRatio, 1);
  assert.equal(finding.measured.threshold, 0);
  assert.deepEqual(finding.measured.affectedPoints[0], { x: 150, y: 150, hitSelector: '#cover' });
  assert.equal(finding.measured.affectedPoints.length, 5);

  assert.equal(finding.measured.occluders.length, 1);
  const occluder = finding.measured.occluders[0];
  assert.equal(occluder.selector, '#cover');
  assert.deepEqual(occluder.bounds, cover);
  assert.equal(occluder.hitPoints, 5);
  assert.deepEqual(occluder.intersection, area);
  assert.equal(occluder.intersectionArea, 10000);
  assert.equal(occluder.intersectionRatio, 1);
  assert.match(finding.reason, /5 个采样点中 5 个被 #cover 拦截（100%）/);
});

test('normal hit and hits on the target own child are not occlusion', () => {
  const area = box(0, 0, 100, 100);
  assert.deepEqual(overlapRule.run({ elements: [target({ bounds: area })] }), []);
  const childHits = sample(area, '#button > span#icon', true, box(0, 0, 100, 100));
  const context = {
    elements: [
      // A rectangle-only approach would think this candidate intersects the target.
      { selector: '#cover', interactive: false, visible: true, bounds: box(25, 25, 50, 50) },
      target({ bounds: area, hitTests: childHits })
    ]
  };
  assert.deepEqual(overlapRule.run(context), []);
});

test('allowed occluder selectors exclude design-allowed modal layers including their descendants', () => {
  const area = box(0, 0, 100, 100);
  const hits = sample(area, '#modal-layer > :nth-child(1)', false, box(0, 0, 100, 100));
  const context = { elements: [target({ bounds: area, hitTests: hits })] };
  assert.equal(overlapRule.run(context).length, 1);
  assert.deepEqual(overlapRule.run(context, { allowedOccluders: ['#modal-layer'] }), []);
  assert.deepEqual(overlapRule.run(context, { allowedOccluders: ['#modal-layer', '#toast'] }), []);
  assert.equal(overlapRule.run(context, { allowedOccluders: ['#toast'] }).length, 1);
});

test('allowed points are ignored but unexpected occluders still produce a finding', () => {
  const area = box(0, 0, 100, 100);
  const hits = sample(area, '#cover', false, box(0, 0, 100, 100));
  hits[0].hitSelector = '#toast';
  hits[0].hitBounds = box(40, 40, 20, 20);
  const [finding] = overlapRule.run({ elements: [target({ bounds: area, hitTests: hits })] },
    { allowedOccluders: ['#toast'] });
  assert.ok(finding);
  assert.equal(finding.measured.sampledPoints, 5);
  assert.equal(finding.measured.blockedPoints, 4);
  assert.equal(finding.measured.blockedRatio, 0.8);
  assert.equal(finding.measured.allowedPoints, 1);
  assert.deepEqual(finding.measured.occluders.map(occ => occ.selector), ['#cover']);
  assert.equal(finding.measured.affectedPoints.some(point => point.hitSelector === '#toast'), false);
  assert.doesNotMatch(finding.reason, /#toast/);
});

test('minBlockedRatio controls partial coverage and invalid options are rejected', () => {
  const area = box(0, 0, 100, 100);
  const hits = sample(area, '#button', true, area);
  hits[1] = { x: 25, y: 25, hitSelector: '#cover', hitBounds: box(0, 0, 50, 50), withinTarget: false };
  const context = { elements: [target({ bounds: area, hitTests: hits })] };

  const [defaultFinding] = overlapRule.run(context);
  assert.equal(defaultFinding.measured.blockedPoints, 1);
  assert.equal(defaultFinding.measured.blockedRatio, 0.2);
  assert.deepEqual(defaultFinding.measured.occluders[0].intersection, box(0, 0, 50, 50));
  assert.equal(defaultFinding.measured.occluders[0].intersectionRatio, 0.25);
  assert.match(defaultFinding.reason, /1 个被 #cover 拦截（20%）/);

  assert.equal(overlapRule.run(context, { minBlockedRatio: 0.2 }).length, 1);
  assert.deepEqual(overlapRule.run(context, { minBlockedRatio: 0.21 }), []);
  assert.deepEqual(overlapRule.run(context, { minBlockedRatio: 1 }), []);
  for (const minBlockedRatio of [-0.1, 1.1, NaN, Infinity, '0.5']) {
    assert.throws(() => overlapRule.run(context, { minBlockedRatio }), /minBlockedRatio/);
  }
  for (const allowedOccluders of ['#cover', ['', '#cover'], [1]]) {
    assert.throws(() => overlapRule.run(context, { allowedOccluders }), /allowedOccluders/);
  }
  assert.throws(() => overlapRule.run(context, 'bad-options'), /options/);
});

test('groups multiple occluders by actual hit selector and keeps their affected points', () => {
  const area = box(0, 0, 100, 100);
  const hits = sample(area, '#cover', false, box(0, 0, 50, 100));
  hits[0].hitSelector = '#toast';
  hits[0].hitBounds = box(40, 40, 20, 20);
  hits[3].hitSelector = '#toast';
  hits[3].hitBounds = box(40, 40, 20, 20);
  const [finding] = overlapRule.run({ elements: [target({ bounds: area, hitTests: hits })] });
  assert.deepEqual(finding.measured.occluders.map(occ => occ.selector), ['#toast', '#cover']);
  assert.deepEqual(finding.measured.occluders.map(occ => occ.hitPoints), [2, 3]);
  assert.deepEqual(finding.measured.occluders[0].intersection, box(40, 40, 20, 20));
  assert.deepEqual(finding.measured.occluders[1].intersection, box(0, 0, 50, 100));
  assert.equal(finding.measured.occluders[1].intersectionRatio, 0.5);
  assert.match(finding.reason, /#toast、#cover/);
});

test('skips non-interactive, disabled, invisible, pointer-events-none and incomplete targets', () => {
  const area = box(0, 0, 100, 100);
  const blocked = sample(area, '#cover', false, area);
  const elements = [
    target({ selector: '#not-interactive', interactive: false, hitTests: blocked }),
    target({ selector: '#disabled', disabled: true, hitTests: blocked }),
    target({ selector: '#invisible', visible: false, hitTests: blocked }),
    target({ selector: '#passive', pointerEvents: 'none', hitTests: blocked }),
    target({ selector: '#no-hits', hitTests: [] }),
    target({ selector: '#clipped-away', visibleBounds: null, hitTests: blocked })
  ];
  assert.deepEqual(overlapRule.run({ elements }), []);
  assert.deepEqual(overlapRule.run({ elements: [] }), []);
  assert.deepEqual(overlapRule.run(null), []);
});

test('takes the clipped visibleBounds as sampling area, and reports sampled proof without hitBounds', () => {
  const bounds = box(0, 0, 200, 100);
  const visibleBounds = box(50, 0, 100, 100);
  const hits = sample(visibleBounds, '#cover', false, null);
  const [finding] = overlapRule.run({ elements: [target({ bounds, visibleBounds, hitTests: hits })] });
  assert.deepEqual(finding.bounds, bounds);
  assert.deepEqual(finding.visibleBounds, visibleBounds);
  assert.equal(finding.measured.blockedPoints, 5);
  assert.equal(finding.measured.occluders[0].bounds, null);
  assert.equal(finding.measured.occluders[0].intersection, null);
  assert.equal(finding.measured.occluders[0].intersectionRatio, null);
});

test('registers through createScanner with ruleId and can be disabled', async () => {
  const area = box(0, 0, 100, 100);
  const blocked = sample(area, '#cover', false, area);
  const capture = async () => ({
    elements: [target({ bounds: area, hitTests: blocked })]
  });
  const result = await createScanner()({ scenarios: [{ id: 'mock' }], capture });
  assert.equal(result.runs[0].status, 'ok');
  assert.deepEqual(result.runs[0].findings.map(finding => finding.ruleId), ['unexpected-overlap']);
  assert.equal(result.runs[0].findings[0].selector, '#button');

  const disabled = await createScanner()({
    scenarios: [{ id: 'mock' }], capture,
    config: { 'unexpected-overlap': { enabled: false } }
  });
  assert.deepEqual(disabled.runs[0].findings, []);
});

test('real cross-viewport captures flag only #overlap-defect', async () => {
  const captureUrl = name => new URL('../../docs/examples/acceptance/full/captures/' + name + '.json', import.meta.url);
  for (const name of ['desktop-pairs', 'mobile-pairs', 'defect-only']) {
    const capture = JSON.parse(await readFile(captureUrl(name), 'utf8'));
    const findings = overlapRule.run(capture);
    assert.deepEqual(findings.map(finding => finding.selector), ['#overlap-defect'], name);
    const [finding] = findings;
    assert.deepEqual(finding.measured.occluders.map(occ => occ.selector), ['#cover'], name);
    assert.equal(finding.measured.blockedPoints, 5, name);
    assert.equal(finding.measured.blockedRatio, 1, name);
    assert.deepEqual(finding.measured.occluders[0].intersection, finding.visibleBounds, name);
  }
  const normal = JSON.parse(await readFile(captureUrl('normal-only'), 'utf8'));
  assert.deepEqual(overlapRule.run(normal), []);
});
