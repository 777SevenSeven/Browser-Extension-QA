// Runs the QA suite for a configured project.
// Usage: node scripts/run-tests/index.mjs --project projects/<name>/project.config.json [--layer unit|integration|e2e|all]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const projectIdx = args.indexOf('--project');
const projectConfig = projectIdx >= 0 ? args[projectIdx + 1] : 'projects/example-extension/project.config.json';
const layerIdx = args.indexOf('--layer');
const layer = layerIdx >= 0 ? args[layerIdx + 1] : 'all';

if (!existsSync(projectConfig)) {
  console.error(`[run-tests] project config not found: ${projectConfig}`);
  process.exit(2);
}
console.log(`[run-tests] project config: ${projectConfig} · layer: ${layer}`);

const steps = {
  unit: [['vitest', ['run', 'tests/unit']]],
  integration: [['vitest', ['run', 'tests/integration']]],
  e2e: [['playwright', ['test']]],
  all: [
    ['vitest', ['run', 'tests/unit', 'tests/integration']],
    ['playwright', ['test']],
  ],
};

let failed = false;
for (const [cmd, cmdArgs] of steps[layer] ?? steps.all) {
  const result = spawnSync('npx', [cmd, ...cmdArgs], { stdio: 'inherit', shell: true });
  if (result.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
