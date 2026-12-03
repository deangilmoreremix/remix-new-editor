// [remix] Sound effects popup: closing stops playback, and so does removing it from the tree without going through onClose.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

vi.mock('@cinegen/lib/occ/sound-library', () => ({
  availableSounds: () => [{ id: 'whoosh', name: 'Whoosh', group: 'ui-motion-feedback', seconds: 1.2, desc: 'a whoosh', popular: true, order: 1, peaks: new Array(96).fill(0.5), keywords: ['air'] }],
  missingSoundCount: () => 0,
  soundEffectSrc: (id: string) => `/sounds/${id}.mp3`,
}));
import { SoundLibraryPopup } from '../components/edit/sound-library-popup';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const instances: Array<{ pause: ReturnType<typeof vi.fn>; src: string; onended: (() => void) | null }> = [];
beforeEach(() => {
  instances.length = 0;
  vi.stubGlobal('Audio', class {
    src: string; onended: (() => void) | null = null; pause = vi.fn();
    constructor(src: string) { this.src = src; instances.push(this); }
    play() { return Promise.resolve(); }
  });
});
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

function mount(onClose = vi.fn()) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(<SoundLibraryPopup onClose={onClose} onAdd={vi.fn()} />); });
  return { host, root, onClose };
}
const click = (el: Element | null) => { act(() => { (el as HTMLElement).click(); }); };

describe('SoundLibraryPopup playback', () => {
  it('plays a sound and pauses it when closed through the shell', () => {
    const { host, onClose } = mount();
    click(host.querySelector('button[aria-label="Play Whoosh"]'));
    expect(instances).toHaveLength(1);
    expect(instances[0].src).toContain('whoosh');
    click(host.querySelector('button[aria-label="Close sound library"]'));
    expect(instances[0].pause).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('pauses a playing sound when the popup is unmounted without onClose', () => {
    const { host, root, onClose } = mount();
    click(host.querySelector('button[aria-label="Play Whoosh"]'));
    const audio = instances[0];
    audio.pause.mockClear();
    act(() => { root.unmount(); });
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.onended).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('unmounting before anything played does not throw', () => {
    const { root } = mount();
    expect(() => act(() => { root.unmount(); })).not.toThrow();
  });
});
