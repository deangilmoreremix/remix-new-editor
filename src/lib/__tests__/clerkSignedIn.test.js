// @vitest-environment jsdom
// onClerkSignedIn: callbacks run whenever Clerk reports a signed-in user, however the sign-in happened (a page, a
// pop-up sign-in, or a session already active), once Clerk has been loaded through ensureClerkLoaded. Saved items use
// it to go to the first account that signs in on a browser.
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('@clerk/clerk-js', () => ({ Clerk: class {} }));
vi.mock('@clerk/shared/loadClerkJsScript', () => ({ loadClerkUIScript: vi.fn() }));

const { ensureClerkLoaded, onClerkSignedIn } = await import('../clerkInit.js');

function fakeClerk() {
  const listeners = [];
  return {
    loaded: true,
    addListener: vi.fn((fn) => { listeners.push(fn); return () => {}; }),
    emit: (resources) => listeners.forEach((fn) => fn(resources)),
  };
}

afterEach(() => { delete window.Clerk; });

describe('onClerkSignedIn', () => {
  test('runs on every sign-in Clerk reports, and not while signed out', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    const seen = [];
    const stop = onClerkSignedIn((id) => seen.push(id));
    await ensureClerkLoaded();
    clerk.emit({ user: null });
    clerk.emit({ user: { id: 'user_A' } });
    clerk.emit({ user: { id: 'user_B' } });
    expect(seen).toEqual(['user_A', 'user_B']);
    stop();
    clerk.emit({ user: { id: 'user_C' } });
    expect(seen).toEqual(['user_A', 'user_B']);
  });

  test('listens to each Clerk instance once, however often ensureClerkLoaded is called', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    const stop = onClerkSignedIn(() => {});
    await ensureClerkLoaded();
    await ensureClerkLoaded();
    expect(clerk.addListener).toHaveBeenCalledTimes(1);
    stop();
  });

  test('adds no listener when nothing asked for sign-ins', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    await ensureClerkLoaded();
    expect(clerk.addListener).not.toHaveBeenCalled();
  });

  test('a callback registered after Clerk loaded still hears the next sign-in', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    await ensureClerkLoaded();
    const seen = [];
    const stop = onClerkSignedIn((id) => seen.push(id));
    clerk.emit({ user: { id: 'user_A' } });
    expect(seen).toEqual(['user_A']);
    stop();
  });

  test('a failing callback does not stop the others', async () => {
    const clerk = fakeClerk();
    window.Clerk = clerk;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const later = vi.fn();
    const stopA = onClerkSignedIn(() => { throw new Error('boom'); });
    const stopB = onClerkSignedIn(later);
    await ensureClerkLoaded();
    clerk.emit({ user: { id: 'user_A' } });
    expect(later).toHaveBeenCalledWith('user_A');
    stopA(); stopB(); warn.mockRestore();
  });
});
