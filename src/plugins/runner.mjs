export function createRuleRunner(plugins) {
  const rules = new Map();
  for (const rule of plugins) {
    if (!rule.id || typeof rule.run !== 'function' || rules.has(rule.id)) {
      throw new Error('Invalid or duplicate rule');
    }
    rules.set(rule.id, rule);
  }

  return async function runRules(context, config) {
    const findings = [];
    for (const [id, rule] of rules) {
      const options = config[id];
      if (options?.enabled === false) continue;
      for (const finding of await rule.run(context, options)) {
        findings.push({ ...finding, ruleId: id });
      }
    }
    return findings;
  };
}
