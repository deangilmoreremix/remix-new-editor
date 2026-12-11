/* global process, console */
// The thumbnail engine in a WebKit browser (WebKitGTK via WebKitWebDriver + MiniBrowser, under a virtual display).
//   xvfb-run -a node tests/e2e/thumbnail-demo/webkit.mjs --out /some/dir [--url http://localhost:3100]
// WebKitGTK is the WebKit engine that Safari is built on, but it is NOT Safari: Apple's Safari has its own media stack and
// release schedule. A pass here is evidence for the engine only. Needs the apt packages webkit2gtk-driver (and xvfb to run headless).
import fs from 'node:fs'; import { spawn } from 'node:child_process';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './webkit-out'); const URL_ = arg('url', 'http://localhost:3100'); const PORT = 4455; fs.mkdirSync(OUT, { recursive: true });
const driver = spawn('WebKitWebDriver', [`--port=${PORT}`], { stdio: 'ignore' });
const api = async (method, path, body) => { const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (j.value && j.value.error) throw new Error(`${j.value.error}: ${j.value.message}`); return j.value; };
for (let i = 0; i < 30; i++) { try { await fetch(`http://127.0.0.1:${PORT}/status`); break; } catch { await new Promise((r) => setTimeout(r, 300)); } }
let sid;
try {
  const s = await api('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
  sid = s.sessionId;
  await api('POST', `/session/${sid}/timeouts`, { script: 280000, pageLoad: 120000 });
  await api('POST', `/session/${sid}/url`, { url: `${URL_}/?dev#/thumbnail-demo` });
  const base = 'src/features/personalization/components/social-publishing/thumbnail/designer';
  const script = `const done = arguments[arguments.length - 1]; const base = ${JSON.stringify(base)};
  (async () => {
    const out = { ua: navigator.userAgent, features: { offscreenCanvas: typeof OffscreenCanvas !== 'undefined', worker: typeof Worker !== 'undefined', createImageBitmap: typeof createImageBitmap !== 'undefined', rvfc: 'requestVideoFrameCallback' in HTMLVideoElement.prototype, fontFace: typeof FontFace !== 'undefined', indexedDB: typeof indexedDB !== 'undefined', webCodecs: typeof VideoDecoder !== 'undefined' }, errors: [] };
    const hex = async (blob, n) => [...new Uint8Array(await blob.slice(0, n).arrayBuffer())].map((x) => x.toString(16).padStart(2, '0')).join('');
    try {
      const P = await import('/' + base + '/personalized/index.ts'); const A = await import('/' + base + '/designerAssets.ts'); const E = await import('/' + base + '/exportImage.ts'); const M = await import('/' + base + '/personalized/exportMedia.ts');
      await P.ensureTemplateFonts(); const measure = A.makeMeasure();
      const u = { p: '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg', s: '/landing-previews/app-window.jpg', l: '/icon-512.png' };
      const srcs = {}; const sizes = {}; for (const k of Object.values(u)) { srcs[k] = await A.loadImage(k); const z = A.naturalSize(srcs[k]); sizes[k] = { w: z.w, h: z.h }; }
      out.imagesLoaded = Object.keys(srcs).length;
      const data = { ...P.SAMPLE_DATA, isSample: false, firstName: 'Priya', lastName: 'Nair', fullName: 'Priya Nair', businessName: 'Nair Dental', website: 'https://nairdental.example', domain: 'nairdental.example', logoUrl: u.l, websiteShotUrl: u.s, presenterUrl: u.p, photoUrls: [u.s] };
      const all = P.TEMPLATES; out.templates = all.length; let ok = 0, bad = 0; const sig = { jpeg: 0, png: 0, webp: 0, webpFellBackTo: {} };
      for (const tpl of all) { try {
        const comp = P.compileThumbnail(tpl, data, { width: 1280, height: 720, measure, assetSizes: sizes });
        const j = await E.exportProject(comp.project, srcs, { format: 'image/jpeg', maxBytes: null, width: 600 }); if ((await hex(j.blob, 2)) === 'ffd8') sig.jpeg++;
        const p = await E.exportProject(comp.project, srcs, { format: 'image/png', maxBytes: null, width: 600 }); if ((await hex(p.blob, 4)) === '89504e47') sig.png++;
        const w = await E.exportProject(comp.project, srcs, { format: 'image/webp', maxBytes: null, width: 600 }); const wh = await hex(w.blob.slice(0, 12), 12);
        if (wh.startsWith('52494646') && wh.endsWith('57454250')) sig.webp++; else sig.webpFellBackTo[w.blob.type] = (sig.webpFellBackTo[w.blob.type] || 0) + 1;
        ok++; } catch (e) { bad++; out.errors.push(String(e && e.message || e)); } }
      out.stills = { ok, bad, ...sig };
      const comp = P.compileThumbnail(P.getTemplate('website-spotlight'), data, { width: 1280, height: 720, measure, assetSizes: sizes });
      const g = await M.exportGif(comp, srcs, await M.browserDeps(), {});
      out.gif = { signature: (await hex(g.gif, 6)) === '474946383961' ? 'GIF89a' : 'bad', frames: g.frames, bytes: g.bytes, fits: g.fits, width: g.settings.width, height: g.settings.height, stillIsJpeg: (await hex(g.still, 2)) === 'ffd8' };

    try {
      const V = await import('/' + base + '/personalized/videoFrames.ts'); const probe = document.createElement('video');
      out.video = { canPlayMp4: probe.canPlayType('video/mp4; codecs="avc1.42E01E"'), canPlayWebm: probe.canPlayType('video/webm; codecs="vp8"') };
      const src = await V.openFrameSource(${JSON.stringify(process.env.PROBE_VIDEO || '/thumbnail-tour/tour.mp4')}); const best = await V.extractBest(src, { count: 12, detectFaces: false });
      out.video.extracted = { duration: Math.round(src.duration), sampled: Object.keys(best.thumbs || {}).length, best: best.picks ? best.picks.length : undefined, rejected: best.rejected, note: best.note, facesChecked: best.facesChecked, thumbs: Object.keys(best.thumbs || {}).length, size: best.width + 'x' + best.height }; src.dispose();
    } catch (e) { out.video = Object.assign(out.video || {}, { error: String(e && e.message || e) }); }
    } catch (e) { out.errors.push('fatal: ' + String(e && e.message || e)); }
    done(out);
  })();`;
  const r = await api('POST', `/session/${sid}/execute/async`, { script, args: [] });
  fs.writeFileSync(`${OUT}/webkit.json`, JSON.stringify(r, null, 1)); console.log(JSON.stringify(r, null, 1));
  const good = r.templates === 30 && r.stills && r.stills.bad === 0 && r.stills.jpeg === 30 && r.stills.png === 30 && r.gif && r.gif.signature === 'GIF89a' && r.gif.frames > 1 && r.gif.fits === true && r.gif.stillIsJpeg === true && r.errors.length === 0
    // The engine evidence also needs the browser features it relies on and a best-frame run that actually extracted frames (set PROBE_VIDEO to a clip this browser can play).
    && !!(r.features && r.features.offscreenCanvas && r.features.worker && r.features.createImageBitmap) && !!(r.video && !r.video.error && r.video.extracted && r.video.extracted.sampled > 0);
  console.log(good ? 'PASS (WebKitGTK)' : 'FAIL (WebKitGTK)'); process.exitCode = good ? 0 : 1;
} catch (e) { console.log('ERROR', e.message); process.exitCode = 2; }
finally { try { if (sid) await api('DELETE', `/session/${sid}`); } catch {} driver.kill(); }
