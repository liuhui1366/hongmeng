import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textRule } from '../../src/rules/text.mjs';

const element = (metrics = {}, extra = {}) => ({
  selector: '#text',
  visible: true,
  bounds: { x: 0, y: 0, width: 200, height: 44 },
  textMetrics: {
    clientWidth: 200, clientHeight: 44, scrollWidth: 200, scrollHeight: 44,
    overflowX: 'visible', overflowY: 'visible',
    whiteSpace: 'normal', textOverflow: 'clip', lineClamp: 'none',
    ...metrics
  },
  ...extra
});
const run = (el, options) => textRule.run({ elements: [el] }, options);

test('reports vertical and horizontal clipped text without allowed omission', () => {
  const vertical = run(element({ scrollHeight: 66, overflowY: 'hidden' }));
  assert.equal(vertical.length, 1);
  assert.equal(vertical[0].direction, 'vertical');
  assert.equal(vertical[0].level, 'error');
  assert.match(vertical[0].reason, /纵向 22/);
  const horizontal = run(element({ scrollWidth: 260, overflowX: 'hidden', whiteSpace: 'nowrap' }));
  assert.equal(horizontal.length, 1);
  assert.equal(horizontal[0].direction, 'horizontal');
  assert.equal(horizontal[0].level, 'error');
  assert.match(horizontal[0].reason, /横向 60/);
});

test('treats ellipsis + nowrap and line-clamp as design-allowed info', () => {
  const ellipsis = run(element({ scrollWidth: 260, overflowX: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }));
  assert.equal(ellipsis.length, 1);
  assert.equal(ellipsis[0].level, 'info');
  assert.match(ellipsis[0].reason, /ellipsis/);
  const clamp = run(element({ scrollHeight: 66, overflowY: 'hidden', lineClamp: '2' }));
  assert.equal(clamp.length, 1);
  assert.equal(clamp[0].level, 'info');
  assert.match(clamp[0].reason, /line-clamp: 2/);
  assert.equal(run(element({ scrollHeight: 66, overflowY: 'hidden', lineClamp: '2' }), { includeInfo: false }).length, 0);
});

test('ignores scrollable, unclipped, overflowing-invisible and edge cases', () => {
  assert.equal(run(element({ scrollHeight: 66, overflowY: 'auto' })).length, 0);
  assert.equal(run(element({ scrollHeight: 66, overflowY: 'scroll' })).length, 0);
  assert.equal(run(element({ scrollHeight: 66, overflowY: 'visible' })).length, 0);
  assert.equal(run(element({ scrollHeight: 44 })).length, 0);
  assert.equal(run(element({ scrollHeight: 44.5, overflowY: 'hidden' })).length, 0);
  assert.equal(run(element({ scrollHeight: 46, overflowY: 'hidden' })).length, 1);
  assert.equal(run(element({ scrollHeight: 66, overflowY: 'hidden' }, { visible: false })).length, 0);
  assert.equal(run(element({ scrollHeight: 66, overflowY: 'hidden' }, { textMetrics: undefined })).length, 0);
  assert.equal(run(element({ clientWidth: 0, scrollWidth: 100, overflowX: 'hidden' })).length, 0);
});

test('validates tolerance option and never crashes on missing element fields', () => {
  assert.throws(() => run(element(), { tolerance: -1 }), /tolerance/);
  assert.equal(textRule.run({ elements: [{}] }).length, 0);
  const [finding] = run(element({ scrollHeight: 66, overflowY: 'hidden' }), { tolerance: 0 });
  assert.equal(finding.selector, '#text');
  assert.deepEqual(finding.measured, { clientWidth: 200, clientHeight: 44, scrollWidth: 200, scrollHeight: 66 });
  assert.equal(finding.threshold, null);
  assert.equal(finding.unit, 'CSS px');
});

test('uses captured text presence to exclude clipped graphics without suppressing real text', async () => {
  const { launchBrowser } = await import('../../src/driver/browser.mjs');
  const { readPage } = await import('../../src/driver/dom.mjs');
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(`<style>
      section { width:80px; height:50px; overflow:hidden; white-space:nowrap }
      div { width:100px; height:50px; background:teal }
      </style><section id="photo"><div></div></section>
      <section id="title"><span>一段确实超过八十像素的文字标题</span></section>`);
    const captured = await page.evaluate(readPage, { selectors: 'section' });
    assert.equal(captured.elements[0].hasText, false);
    assert.equal(captured.elements[0].textMetrics.scrollWidth, 100);
    assert.deepEqual(textRule.run(captured).map(f => f.selector), ['#title']);
  } finally {
    await browser.close();
  }
});
