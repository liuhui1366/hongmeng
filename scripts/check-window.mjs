import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from '../src/driver/browser.mjs';
import { verifyWindow } from './verify-window.mjs';

const out = resolve(process.argv[2] || 'artifacts/window');
await mkdir(out, { recursive: true });
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(resolve('docs/窗口验证.html')).href);
  await page.selectOption('#window-mode', 'desktop');
  const records = [];
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 720 });
    for (const mode of ['normal', 'defect', 'all']) {
      await page.click('[data-mode="' + mode + '"]');
      await page.click('#record-window');
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download-window')]);
      const path = join(out, width + '-' + mode + '.json');
      await file.saveAs(path);
      const log = JSON.parse(await readFile(path, 'utf8'));
      assert.deepEqual(log.viewport, { width, height: 720 });
      assert.equal(log.mode, mode);
      assert.equal(log.declared.windowMode, 'desktop');
      const result = await verifyWindow(log);
      records.push(result);
      console.log(width, mode, result.findings.length);
      if (mode === 'all') {
        const missing = structuredClone(log);
        missing.samples.pop();
        await assert.rejects(verifyWindow(missing), /样例不全/);
        const altered = structuredClone(log);
        altered.samples.find(s => s.findings.length).findings = [];
        await assert.rejects(verifyWindow(altered), /复算结果不一致/);
      }
    }
  }
  // Force a mid-recording resize, then verify a stale download is not offered.
  await page.evaluate(() => {
    document.querySelector('#record-window').click();
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => !document.querySelector('#record-window').disabled);
  assert.match(await page.textContent('#window-status'), /窗口大小发生变化/);
  assert.ok(await page.isHidden('#download-window'));
  const summary = { passed: true, source: 'desktop-browser-offline', browserVersion: browser.version(),
    records, rejectedIncomplete: true, rejectedAltered: true, interruptedOnResize: true };
  await writeFile(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
} finally {
  await browser.close();
}
