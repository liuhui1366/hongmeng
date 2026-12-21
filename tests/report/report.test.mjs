import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeReport } from '../../src/report/report.mjs';

const root = await mkdtemp(join(tmpdir(), 'p04-report-'));
after(() => rm(root, { recursive: true, force: true }));

test('writes JSON with summary, strips context to captures and renders states', async () => {
  const dir = join(root, 'basic');
  const started = performance.now();
  const context = {
    scenario: { id: 'narrow' },
    viewport: { width: 360, height: 640 },
    scroll: { x: 0, y: 0 },
    devicePixelRatio: 2,
    image: { type: 'viewport', origin: 'top-left', unit: 'CSS px', scale: 1, width: 360, height: 640 },
    environment: { mode: 'browser-viewport', browser: 'msedge', version: '159', os: 'win32', node: 'v24' },
    elements: [{ selector: '#save', bounds: { x: 10, y: 10, width: 36, height: 44 } }],
    screenshot: 'screenshots/narrow.png'
  };
  const runs = [
    {
      scenario: { id: 'narrow', viewport: { width: 360, height: 640 } },
      status: 'ok', timings: { totalMs: 12 },
      context, screenshot: 'screenshots/narrow.png',
      findings: [
        {
          ruleId: 'small-touch-target', selector: '#save', kind: 'width', level: 'error',
          bounds: { x: 10, y: 10, width: 36, height: 44 },
          measured: { width: 36, height: 44 }, threshold: 44, unit: 'CSS px',
          reason: '触控区域宽度低于配置阈值'
        },
        {
          ruleId: 'unexpected-text-truncation', selector: '#title', level: 'info',
          bounds: { x: 0, y: 0, width: 100, height: 20 },
          measured: { clientWidth: 100, clientHeight: 20, scrollWidth: 160, scrollHeight: 20 },
          threshold: null, unit: 'CSS px', reason: '按设计允许的省略处理'
        }
      ]
    },
    { scenario: { id: 'zero' }, status: 'ok', timings: { totalMs: 5 }, findings: [] },
    {
      scenario: { id: 'partial' }, status: 'partial', timings: { totalMs: 7 },
      findings: [{
        ruleId: 'small-touch-target', selector: '#x', level: 'error',
        bounds: { x: 0, y: 0, width: 20, height: 20 },
        measured: { width: 20, height: 20 }, threshold: 44, unit: 'CSS px', reason: '小'
      }],
      ruleErrors: [{ ruleId: 'layout-overflow', error: 'boom' }]
    },
    { scenario: { id: 'failed' }, status: 'failed', timings: { totalMs: 9 }, stage: 'capture', error: 'Error: timeout' }
  ];
  const result = await writeReport({
    runs, config: { 'small-touch-target': { enabled: true, minSize: 44 } }, outputDir: dir, started
  });
  const saved = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
  assert.deepEqual(saved, result);
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.mode, 'browser-viewport');
  const narrow = saved.runs[0];
  assert.equal(narrow.context, undefined);
  assert.equal(narrow.capture, 'captures/narrow.json');
  assert.deepEqual(narrow.viewport, context.viewport);
  assert.deepEqual(narrow.environment, context.environment);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'captures', 'narrow.json'), 'utf8')), context);
  assert.equal(saved.summary.scenarios, 4);
  assert.deepEqual(
    { ok: saved.summary.ok, partial: saved.summary.partial, failed: saved.summary.failed },
    { ok: 2, partial: 1, failed: 1 }
  );
  assert.equal(saved.summary.findings, 2);
  assert.equal(saved.summary.info, 1);
  assert.deepEqual(saved.summary.byRule, { 'small-touch-target': 2 });
  assert.ok(saved.timings.reportMs >= 0);
  assert.ok(saved.timings.batchMs >= saved.timings.reportMs);

  const html = await readFile(join(dir, 'index.html'), 'utf8');
  assert.match(html, /data-scenario="narrow"/);
  assert.match(html, /data-status="failed"/);
  assert.match(html, /#save/);
  assert.match(html, /部分失败（1 条规则错误）/);
  assert.match(html, /规则失败（1 条/);
  assert.match(html, /设计允许的省略/);
  assert.match(html, /失败阶段：<\/b>capture/);
  assert.match(html, /class="box"/);
  assert.match(html, /filter-scenario/);
  assert.match(html, /filter-rule/);
  assert.match(html, /filter-failed/);
  assert.ok(!html.includes(dir.replaceAll('\\', '/')));
});

test('renders disabled state, escapes HTML and hides findings of failed scenes', async () => {
  const dir = join(root, 'states');
  const result = await writeReport({
    runs: [
      { scenario: { id: 'disabled' }, status: 'ok', timings: { totalMs: 1 }, findings: [] },
      {
        scenario: { id: 'xss' }, status: 'ok', timings: { totalMs: 1 },
        findings: [{
          ruleId: 'small-touch-target', selector: '<img src=x onerror=alert(1)>', level: 'error',
          bounds: { x: 0, y: 0, width: 10, height: 10 },
          measured: { width: 10, height: 10 }, threshold: 44, unit: 'CSS px',
          reason: '<b>bad</b>'
        }]
      },
      {
        scenario: { id: 'failed' }, status: 'failed', timings: { totalMs: 1 }, stage: 'rules', error: 'broken',
        findings: [{
          ruleId: 'small-touch-target', selector: '#should-not-render', level: 'error',
          bounds: { x: 0, y: 0, width: 10, height: 10 },
          measured: { width: 10, height: 10 }, threshold: 44, unit: 'CSS px', reason: 'hidden'
        }]
      }
    ],
    config: { 'small-touch-target': { enabled: false } },
    outputDir: dir
  });
  const html = await readFile(join(dir, 'index.html'), 'utf8');
  assert.match(html, /规则已停用/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img src=x onerror=/);
  assert.doesNotMatch(html, /#should-not-render/);
  assert.equal(result.runs[2].findings.length, 1);
});

test('renders layout-overflow measured objects without [object Object]', async () => {
  const dir = join(root, 'overflow');
  const result = await writeReport({
    runs: [{
      scenario: { id: 'layout' }, status: 'ok', timings: { totalMs: 1 },
      findings: [{
        ruleId: 'layout-overflow', selector: '#card', bounds: { x: 0, y: 0, width: 100, height: 30 },
        measured: {
          unit: 'CSS px', boundary: 'container',
          container: {
            selector: '#box', bounds: { x: 0, y: 0, width: 80, height: 40 },
            overflowX: 'visible', overflowY: 'visible', scrollableAxes: []
          },
          tolerance: 0, overflow: { top: 0, right: 20, bottom: 0, left: 0 },
          directions: ['right'], maxOverflow: 20
        },
        threshold: 0, unit: 'CSS px',
        reason: '右侧溢出 20 CSS px；超过容器 #box 的边界（容差 0 CSS px）'
      }]
    }],
    config: {}, outputDir: dir
  });
  const html = await readFile(join(dir, 'index.html'), 'utf8');
  assert.match(html, /越界：右侧 20 CSS px/);
  assert.match(html, /容差 0 CSS px/);
  assert.doesNotMatch(html, /\[object Object\]/);
  assert.equal(result.summary.findings, 1);
  assert.deepEqual(result.summary.byRule, { 'layout-overflow': 1 });
});

// Exercise the CLI so the report sees the same registered rules as the scanner.
async function scanNarrow(name, config) {
  const dir = join(root, name);
  const path = join(root, name + '.json');
  const { defaults, scenarios } = JSON.parse(await readFile('config/save.json', 'utf8'));
  await writeFile(path, JSON.stringify({ defaults, scenarios: [scenarios[0]], config }));
  execFileSync(process.execPath, ['scan.mjs', path, dir], { timeout: 30000 });
  const report = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
  assert.equal(report.runs[0].status, 'ok');
  assert.deepEqual(report.runs[0].findings, []);
  return { report, html: await readFile(join(dir, 'index.html'), 'utf8') };
}

test('disabling touch alone leaves unlisted layout, overlap and text rules enabled', async () => {
  const { report, html } = await scanNarrow('touch-off', {
    'small-touch-target': { enabled: false, minSize: 48 }
  });
  assert.match(html, /未发现问题/);
  assert.doesNotMatch(html, /规则已停用/);
  assert.deepEqual(report.config['small-touch-target'], { enabled: false, minSize: 48 });
  assert.equal(report.config['layout-overflow'].enabled, true);
  assert.equal(report.config['unexpected-overlap'].enabled, true);
  assert.equal(report.config['unexpected-text-truncation'].enabled, true);
});

test('disabling every registered rule shows the disabled badge', async () => {
  const { html } = await scanNarrow('all-off', {
    'small-touch-target': { enabled: false },
    'layout-overflow': { enabled: false },
    'unexpected-overlap': { enabled: false },
    'unexpected-text-truncation': { enabled: false }
  });
  assert.match(html, /规则已停用/);
  assert.doesNotMatch(html, /未发现问题/);
});

test('explains sampled occlusion in Chinese and escapes the blocking selector', async () => {
  const outputDir = join(root, 'overlap');
  const finding = {
    ruleId: 'unexpected-overlap', selector: '#save', level: 'error',
    measured: { blockedPoints: 2, sampledPoints: 5, blockedRatio: 0.4, threshold: 0,
      occluders: [{ selector: '#a<b>', hitPoints: 1 }, { selector: '#b', hitPoints: 1 }],
      affectedPoints: [{ x: 1, y: 2 }] }
  };
  await writeReport({ outputDir, started: performance.now(), config: { 'layout-overflow': {} },
    runs: [{ scenario: { id: 'overlay' }, status: 'ok', findings: [finding], timings: {} }] });
  const html = await readFile(join(outputDir, 'index.html'), 'utf8');
  assert.match(html, /非预期遮挡（unexpected-overlap）/);
  assert.match(html, /布局溢出（layout-overflow）/);
  assert.match(html, /受阻采样点 2\/5（40%）/);
  assert.match(html, /#a&lt;b&gt;（1 点）、#b（1 点）/);
  assert.doesNotMatch(html, /affectedPoints|#a<b>/);
  const saved = JSON.parse(await readFile(join(outputDir, 'report.json'), 'utf8'));
  assert.deepEqual(saved.runs[0].findings[0].measured, finding.measured);
});
