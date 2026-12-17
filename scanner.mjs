export const touchRule = {
  id: 'small-touch-target',
  run({ elements }, { minSize = 44 } = {}) {
    if (!Number.isFinite(minSize) || minSize <= 0) throw new Error('minSize must be positive');
    return elements.filter(e => e.interactive && e.visible && !e.disabled &&
      (e.bounds.width < minSize || e.bounds.height < minSize)).map(e => ({
      selector: e.selector, bounds: e.bounds, measured: { width: e.bounds.width, height: e.bounds.height },
      threshold: minSize, unit: 'CSS px', reason: '触控区域宽度或高度低于配置阈值'
    }));
  }
};

export function createScanner(plugins = [touchRule]) {
  const rules = new Map();
  for (const rule of plugins) {
    if (!rule.id || typeof rule.run !== 'function' || rules.has(rule.id)) throw new Error('Invalid or duplicate rule');
    rules.set(rule.id, rule);
  }
  return async function scan({ scenarios, capture, report = result => result, config = {} }) {
    const runs = [];
    for (const scenario of scenarios) {
      try {
        const context = await capture(scenario);
        const findings = [];
        for (const [id, rule] of rules) {
          if (config[id]?.enabled === false) continue;
          for (const finding of await rule.run(context, config[id])) findings.push({ ...finding, ruleId: id });
        }
        runs.push({ scenario, status: 'ok', screenshot: context.screenshot, findings });
      } catch (error) {
        runs.push({ scenario, status: 'failed', error: String(error) });
      }
    }
    return report({ runs });
  };
}
