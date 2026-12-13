# Accessibility validation

Automated scans are necessary but not sufficient. Combine axe-core with
structured manual checks; label anything needing human judgment
`[needs-manual-test]`.

## Keyboard

- [ ] Tab / Shift+Tab traverse all interactive elements in logical order
- [ ] No keyboard traps (focus can always leave every container/modal)
- [ ] Focus indicator visible on every stop
- [ ] Enter/Space activate buttons, toggles, menu items appropriately
- [ ] Escape closes modals/menus/popups where applicable
- [ ] Shortcuts documented in the product actually work and don't fire while typing in inputs

## Screen readers / semantics

- [ ] Every control has an accessible name (no icon-only buttons without `aria-label`)
- [ ] Roles correct (`button`, `switch`, `tab`, `dialog`, …)
- [ ] State conveyed programmatically (`aria-pressed`, `aria-expanded`, `aria-checked`)
- [ ] Success/error/dynamic updates announced (`aria-live` regions or equivalent)
- [ ] Heading hierarchy preserved; landmark structure sane

## Visual & cognitive

- [ ] Contrast meets WCAG AA for text and UI components
- [ ] State not communicated by color alone (icons/labels accompany color)
- [ ] Zoom to 200% and narrow widths don't lose functionality or information
- [ ] Read mode / reader view (if the product has one): content hierarchy preserved, controls still operable, activation/deactivation verified, no information loss vs. normal mode

## Execution

- axe-core via `@axe-core/playwright` on every extension page (popup, options, injected UI).
- Keyboard walkthrough scripted where possible (`page.keyboard.press`), manual checklist otherwise.
- Record violations with selectors + rule IDs in the report; critical violations = FAIL.
