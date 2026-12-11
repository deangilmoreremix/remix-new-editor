// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const refreshUserHeader = vi.fn(async () => {});
vi.mock('../../hybrid-supabase.js', () => ({ supabase: { refreshUserHeader, supabase: {} } }));

const { needsOnboarding, saveLocalAppOnboarding } = await import('../store.js');

describe('needsOnboarding for a person who already finished', () => {
  beforeEach(() => { localStorage.clear(); refreshUserHeader.mockClear(); });
  it('does not prompt, but still refreshes the account copy in the background (new tab or device)', async () => {
    saveLocalAppOnboarding('u1', { step: 6, completedAt: '2026-11-01T00:00:00Z', tools: ['image'] });
    expect(await needsOnboarding('u1')).toBe(false);
    await vi.waitFor(() => expect(refreshUserHeader).toHaveBeenCalled());
  });
  it('a person with no local copy still waits for the account copy', async () => {
    expect(await needsOnboarding('u2')).toBe(true);
    expect(refreshUserHeader).toHaveBeenCalled();
  });
});
