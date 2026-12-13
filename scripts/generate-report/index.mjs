// Generates a dated QA report skeleton under reports/ from the latest run artifacts.
// Usage: node scripts/generate-report/index.mjs --project <name> [--results playwright-report/results.json]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const name = args.includes('--project') ? args[args.indexOf('--project') + 1] : 'example-extension';
const resultsPath = args.includes('--results') ? args[args.indexOf('--results') + 1] : null;

const date = new Date().toISOString().slice(0, 10);
const runId = `${date}-${name}`;
const reportDir = join('reports', runId);
mkdirSync(reportDir, { recursive: true });

let stats = { pass: 0, fail: 0, blocked: 0, skipped: 0, total: 0 };
if (resultsPath && existsSync(resultsPath)) {
  const results = JSON.parse(readFileSync(resultsPath, 'utf8'));
  for (const suite of results.suites ?? []) {
    for (const spec of suite.specs ?? []) {
      stats.total++;
      const ok = spec.tests?.every((t) => t.status === 'expected' || t.status === 'flaky');
      if (ok) stats.pass++; else stats.fail++;
    }
  }
} else {
  console.warn('[generate-report] no results file — emitting skeleton report.');
}

const executed = stats.pass + stats.fail;
const rate = executed > 0 ? Math.round((stats.pass / executed) * 1000) / 10 : null;

const report = `# Extension QA Report — ${name} ${date}

- **Run ID:** ${runId}
- **Environment:** <fill in: OS · browser versions>
- **Scope:** <fill in>
- **Baseline:** <fill in>

## Summary

| Metric | Value |
|---|---|
| Pass rate (executed) | ${rate === null ? 'n/a' : rate + '%'} |
| Passed | ${stats.pass} |
| Failed | ${stats.fail} |
| Blocked | ${stats.blocked} |
| Skipped | ${stats.skipped} |

## Module verdicts

| Module | Verdict | Notes |
|---|---|---|
| Functional | NEEDS REVIEW | |
| UI & Interaction | NEEDS REVIEW | |
| Storage & Persistence | NEEDS REVIEW | |
| Analytics | NEEDS REVIEW | |
| Accessibility | NEEDS REVIEW | |
| Cross-browser | NEEDS REVIEW | |
| Regression | NEEDS REVIEW | |
| Security & Reliability | NEEDS REVIEW | |

## Evidence index

- \`reports/${runId}/\`

## Handoff

- [ ] Critical modules green or human risk-acceptance recorded
- [ ] Ready for Release-Safety-Standard \`/release-audit\`: pending review
`;

const out = join('reports', `${runId}-report.md`);
writeFileSync(out, report);
console.log(`[generate-report] wrote ${out}`);
