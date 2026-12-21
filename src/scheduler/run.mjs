import { validateConcurrency } from './config.mjs';

export async function runScenarios(
  { scenarios, capture, report = result => result, config = {}, concurrency = 1 }, runRules
) {
  validateConcurrency(concurrency);
  const queue = Array.from(scenarios);
  const runs = new Array(queue.length);

  async function runOne(scenario) {
    const started = performance.now();
    const run = { scenario, timings: {} };
    let stage = 'capture';
    let rulesStarted;
    try {
      const context = await capture(scenario);
      run.screenshot = context.screenshot;
      if (context.image) {
        // Keep the raw page snapshot available to the report adapter and B/C.
        run.context = context;
        Object.assign(run.timings, context.timings);
      }
      stage = 'rules';
      rulesStarted = performance.now();
      const result = await runRules(context, config);
      // The original runner returns an array. Also accept isolated plugin errors.
      const { findings, ruleErrors = [] } = Array.isArray(result) ? { findings: result } : result;
      if (!Array.isArray(findings) || !Array.isArray(ruleErrors)) throw new Error('Invalid rule result');
      Object.assign(run, { status: ruleErrors.length ? 'partial' : 'ok', findings, ruleErrors });
    } catch (error) {
      Object.assign(run.timings, error?.timings);
      Object.assign(run, { status: 'failed', stage: error?.stage ?? stage, error: String(error) });
    }
    const now = performance.now();
    if (rulesStarted !== undefined) run.timings.rulesMs = Math.round(now - rulesStarted);
    run.timings.totalMs = Math.round(now - started);
    return run;
  }

  // Reserve the index before awaiting. Each page has its own browser context,
  // and slow or failed scenes cannot reorder the final report.
  let next = 0;
  async function worker() {
    while (next < queue.length) {
      const index = next++;
      runs[index] = await runOne(queue[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return report({ runs });
}
