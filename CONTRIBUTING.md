# Contributing

## Ground rules

- Tests encode **expected product behavior**, not implementation details. Never weaken an assertion to make a defective build pass.
- Every test should produce or reference evidence (screenshot, log, storage dump).
- Prefer controlled fixtures (`fixtures/simulated-sites`, `fixtures/extension-pages`) over real third-party sites.
- New features get a row in the feature test matrix before they are considered done.

## Adding coverage for a new extension

1. Create `projects/<extension-name>/project.config.json` (copy `projects/example-extension/`).
2. Add product-specific scenarios under `projects/<extension-name>/test-scenarios/`.
3. Tag tests with the modules they cover (`functional`, `ui`, `storage`, `analytics`, `a11y`, `cross-browser`, `regression`).

## Adding a framework capability

- Shared logic goes in `framework/<module>/`; keep it product-agnostic.
- Product-specific expectations stay in `projects/`.
- Document the behavior in `skills/extension-qa/references/` if it changes how agents test.
