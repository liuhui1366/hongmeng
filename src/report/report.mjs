import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const json = value => JSON.stringify(value, null, 2) + '\n';
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const RULE_LABELS = {
  'layout-overflow': '布局溢出',
  'unexpected-overlap': '非预期遮挡',
  'small-touch-target': '触控目标过小',
  'unexpected-text-truncation': '非预期文字截断'
};

const ruleLabel = id => RULE_LABELS[id]
  ? `${RULE_LABELS[id]}（${id}）`
  : String(id ?? '未知规则');
const levelOf = finding => finding?.level === 'info' ? 'info' : 'error';
const findingsOf = run => Array.isArray(run?.findings) ? run.findings : [];
const ruleErrorsOf = run => Array.isArray(run?.ruleErrors) ? run.ruleErrors : [];

function describeMeasure(finding) {
  const measured = finding?.measured;
  if (!measured || typeof measured !== 'object') return '';
  const unit = finding.unit ? ' ' + finding.unit : '';
  if (finding.ruleId === 'unexpected-overlap' && measured.sampledPoints > 0
      && Number.isFinite(measured.blockedPoints)) {
    const { blockedPoints, sampledPoints, occluders, threshold } = measured;
    const percent = ratio => Number((ratio * 100).toFixed(2)) + '%';
    const parts = [`受阻采样点 ${blockedPoints}/${sampledPoints}（${percent(blockedPoints / sampledPoints)}）`];
    if (Number.isFinite(threshold)) parts.push(threshold === 0 ? '任一点受阻即提示' : '阈值 ' + percent(threshold));
    if (Array.isArray(occluders) && occluders.length) {
      parts.push('遮挡元素 ' + occluders.map(item => `${item.selector}（${item.hitPoints} 点）`).join('、'));
    }
    return parts.join(' · ');
  }
  if (finding.ruleId === 'unexpected-text-truncation' && 'clientWidth' in measured) {
    return `可见区 ${measured.clientWidth} × ${measured.clientHeight}${unit}`
      + ` · 内容 ${measured.scrollWidth} × ${measured.scrollHeight}${unit}`;
  }
  if ('width' in measured && 'height' in measured) {
    let text = `${finding.touchBounds ? '含扩展热区' : '实测'} ${measured.width} × ${measured.height}${unit}`;
    if (finding.threshold != null) text += ` · 阈值 ${finding.threshold}${unit}`;
    if (finding.kind) {
      text += ` · 触发 ${finding.kind === 'both' ? '宽高均不足'
        : finding.kind === 'width' ? '宽度' : '高度'}`;
    }
    return text;
  }
  if (finding.ruleId === 'layout-overflow' && measured.overflow) {
    const labels = { top: '上', right: '右', bottom: '下', left: '左' };
    const directions = Array.isArray(measured.directions) ? measured.directions : [];
    const parts = directions.map(side => `${labels[side] ?? side}侧 ${measured.overflow[side]}${unit}`);
    let text = parts.length ? `越界：${parts.join('，')}` : '越界';
    if (finding.threshold != null) text += ` · 容差 ${finding.threshold}${unit}`;
    if (measured.container?.selector) text += ` · 容器 ${measured.container.selector}`;
    if (measured.maxOverflow != null) text += ` · 最大 ${measured.maxOverflow}${unit}`;
    return text;
  }
  const format = value => typeof value === 'object' && value !== null
    ? JSON.stringify(value) : String(value);
  return Object.entries(measured)
    .map(([key, value]) => `${key} ${format(value)}`).join(' · ') + unit;
}

function overlayBoxes(run) {
  const width = run.image?.width ?? run.viewport?.width
    ?? run.context?.viewport?.width ?? run.scenario?.viewport?.width;
  const height = run.image?.height ?? run.viewport?.height
    ?? run.context?.viewport?.height ?? run.scenario?.viewport?.height;
  if (!width || !height) return '';
  const pct = (value, total) => (value / total * 100).toFixed(3);
  return findingsOf(run)
    .filter(finding => levelOf(finding) === 'error' && finding.bounds &&
      finding.bounds.width > 0 && finding.bounds.height > 0)
    .map(finding => {
      const b = finding.bounds;
      const left = Math.max(0, b.x);
      const top = Math.max(0, b.y);
      const right = Math.min(width, b.x + b.width);
      const bottom = Math.min(height, b.y + b.height);
      if (right <= left || bottom <= top) return '';
      return `<span class="box" data-rule="${escape(finding.ruleId ?? '')}" style="left:${pct(left, width)}%;top:${pct(top, height)}%;`
        + `width:${pct(right - left, width)}%;height:${pct(bottom - top, height)}%" `
        + `title="${escape(finding.ruleId ?? '')} · ${escape(finding.selector ?? '')}"></span>`;
    }).join('');
}

function findingList(run) {
  const findings = findingsOf(run);
  const errors = findings.filter(finding => levelOf(finding) === 'error');
  const infos = findings.filter(finding => levelOf(finding) === 'info');
  const item = finding => {
    const measure = describeMeasure(finding);
    return `<li class="finding ${levelOf(finding)}" data-rule="${escape(finding.ruleId ?? '')}">
      <div class="finding-head"><code>${escape(finding.selector ?? '—')}</code>
      <span class="rule">${escape(ruleLabel(finding.ruleId))}</span></div>
      <p>${escape(finding.reason ?? '')}</p>
      ${measure ? `<p class="measure">${escape(measure)}</p>` : ''}
      ${typeof finding.text === 'string' ? `<p class="measure">文本：${escape(finding.text)}</p>` : ''}
    </li>`;
  };
  const errorsHtml = errors.length ? `<ul class="findings">${errors.map(item).join('')}</ul>` : '';
  const infosHtml = infos.length
    ? `<details class="allowed"><summary>设计允许的省略（信息 ${infos.length} 条，不计入问题）</summary>`
      + `<ul class="findings info">${infos.map(item).join('')}</ul></details>`
    : '';
  return { errorsHtml, infosHtml, errorCount: errors.length };
}

function ruleErrorsHtml(run) {
  const errors = ruleErrorsOf(run);
  if (!errors.length) return '';
  const items = errors.map(error => {
    const ruleId = error?.ruleId ?? (typeof error === 'string' ? '' : error?.rule ?? '');
    const message = typeof error === 'string' ? error
      : (error?.error ?? error?.message ?? JSON.stringify(error));
    return `<li data-rule="${escape(ruleId)}"><code>${escape(ruleId || '未知规则')}</code>：${escape(message)}</li>`;
  }).join('');
  return `<details class="rule-errors" open><summary>规则失败（${errors.length} 条；其余规则结果已保留）</summary>`
    + `<ul>${items}</ul></details>`;
}

function card(run, config) {
  const scenarioId = run.scenario?.id ?? '未知场景';
  const status = run.status ?? 'failed';
  const findingsRun = status === 'failed' ? { ...run, findings: [] } : run;
  const { errorsHtml, infosHtml, errorCount } = findingList(findingsRun);
  const ruleErrors = ruleErrorsHtml(run);
  const allDisabled = Object.keys(config ?? {}).length > 0
    && Object.values(config).every(options => options?.enabled === false);
  let title;
  let cls;
  if (status === 'failed') {
    title = '运行失败';
    cls = 'fail';
  } else if (status === 'partial') {
    title = `部分失败（${ruleErrorsOf(run).length} 条规则错误）`;
    cls = 'fail';
  } else if (errorCount) {
    title = `${errorCount} 条问题`;
    cls = 'warn';
  } else if (allDisabled) {
    title = '规则已停用';
    cls = 'ok';
  } else {
    title = '未发现问题';
    cls = 'ok';
  }
  const viewport = run.viewport ?? run.scenario?.viewport;
  const size = viewport ? `${viewport.width} × ${viewport.height} CSS px` : '视口未知';
  const meta = [`实际视口 ${size}`, run.timings?.totalMs != null ? `${run.timings.totalMs} ms` : '']
    .filter(Boolean).join(' · ');
  const screenshot = run.screenshot
    ? `<div class="shot"><img src="${escape(run.screenshot)}" alt="${escape(scenarioId)} 视口截图">`
      + `${status === 'failed' ? '' : overlayBoxes(run)}</div>`
    : '';
  const links = [
    run.capture ? `<a href="${escape(run.capture)}">采集 JSON</a>` : '',
    run.screenshot ? `<a href="${escape(run.screenshot)}">原始截图</a>` : ''
  ].filter(Boolean).join(' ');
  const failHtml = run.error
    ? `<p class="error-line"><b>失败阶段：</b>${escape(run.stage ?? '未知')} · ${escape(run.error)}</p>`
    : '';
  return `<article class="card" data-scenario="${escape(scenarioId)}" data-status="${escape(status)}">
    <header><h2>${escape(scenarioId)}</h2><span class="badge ${cls}">${escape(title)}</span></header>
    <p class="meta">${escape(meta)}</p>
    ${screenshot}
    ${failHtml}
    ${status === 'failed' ? '' : errorsHtml}
    ${status === 'failed' ? '' : infosHtml}
    ${ruleErrors}
    <p class="links">${links}</p>
  </article>`;
}

function summarize(runs) {
  const summary = {
    scenarios: runs.length, ok: 0, partial: 0, failed: 0,
    findings: 0, info: 0, byRule: {}
  };
  for (const run of runs) {
    if (run.status === 'ok') summary.ok++;
    else if (run.status === 'partial') summary.partial++;
    else summary.failed++;
    for (const finding of findingsOf(run)) {
      if (levelOf(finding) === 'info') {
        summary.info++;
        continue;
      }
      summary.findings++;
      const id = finding.ruleId ?? 'unknown';
      summary.byRule[id] = (summary.byRule[id] || 0) + 1;
    }
  }
  return summary;
}

function renderHtml(result) {
  const { runs, summary, config } = result;
  const scenarios = [...new Set(runs.map(run => run.scenario?.id).filter(Boolean))];
  const ruleIds = new Set();
  for (const run of runs) {
    for (const finding of findingsOf(run)) {
      if (finding.ruleId) ruleIds.add(finding.ruleId);
    }
    for (const error of ruleErrorsOf(run)) {
      if (error?.ruleId) ruleIds.add(error.ruleId);
    }
  }
  for (const id of Object.keys(config ?? {})) ruleIds.add(id);
  const scenarioOptions = scenarios
    .map(id => `<option value="${escape(id)}">${escape(id)}</option>`).join('');
  const ruleOptions = [...ruleIds].sort()
    .map(id => `<option value="${escape(id)}">${escape(ruleLabel(id))}</option>`).join('');
  const summaryText = `<span>场景 <b>${summary.scenarios}</b></span>
    <span>完整执行 <b>${summary.ok}</b></span>
    <span>部分失败 <b>${summary.partial}</b></span>
    <span>失败 <b>${summary.failed}</b></span>
    <span>问题 <b>${summary.findings}</b></span>
    <span>设计允许信息 <b>${summary.info}</b></span>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P04 · 多屏适配检查报告</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:24px;background:#f5f7fa;color:#1f2937;font:14px/1.6 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.top{max-width:1180px;margin:0 auto 16px}
h1{font-size:24px;margin:0 0 8px}
.summary{display:flex;flex-wrap:wrap;gap:10px 18px;margin:8px 0 12px;color:#374151}
.filters{display:flex;flex-wrap:wrap;gap:12px;align-items:center;background:#fff;border:1px solid #d9e2ec;border-radius:10px;padding:10px 14px}
.filters label{display:inline-flex;gap:6px;align-items:center;max-width:100%;white-space:nowrap}
.filters select,.filters input{font:inherit}
.filters select{min-width:0;text-overflow:ellipsis}
main{max-width:1180px;margin:0 auto;display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
.card{background:#fff;border:1px solid #d9e2ec;border-radius:12px;padding:16px;overflow-wrap:anywhere}
.card[hidden]{display:none}
.card header{display:flex;justify-content:space-between;align-items:center;gap:10px}
.card h2{font-size:18px;margin:0}
.badge{font-size:13px;padding:2px 8px;border-radius:999px;white-space:nowrap}
.badge.ok{background:#e6f4ef;color:#046c4e}
.badge.warn{background:#fef3c7;color:#92400e}
.badge.fail{background:#fee2e2;color:#991b1b}
.meta{color:#4b5563;margin:6px 0}
.shot{position:relative;display:block;width:max-content;max-width:100%;border:1px solid #d9e2ec;border-radius:6px;overflow:hidden;margin:8px 0;background:#fff}
.shot img{display:block;max-width:100%;height:auto}
.box{position:absolute;border:2px solid #dc2626;background:rgba(220,38,38,.12);box-shadow:0 0 0 1px rgba(255,255,255,.8);pointer-events:none}
.findings{list-style:none;padding:0;margin:10px 0}
.finding{border:1px solid #e5e7eb;border-left:4px solid #dc2626;border-radius:6px;padding:8px 10px;margin-bottom:8px}
.finding.info{border-left-color:#2563eb}
.finding[hidden]{display:none}
.finding p{margin:2px 0}
.finding-head{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rule{font-size:12px;color:#6b7280}
.measure{color:#374151;font-size:13px}
.error-line{color:#991b1b;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;padding:8px 10px}
details{border:1px solid #e5e7eb;border-radius:6px;padding:8px 10px;margin:8px 0}
summary{cursor:pointer}
.allowed{background:#f8fafc}
.rule-errors{background:#fff7ed;border-color:#fed7aa}
.rule-errors li[hidden]{display:none}
.links{display:flex;gap:12px;margin:6px 0 0}
a{color:#0369a1}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;margin:6px 0 0}
.empty{max-width:1180px;margin:16px auto;color:#6b7280}
@media(max-width:480px){
  body{padding:12px}
  h1{font-size:21px}
  .filters{gap:8px 12px;padding:12px}
  .filters .picker{width:100%}
  .filters select{flex:1;min-height:44px;padding:0 6px;border:1px solid #b3c2d4;border-radius:6px;background:white;color:inherit}
  .card{padding:12px}
  .card header,.links{flex-wrap:wrap}
}
</style>
</head>
<body>
<header class="top">
  <h1>P04 · 多屏适配检查报告</h1>
  <div class="summary">${summaryText}</div>
  <div class="filters">
    <label class="picker">场景 <select id="filter-scenario"><option value="">全部场景</option>${scenarioOptions}</select></label>
    <label class="picker">规则 <select id="filter-rule"><option value="">全部规则</option>${ruleOptions}</select></label>
    <label><input type="checkbox" id="filter-failed"> 只看失败 / 部分失败</label>
    <span>显示 <b id="visible-count">${runs.length}</b> / ${runs.length} 个场景</span>
    <a href="report.json">批次 JSON</a>
  </div>
  <details class="config"><summary>规则配置</summary><pre>${escape(JSON.stringify(config ?? {}, null, 2))}</pre></details>
</header>
<p class="empty" id="empty-note" hidden>没有符合筛选条件的场景。</p>
<main>${runs.map(run => card(run, config)).join('\n')}</main>
<script>
(function () {
  var scenario = document.getElementById('filter-scenario');
  var rule = document.getElementById('filter-rule');
  var failed = document.getElementById('filter-failed');
  var count = document.getElementById('visible-count');
  var empty = document.getElementById('empty-note');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
  function apply() {
    var shown = 0;
    cards.forEach(function (card) {
      var visible = (!scenario.value || card.dataset.scenario === scenario.value) &&
        (!failed.checked || card.dataset.status !== 'ok');
      var matched = false;
      Array.prototype.forEach.call(card.querySelectorAll('[data-rule]'), function (item) {
        var ok = !rule.value || item.dataset.rule === rule.value;
        item.hidden = !ok;
        if (ok) matched = true;
      });
      Array.prototype.forEach.call(card.querySelectorAll('.allowed, .rule-errors'), function (group) {
        group.hidden = !group.querySelector('li:not([hidden])');
      });
      var badge = card.querySelector('.badge.warn');
      if (badge) {
        var total = card.querySelectorAll('.finding.error').length;
        var kept = card.querySelectorAll('.finding.error:not([hidden])').length;
        badge.textContent = (rule.value ? kept + ' / ' : '') + total + ' 条问题';
      }
      if (rule.value && card.dataset.status === 'ok' && !matched) visible = false;
      card.hidden = !visible;
      if (visible) shown += 1;
    });
    count.textContent = String(shown);
    empty.hidden = shown !== 0;
  }
  [scenario, rule, failed].forEach(function (el) { el.addEventListener('change', apply); });
  apply();
})();
</script>
</body>
</html>`;
}

export async function writeReport({ runs, config = {}, outputDir, started = performance.now() }) {
  const reporting = performance.now();
  await mkdir(join(outputDir, 'captures'), { recursive: true });
  const result = { schemaVersion: 1, mode: 'browser-viewport', config, runs: [], summary: {} };
  for (const { context, ...run } of runs) {
    if (context) {
      run.capture = 'captures/' + run.scenario.id + '.json';
      await writeFile(join(outputDir, run.capture), json(context));
      const { viewport, scroll, devicePixelRatio, image, environment } = context;
      Object.assign(run, { viewport, scroll, devicePixelRatio, image, environment });
    }
    result.runs.push(run);
  }
  const environment = result.runs.find(run => run.environment)?.environment;
  result.mode = environment?.mode ?? 'browser-viewport';
  result.summary = summarize(result.runs);
  await writeFile(join(outputDir, 'index.html'), renderHtml(result).replace(/[ \t]+$/gm, ''));
  const finished = performance.now();
  result.timings = { reportMs: Math.round(finished - reporting), batchMs: Math.round(finished - started) };
  await writeFile(join(outputDir, 'report.json'), json(result));
  return result;
}
