import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { launchBrowser } from '../../src/driver/browser.mjs';
import { readPage } from '../../src/driver/dom.mjs';
import { overflowRule } from '../../src/rules/overflow.mjs';
import { overlapRule } from '../../src/rules/overlap.mjs';
import { textRule } from '../../src/rules/text.mjs';
import { touchRule } from '../../src/rules/touch.mjs';

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

async function sample(t, html, selectors = '.target') {
  const page = await browser.newPage({ viewport: { width: 620, height: 720 } });
  t.after(() => page.close());
  await page.setContent('<!doctype html><style>body { margin: 24px }</style>' + html);
  return page.evaluate(readPage, { selectors });
}

const ids = findings => findings.map(f => f.selector);

test('credits only expanded pseudo boxes which actually receive pointer hits', async t => {
  const data = await sample(t, `
    <style>
      button { position:relative; border:0; width:30px; height:30px; margin:12px }
      button::before { content:""; position:absolute; inset:-7px }
      #passive::before { pointer-events:none }
      #cut { overflow:hidden }
      #small::before { inset:-6px }
      .shield { position:absolute; left:244px; top:26px; height:50px; width:7px; z-index:2 }
    </style>
    <button id="ok"></button><button id="passive"></button><button id="cut"></button><button id="small"></button><button id="covered"></button>
    <div class="shield"></div>
  `, 'button');
  assert.deepEqual(ids(touchRule.run(data)), ['#passive', '#cut', '#small', '#covered']);
  assert.equal(data.elements[0].bounds.width, 30);
  assert.equal(data.elements[0].touchBounds.width, 44);
  assert.equal(touchRule.run(data, { minSize: 45 }).length, 5);
  assert.equal(touchRule.run(data, { minSize: 42 }).length, 3);
});

test('permits reachable nested scrolling only on its own axis and respects intermediate clipping', async t => {
  const data = await sample(t, `
    <style>
      section { width:170px; overflow-x:auto; overflow-y:hidden; margin-bottom:8px }
      main { width:150px; height:50px }
      .target { width:220px; height:30px }
    </style>
    <section><main><div class="target" id="rail"></div></main></section>
    <section><main style="overflow:clip"><div class="target" id="masked"></div></main></section>
    <section><main><div class="target" id="tall" style="height:70px"></div></main></section>
    <section><main><div class="target" id="negative" style="margin-left:-18px"></div></main></section>
    <section><main><div class="target" id="still" style="width:162px"></div></main></section>
  `);
  const findings = overflowRule.run(data);
  assert.deepEqual(ids(findings), ['#masked', '#tall', '#negative', '#still']);
  assert.deepEqual(findings[1].measured.directions, ['bottom']);
  assert.ok(findings[2].measured.directions.includes('left'));
});

test('uses text fragments per axis, preserving real mixed-content clipping and ellipsis', async t => {
  const data = await sample(t, `
    <style>
      article { width:138px; height:48px; font:16px/21px sans-serif; overflow:hidden; white-space:nowrap }
      i { display:block; width:205px; height:6px }
    </style>
    <article id="decor"><i></i><span>short</span></article>
    <article id="genuine"><i></i>private-tag long text that will never fit in here</article>
    <article id="allowed" style="text-overflow:ellipsis"><i></i>long text that runs beyond this panel</article>
    <article id="vertical"><i></i>one<br>two<br>three</article>
  `, 'article');
  const findings = textRule.run(data);
  assert.deepEqual(ids(findings), ['#genuine', '#allowed', '#vertical']);
  assert.equal(findings[1].level, 'info');
  assert.equal(findings[2].direction, 'vertical');
  assert.doesNotMatch(JSON.stringify(data), /private-tag/);
});

test('checks thin edge obstructions while honoring allowlists, ratio thresholds and pointer passthrough', async t => {
  const data = await sample(t, `
    <style>
      section { position:relative; width:160px; height:50px }
      button { width:100%; height:100%; border-radius:24px }
      i { position:absolute; top:0; left:0; width:19px; height:100% }
    </style>
    <section><button id="side"></button><i id="edge"></i></section>
    <section><button id="watermark"></button><i style="pointer-events:none"></i></section>
    <section><button id="clear"></button></section>
  `, 'button');
  const [finding] = overlapRule.run(data);
  assert.deepEqual(ids(overlapRule.run(data)), ['#side']);
  assert.equal(finding.measured.sampledPoints, 9);
  assert.equal(finding.measured.blockedPoints, 1);
  assert.equal(finding.measured.occluders[0].selector, '#edge');
  assert.deepEqual(overlapRule.run(data, { allowedOccluders: ['#edge'] }), []);
  assert.deepEqual(overlapRule.run(data, { minBlockedRatio: .12 }), []);
});

test('distinguishes uncovered clip-path corners and allowlisted modal children with their own IDs', async t => {
  const data = await sample(t, `
    <button id="round" style="width:120px;height:60px;clip-path:circle(26px)"></button>
    <section style="position:relative;width:160px;height:60px">
      <button id="behind" style="width:100%;height:100%"></button>
      <div id="dialog" style="position:absolute;inset:0"><div id="dialog-body" style="height:100%"></div></div>
    </section>
  `, 'button');
  assert.deepEqual(ids(overlapRule.run(data)), ['#behind']);
  assert.deepEqual(overlapRule.run(data, { allowedOccluders: ['#dialog'] }), []);
});

test('text demo separates two real errors from intended ellipsis and clamp without hiding a second clipped axis', async t => {
  const fixture = await readFile(new URL('../../fixtures/text.html', import.meta.url), 'utf8');
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  t.after(() => page.close());
  await page.setContent(fixture);
  const context = await page.evaluate(readPage, { selectors: '#truncate, #cut, #ellipsis, #clamp, #scroll' });
  const findings = textRule.run(context);
  assert.deepEqual(ids(findings.filter(f => f.level === 'error')), ['#truncate', '#cut']);
  assert.deepEqual(ids(findings.filter(f => f.level === 'info')), ['#ellipsis', '#clamp']);
  const short = await sample(t, `
    <div class="target" style="font:18px/28px sans-serif; width:80px; height:9px;
      overflow:hidden; white-space:nowrap; text-overflow:ellipsis">deliberately too tall and too wide</div>
  `);
  const [clipped] = textRule.run(short);
  assert.equal(clipped.direction, 'both');
  assert.equal(clipped.level, 'error');
});
