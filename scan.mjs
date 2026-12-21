import { resolve, basename } from 'node:path';
import { createScanner, touchRule, overflowRule, overlapRule } from './scanner.mjs';
import { textRule } from './src/rules/text.mjs';
import { createCapture, launchBrowser } from './src/driver/browser.mjs';
import { loadConfig } from './src/scheduler/config.mjs';
import { writeReport } from './src/report/report.mjs';

async function main() {
  const [, , path = 'config/save.json', output = 'artifacts/' + basename(path, '.json')] = process.argv;
  const options = await loadConfig(path);
  const plugins = [touchRule, overflowRule, overlapRule, textRule];
  for (const id of Object.keys(options.config)) {
    if (!plugins.some(rule => rule.id === id)) throw new Error('未注册规则 ' + id);
  }

  // The runner enables omitted rules by default. Report every registered rule
  // so disabling just one cannot be mistaken for disabling the whole scan.
  const reportConfig = Object.fromEntries(plugins.map(({ id }) => [
    id, { enabled: true, ...options.config[id] }
  ]));

  const outputDir = resolve(output);
  const started = performance.now();
  const browser = await launchBrowser();
  try {
    const scan = createScanner(plugins);
    const result = await scan({
      ...options,
      capture: createCapture(browser, outputDir),
      report: ({ runs }) => writeReport({ runs, config: reportConfig, outputDir, started })
    });
    for (const run of result.runs) {
      const findings = run.findings ?? [];
      const issues = findings.filter(finding => finding.level !== 'info').length;
      const infos = findings.length - issues;
      console.log(run.scenario.id, run.status,
        run.error ?? `${issues} 条问题${infos ? `（${infos} 条设计允许信息）` : ''}`);
    }
    console.log('报告', resolve(outputDir, 'index.html'));
    if (result.runs.some(run => run.status !== 'ok')) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error('无法运行检测：' + error.message);
  process.exitCode = 2;
});
