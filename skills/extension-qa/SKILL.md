---
name: extension-qa
description: Plan, execute, and report quality-assurance tests for browser extensions — functional, UI, storage persistence, analytics, accessibility, cross-browser compatibility, and regression testing with reproducible evidence. Use when asked to verify an extension works, audit test coverage, validate a release candidate, or prove a feature is actually functional.
---

# Extension QA

## Objective

Prove the product works — not that the code compiles. Every verdict must be backed by executed tests and reproducible evidence (screenshots, videos, logs, storage dumps, console output).

## Golden rule

> A feature is not done when the code is written. It is done when its behavior has been validated, its regressions checked, and reproducible evidence exists that it works.

## Commands

| Command | Action |
|---|---|
| `/extension-qa audit` | Inventory existing features and current test coverage; produce a gap list |
| `/extension-qa plan` | Build the per-feature test matrix for a change or release |
| `/extension-qa test` | Execute the suite (unit → integration → e2e) and collect evidence |
| `/extension-qa accessibility` | Run axe-core scans + manual keyboard/SR/read-mode checks |
| `/extension-qa regression` | Compare against the previous validated baseline |
| `/extension-qa cross-browser` | Run critical flows on Chrome, Edge, and Firefox |
| `/extension-qa report` | Generate the dated evidence report under `reports/` |
| `/extension-qa release-check` | Full gate: all modules + evidence → hand off to Release-Safety-Standard |

## Workflow

### 0. Orient

- Read the extension's docs/architecture and `projects/<name>/project.config.json`.
- Inventory features: new, changed, and previously validated.
- Check `reports/` history — known failures and prior baselines matter.

### 1. Plan (`plan` / `audit`)

For every feature, fill the mandatory matrix (see `references/testing-strategy.md`):

Rendering · Initial state · Activation · Deactivation · Interaction · Persistence · Isolation · Error handling · Accessibility · Compatibility · Regression

A shallow "click button → color changed → PASS" is not a test. Test the **full lifecycle**:

1. Clean install state → 2. Open UI → 3. Verify initial state → 4. Activate → 5. Verify visual + storage + real behavior → 6. Close/reopen → 7. Verify persistence → 8. Deactivate → 9. Verify behavior actually off → 10. Restart browser → 11. Confirm state survived.

### 2. Execute (`test`)

- Run unit tests first (`vitest`), then integration, then e2e (`playwright` with the extension loaded via persistent context — see `framework/browsers/`).
- Firefox uses `web-ext`/geckodriver strategy; Edge uses the Playwright `msedge` channel. See `references/browser-compatibility.md`.
- Use `fixtures/simulated-sites` for any behavior that depends on page context — never random third-party sites.
- Capture console errors, failed requests, and storage state at each step.

### 3. Specialized passes

- **Accessibility** (`accessibility`): keyboard-only traversal, focus order/visibility, Escape behavior, axe-core scan, ARIA names/roles/states, live-region announcements, contrast, zoom, read-mode if the product has one. See `references/accessibility.md`.
- **Analytics** (`test`): instrument event capture, perform the action once, assert exactly one event with correct payload; verify counters match; verify opt-out. See `references/analytics-validation.md`.
- **Regression** (`regression`): run the preserved suite from the last validated version; any diff is FAIL or NEEDS REVIEW with evidence. See `references/regression-testing.md`.
- **Cross-browser** (`cross-browser`): critical flows per target browser; API differences documented. See `references/browser-compatibility.md`.

### 4. Report (`report`)

Generate `reports/<date>-<extension>-report.md` using `templates/test-report.md`. Per-module verdicts, evidence links, honest statuses:

- `PASS` — behavior proven correct with evidence
- `FAIL` — incorrect behavior reproduced
- `BLOCKED` — impossible due to dependency/environment (say which)
- `SKIPPED` — deliberately not run (say why)
- `NEEDS REVIEW` — requires human validation

Pass rate = PASS / total executed. BLOCKED, SKIPPED and NEEDS REVIEW are never counted as passes.

### 5. Release gate (`release-check`)

All CRITICAL modules green (or explicitly risk-accepted by a human) + report generated → hand off to **Release-Safety-Standard** `/release-audit`.

## Hard rules

1. **Execute, don't infer.** If the environment can't run a test, mark it `BLOCKED` — never claim it passed.
2. **Never weaken tests to fit the implementation.** If a test looks wrong, flag `NEEDS REVIEW` for a human; do not silently edit assertions.
3. **Separate product bugs from environment bugs.** Missing display/browser ≠ product FAIL.
4. **Preserve validated scenarios.** Regression tests encode expected behavior; keep them when features change.
5. **Update scenarios when behavior intentionally changes** — with a documented reason in the report.
