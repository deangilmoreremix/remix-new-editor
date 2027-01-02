import { describe, it, expect, vi } from 'vitest';
import { sameBusinessSite, savedProfileNameFor, createSavedProfilePuller } from '../savedProfileChip.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('which saved business a prospect belongs to', () => {
  it('matches spellings of the same site and any page of a root-saved site', () => {
    expect(sameBusinessSite('https://bella.com', 'bella.com/menu')).toBe(true);
    expect(sameBusinessSite('https://www.bella.com/', 'http://BELLA.com')).toBe(true);
    expect(sameBusinessSite('https://bella.com', 'https://other.com')).toBe(false);
  });

  it('keeps two businesses on one shared host apart', () => {
    const saved = 'https://sites.google.com/view/bella-pizza';
    expect(sameBusinessSite(saved, 'https://sites.google.com/view/bella-pizza')).toBe(true);
    expect(sameBusinessSite(saved, 'https://sites.google.com/view/bella-pizza/menu')).toBe(true);
    expect(sameBusinessSite(saved, 'https://sites.google.com/view/harbor-dental')).toBe(false);
    expect(sameBusinessSite(saved, 'https://sites.google.com/view/bella-pizzeria')).toBe(false);
    expect(sameBusinessSite(saved, 'https://sites.google.com')).toBe(false);
  });

  it('returns the saved name only for the matching business', () => {
    const payload = { website: 'https://sites.google.com/view/bella-pizza', business: { name: ' Bella Pizza ' } };
    expect(savedProfileNameFor(payload, 'https://sites.google.com/view/bella-pizza')).toBe('Bella Pizza');
    expect(savedProfileNameFor(payload, 'https://sites.google.com/view/harbor-dental')).toBe('');
    expect(savedProfileNameFor(null, 'https://bella.com')).toBe('');
  });
});

describe('pulling the account\u2019s saved businesses', () => {
  it('pulls once per signed-in owner and repaints only when something changed', async () => {
    let uid = 'u1';
    const pull = vi.fn(async () => ({ state: 'synced', changed: true }));
    const onChanged = vi.fn();
    const ensure = createSavedProfilePuller({ getUserId: () => uid, pull, onChanged });
    ensure(); ensure(); ensure();
    await flush();
    ensure();
    await flush();
    expect(pull).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);
    // another account on the same page gets its own pull
    uid = 'u2';
    ensure();
    await flush();
    expect(pull).toHaveBeenCalledTimes(2);
    expect(pull).toHaveBeenLastCalledWith('u2');
  });

  it('does not pull while signed out, and does not repaint when nothing changed', async () => {
    let uid = '';
    const pull = vi.fn(async () => ({ state: 'synced', changed: false }));
    const onChanged = vi.fn();
    const ensure = createSavedProfilePuller({ getUserId: () => uid, pull, onChanged });
    ensure();
    await flush();
    expect(pull).not.toHaveBeenCalled();
    uid = 'u1';
    ensure();
    await flush();
    expect(pull).toHaveBeenCalledTimes(1);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('tries again after an offline answer or a failure instead of giving up for the session', async () => {
    const pull = vi.fn()
      .mockResolvedValueOnce({ state: 'offline', changed: false })
      .mockRejectedValueOnce(new Error('chunk 404'))
      .mockResolvedValueOnce({ state: 'synced', changed: true });
    const onChanged = vi.fn();
    const ensure = createSavedProfilePuller({ getUserId: () => 'u1', pull, onChanged });
    ensure(); await flush();
    ensure(); await flush();
    ensure(); await flush();
    ensure(); await flush();
    expect(pull).toHaveBeenCalledTimes(3);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('does not repaint for an owner who has since signed out', async () => {
    let uid = 'u1';
    let release;
    const pull = vi.fn(() => new Promise((r) => { release = r; }));
    const onChanged = vi.fn();
    const ensure = createSavedProfilePuller({ getUserId: () => uid, pull, onChanged });
    ensure();
    await flush();
    expect(pull).toHaveBeenCalledTimes(1);
    uid = '';
    release({ state: 'synced', changed: true });
    await flush();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
