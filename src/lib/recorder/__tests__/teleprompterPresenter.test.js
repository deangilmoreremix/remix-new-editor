import { describe, it, expect } from 'vitest';
import { personalizeScript, scriptVariables, teleprompterSettings, prompterBoxStyle, prompterPosition, PROMPTER_POSITIONS } from '../teleprompter.js';
import { presenterFrameCss, loadPresenter, savePresenter, presetLayout, clampLayout } from '../presenterLayout.js';
import { saveBlobToDevice } from '../saveFile.js';

const memoryStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

describe('teleprompter: prospect variables and position', () => {
  it('fills {{variables}} from the prospect then the fallbacks, keeps line breaks, closes gaps', () => {
    const script = 'Hi {{firstName}},\n\nI looked at {{company}} and {{ jobTitle }}.\nBye {{unknown}} .';
    expect(personalizeScript(script, { firstname: 'Ann', company: 'Acme', jobtitle: '' }, { jobtitle: 'your team' })).toBe('Hi Ann,\n\nI looked at Acme and your team.\nBye.');
    expect(personalizeScript(script, { firstName: 'Bob', company: '' }, { company: 'your company' })).toContain('Hi Bob,');
  });

  it('lists the variables a script uses', () => {
    expect(scriptVariables('{{FirstName}} at {{company}} {{firstname}}')).toEqual(['firstname', 'company']);
    expect(scriptVariables('plain')).toEqual([]);
  });

  it('position is saved with the other settings and falls back to the top near the camera', () => {
    expect(teleprompterSettings({}).position).toBe('top');
    expect(teleprompterSettings({ position: 'bottom' }).position).toBe('bottom');
    expect(prompterPosition('side')).toBe('top');
    expect(PROMPTER_POSITIONS.map((p) => p.id)).toEqual(['top', 'middle', 'bottom']);
    expect(prompterBoxStyle('top')).toContain('top:0');
    expect(prompterBoxStyle('middle')).toContain('top:29%');
    expect(prompterBoxStyle('bottom')).toContain('top:58%');
  });
});

describe('presenter window: preview matches the finished video, and is remembered', () => {
  it('uses the same proportions as the composition: border max(3 px, 2% of the window) and a soft shadow on a 1920 frame', () => {
    const f = presenterFrameCss('circle', presetLayout('bottom-left', 0.2));
    expect(f.width).toBe('20.00%');
    expect(f.borderRadius).toBe('50%');
    // 20% window: 2% of 384 px = 7.68 px = 0.4 cqw
    expect(f.border).toContain('0.400cqw');
    expect(presenterFrameCss('rect', presetLayout('center', 0.1)).borderRadius).toBe('0%');
    expect(presenterFrameCss('rounded', presetLayout('center', 0.3)).borderRadius).toBe('10%');
    expect(f.boxShadow).toMatch(/rgba\(0,0,0,\.45\)$/);
  });

  it('remembers shape and place between sessions, and ignores a corrupt value', () => {
    const st = memoryStorage();
    expect(loadPresenter(st).shape).toBe('circle');
    savePresenter({ shape: 'rounded', layout: { size: 0.3, left: 0.5, bottom: 0.1 } }, st);
    expect(loadPresenter(st)).toMatchObject({ shape: 'rounded', layout: clampLayout({ size: 0.3, left: 0.5, bottom: 0.1 }) });
    st.setItem('recorder-presenter', '{not json');
    expect(loadPresenter(st).shape).toBe('circle');
  });
});

describe('saving a take to the device (File System Access API with a download fallback)', () => {
  const blob = new Blob(['v'], { type: 'video/webm' });
  it('streams to the chosen file where the picker exists', async () => {
    const written = [];
    const win = { showSaveFilePicker: async (o) => { written.push(o.suggestedName); return { createWritable: async () => ({ write: async (b) => written.push(b), close: async () => written.push('closed') }) }; } };
    expect(await saveBlobToDevice(blob, 'r.webm', { win })).toBe('picker');
    expect(written).toEqual(['r.webm', blob, 'closed']);
  });
  it('a failed write aborts the file, keeps the original error and does not fall back to a second download', async () => {
    const calls = []; const clicks = [];
    const doc = { createElement: () => ({ click() { clicks.push(1); } }) };
    const win = { showSaveFilePicker: async () => ({ createWritable: async () => ({ write: async () => { throw new Error('quota exceeded'); }, close: async () => { calls.push('close'); throw new Error('close failed'); }, abort: async () => { calls.push('abort'); } }) }) };
    await expect(saveBlobToDevice(blob, 'r.webm', { win, doc, makeUrl: () => 'blob:x', revokeUrl: () => {} })).rejects.toThrow('quota exceeded');
    expect(calls).toEqual(['abort']); expect(clicks).toEqual([]);
  });
  it('closing the dialog saves nothing and is not an error', async () => {
    const win = { showSaveFilePicker: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } };
    expect(await saveBlobToDevice(blob, 'r.webm', { win })).toBe('cancelled');
  });
  it('falls back to a normal download without the picker, or when the picker is refused', async () => {
    const clicks = [];
    const doc = { createElement: () => ({ click() { clicks.push(this.download); } }) };
    const opts = { doc, makeUrl: () => 'blob:x', revokeUrl: () => {} };
    expect(await saveBlobToDevice(blob, 'a.webm', { win: {}, ...opts })).toBe('download');
    expect(await saveBlobToDevice(blob, 'b.webm', { win: { showSaveFilePicker: async () => { throw new Error('SecurityError'); } }, ...opts })).toBe('download');
    expect(clicks).toEqual(['a.webm', 'b.webm']);
  });
});
