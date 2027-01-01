import { describe, it, expect, vi } from 'vitest';

const m = vi.hoisted(() => ({ text: vi.fn(), vision: vi.fn(), image: vi.fn(), imageEdit: vi.fn() }));
vi.mock('../lib/muapi.js', () => ({ muapi: m, MuapiClient: class {} }));

describe('Brand Studio text model', () => {
  it('uses gpt-5-4 for concepts and copy (gpt-6-luna was measured at ~99 s then failing on the concepts prompt)', async () => {
    const { BRAND_TEXT_MODEL } = await import('../lib/brandModels.js');
    expect(BRAND_TEXT_MODEL).toBe('gpt-5-4');
    m.text.mockResolvedValueOnce('[{"title":"T","recommended_platforms":["instagram"]}]');
    const { generateCampaignConcepts } = await import('../lib/campaignGenerator.js');
    await generateCampaignConcepts({ brandName: 'B' }, 'sales', '');
    expect(m.text).toHaveBeenCalledWith(expect.any(String), 'gpt-5-4');
  });
});
