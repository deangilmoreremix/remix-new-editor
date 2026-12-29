/**
 * Thumbnail of a built preview.
 *
 * SECURITY: a project's code is not the visitor's own. Owners can add other people to a project, so opening one can run a stranger's code. It runs
 * here in a frame WITHOUT allow-same-origin (an origin of its own: no session, no storage, no access to this page), and because this page then
 * cannot read the frame either, the picture is taken inside the frame and posted out. Never add allow-same-origin to that sandbox.
 * What comes back is untrusted: only a PNG of the expected size is accepted, and it is redrawn here before it is used.
 */
const CAPTURE_WIDTH = 1280
const CAPTURE_HEIGHT = 800
const SCALE = 0.5
const OUT_WIDTH = CAPTURE_WIDTH * SCALE
const OUT_HEIGHT = CAPTURE_HEIGHT * SCALE
const MAX_BYTES = 4 * 1024 * 1024 // an uncompressed 640x400 picture is 1 MB
const TIMEOUT_MS = 20000

/** True for a PNG file whose header says exactly width x height. */
export function isPngOfSize(data: unknown, width: number, height: number): data is ArrayBuffer {
  if (!(data instanceof ArrayBuffer) || data.byteLength < 33 || data.byteLength > MAX_BYTES) return false
  const v = new DataView(data)
  return (
    v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(12) === 0x49484452 && // IHDR
    v.getUint32(16) === width && v.getUint32(20) === height
  )
}

/**
 * Runs inside the frame. The page is copied into an SVG foreignObject and that is drawn on a canvas: html2canvas needs to reach into a second
 * frame, which an opaque origin cannot. An SVG picture loads nothing by itself, so pictures and fonts are fetched here and written into it.
 */
function buildCaptureScript(waitMs: number): string {
  return `<script>
(function(){
  var W=${CAPTURE_WIDTH}, H=${CAPTURE_HEIGHT}, S=${SCALE}, XH='http://www.w3.org/1999/xhtml';
  var assets={}, budget=12*1024*1024;

  function done(png){ parent.postMessage({ __bloomShot:'png', png:png }, '*'); }
  function within(p, ms, fallback){ return Promise.race([p, new Promise(function(r){ setTimeout(function(){ r(fallback); }, ms); })]); }
  // The address as a data: URL, or '' when it cannot be read (then that picture is left out).
  function asData(url){
    if (/^data:/i.test(url)) return Promise.resolve(url);
    if (!/^(https?|blob):/i.test(url)) return Promise.resolve('');
    return assets[url] = assets[url] || within(fetch(url, { credentials:'omit' }).then(function(r){ return r.ok ? r.blob() : null; }).then(function(b){
      if (!b || b.size > budget) return '';
      budget -= b.size;
      return new Promise(function(res){ var f=new FileReader(); f.onload=function(){ res(f.result); }; f.onerror=function(){ res(''); }; f.readAsDataURL(b); });
    }).catch(function(){ return ''; }), 5000, '');
  }
  function absolute(url, base){ try { return new URL(url, base).href; } catch(e){ return ''; } }
  function inlineUrls(css, base){
    var found=[], re=/url\\(\\s*(?:"([^"]*)"|'([^']*)'|([^)"'\\s]+))\\s*\\)/g, m;
    while ((m = re.exec(css))) found.push(m);
    return Promise.all(found.map(function(f){
      var raw=f[1]||f[2]||f[3]||'';
      return raw.charAt(0)==='#' ? f[0] : asData(absolute(raw, base)).then(function(d){ return d ? 'url("'+d+'")' : 'url("data:,")'; });
    })).then(function(urls){ var i=0; return css.replace(re, function(){ return urls[i++]; }); });
  }
  function rulesOf(sheet){ return [].slice.call(sheet.cssRules).map(function(r){
    if (r.type===3) { try { return r.styleSheet ? rulesOf(r.styleSheet) : ''; } catch(e){ return ''; } }
    return r.cssText;
  }).join('\\n'); }
  function sheetCss(sheet){
    if (sheet.disabled) return Promise.resolve('');
    var base=sheet.href||document.baseURI, text;
    try { text=rulesOf(sheet); } catch(e){ text=null; }
    var css = text!==null ? Promise.resolve(text) : within(fetch(sheet.href, { credentials:'omit' }).then(function(r){ return r.ok ? r.text() : ''; }).catch(function(){ return ''; }), 5000, '');
    return css.then(function(t){
      if (sheet.media && sheet.media.mediaText) t='@media '+sheet.media.mediaText+'{'+t+'}';
      return inlineUrls(t, base);
    });
  }

  function capture(){
    var html=document.documentElement, body=document.body, jobs=[];
    var copy=html.cloneNode(true);
    var live=[html].concat([].slice.call(html.querySelectorAll('*'))), kept=[copy].concat([].slice.call(copy.querySelectorAll('*')));

    // Animations would start again in the copy: end them and freeze what they show then (endless ones: what they show now).
    (document.getAnimations ? document.getAnimations() : []).forEach(function(a){
      var t=a.effect && a.effect.target, i=t && !a.effect.pseudoElement ? live.indexOf(t) : -1; if (i<0) return;
      try { a.finish(); } catch(e){}
      var now=getComputedStyle(t), props={};
      a.effect.getKeyframes().forEach(function(k){ Object.keys(k).forEach(function(p){ if (!/^(offset|computedOffset|easing|composite)$/.test(p)) props[p]=now[p]; }); });
      Object.keys(props).forEach(function(p){ if (typeof props[p]==='string') { try { kept[i].style.setProperty(p.replace(/[A-Z]/g, function(c){ return '-'+c.toLowerCase(); }), props[p], 'important'); } catch(e){} } });
    });

    function box(el, node, src){   // a picture of the same size in place of something that cannot be copied
      var img=document.createElement('img'), cs=getComputedStyle(el);
      [].slice.call(node.attributes).forEach(function(a){ if (a.name==='class'||a.name==='style'||a.name==='id') img.setAttribute(a.name, a.value); });
      // Rules written for the element's tag (canvas, video, iframe) no longer match the picture: keep where and how it was laid out.
      ['display','position','top','right','bottom','left','float','margin','padding','border','border-radius','box-sizing','transform','transform-origin','z-index','opacity','filter','align-self','justify-self','flex','grid-area','vertical-align','object-fit','object-position'].forEach(function(p){ img.style.setProperty(p, cs.getPropertyValue(p)); });
      img.style.width=cs.width; img.style.height=cs.height;
      if (src) img.setAttribute('src', src);
      node.replaceWith(img);
    }
    live.forEach(function(el, i){
      var node=kept[i], tag=el.localName;
      if (/^(script|noscript|template|link|style|base|meta|title)$/.test(tag)) { if (node.parentNode) node.remove(); return; }
      if (tag==='img') {
        ['srcset','sizes','loading','crossorigin'].forEach(function(a){ node.removeAttribute(a); });
        var cs=getComputedStyle(el); if (cs.width!=='auto') { node.style.width=cs.width; node.style.height=cs.height; }
        var from=el.currentSrc||el.src; node.removeAttribute('src');
        if (from) jobs.push(asData(from).then(function(d){ if (d) node.setAttribute('src', d); else node.style.backgroundColor='rgba(128,128,128,.25)'; }));
      } else if (tag==='source') { if (node.parentNode) node.remove(); }
      else if (tag==='canvas' || tag==='video') {
        var pic='';
        try { var c=el; if (tag==='video') { c=document.createElement('canvas'); c.width=el.videoWidth; c.height=el.videoHeight; c.getContext('2d').drawImage(el,0,0); } if (c.width && c.height) pic=c.toDataURL(); } catch(e){}
        if (pic || !el.poster) box(el, node, pic); else jobs.push(asData(el.poster).then(function(d){ box(el, node, d); }));
      } else if (/^(iframe|object|embed)$/.test(tag)) box(el, node, '');
      else if (tag==='input') { if (el.type!=='password' && el.type!=='file') node.setAttribute('value', el.value); if (el.checked) node.setAttribute('checked',''); else node.removeAttribute('checked'); }
      else if (tag==='textarea') node.textContent=el.value;
      else if (tag==='image' && el.href && el.href.baseVal) jobs.push(asData(absolute(el.href.baseVal, document.baseURI)).then(function(d){ node.removeAttribute('xlink:href'); node.setAttribute('href', d||'data:,'); }));
      var inline=node.getAttribute && node.getAttribute('style');
      if (inline && inline.indexOf('url(')>=0) jobs.push(inlineUrls(inline, document.baseURI).then(function(s){ node.setAttribute('style', s); }));
    });

    var sheets=[].slice.call(document.styleSheets).concat([].slice.call(document.adoptedStyleSheets||[]));
    var css=Promise.all(sheets.map(sheetCss)).then(function(all){ return all.join('\\n').replace(/:root\\b/g, 'html'); });   // in the copy the root is the svg
    var clear='rgba(0, 0, 0, 0)', bg=getComputedStyle(html).backgroundColor, from='html'; if (bg===clear) { bg=getComputedStyle(body).backgroundColor; from='body'; } if (bg===clear) bg='#ffffff';

    return Promise.all([css].concat(jobs)).then(function(r){
      var head=copy.querySelector('head') || copy.insertBefore(document.createElement('head'), copy.firstChild), style=document.createElement('style');
      style.textContent='html,body{display:block;min-height:'+H+'px}\\n'+r[0]+'\\nhtml{width:'+W+'px}head{display:none}*,*::before,*::after{animation:none!important;transition:none!important}'+from+'{background-color:transparent!important}';   // painted once, on the canvas
      head.appendChild(style); copy.setAttribute('xmlns', XH);
      var xml=new XMLSerializer().serializeToString(copy).replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\ufffe\\uffff]/g, '');
      var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'"><foreignObject x="0" y="0" width="'+W+'" height="'+H+'">'+xml+'</foreignObject></svg>';
      var pic=new Image();
      return new Promise(function(res, rej){ pic.onload=res; pic.onerror=function(){ rej(new Error('picture')); }; pic.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); })
        .then(function(){ return new Promise(function(res){ setTimeout(res, 100); }); })
        .then(function(){
          var c=document.createElement('canvas'); c.width=W*S; c.height=H*S; var g=c.getContext('2d');
          g.fillStyle='#ffffff'; g.fillRect(0,0,c.width,c.height); g.fillStyle=bg; g.fillRect(0,0,c.width,c.height); g.drawImage(pic,0,0,c.width,c.height);
          return new Promise(function(res){ c.toBlob(res,'image/png'); });
        }).then(function(b){ return b.arrayBuffer(); });
    });
  }
  // Give React time to mount and render components.
  function start(){ setTimeout(function(){ Promise.resolve().then(capture).then(done, function(){ done(null); }); }, ${waitMs}); }
  if (document.readyState==='complete') start(); else window.addEventListener('load', start);
})();
</script>`
}

/** Redraws the picture, so that what is uploaded is a file this page made and not bytes the project chose. */
async function redraw(png: ArrayBuffer): Promise<Blob | null> {
  const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }))
  const canvas = document.createElement('canvas')
  canvas.width = OUT_WIDTH
  canvas.height = OUT_HEIGHT
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

export async function capturePreviewThumbnail(html: string): Promise<Blob | null> {
  const iframe = document.createElement('iframe')
  // Invisible to people but not off screen or opacity 0: browsers all but stop animations in such a frame, and entrances would never appear.
  iframe.style.cssText = `position:fixed;top:0;left:0;width:${CAPTURE_WIDTH}px;height:${CAPTURE_HEIGHT}px;border:none;opacity:0.001;pointer-events:none;`
  iframe.setAttribute('sandbox', 'allow-scripts')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.tabIndex = -1

  let onMessage: (e: MessageEvent) => void = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const data = await new Promise<unknown>((resolve) => {
      onMessage = (e) => {
        if (e.source !== iframe.contentWindow || e.data?.__bloomShot !== 'png') return
        resolve(e.data.png)
      }
      window.addEventListener('message', onMessage)
      timer = setTimeout(() => resolve(null), TIMEOUT_MS)
      const script = buildCaptureScript(2500)
      iframe.srcdoc = html.includes('<head>') ? html.replace('<head>', () => `<head>\n${script}`) : `${script}\n${html}`
      document.body.appendChild(iframe)
    })
    if (!isPngOfSize(data, OUT_WIDTH, OUT_HEIGHT)) return null
    return await redraw(data)
  } catch (err) {
    console.warn('Preview screenshot failed:', err)
    return null
  } finally {
    clearTimeout(timer)
    window.removeEventListener('message', onMessage)
    iframe.remove()
  }
}
