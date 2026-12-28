import { createRuleRunner } from './src/plugins/runner.mjs';
import { touchRule } from './src/rules/touch.mjs';
import { overflowRule } from './src/rules/overflow.mjs';
import { overlapRule } from './src/rules/overlap.mjs';
import { textRule } from './src/rules/text.mjs';
import { runScenarios } from './src/scheduler/run.mjs';

export { touchRule, overflowRule, overlapRule, textRule };
export const defaultRules = Object.freeze([touchRule, overflowRule, overlapRule, textRule]);

export function createScanner(plugins = defaultRules) {
  const runRules = createRuleRunner(plugins);
  return options => runScenarios(options, runRules);
}
