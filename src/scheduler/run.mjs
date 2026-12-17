export async function runScenarios({ scenarios, capture, report = result => result, config = {} }, runRules) {
  const runs = [];
  for (const scenario of scenarios) {
    try {
      const context = await capture(scenario);
      const findings = await runRules(context, config);
      runs.push({ scenario, status: 'ok', screenshot: context.screenshot, findings });
    } catch (error) {
      runs.push({ scenario, status: 'failed', error: String(error) });
    }
  }
  return report({ runs });
}
