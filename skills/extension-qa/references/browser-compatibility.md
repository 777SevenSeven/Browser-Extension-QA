# Browser compatibility

A single headless mode does not cover all three browsers equally.

## Per-browser strategy

| Browser | Strategy |
|---|---|
| Chrome | Playwright persistent context + `--load-extension` / `--disable-extensions-except` |
| Edge | Playwright `channel: 'msedge'` with the same extension-loading flags |
| Firefox | `web-ext run` for dev; for automation use a Firefox-compatible driver strategy (geckodriver/Marionette or Playwright Firefox with extension support caveats — verify per run) |

Some extension tests need a real display even when most of the suite runs
headless. In CI use `xvfb-run` (Linux) or a headed runner.

## What to check per browser

- Critical flows: popup opens, main action works, options save, content script injects
- API surface differences: `chrome.*` vs `browser.*`, callback vs promise styles, `browser_specific_settings.gecko`
- Storage behavior (`storage.sync` quotas/quirks differ)
- Manifest features unsupported on a target (declared vs. actual)
- Visual/CSS differences in injected UI
- Keyboard shortcuts / commands behavior

## Reporting

Compatibility verdicts are per-browser: `Chrome PASS / Edge PASS / Firefox PARTIAL`.
PARTIAL requires listing exactly which flows failed or were untestable.
Never collapse to a single "cross-browser: PASS" without per-browser evidence.
