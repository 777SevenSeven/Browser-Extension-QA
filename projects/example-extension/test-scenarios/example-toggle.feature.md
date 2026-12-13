# Test scenarios — example-extension

Product-specific scenarios for the reference project. Each file describes one
feature's full-lifecycle test; copy this format into real projects.

## example-toggle.feature.md

**Lifecycle:** clean install → popup opens → toggle OFF (default) → toggle ON →
verify injected indicator appears on fixture page → verify `enabled: true` in
storage → close/reopen popup → state persisted → toggle OFF → indicator gone,
storage `enabled: false` → restart browser → state still OFF → toggle ON again
→ restart → still ON.

**Analytics:** expect exactly one `feature_toggled` event per toggle with
`{feature: "example-toggle", state: "on"|"off"}`.

**Accessibility:** toggle reachable by Tab, Space toggles, `aria-pressed`
reflects state, change announced via live region.
