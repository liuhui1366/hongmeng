// 插件执行器（成员 B 维护）。
// 契约：run(context, options) 返回问题数组，执行器为每条问题补 ruleId。
// 单条规则抛错或返回非法结果时，只记入 ruleErrors，其余规则继续执行。
export function createRuleRunner(plugins) {
  if (!Array.isArray(plugins)) throw new TypeError('plugins 必须是规则数组');
  const rules = new Map();
  for (const [index, rule] of plugins.entries()) {
    if (!rule || typeof rule !== 'object') {
      throw new TypeError('Invalid rule at index ' + index + ': 插件必须是对象');
    }
    if (typeof rule.id !== 'string' || !rule.id.trim()) {
      throw new TypeError('Invalid rule at index ' + index + ': id 必须是非空字符串');
    }
    if (rules.has(rule.id)) throw new Error('Duplicate rule id: ' + rule.id);
    if (typeof rule.run !== 'function') {
      throw new TypeError('Invalid rule ' + rule.id + ': run(context, options) 必须是函数');
    }
    rules.set(rule.id, rule);
  }

  return async function runRules(context, config = {}) {
    const findings = [];
    const ruleErrors = [];
    for (const [id, rule] of rules) {
      const options = config?.[id];
      if (options?.enabled === false) continue;
      try {
        const produced = await rule.run(context, options);
        if (!Array.isArray(produced)) {
          throw new TypeError('规则 ' + id + ' 的 run 必须返回问题数组');
        }
        if (produced.some(finding => !finding || typeof finding !== 'object' || Array.isArray(finding))) {
          throw new TypeError('规则 ' + id + ' 返回的问题条目必须是对象');
        }
        findings.push(...produced.map(finding => ({ ...finding, ruleId: id })));
      } catch (error) {
        ruleErrors.push({ ruleId: id, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return { findings, ruleErrors };
  };
}
