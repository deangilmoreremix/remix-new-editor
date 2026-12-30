// "Check this page" box in the Video Pages studio (VP-042, 043, 044, 125, 130, 132, 134).
//   - data checks on the saved sections (the same checkPage the server runs before it lets a page go live): "Must fix" blocks publishing
//   - a rendered-page audit at phone width in a hidden frame: overflow, alt text, labels, headings, contrast, keyboard, motion
//   - every picture and video link is loaded once to find broken or insecure ones
//   - "Make a picture smaller": a picture from the owner's computer is re-encoded in the browser and offered as a download (never uploaded)
//   - "Speed measured in this browser": the browser's own timings, labelled as this device only
// Nothing is changed on the page by this box.
import { checkPage, auditDocument, mergeReports, criticalIssues } from '../../lib/landingPages/enhance/qualityGate.js';
import { probeAll, optimiseImage, measureDiagnostics, observeVitals, compareDiagnostics } from '../../lib/landingPages/enhance/performance.js';

const BTN = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';

/** Plain-language "what to do" for each rule. */
export const FIX_HINTS = Object.freeze({
  'empty-page': 'Add at least one section from the Design tab.',
  'broken-token': 'Open the section and fix or remove the {{ }} placeholder.',
  'rejected-asset': 'Replace or remove the picture you rejected.',
  'unreviewed-rights': 'Confirm you own or are licensed to use it, or swap it for your own.',
  'sample-content': 'Replace the made-up names, numbers or quotes with your own.',
  'form-consent': 'Add a short privacy line under the form.',
  'multiple-main-headings': 'Keep a single Hero section.',
  'horizontal-overflow': 'Shorten long words or shrink wide images so nothing scrolls sideways.',
  'element-overflow': 'Make that section narrower or let it wrap on small screens.',
  'img-alt-missing': 'Describe the picture in its alt text.',
  'multiple-h1': 'Use one main heading and make the others smaller headings.',
  'heading-skip': 'Use heading levels in order (1, 2, 3).',
  'insecure-asset': 'Use the https version of the link, or upload the file again so it gets a secure link.',
  'text-contrast': 'Pick a darker text or lighter background colour.',
  'low-resolution': 'Use a bigger version of the picture (at least 640 pixels wide for most uses).',
  'duplicate-picture': 'Keep one of the two pictures, or swap one for a different picture.',
  'positive-tabindex': 'Remove the tabindex number, or set it to 0.',
  'not-keyboard-reachable': 'Use a real button or link so keyboard users can reach it.',
  'focus-outline-removed': 'Keep the focus outline, or give a clear replacement such as a border or glow.',
  'video-no-controls': 'Turn on the video controls.',
  'iframe-title': 'Give the embedded frame a short title that says what it is.',
  'anchor-missing': 'Point the link at a section that exists, or remove it.',
  'form-no-submit': 'Add a send button to the form.',
  'choice-group-unnamed': 'Wrap the choices in a group with a visible question as its name.',
  'reduced-motion-missing': 'Add a prefers-reduced-motion rule that switches the animation off.',
  'text-clipped': 'Make the box taller or wider, or shorten the text.',
  'moving-content': 'Replace scrolling or blinking text with static text.',
  'autoplay-with-sound': 'Start the video muted, or add controls.',
  'placeholder-only-label': 'Add a visible label above the box.',
  'autocomplete-missing': 'Add an autocomplete hint such as email, tel or name.',
  'required-not-shown': 'Add a star or the word "required" to the label.',
  'blank-no-noopener': 'Add rel="noopener" to links that open a new tab.',
  'no-accessible-name': 'Give the link or button visible text or an aria-label.',
  'form-label': 'Add a label for the form box.',
  'img-broken': 'Replace the picture or upload it again.',
});

const SEV = Object.freeze({
  critical: { label: 'Must fix', cls: 'text-red-300' },
  warning: { label: 'Worth fixing', cls: 'text-amber-300' },
  info: { label: 'Tips', cls: 'text-sky-300' },
});
const IMG_KEY = /(image|img|photo|picture|poster|logo|avatar|thumb|cover|background|src)/i;
const VID_KEY = /video/i;
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Pure: the http(s) picture and video links found on the page (http ones are kept so they can be reported as not secure). */
export function collectAssets(data, page = {}) {
  const found = new Map();
  const add = (url, type) => { if (typeof url === 'string' && /^https?:\/\//i.test(url) && !found.has(url)) found.set(url, type); };
  add(page?.video_url, 'video'); add(page?.poster_url, 'image');
  const walk = (v, key = '', depth = 0) => {
    if (depth > 8 || v == null) return;
    if (typeof v === 'string') {
      if (/\.(mp4|webm|mov)(\?|#|$)/i.test(v) || VID_KEY.test(key)) add(v, 'video');
      else if (IMG_KEY.test(key) || /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(v)) add(v, 'image');
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, key, depth + 1)); return; }
    if (typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k, depth + 1));
  };
  walk(data);
  return [...found].map(([url, type]) => ({ url, type }));
}

/** Pure: the headline of a report. Only "Must fix" items block publishing. */
export function qualitySummary(report) {
  const issues = report?.issues || [];
  const critical = criticalIssues(issues);
  const warnings = issues.filter((i) => i.severity === 'warning');
  const info = issues.filter((i) => i.severity === 'info');
  const blocking = critical.length > 0;
  const text = blocking
    ? `${critical.length} problem${critical.length === 1 ? '' : 's'} to fix before publishing`
    : warnings.length ? `Ready to publish, with ${warnings.length} suggestion${warnings.length === 1 ? '' : 's'}` : 'All checks passed';
  return { total: issues.length, critical, warnings, info, blocking, canPublish: !blocking, text };
}

/**
 * Pure: the data checks for a page row. A classic template page (no `config.editor`) has no sections to check, so it reports nothing
 * (the same rule the server's publish gate applies).
 */
export function dataReport(page) {
  const config = page?.config || {};
  const puck = config.editor ?? config.puck;
  if (puck == null) return { issues: [], critical: [], warnings: [], ok: true };
  return checkPage({ puck, page: { video_url: page.video_url, poster_url: page.poster_url, title: page.title, samplesStrict: config.publish?.samplesOk === false }, templateId: config.template || '', imports: config.businessProfile?.assets || [], profile: config.businessProfile || null });
}

/**
 * Render the page's sections into a hidden frame at phone width and audit it with real layout. Resolves null when there is nothing to
 * render (a classic page) or the frame cannot be made. The frame is always removed.
 */
export async function auditRenderedPage(page, { width = 390, doc = document, mount, settleMs = 600 } = {}) {
  const data = page?.config?.editor ?? page?.config?.puck;
  if (!data || !doc?.body) return null;
  const frame = doc.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.title = 'Page check (hidden)';
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: `${width}px`, height: '900px', border: '0', visibility: 'hidden' });
  doc.body.appendChild(frame);
  let handle = null;
  try {
    const fdoc = frame.contentDocument;
    if (!fdoc) return null;
    fdoc.open(); fdoc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div></body></html>'); fdoc.close();
    doc.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => fdoc.head.appendChild(n.cloneNode(true)));
    const mountFn = mount || (await import('../../lib/landingPages/editor/mount.jsx')).mountEditablePage;
    handle = mountFn(fdoc.getElementById('root'), { page, data, tokens: {}, handlers: {}, preview: true });
    await new Promise((r) => setTimeout(r, settleMs));
    return auditDocument(fdoc, frame.contentWindow);
  } catch {
    return null;
  } finally {
    try { handle?.destroy?.(); } catch { /* ignore */ }
    frame.remove();
  }
}

const rank = { critical: 0, warning: 1, info: 2 };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {{ getPage: () => object, render?: (page: object) => Promise<object|null>, probe?: (items: object[]) => Promise<object>, optimise?: (file: File) => Promise<object>, measure?: () => object, vitals?: () => ({ snapshot: () => object, stop: () => void }) }} o
 * @returns {HTMLElement & { run: () => Promise<void> }}
 */
export function qualityPanel({ getPage, render = (page) => auditRenderedPage(page), probe = (items) => probeAll(items, { limit: 4 }), optimise = (file) => optimiseImage(file), measure = () => measureDiagnostics(), vitals = () => observeVitals() }) {
  const box = el('details', 'rounded-lg border border-white/10 p-3 text-xs');
  box.dataset.qualityPanel = '';
  const sum = el('summary', 'cursor-pointer min-h-[44px] flex items-center font-bold text-white', 'Check this page');
  const inner = el('div', 'mt-2 flex flex-col gap-3');
  box.append(sum, inner);

  const head = el('div', 'flex items-center justify-between gap-2');
  const status = el('p', 'font-bold text-sm text-white'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.dataset.qualitySummary = '';
  const again = el('button', BTN, 'Check page'); again.type = 'button';
  head.append(status, again);
  const issuesBox = el('div', 'flex flex-col gap-2'); issuesBox.dataset.qualityIssues = '';
  const assetsBox = el('div', 'rounded-lg border border-white/10 p-2 flex flex-col gap-1'); assetsBox.dataset.qualityAssets = '';
  const optBox = el('div', 'rounded-lg border border-white/10 p-2 flex flex-col gap-1');
  const speedBox = el('div', 'rounded-lg border border-white/10 p-2 flex flex-col gap-1');
  inner.append(head, issuesBox, assetsBox, optBox, speedBox);

  // ---- picture optimiser
  optBox.append(el('p', 'font-bold text-white', 'Make a picture smaller'), el('p', 'text-secondary', 'Pick a picture from your computer. Nothing changes on the page: download the smaller copy and upload it yourself.'));
  const file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.setAttribute('aria-label', 'Optimise image'); file.dataset.optimiseInput = '';
  // The chooser is not part of the page until it is opened (a hidden file box in the window would be mistaken for the CSV box of the Contacts tab).
  const choose = el('button', BTN, 'Choose a picture'); choose.type = 'button'; choose.dataset.optimiseChoose = '';
  choose.addEventListener('click', () => file.click());
  const optOut = el('div', 'text-white/80'); optOut.dataset.optimiseResult = '';
  let optUrl = '';
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; if (!f) return;
    if (optUrl) { URL.revokeObjectURL(optUrl); optUrl = ''; }
    optOut.textContent = 'Working…';
    try {
      const r = await optimise(f);
      if (r?.changed && r.blob) {
        optUrl = URL.createObjectURL(r.blob);
        const a = el('a', 'text-primary underline', 'Download smaller copy'); a.href = optUrl;
        a.download = `${f.name.replace(/\.[^.]+$/, '')}${r.type === 'image/webp' ? '.webp' : r.type === 'image/png' ? '.png' : '.jpg'}`;
        optOut.replaceChildren(el('p', '', `${f.name}: ${kb(f.size)} to ${kb(r.blob.size)} (${r.width} x ${r.height})`), a);
      } else {
        const why = r?.reason === 'not-smaller' ? 'it is already small' : r?.reason === 'cors' ? 'the browser could not read it' : 'could not be improved here';
        optOut.textContent = `${f.name}: kept as is (${why}).`;
      }
    } catch { optOut.textContent = `${f.name}: could not be read.`; }
    file.value = '';
  });
  optBox.append(choose, optOut);

  // ---- speed
  speedBox.append(el('p', 'font-bold text-white', 'Speed measured in this browser'));
  const measureBtn = el('button', BTN, 'Measure'); measureBtn.type = 'button';
  const diagOut = el('div', 'text-white/80'); diagOut.dataset.diagnostics = '';
  let watcher = null; let prevDiag = null; let lastDiag = null;
  const RATE = { good: 'good', 'needs-improvement': 'could be better', poor: 'slow' };
  measureBtn.addEventListener('click', () => {
    if (!watcher) { try { watcher = vitals(); } catch { watcher = null; } }
    const d = measure(); const v = watcher?.snapshot?.();
    const lcp = v?.lcp ?? d.lcp; const cls = v?.cls ?? d.cls;
    const limitations = (d.limitations || []).filter((l) => !(lcp != null && /Largest-paint/.test(l)) && !(cls != null && /Layout-shift/.test(l)));
    if (v && v.inp == null) limitations.push(v.unsupported?.includes('event') ? 'Interaction timing (INP) is not reported by this browser.' : 'Interaction timing (INP) appears after you click or type on the page.');
    prevDiag = lastDiag; lastDiag = { ...d, lcp, cls, inp: v?.inp ?? null, ratings: v?.ratings || {}, limitations };
    const rows = [];
    if (lastDiag.navigation) rows.push(['Page loaded in', `${lastDiag.navigation.load} ms`], ['Server first byte', `${lastDiag.navigation.ttfb} ms`]);
    if (lastDiag.paint?.['first-contentful-paint'] != null) rows.push(['First content shown', `${lastDiag.paint['first-contentful-paint']} ms`]);
    if (lastDiag.lcp != null) rows.push(['Largest content shown', `${lastDiag.lcp} ms${lastDiag.ratings.lcp ? ` (${RATE[lastDiag.ratings.lcp]})` : ''}`]);
    if (lastDiag.cls != null) rows.push(['Layout shift', `${lastDiag.cls}`]);
    if (lastDiag.inp != null) rows.push(['Slowest reaction to a click', `${lastDiag.inp} ms`]);
    if (lastDiag.resources?.count) rows.push(['Files loaded', `${lastDiag.resources.count}${lastDiag.resources.bytes ? ` (${kb(lastDiag.resources.bytes)})` : ''}`]);
    const dl = el('dl', 'grid grid-cols-2 gap-x-3 gap-y-1');
    rows.forEach(([k, val]) => { dl.append(el('dt', 'text-secondary', k), el('dd', '', val)); });
    const out = [dl];
    if (prevDiag) {
      const moved = Object.entries(compareDiagnostics(prevDiag, lastDiag)).filter(([, c]) => c.delta !== null && c.delta !== 0);
      if (moved.length) { const ch = el('ul', 'mt-1 list-disc pl-4'); ch.setAttribute('aria-label', 'Changes since the last measurement'); moved.forEach(([k, c]) => ch.append(el('li', '', `${k}: ${c.before} to ${c.after}`))); out.push(ch); }
    }
    if (limitations.length) { const ul = el('ul', 'mt-1 list-disc pl-4 text-secondary'); limitations.forEach((l) => ul.append(el('li', '', l))); out.push(ul); }
    out.push(el('p', 'text-secondary', 'These numbers describe the editor page on your device and connection, not what every visitor will see.'));
    diagOut.replaceChildren(...out);
  });
  speedBox.append(measureBtn, diagOut);

  // ---- the checks
  let seq = 0;
  async function run() {
    const my = ++seq;
    again.disabled = true; status.textContent = 'Checking…';
    const page = getPage();
    const base = dataReport(page);
    let report = base;
    try { const rendered = await render(page); if (rendered) report = mergeReports(base, rendered); } catch { report = base; }
    if (my !== seq) return;
    const s = qualitySummary(report);
    status.textContent = s.text; status.className = `font-bold text-sm ${s.blocking ? 'text-red-300' : 'text-emerald-300'}`;
    issuesBox.replaceChildren();
    (['critical', 'warning', 'info']).forEach((sev) => {
      const items = (report.issues || []).filter((i) => i.severity === sev).sort((a, b) => rank[a.severity] - rank[b.severity]);
      if (!items.length) return;
      const g = el('div', 'rounded-lg border border-white/10 p-2'); g.dataset.severity = sev;
      g.append(el('h3', `font-bold ${SEV[sev].cls}`, `${SEV[sev].label} (${items.length})`));
      const ul = el('ul', 'mt-1 flex flex-col gap-1');
      items.forEach((i) => {
        const li = el('li', 'text-white/80'); li.append(el('p', '', i.message));
        const hint = FIX_HINTS[i.rule] || i.fix; if (hint) li.append(el('p', 'text-secondary', `How to fix: ${hint}`));
        ul.append(li);
      });
      g.append(ul); issuesBox.append(g);
    });
    // broken pictures and videos
    const assets = collectAssets(page?.config?.editor ?? page?.config?.puck, page);
    assetsBox.replaceChildren(el('p', 'font-bold text-white', 'Pictures and videos'));
    if (!assets.length) assetsBox.append(el('p', 'text-secondary', 'No picture or video links to check.'));
    else {
      const probing = el('p', 'text-secondary', 'Checking that each file loads…'); assetsBox.append(probing);
      try {
        const res = await probe(assets);
        if (my !== seq) return;
        probing.remove();
        const broken = assets.filter((a) => res[a.url] && !res[a.url].ok);
        if (!broken.length) assetsBox.append(el('p', 'text-emerald-300', 'Every picture and video loads.'));
        else {
          const ul = el('ul', 'flex flex-col gap-1'); ul.dataset.brokenAssets = '';
          broken.forEach((b) => ul.append(el('li', 'text-red-300 break-all', `${res[b.url].status === 'blocked' ? 'Not a secure (https) link' : res[b.url].status === 'timeout' ? 'Took too long to load' : 'Does not load'}: ${b.url}`)));
          assetsBox.append(ul);
        }
      } catch { probing.textContent = 'Could not check the files.'; }
    }
    again.disabled = false;
  }
  again.addEventListener('click', () => { void run(); });
  box.addEventListener('toggle', () => { if (box.open && !status.textContent) void run(); else if (!box.open) { watcher?.stop?.(); watcher = null; } });
  box.run = run;
  box.optimiseInput = file;   // the picture chooser, kept out of the page until opened (tests drive it directly)
  return box;
}
