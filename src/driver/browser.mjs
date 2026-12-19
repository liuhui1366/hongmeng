import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { readPage } from './dom.mjs';

const project = new URL('../../', import.meta.url);

export async function launchBrowser() {
  const channel = process.env.P04_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium');
  return chromium.launch({ channel });
}

// Run in the page. Only finish after the target and candidate boxes have
// stayed in place across frames, including fonts loaded after DOMContentLoaded.
function waitUntilStable({ waitFor, selectors, stableMs, scroll }) {
  return new Promise((resolve, reject) => {
    let previous;
    let since;
    function sample(now) {
      try {
        const target = document.querySelector(waitFor);
        const nodes = Array.from(document.querySelectorAll(selectors));
        const ready = target?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
          && document.fonts.status === 'loaded' && nodes.length > 0;
        if (ready) {
          window.scrollTo({ left: scroll.x, top: scroll.y, behavior: 'instant' });
          const boxes = [target, ...nodes].map(node => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return [x, y, width, height];
          });
          const current = JSON.stringify([scrollX, scrollY, boxes]);
          if (current !== previous) since = now;
          previous = current;
          const [x, y, width, height] = boxes[0];
          const inView = width > 0 && height > 0 && x + width > 0 && y + height > 0
            && x < innerWidth && y < innerHeight;
          if (inView && now - since >= stableMs) return resolve();
        } else {
          previous = undefined;
        }
        requestAnimationFrame(sample);
      } catch (error) {
        reject(error);
      }
    }
    requestAnimationFrame(sample);
  });
}

export function createCapture(browser, outputDir) {
  return async function capture(scenario) {
    const { id, url, timeoutMs, viewport, deviceScaleFactor } = scenario;
    const timings = {};
    let stage = 'load';
    let context;
    let timer;
    const start = performance.now();
    let last = start;
    function advance(next) {
      const now = performance.now();
      const key = stage + 'Ms';
      timings[key] = Math.round((timings[key] || 0) + now - last);
      last = now;
      stage = next;
    }
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(
        id + ' 超过 ' + timeoutMs + ' ms，阶段 ' + stage + '，等待 ' + scenario.waitFor +
        '，采集 ' + scenario.selectors
      )), timeoutMs);
    });

    async function measure() {
      context = await browser.newContext({ viewport, deviceScaleFactor, locale: 'zh-CN', reducedMotion: 'reduce' });
      if (performance.now() - start >= timeoutMs) {
        await context.close();
        throw new Error('浏览器上下文初始化超时');
      }
      const page = await context.newPage();
      const address = new URL(url, project);
      const response = await page.goto(address.href, { waitUntil: 'load', timeout: 0 });
      if (response && !response.ok()) throw new Error('HTTP ' + response.status() + ' ' + url);

      const selectors = scenario.selectors;
      while (true) {
        advance('wait');
        await page.evaluate(waitUntilStable, scenario);
        advance('collect');
        const snapshot = await page.evaluate(readPage, { selectors });
        advance('screenshot');
        const png = await page.screenshot({ type: 'png', fullPage: false, scale: 'css', timeout: 0 });
        // A floating layer may change hit tests even if the target did not move.
        const check = await page.evaluate(readPage, { selectors });
        if (snapshot.elements.length && JSON.stringify(snapshot) === JSON.stringify(check)) {
          return { snapshot, png };
        }
      }
    }

    try {
      const { snapshot, png } = await Promise.race([measure(), deadline]);
      clearTimeout(timer);
      const screenshot = 'screenshots/' + id + '.png';
      await mkdir(join(outputDir, 'screenshots'), { recursive: true });
      await writeFile(join(outputDir, screenshot), png);
      advance('done');
      return {
        scenario, ...snapshot, screenshot, timings,
        image: {
          type: 'viewport', origin: 'top-left', unit: 'CSS px', scale: 1,
          width: png.readUInt32BE(16), height: png.readUInt32BE(20)
        },
        environment: {
          mode: 'browser-viewport', browser: process.env.P04_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium'),
          version: browser.version(), os: process.platform, node: process.version
        }
      };
    } catch (error) {
      advance(stage);
      const reason = error.message.split('\n')[0].replaceAll(project.href, './');
      throw Object.assign(new Error(reason), { stage, timings });
    } finally {
      clearTimeout(timer);
      await context?.close();
    }
  };
}
