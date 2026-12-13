# Analytics validation

Goal: prove tracked events correspond to real user actions — once, with
correct payloads, respecting privacy and opt-out states.

## Method

1. Instrument capture before the action: intercept the analytics endpoint
   (Playwright `page.route`) or read the extension's analytics queue in storage.
2. Perform the action exactly once.
3. Assert: exactly one event, correct name, correct properties, correct timing context.
4. Repeat for each tracked feature; check counters/aggregates match the event stream.

## Checklist per feature

- [ ] Event fires on the real action, not on render/init spuriously
- [ ] No duplicate events (double listeners, retried sends, both content+background firing)
- [ ] Event does NOT fire when the feature is disabled or user opted out
- [ ] Payload contains no PII / no sensitive page data beyond the documented taxonomy
- [ ] Counters and derived metrics in dashboards/storage match raw events
- [ ] Events survive expected batching/flush behavior (no silent drops in tested flows)

## Failure modes to specifically hunt

- Event fired before the action completes (optimistic tracking that lies on failure)
- Fallback paths sending a differently-shaped payload
- Opt-out flag checked in UI but not in the sender
- Versioned schema mismatches after extension update (old events breaking new dashboards)
