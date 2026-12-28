// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { OutreachStudio } from '../OutreachStudio.js';

const flush = () => new Promise((r) => setTimeout(r, 30));
const CLIP = (n) => ({ src: `https://cdn.example/${n}.mp4`, duration: 3.5, name: n });

describe('Video Outreach studio: repairs found in review (VO-06)', () => {
  beforeEach(() => {
    document.body.innerHTML = ''; localStorage.clear();
    // jsdom has no canvas: opening a campaign draws its thumbnail, so give it a context that accepts every call.
    HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 0, addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
  });

  it('keeps uploaded intro and outro clips when a saved campaign is opened before the editor tools have loaded', async () => {
    const draft = { name: 'Saved', campaign: { id: 'c1', links: [] }, contacts: [], video: { url: 'https://cdn.example/v.mp4', duration: 10, hasAudio: true, type: 'upload' }, edit: { trimStart: 0, trimEnd: null, cuts: [], before: CLIP('intro'), after: CLIP('outro') } };
    localStorage.setItem('outreach-library-v1', JSON.stringify({ c1: { savedAt: 1, draft } }));
    document.body.appendChild(OutreachStudio());
    await flush();
    const open = [...document.querySelectorAll('[data-library-item="c1"] button')].find((b) => b.textContent.trim() === 'Open');
    expect(open).not.toBeNull();
    open.click(); // replaceDraft -> persist(), with the editor tools (lazy) not loaded yet
    await flush();
    const now = JSON.parse(localStorage.getItem('outreach-draft-v1'));
    expect(now.edit.before).toEqual(CLIP('intro'));
    expect(now.edit.after).toEqual(CLIP('outro'));
    const lib = JSON.parse(localStorage.getItem('outreach-library-v1')).c1.draft;
    expect(lib.edit.before).toEqual(CLIP('intro'));
    expect(lib.edit.after).toEqual(CLIP('outro'));
  });

  it('still drops a clip that is only a local file (blob:)', async () => {
    const draft = { name: 'Saved', campaign: { id: 'c2', links: [] }, contacts: [], video: { url: 'https://cdn.example/v.mp4', duration: 10, hasAudio: true, type: 'upload' }, edit: { trimStart: 0, cuts: [], before: { src: 'blob:http://x/1', duration: 2, name: 'local' }, after: null } };
    localStorage.setItem('outreach-library-v1', JSON.stringify({ c2: { savedAt: 1, draft } }));
    document.body.appendChild(OutreachStudio());
    await flush();
    [...document.querySelectorAll('[data-library-item="c2"] button')].find((b) => b.textContent.trim() === 'Open').click();
    await flush();
    expect(JSON.parse(localStorage.getItem('outreach-draft-v1')).edit.before).toBeNull();
  });
});
