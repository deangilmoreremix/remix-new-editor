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
});
