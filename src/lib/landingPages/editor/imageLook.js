/**
 * VP-041 Advanced image positioning: how a picture is cropped inside its box.
 *  fit        'cover' (fill the box, crop the edges) or 'contain' (show the whole picture)
 *  focusX/Y   the point of the picture that stays in view when it is cropped, 0 to 100 (percent from the left / top)
 *  ratio      the box shape, one of RATIOS; the width and height go on the <img> so the page does not jump while it loads
 * Returns a class name, CSS variables and the width/height attributes. Pure: no React, no DOM.
 */
export const RATIOS = { '16/9': [1600, 900], '4/3': [1600, 1200], '1/1': [1200, 1200], '3/4': [1200, 1600], '9/16': [900, 1600], '21/9': [2100, 900] };
export const RATIO_OPTIONS = [{ label: 'Keep the picture\u2019s own shape', value: '' }, ...Object.keys(RATIOS).map((r) => ({ label: r.replace('/', ' : '), value: r }))];
export const FIT_OPTIONS = [{ label: 'Fill the box (crop the edges)', value: 'cover' }, { label: 'Show the whole picture', value: 'contain' }];

const pct = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
};

/** @param {{fit?:string, focusX?:any, focusY?:any, ratio?:string, imgWidth?:any, imgHeight?:any}} [o] */
export function imageLook({ fit, focusX, focusY, ratio, imgWidth, imgHeight } = {}) {
  const style = {};
  const x = pct(focusX); const y = pct(focusY);
  if (x !== null) style['--pk-fx'] = `${x}%`;
  if (y !== null) style['--pk-fy'] = `${y}%`;
  if (fit === 'contain' || fit === 'cover') style['--pk-fit'] = fit;
  const dims = RATIOS[ratio] || null;
  if (dims) style['--pk-ar'] = ratio;
  const w = Number(imgWidth); const h = Number(imgHeight);
  const size = dims ? { width: dims[0], height: dims[1] } : w > 0 && h > 0 ? { width: w, height: h } : {};
  const className = dims ? ' pk-image--ratio' : Object.keys(style).length ? ' pk-image--fit' : '';
  return { className, style: Object.keys(style).length ? style : undefined, size };
}

/** The editor fields (shared by Image and Text + picture). */
export const imageLookFields = {
  fit: { type: 'radio', label: 'Picture fit', options: FIT_OPTIONS },
  ratio: { type: 'select', label: 'Picture shape', options: RATIO_OPTIONS },
  focusX: { type: 'number', label: 'Keep in view: from the left (0 to 100 %)', min: 0, max: 100 },
  focusY: { type: 'number', label: 'Keep in view: from the top (0 to 100 %)', min: 0, max: 100 },
};
