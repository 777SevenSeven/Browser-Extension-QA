# Fixtures

Controlled test environments. Never point tests at random third-party sites —
they change and produce false results.

- `extension-pages/` — minimal unpacked extensions used as the system-under-test for framework self-tests
- `simulated-sites/` — static pages reproducing conditions the extension reacts to (e.g. simulated devtools-block, pages with known DOM)
- `storage-states/` — pre-seeded `storage.sync`/`storage.local`/`storage.session` snapshots
- `analytics-events/` — expected event schemas and sample payloads per feature
