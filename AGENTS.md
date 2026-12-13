# Agent rules — Browser Extension QA

> *A feature is not done when the code is written. It is done when its behavior has been validated, its regressions checked, and reproducible evidence exists that it works.*

## Checklist chain (mandatory handoff)

Work in this repo follows `CHECKLIST.md` at the repo root — run it top to bottom for QA tasks. **When the checklist completes, continue to the next repo's checklist** — the chain is:

`Growth → Browser-Extension-Engineering → Browser-Extension-QA → Release-Safety → README-Engineering → (loop to Growth)`

Do not stop at this repo's boundary if the user's goal spans the full product lifecycle — the checklist's Handoff section names the next repo.

## Mandatory QA rules

1. **Execute, don't infer.** Run the tests whenever the environment allows. Never claim a feature works based on code reading alone.
2. **Evidence or it didn't happen.** Every verdict cites artifacts: screenshots, videos, logs, storage dumps, console output.
3. **Honest statuses.** Use `PASS`, `FAIL`, `BLOCKED`, `SKIPPED`, `NEEDS REVIEW`. Blocked/skipped/review items are never counted as passes.
4. **Test independence.** Never modify test scenarios or assertions to make a defective implementation pass. If a test seems wrong, flag it for human review — do not silently weaken it.
5. **Full lifecycle.** Test the complete feature lifecycle (install → initial state → activate → interact → persist → restart → deactivate), not isolated clicks.
6. **Controlled fixtures.** Test against `fixtures/` simulated sites and extension pages — never random third-party sites whose behavior can change.
7. **Separate product bugs from environment bugs.** A blocked test caused by missing browser/display is `BLOCKED`, not `FAIL`.

## Skill routing

- "Test this extension" / "does it work?" → `/extension-qa test`
- "Plan coverage for feature X" → `/extension-qa plan`
- "Audit what exists" → `/extension-qa audit`
- Accessibility concerns → `/extension-qa accessibility`
- "Compare with previous version" → `/extension-qa regression`
- Multi-browser validation → `/extension-qa cross-browser`
- "Is it ready to release?" → `/extension-qa release-check` (then hand off to Release-Safety-Standard)

## Cross-repo notes

- Consumes build-quality signals from Browser-Extension-Engineering-Standard (`/engineering-audit`, `/product-analytics` VVEs, `/cross-browser` targets).
- Feeds verified results to Release-Safety-Standard (`/release-audit` evidence, rollback decisions).
- Product-specific scenarios live in `projects/<extension>/` — the framework is shared, the expectations are per-product.
