// 最小 DOM 度量 / 截图像素基线对照（成员 B 的技术路线预实验）。
// 同视口下以 normal 截图为基准，对同尺寸的 defect 截图做逐像素比较。
// DOM 侧只跑 B 的两条布局规则（layout-overflow、unexpected-overlap）。
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { launchBrowser, createCapture } from '../src/driver/browser.mjs';
import { loadConfig } from '../src/scheduler/config.mjs';
import { createRuleRunner } from '../src/plugins/runner.mjs';
import { overflowRule } from '../src/rules/overflow.mjs';
import { overlapRule } from '../src/rules/overlap.mjs';

const output = resolve(process.argv[2] ?? 'artifacts/route');
const THRESHOLDS = [4, 8, 16, 24, 32, 48];
const PRIMARY = 24;
const MIN_AREA = 4;
const json = value => JSON.stringify(value, null, 2) + '\n';
const round = (value, digits = 2) => Number(value.toFixed(digits));
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const groups = [
  {
    label: '420', viewport: { width: 420, height: 320 },
    ids: {
      normal: 'route-420-normal', repeat: 'route-420-normal-r2',
      overflow: 'route-420-overflow', overlap: 'route-420-overlap', dynamic: 'route-420-dynamic'
    }
  },
  {
    label: '720', viewport: { width: 720, height: 320 },
    ids: {
      normal: 'route-720-normal', repeat: 'route-720-normal-r2',
      overflow: 'route-720-overflow', overlap: 'route-720-overlap', dynamic: 'route-720-dynamic'
    }
  }
];

function rectArea(rect) {
  return rect && rect.width > 0 && rect.height > 0 ? rect.width * rect.height : 0;
}

function intersectionArea(a, b) {
  if (!a || !b) return 0;
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

// Runs inside the browser page. Loads two PNG data URLs, compares per-pixel
// max RGB delta, counts pixels over each threshold and groups the primary mask
// into 8-neighbour connected components. Timing includes decode + compare.
async function pixelDiff({ base, test, thresholds, primary, minArea }) {
  const started = performance.now();
  const load = src => new Promise((resolveImage, rejectImage) => {
    const image = new Image();
    image.onload = () => resolveImage(image);
    image.onerror = () => rejectImage(new Error('PNG load failed'));
    image.src = src;
  });
  const [a, b] = await Promise.all([load(base), load(test)]);
  const width = a.naturalWidth;
  const height = a.naturalHeight;
  if (b.naturalWidth !== width || b.naturalHeight !== height) {
    return { error: 'dimension-mismatch', width, height, baseWidth: b.naturalWidth, baseHeight: b.naturalHeight };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(a, 0, 0);
  const first = ctx.getImageData(0, 0, width, height).data;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(b, 0, 0);
  const second = ctx.getImageData(0, 0, width, height).data;

  const total = width * height;
  const delta = new Uint8Array(total);
  const counts = Object.fromEntries(thresholds.map(threshold => [String(threshold), 0]));
  let maxDelta = 0;
  for (let index = 0; index < total; index++) {
    const p = index * 4;
    const d = Math.max(Math.abs(first[p] - second[p]), Math.abs(first[p + 1] - second[p + 1]),
      Math.abs(first[p + 2] - second[p + 2]));
    delta[index] = d;
    if (d > maxDelta) maxDelta = d;
    for (const threshold of thresholds) if (d > threshold) counts[String(threshold)] += 1;
  }

  const visited = new Uint8Array(total);
  const components = [];
  const stack = [];
  for (let start = 0; start < total; start++) {
    if (visited[start] || delta[start] <= primary) continue;
    visited[start] = 1;
    stack.push(start);
    let pixels = 0;
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    while (stack.length) {
      const index = stack.pop();
      const x = index % width;
      const y = (index - x) / width;
      pixels++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (!visited[next] && delta[next] > primary) {
            visited[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    if (pixels >= minArea) {
      components.push({ x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, pixels });
    }
  }
  components.sort((x, y) => y.pixels - x.pixels);
  let union = null;
  for (const component of components) {
    if (!union) {
      union = { x: component.x, y: component.y, width: component.width, height: component.height };
    } else {
      const left = Math.min(union.x, component.x);
      const top = Math.min(union.y, component.y);
      const right = Math.max(union.x + union.width, component.x + component.width);
      const bottom = Math.max(union.y + union.height, component.y + component.height);
      union = { x: left, y: top, width: right - left, height: bottom - top };
    }
  }
  return {
    width,
    height,
    threshold: primary,
    counts,
    maxDelta,
    componentCount: components.length,
    components: components.slice(0, 12),
    unionBBox: union,
    elapsedMs: Math.round((performance.now() - started) * 100) / 100
  };
}

async function comparePngs(page, baseBuffer, testBuffer) {
  const makeUrl = buffer => 'data:image/png;base64,' + buffer.toString('base64');
  const payload = {
    base: makeUrl(baseBuffer), test: makeUrl(testBuffer),
    thresholds: THRESHOLDS, primary: PRIMARY, minArea: MIN_AREA
  };
  const rounds = [];
  let detail;
  for (let round = 0; round < 3; round++) {
    detail = await page.evaluate(pixelDiff, payload);
    assert.equal(detail.error, undefined, '截图尺寸不一致：像素基线必须与测试图同视口同尺寸');
    rounds.push(detail.elapsedMs);
  }
  return { ...detail, elapsedRoundsMs: rounds, elapsedMs: median(rounds) };
}

const options = await loadConfig('config/route.json');
const scenario = new Map(options.scenarios.map(item => [item.id, item]));
const runRules = createRuleRunner([overflowRule, overlapRule]);
const browser = await launchBrowser();
const page = await browser.newPage();
const capture = createCapture(browser, output);
await mkdir(output, { recursive: true });

const summary = {
  passed: false,
  generatedAt: new Date().toISOString(),
  note: '成员 B 自有样例上的预实验：基准图由同一驱动在同一视口对 normal 模式采集，尚未经 D 独立标注。',
  config: 'config/route.json',
  method: {
    dom: 'createRuleRunner([overflowRule, overlapRule]) 跑在采集上下文上；耗时为 500 次规则执行的平均值（毫秒）。',
    pixel: {
      baseline: '同一视口、同一页面的 normal 截图',
      metric: '每像素 max(|ΔR|, |ΔG|, |ΔB|) > threshold（0–255）',
      threshold: PRIMARY,
      thresholdsSwept: THRESHOLDS,
      minArea: MIN_AREA,
      unit: '像素；坐标原点为截图左上角（CSS px，image.scale=1）',
      timing: '浏览器内加载两张 data URL 截图 + getImageData + 逐像素差分 + 主阈值连通域，三次取中位数（毫秒）'
    }
  },
  viewports: []
};

try {
  for (const group of groups) {
    const contexts = {};
    for (const [name, id] of Object.entries(group.ids)) {
      contexts[name] = await capture(scenario.get(id));
      assert.ok(contexts[name].elements.length >= 2);
    }

    const cases = [];
    for (const [name, id] of Object.entries(group.ids)) {
      const context = contexts[name];
      const { findings, ruleErrors } = await runRules(context, {});
      assert.deepEqual(ruleErrors, [], id + ' ruleErrors');
      await runRules(context, {});
      const iterations = 500;
      const started = performance.now();
      for (let i = 0; i < iterations; i++) await runRules(context, {});
      const domMs = (performance.now() - started) / iterations;
      cases.push({
        name,
        id,
        scenario: context.scenario,
        capture: context.screenshot,
        image: context.image,
        captureTimings: context.timings,
        environment: context.environment,
        domFindings: findings,
        domRuleMs: round(domMs, 3)
      });
    }

    const baseBuffer = await readFile(join(output, contexts.normal.screenshot));
    const comparisons = {};
    for (const name of ['repeat', 'overflow', 'overlap', 'dynamic']) {
      const testBuffer = await readFile(join(output, contexts[name].screenshot));
      const result = await comparePngs(page, baseBuffer, testBuffer);
      const domFinding = cases.find(item => item.name === name).domFindings[0];
      let localization = null;
      if (domFinding && result.unionBBox) {
        const overlapPixels = intersectionArea(result.unionBBox, domFinding.bounds);
        localization = {
          domBounds: domFinding.bounds,
          pixelUnionBBox: result.unionBBox,
          intersectionArea: overlapPixels,
          pixelInsideDomBounds: round(overlapPixels / rectArea(result.unionBBox), 3),
          domBoundsCoveredByPixelBox: round(overlapPixels / rectArea(domFinding.bounds), 3)
        };
      }
      comparisons[name] = { ...result, localization };
    }

    const [overflow] = cases.find(item => item.name === 'overflow').domFindings;
    const [overlap] = cases.find(item => item.name === 'overlap').domFindings;
    assert.equal(cases.find(item => item.name === 'normal').domFindings.length, 0);
    assert.equal(cases.find(item => item.name === 'repeat').domFindings.length, 0);
    assert.equal(cases.find(item => item.name === 'dynamic').domFindings.length, 0);
    assert.ok(overflow && overflow.ruleId === 'layout-overflow' && overflow.measured.overflow.right === 24);
    assert.ok(overlap && overlap.ruleId === 'unexpected-overlap' && overlap.measured.blockedPoints === 5);
    assert.ok(comparisons.repeat.counts[String(PRIMARY)] === 0, '同一 normal 两次采集应无像素差');
    assert.ok(comparisons.overflow.counts[String(PRIMARY)] > 0);
    assert.ok(comparisons.overlap.counts[String(PRIMARY)] > 0);
    assert.ok(comparisons.dynamic.counts[String(PRIMARY)] > 0);

    summary.viewports.push({
      label: group.label,
      viewport: group.viewport,
      cases,
      comparisons: Object.fromEntries(Object.entries(comparisons).map(([name, value]) => [
        name,
        {
          threshold: value.threshold,
          counts: value.counts,
          maxDelta: value.maxDelta,
          componentCount: value.componentCount,
          components: value.components,
          unionBBox: value.unionBBox,
          elapsedMs: value.elapsedMs,
          elapsedRoundsMs: value.elapsedRoundsMs,
          localization: value.localization
        }
      ]))
    });
    console.log(group.label + 'px DOM/像素对照完成');
    for (const name of ['repeat', 'overflow', 'overlap', 'dynamic']) {
      const c = comparisons[name];
      console.log(' ', name, 'DOM', cases.find(item => item.name === name).domFindings.map(item =>
        item.ruleId + ':' + item.selector).join(',') || '-', '| pixel@' + PRIMARY,
        c.counts[String(PRIMARY)], 'px', c.unionBBox ? JSON.stringify(c.unionBBox) : '-', '|',
        c.elapsedMs + 'ms');
    }
  }
  summary.passed = true;
} finally {
  await browser.close();
}

await writeFile(join(output, 'summary.json'), json(summary));
console.log('结果写入', resolve(output, 'summary.json'));
