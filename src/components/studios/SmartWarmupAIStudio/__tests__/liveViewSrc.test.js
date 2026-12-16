import { describe, expect, it } from 'vitest';
import { liveViewSrc } from '../SmartWarmupAIStudio.js';

const start = '/smartwarmupai-app/app/emails';

describe('liveViewSrc', () => {
  it('keeps the top-level view the person moved to', () => {
    expect(liveViewSrc('/smartwarmupai-app/app/contacts', start)).toBe('/smartwarmupai-app/app/contacts');
    expect(liveViewSrc('/smartwarmupai-app/app/crm/deals', start)).toBe('/smartwarmupai-app/app/crm/deals');
  });

  it('sends a sample record back to its list, since the record has no live twin', () => {
    expect(liveViewSrc('/smartwarmupai-app/app/campaigns/demo-42/edit', start)).toBe('/smartwarmupai-app/app/campaigns');
  });

  it('falls back to the start view for anything it does not know or cannot read', () => {
    expect(liveViewSrc('/smartwarmupai-app/app/demo-tour', start)).toBe(start);
    expect(liveViewSrc('about:blank', start)).toBe(start);
    expect(liveViewSrc('', start)).toBe(start);
    expect(liveViewSrc('/smartwarmupai-app/app/contactsx', start)).toBe(start);
  });
});
