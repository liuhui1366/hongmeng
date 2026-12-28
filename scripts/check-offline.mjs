// Verify the archived HTML against its own measured data, offline and without a server.
import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from '../src/driver/browser.mjs';

const json = async path => JSON.parse(await readFile(path, 'utf8'));
const local = file => pathToFileURL(resolve(file)).href;
const widths = [320, 360, 390, 768, 1280];
const output = resolve(process.argv[2] || 'artifacts/offline');
const { batches } = await json('docs/examples/acceptance/summary.json');
const dirs = batches.map(batch => 'docs/examples/acceptance/' + batch.name);
dirs.push('docs/examples/evaluation/round-1', 'docs/examples/breakpoints');
assert.equal(new Set(dirs).size, 9);

async function checkExamples(page) {
  await page.goto(local('demo/index.html'));
  await page.locator('#overlap-normal').click();
  assert.equal(await page.locator('#overlap-normal').innerText(), '已领取');
  const rect = await page.locator('#overlap-defect').boundingBox();
  // Use pointer coordinates so a covering element can actually intercept the click.
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  assert.equal(await page.locator('#overlap-defect').innerText(), '领取票券');
  for (const [value, n] of [['normal', 4], ['defect', 4], ['all', 8]]) {
    await page.locator('[data-mode="' + value + '"]').click();
    assert.equal(await page.locator('[data-sample]:visible').count(), n);
  }

  const { scenarios } = await json('tests/breakpoints/scenarios.json');
  const { cases, expected } = await json('tests/breakpoints/expectations.json');
  const index = cases.findIndex(item => item.selector === '#book');
  assert.ok(index >= 0);
  for (const { id, viewport } of scenarios) {
    await page.setViewportSize(viewport);
    await page.goto(local('tests/breakpoints/workshop.html'));
    const book = await page.locator('#book').boundingBox();
    await page.mouse.click(book.x + book.width - 15, book.y + book.height / 2);
    assert.equal(await page.locator('#book').innerText(), expected[id][index] ? '预约' : '已预约', id);
    await page.locator('#save').click();
    assert.equal(await page.locator('#save').innerText(), '已收藏', id);
  }
  return scenarios.length;
}

// Report filters retain failed or partial cards even when no rule matches.
function expectedCards(runs, { scenario, rule, failed }) {
  const keep = item => !rule || item.ruleId === rule;
  const rows = [];
  for (const run of runs) {
    if (scenario && run.scenario.id !== scenario) continue;
    if (failed && run.status === 'ok') continue;
    const findings = run.findings || [];
    const matches = findings.filter(keep);
    if (rule && !matches.length && run.status === 'ok') continue;
    const errors = matches.filter(f => f.level !== 'info');
    const total = findings.filter(f => f.level !== 'info').length;
    rows.push({
      id: run.scenario.id, status: run.status,
      findings: errors.map(f => [f.ruleId, f.selector]),
      boxes: errors.map(f => f.ruleId + ' · ' + f.selector),
      info: matches.filter(f => f.level === 'info').map(f => f.ruleId),
      brokenRules: (run.ruleErrors || []).filter(keep).map(e => e.ruleId),
      badge: run.status === 'ok' && total ? (rule ? errors.length + ' / ' : '') + total + ' 条问题' : null
    });
  }
  return rows;
}

async function checkReport(page, dir, width, { runs, summary, config }) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(local(join(dir, 'index.html')));
  await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
  const where = dir + ' @ ' + width;
  const rules = new Set(Object.keys(config || {}));
  for (const run of runs) {
    for (const item of [...(run.findings || []), ...(run.ruleErrors || [])]) rules.add(item.ruleId);
  }
  const options = await page.locator('#filter-rule option').evaluateAll(list => list.map(o => o.value));
  assert.deepEqual(options, ['', ...[...rules].sort()], where);
  const totals = ['scenarios', 'ok', 'partial', 'failed', 'findings', 'info'].map(k => summary[k]);

  async function compare(filter) {
    const rows = expectedCards(runs, filter);
    const state = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.card:not([hidden])'));
      return {
        fits: document.documentElement.scrollWidth <= innerWidth,
        totals: Array.from(document.querySelectorAll('.summary b'), el => Number(el.textContent)),
        count: Number(document.querySelector('#visible-count').textContent),
        empty: !document.querySelector('#empty-note').hidden,
        rows: cards.map(card => {
          const list = selector => Array.from(card.querySelectorAll(selector + ':not([hidden])'));
          return {
            id: card.dataset.scenario, status: card.dataset.status,
            findings: list('.finding.error').map(el => [el.dataset.rule, el.querySelector('code').textContent]),
            boxes: list('.box').filter(el => el.getClientRects().length).map(el => el.title),
            info: list('.finding.info').map(el => el.dataset.rule),
            brokenRules: list('.rule-errors li').map(el => el.dataset.rule),
            badge: card.querySelector('.badge.warn')?.textContent ?? null
          };
        })
      };
    });
    assert.deepEqual(state, { fits: true, totals, count: rows.length, empty: !rows.length, rows },
      where + ' ' + JSON.stringify(filter));
  }

  await compare({});
  if (width === widths[0]) {
    const hrefs = await page.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href')));
    for (const href of hrefs) await access(resolve(dir, href));
    assert.equal(await page.locator('.shot img').count(), runs.filter(r => r.screenshot).length);
  }
  await page.check('#filter-failed');
  await compare({ failed: true });
  await page.uncheck('#filter-failed');
  for (const run of runs) {
    await page.selectOption('#filter-scenario', run.scenario.id);
    await compare({ scenario: run.scenario.id });
  }
  await page.selectOption('#filter-scenario', '');
  for (const rule of rules) {
    await page.selectOption('#filter-rule', rule);
    await compare({ rule });
  }
  let checks = 1 + runs.length + rules.size;
  if (dir.endsWith('/full')) {
    const rule = 'unexpected-overlap';
    await page.selectOption('#filter-rule', rule);
    for (const scenario of ['normal-only', 'defect-only']) {
      await page.selectOption('#filter-scenario', scenario);
      await compare({ scenario, rule });
      checks++;
    }
    assert.match(await page.locator('.finding.error:visible').innerText(), /#cover/);
  }
  return checks;
}

const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  const external = [];
  await page.context().setOffline(true);
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', r => errors.push(r.url() + ' ' + r.failure()?.errorText));
  page.on('request', r => { if (/^https?:/.test(r.url())) external.push(r.url()); });
  const workshopViews = await checkExamples(page);
  const reports = [];
  for (const dir of dirs) {
    const report = await json(join(dir, 'report.json'));
    let checks = 0;
    for (const width of widths) checks += await checkReport(page, dir, width, report);
    reports.push({ dir, checks });
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  const filterChecks = reports.reduce((n, report) => n + report.checks, 0);
  const summary = { passed: true, browserVersion: browser.version(), widths, workshopViews,
    filterChecks, externalRequests: external.length, reports };
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(summary);
} finally {
  await browser.close();
}
