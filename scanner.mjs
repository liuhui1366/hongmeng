import { createRuleRunner } from './src/plugins/runner.mjs';
import { touchRule } from './src/rules/touch.mjs';
import { runScenarios } from './src/scheduler/run.mjs';

export { touchRule };

export function createScanner(plugins = [touchRule]) {
  const runRules = createRuleRunner(plugins);
  return options => runScenarios(options, runRules);
}
