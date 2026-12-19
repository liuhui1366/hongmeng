export async function runScenarios({ scenarios, capture, report = result => result, config = {} }, runRules) {
  const runs = [];
  for (const scenario of scenarios) {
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
    runs.push(run);
  }
  return report({ runs });
}
