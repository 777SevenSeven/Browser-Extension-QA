# Regression testing

Regression = previously validated behavior breaking under a new version.

## Baseline preservation

- After every `release-check` PASS, preserve the executed scenario set as the regression baseline (scenarios live in `projects/<name>/test-scenarios/`; results archived under `reports/`).
- Tag or snapshot the validated extension build alongside the baseline so comparisons are against a known-good artifact, not "whatever was latest."

## Execution

1. Check out / load the previous validated version (or its stored artifact).
2. Run the full preserved suite against the new build.
3. Diff results per scenario:
   - same PASS → no regression
   - PASS → FAIL → regression, FAIL with reproduction
   - previously BLOCKED/SKIPPED → still reported honestly, never auto-passed
4. New features get new scenarios; they join the baseline only after passing `release-check`.

## Triage

- Product regression → FAIL, blocks release unless human risk-accepts.
- Environment flake → rerun once; if reproducible environment issue, mark BLOCKED with evidence, not FAIL.
- Intentional behavior change → update the scenario AND document the reason in the report; never silently edit expectations.
