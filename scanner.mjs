import { createRuleRunner } from './src/plugins/runner.mjs';
import { touchRule } from './src/rules/touch.mjs';
import { overflowRule } from './src/rules/overflow.mjs';
import { overlapRule } from './src/rules/overlap.mjs';
import { runScenarios } from './src/scheduler/run.mjs';

export { touchRule, overflowRule, overlapRule };

export function createScanner(plugins = [touchRule, overflowRule, overlapRule]) {
  const runRules = createRuleRunner(plugins);
  return options => runScenarios(options, runRules);
}
