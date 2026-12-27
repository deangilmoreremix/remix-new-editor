import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../../../features/personalization/shared/personalization/localAI/voice/LocalVoiceEngine', () => ({ LocalVoiceEngine: class {} }));
vi.mock('../../../../features/personalization/shared/personalization/localAI/voice/voiceCache', () => ({ idbStore: () => ({}) }));
vi.mock('../../../../cinegen/lib/local-ai/audio-runtime', () => ({ getAudioModelManager: () => ({}) }));

import { resolveSpeechTarget, withSceneLock, describeFit, protectedPhrases, protectedCut } from '../speechTarget.js';
import { planSpeechFit } from '../speechFit.js';
import { openSmartSpeechModal } from '../smartSpeechModal.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
afterEach(() => { document.body.innerHTML = ''; });

describe('resolveSpeechTarget', () => {
  it('uses the selected clip or scene as the room', () => {
    const t = resolveSpeechTarget({ videoSec: 20, playheadSec: 3, selection: { startSec: 4, endSec: 9, label: 'clip "Intro"' } });
    expect(t).toMatchObject({ source: 'selection', startSec: 4, availableSec: 5, canExtend: false });
    expect(t.label).toMatch(/selected clip "Intro"/);
  });
  it('uses the scene the playhead is in, then the playhead to the end of the video', () => {
    const scenes = [{ startSec: 0, endSec: 6, label: 'scene 1' }, { startSec: 6, endSec: 12, label: 'scene 2' }];
    expect(resolveSpeechTarget({ videoSec: 12, playheadSec: 7, scenes })).toMatchObject({ source: 'scene', startSec: 6, availableSec: 6, canExtend: true });
    expect(resolveSpeechTarget({ videoSec: 12, playheadSec: 7 })).toMatchObject({ source: 'playhead', startSec: 7, availableSec: 5, canExtend: true });
  });
  it('falls back to after the last voiceover, and never runs over the next voiceover', () => {
    const vo = [{ startSec: 0, endSec: 3 }, { startSec: 8, endSec: 10 }];
    expect(resolveSpeechTarget({ videoSec: 12, voiceovers: vo.slice(0, 1) })).toMatchObject({ source: 'after-voiceovers', startSec: 3, availableSec: 9 });
    const t = resolveSpeechTarget({ videoSec: 12, playheadSec: 4, voiceovers: vo });
    expect(t).toMatchObject({ startSec: 4, availableSec: 4, canExtend: false });
    expect(t.label).toMatch(/next voiceover/);
    expect(t.otherWindows).toHaveLength(2);
  });
  it('the scene lock removes the extension option, and unlocking restores it only at the end of the video', () => {
    const t = resolveSpeechTarget({ videoSec: 10, playheadSec: 5 });
    expect(t.canExtend).toBe(true);
    expect(withSceneLock(t, true)).toMatchObject({ locked: true, canExtend: false });
    expect(withSceneLock(withSceneLock(t, true), false).canExtend).toBe(true);
    expect(withSceneLock(resolveSpeechTarget({ videoSec: 10, playheadSec: 2, voiceovers: [{ startSec: 6, endSec: 8 }] }), false).canExtend).toBe(false);
  });
});

describe('fit result in words', () => {
  const t = resolveSpeechTarget({ videoSec: 10, playheadSec: 5 });
  it('says it fits', () => {
    const fit = planSpeechFit({ audioSec: 4, timing: null, target: t, speed: 1, speedMax: 2 });
    expect(describeFit(fit, { audioSec: 4, target: t })).toMatchObject({ status: 'fits' });
  });
  it('reports the speed-up and the extension, and flags what still does not fit', () => {
    const fit = planSpeechFit({ audioSec: 7, timing: null, target: t, speed: 1, speedMax: 2, allowExtendSec: 5 });
    const d = describeFit(fit, { audioSec: 7, target: t });
    expect(d.status).toBe('adjusted');
    expect(d.chips.join(' ')).toMatch(/Sped up 1\.2\d×/);
    expect(d.chips.join(' ')).toMatch(/Scene extended \d\.\d s/);
    const locked = withSceneLock(t, true);
    const bad = planSpeechFit({ audioSec: 9, timing: null, target: locked, speed: 1, speedMax: 2 });
    expect(describeFit(bad, { audioSec: 9, target: locked })).toMatchObject({ status: 'needs-review' });
  });
  it('estimated timing never trims (a wrong guess would cut a word); measured timing may', () => {
    const words = [{ word: 'hi', startSec: 0.8, endSec: 1 }];
    const base = { audioSec: 6, target: { availableSec: 5.5, canTrim: true }, speed: 1, speedMax: 1 };
    const est = planSpeechFit({ ...base, timing: { source: 'estimated', verified: false, speechStartSec: 0.8, speechEndSec: 4, words, captions: [] } });
    expect(est.trimStartSec).toBeUndefined();
    const real = planSpeechFit({ ...base, timing: { source: 'transcribed', verified: true, speechStartSec: 0.8, speechEndSec: 4, words, captions: [] } });
    expect(real.trimStartSec).toBeGreaterThan(0);
  });
  it('manual speed is applied as asked and recorded as the person\'s setting', () => {
    const fit = planSpeechFit({ audioSec: 6, timing: null, target: { availableSec: 5.2 }, speed: 1, speedMax: 2, manualRate: 1.3 });
    expect(fit).toMatchObject({ rate: 1.3, manual: true, fits: true });
    expect(fit.steps[0]).toMatch(/set by you/);
    expect(describeFit(fit, { audioSec: 6, manualRate: 1.3 }).chips[0]).toMatch(/your setting/);
  });
});

describe('protected phrases are never cut', () => {
  const line = 'Hi Sarah, Acme Dental has 20% off cleanings at acmedental.com until Friday. Book your visit today.';
  const brand = { businessName: 'Acme Dental', cta: 'Book your visit today' };
  it('finds the business name, the price/percentage, the URL and the call to action', () => {
    const p = protectedPhrases(line, brand);
    expect(p).toEqual(expect.arrayContaining(['Acme Dental', '20%', 'acmedental.com', 'Book your visit today']));
  });
  it('flags a phrase that falls outside the heard window and passes when everything is inside', () => {
    const words = 'Hi Sarah Acme Dental has 20% off'.split(' ').map((w, i) => ({ word: w, startSec: 1 + i * 0.4, endSec: 1.3 + i * 0.4 }));
    expect(protectedCut({ words, phrases: ['Acme Dental'], trimStartSec: 0.9, lengthSec: 6 })).toEqual([]);
    expect(protectedCut({ words, phrases: ['Acme Dental'], trimStartSec: 1.9, lengthSec: 6 })[0]).toMatch(/would be cut off/);
    expect(protectedCut({ words, phrases: ['Acme Dental'], trimStartSec: 0, lengthSec: 2 })[0]).toMatch(/would be cut off/);
    expect(protectedCut({ words, phrases: ['acmedental.com'] })[0]).toMatch(/could not be confirmed/);
  });
});

describe('the Smart Speech window with a target', () => {
  const tick = () => new Promise((r) => setTimeout(r, 20));
  const wait = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await tick(); };
  const open = (extra = {}) => {
    const added = [];
    const m = openSmartSpeechModal({
      storage: memory(), hasKey: () => false, cueControls: true,
      getTarget: () => resolveSpeechTarget({ videoSec: 10, playheadSec: 5 }),
      generate: async () => ({ url: 'blob:x', duration: 5.6 }),
      add: (c) => added.push(c), ...extra,
    });
    m.el.querySelector('[data-provider="multi"]').click();
    const ta = m.el.querySelector('[data-k="text"]');
    ta.value = 'Hi Sarah, welcome to Acme Dental.'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    return { m, added };
  };
  it('shows the room, and after Preview the fit result (sped up / extended / needs review)', async () => {
    const { m } = open();
    expect(m.el.querySelector('[data-fit-panel]').textContent).toMatch(/5\.0 s of room from the playhead/);
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    const el = m.el.querySelector('[data-fit-status]');
    expect(el.dataset.fitStatus).toBe('adjusted');
    expect(el.textContent).toMatch(/Sped up 1\.50×|Sped up/);
  });
  it('says the scene growth shown before Add is an estimate when the line will be spoken again, faster', async () => {
    const { m } = open({ generate: async () => ({ url: 'blob:x', duration: 9 }) });
    const mode = m.el.querySelector('[data-fit="lengthMode"]');
    mode.value = 'flexible'; mode.dispatchEvent(new Event('change', { bubbles: true }));
    const ext = m.el.querySelector('[data-k="allowExtend"]');
    ext.value = '5'; ext.dispatchEvent(new Event('change', { bubbles: true }));
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    const st = m.el.querySelector('[data-fit-status]').textContent;
    expect(st).toMatch(/Sped up/);
    expect(st).toMatch(/Scene extended/);
    expect(m.el.querySelector('[data-fit-estimate]').textContent).toMatch(/estimate.*measured on the new audio/);
  });
  it('shows no estimate note when the line already fits', async () => {
    const { m } = open({ generate: async () => ({ url: 'blob:x', duration: 3 }) });
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    expect(m.el.querySelector('[data-fit-estimate]')).toBeNull();
  });
  it('scene lock turns the line into "needs review" instead of extending, and the lock is passed on', async () => {
    const { m } = open({ generate: async () => ({ url: 'blob:x', duration: 6.5 }), maxStretch: 1 }); // stretching off: this test is about extending
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    expect(m.el.querySelector('[data-k="allowExtend"]')).toBeNull(); // fixed length: the extension limit is not offered
    const mode = m.el.querySelector('[data-fit="lengthMode"]');
    mode.value = 'flexible'; mode.dispatchEvent(new Event('change', { bubbles: true }));
    const ext = m.el.querySelector('[data-k="allowExtend"]');
    ext.value = '5'; ext.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.el.querySelector('[data-fit-status]').textContent).toMatch(/Scene extended/);
    const lock = m.el.querySelector('[data-fit="sceneLock"]');
    lock.checked = true; lock.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.el.querySelector('[data-k="allowExtend"]')).toBeNull();
    expect(m.el.querySelector('[data-fit-status]').dataset.fitStatus).toBe('needs-review');
    expect(m.el.querySelector('[data-fit-status]').textContent).toMatch(/Nothing was cut off/);
  });
  it('the fastest natural speech speed is a setting: at 1.0 the line no longer speeds up, and the message says what to raise it to', async () => {
    const { m } = open({ generate: async () => ({ url: 'blob:x', duration: 6.0 }) });
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    expect(m.el.querySelector('[data-fit-status]').textContent).toMatch(/Sped up/);
    const st0 = m.el.querySelector('[data-fit="maxStretch"]');
    st0.value = '1'; st0.dispatchEvent(new Event('change', { bubbles: true })); // stretch off: this test is about the speed limit alone
    const sp = m.el.querySelector('[data-fit="maxSpeedUp"]');
    sp.value = '1'; sp.dispatchEvent(new Event('change', { bubbles: true }));
    const st = m.el.querySelector('[data-fit-status]');
    expect(st.dataset.fitStatus).toBe('needs-review');
    expect(st.textContent).toMatch(/raise the fastest speech speed to about 1\.20x/);
    expect(st.textContent).toMatch(/unlock the scene|allow the scene to run at least/);
    expect(st.textContent).toMatch(/Nothing was cut off/);
  });
  it('offers shorter wording when the line is too long, keeping names and prices, and Undo restores the words', async () => {
    const { m } = open({ generate: async () => ({ url: 'blob:x', duration: 9 }) });
    const ta = m.el.querySelector('[data-k="text"]');
    const text = 'Hello Sarah, hello and welcome to Acme Dental, really book your cleaning for $50 today.';
    ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    expect(m.el.querySelector('[data-fit-status]').dataset.fitStatus).toBe('needs-review');
    const btn = m.el.querySelector('[data-act="shorten-line"]');
    expect(btn).not.toBeNull();
    btn.click();
    const after = m.el.querySelector('[data-k="text"]').value;
    expect(after.length).toBeLessThan(text.length);
    expect(after).toContain('Sarah'); expect(after).toContain('$50'); expect(after).not.toMatch(/really/);
    m.el.querySelector('[data-act="unshorten-line"]').click();
    expect(m.el.querySelector('[data-k="text"]').value).toBe(text);
  });
  it('stretch is on by default (1.25x) and its limit can be changed in the window; the plan names it', async () => {
    const { m } = open({ generate: async () => ({ url: 'blob:x', duration: 6.5 }) });
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    expect(m.el.querySelector('[data-fit="maxStretch"]').value).toBe('1.25');
    expect(m.el.querySelector('[data-fit-status]').textContent).toMatch(/Stretched 1\.04× \(pitch kept\)/);
    const sel = m.el.querySelector('[data-fit="maxStretch"]');
    sel.value = '1'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.el.querySelector('[data-fit-status]').textContent).not.toMatch(/Stretched/);
  });
  it('a manual speed override is used for the fit and shown as the person\'s setting', async () => {
    const { m } = open();
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-fit-status]'));
    const sel = m.el.querySelector('[data-fit="manualRate"]');
    sel.value = '1.5'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.el.querySelector('[data-fit-status]').textContent).toMatch(/your setting\) 1\.50×/);
  });
  it('estimated timing is labelled estimated and never as verified; Verify timing states the model and size and asks first', async () => {
    const confirm = vi.fn(() => false);
    const { m } = open({ confirmTimingDownload: confirm });
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-timing-label]') && m.el.querySelector('[data-act="verify"]'));
    expect(m.el.querySelector('[data-timing-label]').textContent).toMatch(/not measured yet/);
    expect(m.el.querySelector('[data-verify-note]').textContent).toMatch(/Whisper base \(about 80 MB/);
    m.el.querySelector('[data-act="verify"]').click();
    await wait(() => m.el.querySelector('[data-timing-warning]'));
    // jsdom cannot decode audio: the failure is visible, and nothing is called verified
    expect(m.el.querySelector('[data-timing-warning]').textContent).toMatch(/could not be decoded|cannot decode/);
    expect(m.el.querySelector('[data-timing-label]').dataset.verified).toBe('false');
  });
  it('Add passes the target, the cue length, the fit summary and timing warnings to the host', async () => {
    const { m, added } = open({ getTarget: () => resolveSpeechTarget({ videoSec: 12, playheadSec: 6 }) });
    const cue = m.el.querySelector('[data-fit="cueSec"]');
    cue.value = '3'; cue.dispatchEvent(new Event('change', { bubbles: true }));
    m.el.querySelector('[data-act="add"]').click();
    await wait(() => added.length);
    expect(added[0]).toMatchObject({ cueSec: 3, target: { startSec: 6, source: 'playhead' } });
    expect(added[0].fitSummary).toMatch(/^Fitted|^Fits|^Needs/);
    expect(added[0].timingWarnings.join(' ')).toMatch(/decode|estimate/);
  });
});
