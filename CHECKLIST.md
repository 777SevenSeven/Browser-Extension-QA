# Checklist — Browser Extension QA

Agent checklist for validating that a browser extension's features actually work.

**Prerequisites:** implementation work from Browser-Extension-Engineering-Standard (or a standalone QA task).
**Next repo:** Release-Safety-Standard (delivery safety) → then README-Engineering-Standard.

## 1. Scope

- [ ] Target extension identified; `projects/<name>/project.config.json` exists or is created
- [ ] Feature inventory produced (new + previously validated features)
- [ ] Test matrix defined per feature (see `skills/extension-qa/references/testing-strategy.md`)

## 2. Functional & UI

- [ ] Each feature tested through its full lifecycle: install → initial state → activate → interact → deactivate
- [ ] Popup/options/notifications render correctly; all controls respond
- [ ] Error paths exercised (missing permissions, storage failures, invalid input)

## 3. Storage & persistence

- [ ] Settings round-trip verified (set → reload → restart browser → verify)
- [ ] Update/migration path preserves preferences
- [ ] No state leaks between features

## 4. Analytics

- [ ] Events fire exactly once per real action; no duplicates
- [ ] Counters match observed events; payloads privacy-clean
- [ ] Disabled/opt-out states respected

## 5. Accessibility

- [ ] Keyboard path complete: Tab order, focus visible, Enter/Space, Escape
- [ ] axe-core scan clean on extension pages; manual items labeled `[needs-manual-test]`
- [ ] Screen-reader names/roles/states verified; dynamic updates announced
- [ ] Read mode / alternative interactions validated where the product has them

## 6. Cross-browser & regression

- [ ] Critical flows smoke-tested on each target browser (Chrome/Edge/Firefox) — or labeled `[untested]`
- [ ] Regression suite run against previous validated baseline; diffs explained
- [ ] No new console errors, unhandled rejections, or permission warnings

## 7. Evidence & report

- [ ] `/extension-qa report` generated under `reports/` with per-module verdicts
- [ ] All FAIL items have reproduction steps; all BLOCKED/SKIPPED items have reasons
- [ ] Pass rate computed honestly — blocked/skipped never counted as pass

## Handoff

✅ This repo's checklist complete.

**Continue to:** [Release-Safety-Standard/CHECKLIST.md](https://github.com/777SevenSeven/Release-Safety-Standard/blob/main/CHECKLIST.md)
— delivery safety: verified evidence feeds `/release-audit`, rollback readiness, release freeze.
