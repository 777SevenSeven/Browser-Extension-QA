# Reporting

Reports live in `reports/<YYYY-MM-DD>-<extension>-<scope>.md`, generated from
`templates/test-report.md`. Raw artifacts (screenshots, videos, logs) go in
`reports/<run-id>/` and are linked from the report.

## Verdict vocabulary

| Status | Meaning |
|---|---|
| PASS | Behavior proven correct, evidence attached |
| FAIL | Incorrect behavior reproduced, evidence attached |
| BLOCKED | Could not run — dependency/environment issue (specify which) |
| SKIPPED | Deliberately not executed (specify why) |
| NEEDS REVIEW | Requires human judgment (specify the question) |

## Honesty rules

- Pass rate = PASS ÷ executed tests. BLOCKED/SKIPPED/NEEDS REVIEW never inflate it.
- Every FAIL includes: reproduction steps, expected vs actual, evidence links, suspected layer (product vs environment).
- Every BLOCKED includes: what was attempted and what was missing.
- Module rollups use the worst applicable verdict: any FAIL → module FAIL; else any NEEDS REVIEW → PARTIAL; else any BLOCKED → PARTIAL; else PASS.

## Report contents

- Header: extension, version/build under test, environment (OS, browser versions), run id, date
- Per-module table with verdicts
- Feature matrix results (the 11 categories per feature)
- Evidence index (artifact paths)
- Known issues / flake notes
- Handoff note: whether Release-Safety-Standard `/release-audit` may proceed
