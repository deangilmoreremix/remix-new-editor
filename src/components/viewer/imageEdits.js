// Editing tools under the picture. Every edit is a new data: URL shown in the stage; the original file is never changed.
const UNREADABLE = "This picture's site does not allow editing it here.";
const failed = (what) => `${what} did not work. Please try again.`;
const ASPECTS = ['16:9', '9:16', '1:1'];

const defaults = {
  loadBlob: async (url) => (await import('../../features/personalization/shared/personalization/backgroundRemoval/loadImageBlob')).loadImageBlob(url),
  removeBackground: async (blob) => (await import('../../lib/freeImageEdit/removeBackground.js')).removeBackgroundBlob(blob),
  toDataUrl: (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('This image could not be read.'));
    r.readAsDataURL(blob);
  }),
  crop: async (url, aspect, opts) => (await import('../../features/personalization/shared/personalization/cropAsset')).cropAssetToAspect(url, aspect, opts),
  openAiEditor: async (o) => (await import('./aiEditorHost.jsx')).openAiEditor(o),
};

const button = (name, label) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ims-btn';
  b.dataset.edit = name;
  b.textContent = label;
  return b;
};

export function attachImageEdits(stage, { toast = () => {}, deps = {} } = {}) {
  const d = { ...defaults, ...deps };
  let original = null; // set while the picture shown is an edit
  let cutout = false;
  let originalShape = 0; // width / height of the picture before editing
  let reshaped = false; // two different shapes cannot be compared side over side
  let generation = 0; // bumps when the picture changes, so late results are dropped
  let closeEditor = null;

  const ai = button('ai', 'Edit with AI');
  const removeBg = button('remove-bg', 'Remove Background');
  const compare = button('compare', 'Before / After');
  const crop = button('crop', 'Crop');
  const restore = button('restore', 'Restore Original');
  const aspects = ASPECTS.map((a) => { const b = button('aspect', a); b.dataset.aspect = a; b.hidden = true; return b; });
  stage.toolRow.append(ai, removeBg, compare, crop, ...aspects, restore);

  const overlay = () => stage.el.querySelector('.ims-compare');
  const layer = stage.img.parentElement;
  let follow = null;
  const stopCompare = () => {
    overlay()?.remove();
    layer.style.clipPath = '';
    if (follow) stage.el.removeEventListener('ims:paint', follow);
    follow = null;
    compare.setAttribute('aria-pressed', 'false');
  };
  const sync = () => {
    restore.hidden = original === null;
    compare.hidden = original === null || reshaped;
  };
  const shape = () => (stage.img.naturalHeight ? stage.img.naturalWidth / stage.img.naturalHeight : 0);
  const onLoad = () => {
    // A pixel of rounding is not a new shape.
    reshaped = original !== null && !!originalShape && !!shape() && Math.abs(shape() / originalShape - 1) > 0.01;
    if (reshaped) stopCompare();
    sync();
  };
  stage.img.addEventListener('load', onLoad);
  const busy = (on) => [ai, removeBg, crop, ...aspects].forEach((b) => { b.disabled = on; });

  function apply(dataUrl, { isCutout = cutout } = {}) {
    if (!dataUrl) return;
    stopCompare();
    if (original === null) originalShape = shape();
    original ??= stage.getUrl();
    cutout = isCutout;
    stage.setUrl(dataUrl);
    sync();
  }

  // `what` names the edit for the message; a picture that cannot be read at all is a different problem.
  async function run(what, url, work, options) {
    const mine = generation;
    busy(true);
    let message = UNREADABLE;
    try {
      const picture = await d.loadBlob(url);
      // The viewer may have moved on while the picture loaded: do not queue work nobody will see.
      if (mine !== generation) return;
      message = failed(what);
      const out = await work(picture);
      if (mine === generation) apply(out, options);
    } catch (err) {
      console.warn('[image viewer] edit failed', err);
      if (mine === generation) toast(message);
    } finally {
      if (mine === generation) busy(false);
    }
  }

  function showCompare() {
    if (overlay()) { stopCompare(); return; }
    // The original sits on top and is clipped from the right by the slider.
    const box = document.createElement('div');
    box.className = 'ims-compare';
    const before = document.createElement('img');
    before.className = 'ims-img';
    before.alt = 'Original';
    before.src = original;
    const beforeLayer = document.createElement('div');
    beforeLayer.className = 'ims-layer';
    beforeLayer.appendChild(before);
    const range = document.createElement('input');
    Object.assign(range, { type: 'range', min: 0, max: 100, value: 50, className: 'ims-compare-range' });
    range.setAttribute('aria-label', 'Before and after divider');
    const clip = () => {
      beforeLayer.style.clipPath = `inset(0 ${100 - range.value}% 0 0)`;
      layer.style.clipPath = `inset(0 0 0 ${range.value}%)`;
    };
    range.addEventListener('input', clip);
    // Zoom, rotation, flip and picture settings apply to both sides.
    follow = () => ['transform', 'filter', 'objectFit', 'width', 'height', 'left', 'top'].forEach((k) => { before.style[k] = stage.img.style[k]; });
    stage.el.addEventListener('ims:paint', follow);
    follow();
    box.append(beforeLayer, range);
    layer.parentElement.appendChild(box);
    clip();
    compare.setAttribute('aria-pressed', 'true');
  }

  const onClick = (e) => {
    const b = e.target.closest('[data-edit]');
    if (!b || b.disabled) return;
    const url = stage.getUrl();
    switch (b.dataset.edit) {
      case 'remove-bg':
        run('Background removal', url, async (picture) => d.toDataUrl((await d.removeBackground(picture)).blob), { isCutout: true });
        break;
      case 'crop':
        aspects.forEach((a) => { a.hidden = !a.hidden; });
        break;
      case 'aspect':
        aspects.forEach((a) => { a.hidden = true; });
        {
        const { aspect } = b.dataset;
        const mine = generation;
        run('Cropping', url, async (picture) => {
          const out = await d.crop(await d.toDataUrl(picture), aspect, { transparent: cutout });
          if (!out && mine === generation) toast(`This picture is already ${aspect}.`);
          return out;
        });
        }
        break;
      case 'compare':
        showCompare();
        break;
      case 'restore': {
        const back = original;
        reset();
        stage.setUrl(back);
        break;
      }
      case 'ai': {
        const mine = generation;
        d.openAiEditor({ url, onApply: (result) => { if (mine === generation) apply(result.dataUrl, { isCutout: result.transparent }); } })
          .then((close) => { if (mine === generation) closeEditor = close; else close?.(); })
          .catch((err) => { console.warn('[image viewer] editor failed to open', err); toast('The image editor could not open.'); });
        break;
      }
      default:
    }
  };

  function reset() {
    generation += 1;
    stopCompare();
    original = null;
    cutout = false;
    reshaped = false;
    aspects.forEach((a) => { a.hidden = true; });
    busy(false);
    sync();
  }

  stage.toolRow.addEventListener('click', onClick);
  sync();
  return {
    reset,
    apply,
    destroy() { generation += 1; closeEditor?.(); stage.toolRow.removeEventListener('click', onClick); },
  };
}
