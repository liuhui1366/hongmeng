// Bundle only our self-contained DOM and rule modules. The resulting local HTML
// needs neither a web server nor access to a computer on the same network.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const modules = {
  readPage: 'driver/dom',
  createRuleRunner: 'plugins/runner',
  touchRule: 'rules/touch',
  overflowRule: 'rules/overflow',
  overlapRule: 'rules/overlap',
  textRule: 'rules/text'
};
const imports = [];
for (const [name, file] of Object.entries(modules)) {
  const source = (await read('src/' + file + '.mjs')).replaceAll('\r\n', '\n');
  const encoded = Buffer.from(source).toString('base64');
  imports.push(`import { ${name} } from "data:text/javascript;base64,${encoded}";`);
}

function install(scan, capture) {
  const record = document.querySelector('#record-window');
  const download = document.querySelector('#download-window');
  const status = document.querySelector('#window-status');
  const output = document.querySelector('#window-json');
  const details = document.querySelector('#window-details');
  const modes = document.querySelectorAll('[data-mode]');
  const frame = () => new Promise(done => requestAnimationFrame(done));
  const viewport = () => ({ width: innerWidth, height: innerHeight });
  let url;
  record.onclick = async () => {
    const start = viewport();
    const x = scrollX, y = scrollY;
    record.disabled = true;
    details.disabled = true;
    let resized = false;
    const markResize = () => { resized = true; };
    window.addEventListener('resize', markResize);
    modes.forEach(button => { button.disabled = true; });
    status.textContent = '正在逐个采集，请勿滚动或切换窗口。';
    download.hidden = output.hidden = true;
    if (url) URL.revokeObjectURL(url);
    try {
      await document.fonts.ready;
      const mode = document.querySelector('[data-mode][aria-pressed="true"]').dataset.mode;
      const samples = [];
      for (const node of document.querySelectorAll('article:not([hidden]) [data-sample]')) {
        node.scrollIntoView({ block: 'center', behavior: 'instant' });
        await frame();
        await frame();
        if (resized || start.width !== innerWidth || start.height !== innerHeight) {
          throw new Error('窗口大小发生变化，请稳定后重新采集。');
        }
        const context = capture({ selectors: '#' + node.id });
        const [element] = context.elements;
        const result = await scan(context);
        samples.push({ ...element, scroll: context.scroll, visualViewport: context.visualViewport, ...result });
      }
      if (!samples.length) throw new Error('找不到演示样例。');
      const log = {
        schemaVersion: 1, source: 'p04-window-check', mode, viewport: start, devicePixelRatio,
        capturedAt: new Date().toISOString(), browser: navigator.userAgent,
        declared: {
          windowMode: document.querySelector('#window-mode').value,
          model: document.querySelector('#device-model').value.trim(),
          build: document.querySelector('#system-build').value.trim()
        },
        samples
      };
      output.value = JSON.stringify(log, null, 2);
      output.hidden = false;
      const incomplete = samples.filter(s => !s.visible || s.ruleErrors.length).length;
      const count = samples.reduce((n, s) => n + s.findings.filter(f => f.level !== 'info').length, 0);
      status.textContent = start.width + ' × ' + start.height + '，' + mode + '，共 ' + samples.length
        + ' 个样例，' + count + ' 条问题，' + incomplete + ' 个样例未完整检测。';
      url = URL.createObjectURL(new Blob([output.value], { type: 'application/json' }));
      download.href = url;
      download.download = 'P04-' + mode + '-' + start.width + 'x' + start.height + '-' + Date.now() + '.json';
      download.hidden = false;
    } catch (error) {
      status.textContent = '采集失败。' + error.message;
    } finally {
      window.removeEventListener('resize', markResize);
      window.scrollTo(x, y);
      details.disabled = false;
      record.disabled = false;
      modes.forEach(button => { button.disabled = false; });
    }
  };
  record.disabled = false;
}

const panel = `<aside class="wrap" style="padding:20px 0">
  <fieldset id="window-details" style="border:1px solid #bacfcf;padding:14px;margin:0 0 12px;min-width:0">
    <legend>本次窗口环境（选填，保存在本地记录中）</legend>
    <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center">
      <label>窗口模式 <select id="window-mode" style="font:inherit;padding:5px">
        <option value="unspecified">未注明</option><option value="full">全屏</option>
        <option value="split">分屏</option><option value="floating">悬浮窗</option>
        <option value="rotated">旋转后</option><option value="desktop">桌面浏览器</option>
      </select></label>
      <label>设备型号 <input id="device-model" maxlength="64" size="14" style="font:inherit;padding:5px"></label>
      <label>系统构建号 <input id="system-build" maxlength="80" size="14" style="font:inherit;padding:5px"></label>
    </div>
    <p>仅填写型号和版本，请勿输入姓名、序列号或账号。记录会包含浏览器标识和样例几何信息。</p>
  </fieldset>
  <button type="button" id="record-window" disabled style="padding:12px 18px;background:#10675e;color:white;border-radius:6px">记录当前窗口</button>
  <a hidden id="download-window">下载上次记录</a>
  <p id="window-status" role="status">请选择样例模式，再点记录。结果仅保存在本页，下载受限时可复制文本。若按钮一直灰色，请使用支持脚本的浏览器。</p>
  <textarea hidden readonly id="window-json" rows="4" style="width:100%" aria-label="上次检测记录"></textarea>
</aside>`;
const script = `<script type="module">
${imports.join('\n')}
(${install})(createRuleRunner([touchRule, overflowRule, overlapRule, textRule]), readPage);
</script>`;
const page = (await read('demo/index.html')).replaceAll('\r\n', '\n')
  .replace('</main>', '</main>\n' + panel)
  .replace('</body>', () => script + '\n</body>');
const file = 'docs/窗口验证.html';
const result = page.replaceAll('\r\n', '\n');
if (process.argv.includes('--check')) {
  assert.ok((await read(file)).replaceAll('\r\n', '\n') === result,
    '窗口页已过期，请运行 node scripts/build-window-check.mjs');
} else {
  await writeFile(new URL('../' + file, import.meta.url), result);
}
