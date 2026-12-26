/* global Request */
// @vitest-environment node
/**
 * The three routes the agent tools call that already exist in personalization-api.mts (ported from OpenHiggsBolt unchanged):
 * find-businesses, business-profiles (list/get) and bulk-campaigns (status). This pins what the tools rely on: they need a session,
 * they are mounted, and the function's declared paths hand /api/outreach/campaigns to agent-read-api.js rather than swallowing it.
 */
import { describe, it, expect, vi } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://example.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'service-role-key';
process.env.INTERNAL_FUNCTION_SECRET ||= 'internal-secret';

vi.mock('../_shared/clerkAuth.js', () => ({
  verifyClerkToken: vi.fn(async (token) => (token === 'good-token' ? { userId: 'user_123', claims: { sid: 's' } } : null)),
}));

const mod = await import('../personalization-api.mts');
const handler = mod.default;
const call = (method, path, init = {}) => handler(new Request(`http://localhost${path}`, { method, ...init }), { waitUntil() {} });

describe('agent tool routes that already exist in personalization-api', () => {
  it.each([
    ['GET', '/api/personalization/business-profiles'],
    ['GET', '/api/personalization/bulk-campaigns'],
  ])('%s %s needs a signed-in user', async (method, path) => {
    expect((await call(method, path)).status).toBe(401);
  });

  it('find-businesses is mounted and refuses an unsupported niche before any network call (400, not 404)', async () => {
    const res = await call('POST', '/api/personalization/find-businesses', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ niche: 'zzz-not-a-niche', location: 'Austin, TX' }) });
    expect(res.status).toBe(400);
  });

  it('does not claim /api/outreach/campaigns (agent-read-api.js serves it); site-shot stays here', () => {
    const paths = mod.config.path;
    expect(paths).toContain('/api/outreach/site-shot');
    expect(paths).not.toContain('/api/outreach/*');
    expect(paths.some((p) => p === '/api/outreach/campaigns' || p === '/api/assets/library' || p === '/api/landing-pages')).toBe(false);
  });
});
