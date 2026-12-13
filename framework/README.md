# Framework

Reusable, product-agnostic testing infrastructure. Product-specific scenarios
and expectations live in `projects/<name>/` — never hardcode one extension's
behavior here.

## Modules

- `core/test-runner/` — orchestration: project config loading, suite scheduling, result aggregation
- `core/assertions/` — shared assertion helpers (storage state, event capture, UI state)
- `core/fixtures/` — fixture loaders (extension pages, simulated sites, storage states)
- `browsers/chromium/` — Playwright persistent-context launcher with extension loading
- `browsers/firefox/` — `web-ext`/Marionette strategy
- `browsers/edge/` — Playwright `msedge` channel launcher
- `accessibility/` — axe-core integration + keyboard/SR checklist runners
- `visual/` — screenshot diffing for UI regression
- `storage/` — storage.sync/local/session dump & compare helpers
- `analytics/` — event interception, payload validation, counter reconciliation
- `reporting/` — verdict aggregation and report rendering
