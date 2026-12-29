import { describe, it, expect } from 'vitest';
import { prepareOwnerConfig } from '../server/pages.js';

describe('prepareOwnerConfig keeps the chosen page design id', () => {
  it('keeps a well-formed design id the bundle may not know', () => {
    expect(prepareOwnerConfig({}, { template: 'editable-not-in-this-bundle' }).template).toBe('editable-not-in-this-bundle');
    expect(prepareOwnerConfig({}, { template: 'site-brand-new' }).template).toBe('site-brand-new');
  });
  it('still rejects ids that are not design names', () => {
    expect(prepareOwnerConfig({}, { template: '<script>x</script>' }).template).toBe('clean');
    expect(prepareOwnerConfig({}, { template: 'editable-' + 'a'.repeat(80) }).template).toBe('clean');
    expect(prepareOwnerConfig({}, { template: 'other' }).template).toBe('clean');
    expect(prepareOwnerConfig({}, {}).template).toBe('clean');
  });
  it('keeps known ids unchanged', () => {
    expect(prepareOwnerConfig({}, { template: 'editable-reach' }).template).toBe('editable-reach');
    expect(prepareOwnerConfig({}, { template: 'dark' }).template).toBe('dark');
  });
});
