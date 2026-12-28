import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { launchBrowser } from '../../src/driver/browser.mjs';
import { readPage } from '../../src/driver/dom.mjs';

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

async function fixture(t, html) {
  const page = await browser.newPage({ viewport: { width: 600, height: 400 }, deviceScaleFactor: 2 });
  t.after(() => page.close());
  await page.setContent('<!doctype html><style>body { margin: 0 }</style>' + html);
  return page;
}

test('keeps full bounds, clipped area and scroll policy distinct in CSS pixels', async t => {
  const page = await fixture(t, `
    <style>
      section { width: 320px }
      .card { width: 344px; height: 64px }
    </style>
    <section id="outer"><div class="card"></div></section>
    <section id="list" style="overflow-x:auto"><div class="card"></div></section>
  `);
  const data = await page.evaluate(readPage, { selectors: '.card' });
  assert.deepEqual(data.viewport, { width: 600, height: 400 });
  assert.equal(data.devicePixelRatio, 2);
  assert.equal(data.visualViewport.scale, 1);
  const [card, allowed] = data.elements;
  assert.equal(card.container.selector, '#outer');
  assert.equal(card.bounds.width - card.container.bounds.width, 24);
  assert.equal(card.visibleBounds.width, 344);
  assert.equal(allowed.bounds.width, 344);
  assert.equal(allowed.visibleBounds.width, 320);
  assert.equal(allowed.container.overflowX, 'auto');
  assert.equal(allowed.container.scrollWidth, 344);
});

test('distinguishes hits on a child from hits on an overlay', async t => {
  const page = await fixture(t, `
    <button id="save" style="display:block;width:100px;height:60px;padding:0;border:0">
      <span id="icon" style="display:block;height:100%"></span>
    </button>
    <div id="cover" style="position:fixed;top:0;left:60px;width:40px;height:60px"></div>
  `);
  const { elements: [save] } = await page.evaluate(readPage, { selectors: '#save' });
  assert.equal(save.interactive, true);
  assert.equal(save.visible, true);
  assert.equal(save.hitTests.length, 5);
  assert.deepEqual(save.hitTests[0], {
    x: 50, y: 30, hitSelector: '#icon', withinTarget: true,
    hitBounds: { x: 0, y: 0, width: 100, height: 60 }
  });
  assert.equal(save.pointerEvents, 'auto');
  const cover = save.hitTests.find(p => p.hitSelector === '#cover');
  assert.deepEqual(cover.hitBounds, { x: 60, y: 0, width: 40, height: 60 });
  assert.equal(save.hitTests.filter(p => !p.withinTarget && p.hitSelector === '#cover').length, 2);
});

test('reports text clipping and control state without serializing content', async t => {
  const page = await fixture(t, `
    <p style="width:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">private-note</p>
    <fieldset disabled><input value="private-input"></fieldset>
    <div inert><button>private-label</button></div>
    <div role="button" aria-disabled="true"></div>
    <button hidden></button>
    <div style="opacity:0"><button>invisible</button></div>
  `);
  const data = await page.evaluate(readPage, { selectors: 'p,input,button,[role]' });
  const [text, input, inert, aria, hidden, transparent] = data.elements;
  assert.equal(text.interactive, false);
  assert.ok(text.textMetrics.scrollWidth > text.textMetrics.clientWidth);
  assert.equal(text.textMetrics.whiteSpace, 'nowrap');
  assert.equal(text.textMetrics.textOverflow, 'ellipsis');
  for (const el of [input, inert, aria]) assert.ok(el.interactive && el.disabled);
  for (const el of [hidden, transparent]) {
    assert.equal(el.visible, false);
    assert.equal(el.visibleBounds, null);
    assert.deepEqual(el.hitTests, []);
  }
  assert.doesNotMatch(JSON.stringify(data), /private-/);
});

test('selectors round-trip after scrolling even with duplicate or unusual IDs', async t => {
  const page = await fixture(t, `
    <div style="height:500px"></div>
    <main id="1:panel"><button id="dup"></button><button id="dup"></button><button></button></main>
    <div style="height:500px"></div>
  `);
  const options = { selectors: 'main,button' };
  const before = await page.evaluate(readPage, options);
  assert.equal(before.elements[0].visible, false);
  await page.evaluate(() => window.scrollTo(0, 420));
  const { elements, scroll } = await page.evaluate(readPage, options);
  assert.deepEqual(scroll, { x: 0, y: 420 });
  const paths = elements.map(el => el.selector);
  assert.deepEqual(paths, before.elements.map(el => el.selector));
  assert.equal(elements[0].bounds.y, before.elements[0].bounds.y - 420);
  assert.ok(elements.every(el => el.visible));
  assert.ok(await page.evaluate(({ paths, selectors }) => {
    const nodes = document.querySelectorAll(selectors);
    return paths.every((path, i) => document.querySelectorAll(path).length === 1 &&
      document.querySelector(path) === nodes[i]);
  }, { paths, ...options }));
});

test('records nearest clipping and scroll ancestors without confusing their roles', async t => {
  const page = await fixture(t, `
    <main id="scroller" style="width:130px;overflow:auto">
      <div id="wide" style="width:250px">
        <div id="mask" style="width:100px;overflow:hidden">
          <div id="wrap"><button id="target" style="display:block;width:160px;height:40px">A</button></div>
        </div>
      </div>
    </main>
  `);
  const { elements: [target] } = await page.evaluate(readPage, { selectors: '#target' });
  assert.equal(target.container.selector, '#wrap');
  assert.deepEqual(target.ancestors.slice(0, 4).map(a => a.selector), ['#wrap', '#mask', '#wide', '#scroller']);
  assert.equal(target.scrollContainer.selector, '#scroller');
  assert.equal(target.scrollContainer.scrollWidth, 250);
  assert.equal(target.clippedBy.selector, '#mask');
  assert.equal(target.clippedBy.bounds.width, 100);
  assert.equal(target.bounds.width, 160);
  assert.equal(target.visibleBounds.width, 100);
});

test('returns computed text and pointer metadata but no text, values or false clipping', async t => {
  const page = await fixture(t, `
    <div id="parent" style="overflow:hidden;width:300px">
      <div id="copy" style="font-size:17px;line-height:23px;pointer-events:none">
        <span style="display:contents">private-label</span>
      </div>
      <div id="blank">   <span hidden>private-hidden</span><span style="visibility:hidden">private-invisible</span><img alt="private-alt"></div>
      <textarea>private-value</textarea>
    </div>
  `);
  const data = await page.evaluate(readPage, { selectors: '#copy, #blank, textarea' });
  const [copy, blank, textarea] = data.elements;
  assert.equal(copy.hasText, true);
  assert.equal(copy.pointerEvents, 'none');
  assert.equal(copy.fontSize, '17px');
  assert.equal(copy.lineHeight, '23px');
  assert.equal(copy.display, 'block');
  assert.equal(copy.scrollContainer, null);
  assert.equal(copy.clippedBy, null);
  assert.equal(blank.hasText, false);
  assert.equal(textarea.hasText, false);
  assert.doesNotMatch(JSON.stringify(data), /private-/);
});

test('offline sampler keeps visibility and text filtering without checkVisibility', async t => {
  const page = await fixture(t, `
    <button>visible</button>
    <div style="opacity:0"><button>transparent</button></div>
    <button style="visibility:hidden">hidden</button>
    <button style="display:none">absent</button>
  `);
  await page.evaluate(() => { Element.prototype.checkVisibility = undefined; });
  const { elements } = await page.evaluate(readPage, { selectors: 'button' });
  assert.deepEqual(elements.map(e => e.visible), [true, false, false, false]);
  assert.deepEqual(elements.map(e => e.hasText), [true, false, false, false]);
});
