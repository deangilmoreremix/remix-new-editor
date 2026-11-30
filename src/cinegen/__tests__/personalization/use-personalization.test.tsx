// [remix] The new editor's contacts hook: the Personalize window's clients show up as contacts, and "Preview as" sets the profile.
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePersonalization } from '@cinegen/hooks/use-personalization';

describe('usePersonalization', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('smartvideo_clients', JSON.stringify({ a: { id: 'a', name: 'Ann Lee', businessName: 'Ann Plumbing' }, b: { id: 'b', name: 'Raj Rao', businessName: 'Raj Roofing' } }));
  });
  it('lists synced clients and resolves the picked contact into a profile', async () => {
    const { result } = renderHook(() => usePersonalization());
    await waitFor(() => expect(result.current.contacts.map((c) => c.id).sort()).toEqual(['a', 'b']));
    act(() => result.current.selectContact('b'));
    await waitFor(() => expect(result.current.activeId).toBe('b'));
    expect(JSON.stringify(result.current.profile)).toContain('Raj Roofing');
    act(() => result.current.selectContact(null));
    await waitFor(() => expect(result.current.profile).toBeNull());
  });
});
