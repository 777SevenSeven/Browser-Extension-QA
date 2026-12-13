# Browser Extension QA

Automated Testing, Accessibility & Quality Assurance for browser extensions.

An agent-oriented framework for proving that extension features actually work — not just that the code compiles. It validates UI, interactions, storage persistence, analytics, accessibility, cross-browser compatibility, and regressions, and produces evidence-backed reports.

## Modules

| Module | What it proves |
|---|---|
| Functional | Features activate, deactivate, and behave correctly across their lifecycle |
| UI & Interaction | Popup, options pages, notifications, modals, forms render and respond |
| Storage & Persistence | Settings survive reload, restart, update, and uninstall/reinstall flows |
| Analytics | Events fire once, counters match reality, payloads are correct and privacy-clean |
| Accessibility | Keyboard navigation, focus, ARIA, contrast, screen-reader semantics, read mode |
| Cross-Browser | Chrome, Edge, and Firefox behave identically where the manifest promises |
| Regression | New versions do not break previously validated behavior |
| Security & Reliability | No console errors, excessive permissions, leaked data, or unhandled failures |

## Repository layout

```
browser-extension-qa/
├── skills/extension-qa/        # Agent skill: plan → test → report workflow
├── framework/                  # Reusable testing infrastructure per module
├── tests/                      # Executable suites (unit, integration, e2e, a11y, regression, compatibility)
├── fixtures/                   # Extension pages, simulated sites, storage states, analytics events
├── projects/                   # Per-extension configs and product-specific scenarios
│   └── example-extension/      # Reference project demonstrating the format
├── reports/                    # Generated evidence: screenshots, videos, logs, results
└── scripts/                    # setup / run-tests / generate-report
```

## Golden rule

> A feature is not done when the code is written. It is done when its behavior has been validated, its regressions checked, and reproducible evidence exists that it works.

Tests must never be weakened to make a defective implementation pass. `BLOCKED`, `SKIPPED`, and `NEEDS REVIEW` results are reported honestly and never counted as passes.

## Quick start

```bash
npm install
npm run setup        # installs Playwright browsers
npm run test         # runs the configured project suite
npm run report       # generates a dated report under reports/
```

Point the framework at an extension via `projects/<name>/project.config.json` — see `projects/example-extension/`.

## Maturity model

| Level | Capability |
|---|---|
| E1 — Basic | Unit and functional tests |
| E2 — Integrated | UI, storage, integration |
| E3 — Automated | E2E, regression, CI/CD |
| E4 — Cross-platform | Chrome, Firefox, Edge + accessibility |
| E5 — Intelligent QA | Autonomous agent, evidence, cross-repo learning |

## Related repositories

Part of the extension lifecycle chain:

`Growth → Browser-Extension-Engineering → Browser-Extension-QA → Release-Safety → README-Engineering → (loop)`
