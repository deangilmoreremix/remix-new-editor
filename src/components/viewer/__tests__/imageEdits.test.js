// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createImageStage } from '../imageStage.js';
import { attachImageEdits } from '../imageEdits.js';

const URL0 = 'https://x.test/a.jpg';
const CUT = 'data:image/png;base64,AAAA';
let stage; let toast; let deps; let edits;
const btn = (n) => stage.el.querySelector(`[data-edit="${n}"]`);
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  stage = createImageStage({ url: URL0 });
  document.body.appendChild(stage.el);
  toast = vi.fn();
  deps = {
    loadBlob: vi.fn(async () => new Blob(['x'], { type: 'image/png' })),
    removeBackground: vi.fn(async () => ({ blob: new Blob(['y'], { type: 'image/png' }) })),
    toDataUrl: vi.fn(async () => CUT),
    crop: vi.fn(async () => 'data:image/jpeg;base64,BBBB'),
    openAiEditor: vi.fn(async () => () => {}),
  };
  edits = attachImageEdits(stage, { toast, deps });
});
afterEach(() => { edits.destroy(); stage.destroy(); document.body.innerHTML = ''; });

describe('image editing tools', () => {
  it('before/after and restore are hidden until an edit', async () => {
    expect([btn('compare').hidden, btn('restore').hidden]).toEqual([true, true]);
    btn('remove-bg').click(); await tick(); await tick();
    expect(stage.getUrl()).toBe(CUT);
    expect([btn('compare').hidden, btn('restore').hidden]).toEqual([false, false]);
  });
  it('before/after overlays the original', async () => {
    btn('remove-bg').click(); await tick(); await tick();
    btn('compare').click();
    expect(stage.el.querySelector('.ims-compare img').getAttribute('src')).toBe(URL0);
  });
  it('restore returns the original url', async () => {
    btn('crop').click(); stage.el.querySelector('[data-aspect="1:1"]').click(); await tick(); await tick();
    expect(deps.crop).toHaveBeenCalledWith(expect.anything(), '1:1', expect.anything());
    btn('restore').click();
    expect(stage.getUrl()).toBe(URL0);
    expect(btn('restore').hidden).toBe(true);
  });
  it('an unreadable picture says so and stays as it was', async () => {
    deps.loadBlob.mockRejectedValueOnce(new Error('CORS'));
    btn('remove-bg').click(); await tick(); await tick();
    expect(toast).toHaveBeenCalledWith("This picture's site does not allow editing it here.");
    expect(stage.getUrl()).toBe(URL0);
    expect(btn('remove-bg').disabled).toBe(false);
  });
  it('a late result is dropped after the picture changes', async () => {
    let done;
    deps.removeBackground.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    btn('remove-bg').click(); await tick();
    edits.reset(); stage.setUrl('https://x.test/other.jpg');
    done({ blob: new Blob(['y']) }); await tick(); await tick();
    expect(stage.getUrl()).toBe('https://x.test/other.jpg');
  });
  it('Edit with AI applies the returned picture', async () => {
    let apply;
    deps.openAiEditor.mockImplementationOnce(async ({ onApply }) => { apply = onApply; return () => {}; });
    btn('ai').click(); await tick();
    apply({ dataUrl: CUT });
    expect(stage.getUrl()).toBe(CUT);
  });
  it('before/after follows zoom, rotation and flip', async () => {
    btn('remove-bg').click(); await tick(); await tick();
    btn('compare').click();
    stage.el.querySelector('[data-tool="zoom-in"]').click();
    stage.el.querySelector('[data-tool="rotate-right"]').click();
    const [after, before] = [stage.img, stage.el.querySelector('.ims-compare img')];
    expect(before.style.transform).toBe(after.style.transform);
    // the divider cuts in screen space, so the clip sits on the unrotated layers
    expect(after.style.clipPath || '').toBe('');
    expect(after.parentElement.style.clipPath).toContain('inset(0 0 0 50%)');
    btn('compare').click();
    expect(after.parentElement.style.clipPath).toBe('');
  });
  it('a failed edit of a readable picture does not blame the site', async () => {
    deps.removeBackground.mockRejectedValueOnce(new Error('model'));
    btn('remove-bg').click(); await tick(); await tick();
    expect(toast).toHaveBeenCalledWith('Background removal did not work. Please try again.');
  });
  it('cropping to the shape it already has says so', async () => {
    deps.crop.mockResolvedValueOnce(null);
    btn('crop').click(); stage.el.querySelector('[data-aspect="16:9"]').click(); await tick(); await tick();
    expect(toast).toHaveBeenCalledWith('This picture is already 16:9.');
    expect(stage.getUrl()).toBe(URL0);
  });
  it('hides before/after when an edit changes the shape, and keeps Restore', async () => {
    const size = (w, h) => {
      Object.defineProperty(stage.img, 'naturalWidth', { configurable: true, value: w });
      Object.defineProperty(stage.img, 'naturalHeight', { configurable: true, value: h });
      stage.img.dispatchEvent(new Event('load'));
    };
    size(1600, 900);
    btn('crop').click(); stage.el.querySelector('[data-aspect="1:1"]').click(); await tick(); await tick();
    btn('compare').click();
    size(900, 900);
    expect(btn('compare').hidden).toBe(true);
    expect(stage.el.querySelector('.ims-compare')).toBeNull();
    expect(btn('restore').hidden).toBe(false);
    btn('restore').click(); size(1600, 900);
    btn('remove-bg').click(); await tick(); await tick(); size(800, 450);
    expect(btn('compare').hidden).toBe(false);
  });
});

describe('an edit that is no longer wanted', () => {
  it('does not start its work after the picture has moved on', async () => {
    let loaded;
    const removeBackground = vi.fn();
    const s = createImageStage({ url: 'https://x.test/a.jpg' });
    document.body.appendChild(s.el);
    const e = attachImageEdits(s, { toast: vi.fn(), deps: { loadBlob: () => new Promise((r) => { loaded = r; }), removeBackground } });
    s.el.querySelector('[data-edit="remove-bg"]').click();
    e.destroy();
    loaded(new Blob(['x']));
    await new Promise((r) => setTimeout(r, 0));
    expect(removeBackground).not.toHaveBeenCalled();
    s.destroy();
  });
});
