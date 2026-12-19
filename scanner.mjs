import { createRuleRunner } from './src/plugins/runner.mjs';
import { touchRule } from './src/rules/touch.mjs';
import { overflowRule } from './src/rules/overflow.mjs';
import { runScenarios } from './src/scheduler/run.mjs';

export { touchRule, overflowRule };

export function createScanner(plugins = [touchRule, overflowRule]) {
  const runRules = createRuleRunner(plugins);
  return options => runScenarios(options, runRules);
}
