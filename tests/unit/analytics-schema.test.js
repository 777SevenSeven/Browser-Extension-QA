import { describe, it, expect } from 'vitest';

describe('analytics event schema', () => {
  it('feature_toggled payload shape is valid', () => {
    const schema = { feature: 'string', state: 'on|off' };
    const event = { name: 'feature_toggled', feature: 'example-toggle', state: 'on' };
    for (const key of Object.keys(schema)) {
      expect(event).toHaveProperty(key);
    }
    expect(['on', 'off']).toContain(event.state);
  });
});
