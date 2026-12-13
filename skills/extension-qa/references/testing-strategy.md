# Testing strategy

## Test layers

| Layer | Tool | Proves |
|---|---|---|
| Unit | Vitest | Pure logic: parsers, message-handler cores, storage migrations, analytics payload builders. Mock `chrome.*`/`browser.*` at the module boundary. |
| Integration | Vitest + Playwright | Message passing (popup ↔ background ↔ content), storage round-trips, options persistence. |
| E2E | Playwright (persistent context + `--load-extension`) | Real browser behavior: popup UI, content-script injection, keyboard shortcuts, restart persistence. |
| Accessibility | `@axe-core/playwright` + manual checklist | Automated scans plus keyboard/SR/read-mode verification. |
| Cross-browser | Playwright channels (`chrome`, `msedge`) + `web-ext`/geckodriver for Firefox | Per-browser critical flows and API-compatibility diffs. |
| Regression | Preserved scenario suite + report diffing | Previous validated behavior still holds. |

## Feature test matrix (mandatory per feature)

| Category | Question |
|---|---|
| Rendering | Does the UI appear correctly? |
| Initial state | Is the default state correct on clean install? |
| Activation | Does the feature actually activate (behavior, not just visuals)? |
| Deactivation | Does it actually deactivate — fully, including edge states? |
| Interaction | Do all controls work (buttons, toggles, forms, links, modals)? |
| Persistence | Does state survive popup close, browser restart, extension update? |
| Isolation | Does it interfere with other features or leak state? |
| Error handling | What happens on permission denial, storage failure, bad input? |
| Accessibility | Fully usable without a mouse? Announced correctly to AT? |
| Compatibility | Works on every browser the manifest/store listing claims? |
| Regression | Do previously validated features still pass? |

## Lifecycle test pattern

Never stop at "the button changed color." Minimum sequence:

```
install/clean state → open UI → assert initial state → activate
→ assert UI change + storage write + real behavior → close/reopen UI
→ assert persisted state → deactivate → assert behavior off
→ restart browser → assert state survived → repeat on 2nd browser
```

## Fixtures rule

Behaviors that depend on page context (blocked devtools, injected UI,
context menus) must run against `fixtures/simulated-sites/` pages that
reproduce the condition deterministically. Third-party sites change and
produce false FAILs — do not use them as test targets.

## Evidence capture

For each executed test, retain at least one artifact under `reports/<run>/`:
screenshot on state change, video for e2e flows, console log, storage dump,
network/analytics event log. A PASS without an artifact pointer is weak
evidence — prefer over no evidence.
