import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const json = value => JSON.stringify(value, null, 2) + '\n';
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function sceneCard(run, disabled) {
  const { scenario, findings, status, screenshot, capture, viewport } = run;
  const title = status === 'failed' ? '运行失败' : status === 'partial' ? '部分失败'
    : disabled ? '规则已停用' : findings.length ? findings.length + ' 条问题' : '未发现问题';
  const size = viewport ?? scenario.viewport;
  const items = (findings ?? []).map(f => {
    const { width, height } = f.bounds;
    return `<li><b>${escape(f.selector)}</b> · ${escape(f.ruleId)}<br>
      ${escape(f.reason)} · ${width} × ${height} CSS px
      ${f.threshold != null ? ' · 阈值 ' + escape(f.threshold) : ''}</li>`;
  }).join('');
  return `<article>
    <header><strong>${escape(scenario.id)}</strong><span class="${status !== 'ok' ? 'fail' : items ? 'warn' : 'ok'}">${title}</span></header>
    <p>${viewport ? '实际视口' : '请求视口'} ${size.width} × ${size.height} CSS px · ${run.timings.totalMs} ms</p>
    ${screenshot ? `<a href="${escape(screenshot)}"><img src="${escape(screenshot)}" alt="${escape(scenario.id)} 视口截图"></a>
    <a href="${escape(capture)}">采集 JSON</a>　<a href="${escape(screenshot)}">原始截图</a>` : ''}
    ${items ? '<ul>' + items + '</ul>' : ''}
    ${run.error ? '<p class="fail">' + escape(run.stage + ' · ' + run.error) + '</p>' : ''}
    ${run.ruleErrors?.length ? '<p class="fail">' + escape(json(run.ruleErrors)) + '</p>' : ''}
  </article>`;
}

// A small, portable integration preview until the team's report module is registered.
function preview({ runs, config }) {
  const completed = runs.filter(run => run.status === 'ok').length;
  const disabled = config['small-touch-target']?.enabled === false;
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>P04 · 浏览器联调</title>
  <style>
  *{box-sizing:border-box}body{max-width:1150px;margin:auto;padding:4vw;background:#f6f8fa;color:#173641;font:15px/1.6 system-ui,sans-serif}
  h1{font-size:26px;margin:0}main{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}
  article{background:white;border:1px solid #dae3e8;padding:20px;border-radius:12px;overflow-wrap:anywhere}
  header{display:flex;justify-content:space-between;gap:8px}strong{font-size:18px}p{color:#4a6067}
  img{display:block;width:100%;margin-bottom:12px}a,.ok{color:#00685e}a{text-underline-offset:3px}
  .warn{color:#8d4600}.fail{color:#a32229}ul{padding-left:20px}li{margin-top:8px}
  </style><h1>多屏适配检查 · 浏览器联调</h1>
  <p>已完整执行 ${completed} / ${runs.length} 个场景 · ${disabled ? '触控规则已停用' : '触控目标尺寸检测'} · <a href="report.json">批次 JSON</a></p>
  <main>${runs.map(run => sceneCard(run, disabled)).join('\n')}</main></html>`;
}

export async function writeEvidence({ runs, config, outputDir, started }) {
  const reporting = performance.now();
  await mkdir(join(outputDir, 'captures'), { recursive: true });
  const result = { schemaVersion: 1, mode: 'browser-viewport', config, runs: [] };
  for (const { context, ...run } of runs) {
    if (context) {
      run.capture = 'captures/' + run.scenario.id + '.json';
      await writeFile(join(outputDir, run.capture), json(context));
      const { viewport, scroll, devicePixelRatio, image, environment } = context;
      Object.assign(run, { viewport, scroll, devicePixelRatio, image, environment });
    }
    result.runs.push(run);
  }
  await writeFile(join(outputDir, 'index.html'), preview(result).replace(/[ \t]+$/gm, ''));
  const finished = performance.now();
  result.timings = { reportMs: Math.round(finished - reporting), batchMs: Math.round(finished - started) };
  await writeFile(join(outputDir, 'report.json'), json(result));
  return result;
}
