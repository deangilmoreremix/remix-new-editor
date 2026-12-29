/**
 * Provider adapters for embedded videos (VP-007). Each one hides a provider's own player API behind the same small handle:
 *
 *   createEmbedPlayer({ embed, container, win, doc, startAt, events, title }) -> Promise<{ play, pause, seek, destroy }>
 *   events: { onReady, onPlay, onPause, onEnded, onTime(seconds, duration), onError(reason) }
 *
 * Nothing here runs before the visitor pressed play: this module is imported by the component, but no script is requested and no
 * iframe exists until createEmbedPlayer is called. The iframe address is always embedPlayerSrc(embed) (provider + id on an
 * allow-listed origin) and is checked again with isAllowedEmbedSrc before it is attached.
 *
 *   YouTube  the YouTube IFrame Player API (https://www.youtube.com/iframe_api), loaded now, player built with the privacy host
 *   Vimeo    the documented postMessage protocol of player.vimeo.com spoken directly (no package: the player.js library is not needed)
 *   Wistia   the iframe API of E-v1.js (https://fast.wistia.net/assets/external/E-v1.js), loaded now INSIDE an isolated frame together with the
 *            player, never in the page: a Wistia video can carry plugin scripts its owner chose, and E-v1.js runs those in the document that
 *            loads it. The page's author picks the video, and the page shares the site's origin with every signed-in visitor.
 */
import { EMBED_ORIGINS, EMBED_SCRIPTS, embedPlayerSrc, isAllowedEmbedSrc } from '../enhance/embedProviders.js';

const noop = () => {};
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

/** Adds one provider script once; resolves when it has loaded. Only the two script addresses of embedProviders are ever requested. */
function loadScript(doc, src) {
  if (!Object.values(EMBED_SCRIPTS).includes(src)) return Promise.reject(new Error('script not allowed'));
  const existing = [...doc.querySelectorAll('script[data-vp-embed]')].find((s) => s.getAttribute('data-vp-embed') === src);
  if (existing?.getAttribute('data-vp-state') === 'loaded') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = existing || doc.createElement('script');
    s.addEventListener('load', () => { s.setAttribute('data-vp-state', 'loaded'); resolve(); }, { once: true });
    s.addEventListener('error', () => { s.remove(); reject(new Error('script blocked')); }, { once: true });
    if (!existing) { s.async = true; s.src = src; s.setAttribute('data-vp-embed', src); doc.head.appendChild(s); }
  });
}

function makeIframe(doc, embed, { title, startAt = 0, origin = '' }) {
  const src = embedPlayerSrc(embed, { start: startAt, origin });
  if (!src || !isAllowedEmbedSrc(src)) return null;
  const f = doc.createElement('iframe');
  f.src = src;
  f.title = String(title || 'Video').slice(0, 120);
  f.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
  f.setAttribute('allowfullscreen', '');
  f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  f.setAttribute('frameborder', '0');
  f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
  return f;
}

// ------------------------------------------------------------------------------------------------------------- YouTube
const YT_REFUSED = new Set([101, 150, 153]);   // the owner of the video does not allow it to be embedded (153: the page sent no referrer)

function loadYouTubeApi(win, doc) {
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (win.__vpYouTubeApi) return win.__vpYouTubeApi;
  win.__vpYouTubeApi = new Promise((resolve, reject) => {
    const previous = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => { try { if (typeof previous === 'function') previous(); } catch { /* the other listener's problem */ } resolve(win.YT); };
    loadScript(doc, EMBED_SCRIPTS.youtube).catch((e) => { win.__vpYouTubeApi = null; reject(e); });
  });
  return win.__vpYouTubeApi;
}

async function createYouTube({ embed, container, win, doc, startAt, events }) {
  const YT = await loadYouTubeApi(win, doc);
  if (!YT?.Player) throw new Error('YouTube API missing');
  return new Promise((resolve, reject) => {
    const holder = doc.createElement('div');
    container.appendChild(holder);
    let player = null; let poll = null; let dead = false; let settled = false;
    const stopPoll = () => { if (poll) { clearInterval(poll); poll = null; } };
    const tick = () => { try { events.onTime(num(player.getCurrentTime()), num(player.getDuration())); } catch { /* player gone */ } };
    const handle = {
      play: () => { try { player.playVideo(); } catch { /* not ready */ } },
      pause: () => { try { player.pauseVideo(); } catch { /* not ready */ } },
      seek: (t) => { try { player.seekTo(num(t), true); } catch { /* not ready */ } },
      destroy: () => { dead = true; stopPoll(); try { player?.destroy?.(); } catch { /* gone */ } holder.remove(); container.querySelectorAll('iframe').forEach((f) => f.remove()); },
    };
    const fail = (why) => { if (dead) return; if (!settled) { settled = true; reject(new Error(why)); } else events.onError(why); };
    try {
      player = new YT.Player(holder, {
        host: EMBED_ORIGINS.youtube, videoId: embed.id, width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, enablejsapi: 1, origin: win.location.origin, ...(startAt > 0 ? { start: Math.floor(startAt) } : {}) },
        events: {
          onReady: () => {
            if (dead) return;
            const f = container.querySelector('iframe');
            if (!f || !isAllowedEmbedSrc(f.src)) { handle.destroy(); fail('youtube-bad-frame'); return; }   // never a frame that is not the allow-listed player
            f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
            settled = true; resolve(handle); events.onReady();
          },
          onStateChange: (e) => {
            if (dead) return;
            const s = e?.data;
            if (s === 1) { events.onPlay(); stopPoll(); poll = setInterval(tick, 250); tick(); }
            else if (s === 2) { stopPoll(); tick(); events.onPause(); }
            else if (s === 0) { stopPoll(); tick(); events.onEnded(); }
          },
          onError: (e) => fail(`youtube-${YT_REFUSED.has(Number(e?.data)) ? 'refused' : 'error'}-${Number(e?.data) || 0}`),
        },
      });
    } catch { fail('youtube-start'); }
  });
}

// ---------------------------------------------------------------------------------------------------------------- Vimeo
function createVimeo({ embed, container, win, doc, startAt, events, title }) {
  return new Promise((resolve, reject) => {
    const frame = makeIframe(doc, embed, { title, startAt });
    if (!frame) { reject(new Error('vimeo-bad-src')); return; }
    const origin = EMBED_ORIGINS.vimeo;
    let ready = false; let dead = false; let ended = false;
    const post = (method, value) => { try { frame.contentWindow?.postMessage(JSON.stringify(value === undefined ? { method } : { method, value }), origin); } catch { /* frame gone */ } };
    const handle = {
      play: () => post('play'),
      pause: () => post('pause'),
      seek: (t) => post('setCurrentTime', num(t)),
      destroy: () => { dead = true; win.removeEventListener('message', onMessage); frame.remove(); },
    };
    const becomeReady = () => {
      if (ready || dead) return;
      ready = true;
      ['play', 'pause', 'ended', 'finish', 'timeupdate', 'playProgress', 'error'].forEach((name) => post('addEventListener', name));
      resolve(handle); events.onReady();
    };
    function onMessage(e) {
      if (dead || e.origin !== origin || e.source !== frame.contentWindow) return;   // only this player, only its origin
      let d = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      if (!d || typeof d !== 'object') return;
      const kind = d.event || d.method;
      if (kind === 'ready' || kind === 'ping') { becomeReady(); return; }
      if (!ready) return;
      if (kind === 'play') { ended = false; events.onPlay(); }
      else if (kind === 'pause') events.onPause();
      else if (kind === 'ended' || kind === 'finish') { if (!ended) { ended = true; events.onEnded(); } }
      else if (kind === 'timeupdate' || kind === 'playProgress') events.onTime(num(d.data?.seconds), num(d.data?.duration));
      else if (kind === 'error') { const name = String(d.data?.name || d.data?.message || 'error').replace(/[^\w-]/g, '').slice(0, 30); events.onError(`vimeo-${name}`); }
    }
    win.addEventListener('message', onMessage);
    frame.addEventListener('load', () => post('ping'));
    container.appendChild(frame);
  });
}

// --------------------------------------------------------------------------------------------------------------- Wistia
const attr = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The isolated document: Wistia's player, E-v1.js and a bridge that only passes play, pause and time on. `id` and `src` are already checked. */
export const wistiaFrameHtml = ({ id, src, title }) => `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style>
<iframe class="wistia_embed" name="wistia_embed" src="${attr(src)}" title="${attr(title)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>
<script>(function(){
var video=null,send=function(name,a,b){parent.postMessage({svWistia:name,a:a,b:b},'*')};
window._wq=[{id:"${attr(id)}",onReady:function(v){video=v;
var dur=function(){try{return v.duration()}catch(e){return 0}};
v.bind('play',function(){send('play')});v.bind('pause',function(){send('pause')});v.bind('end',function(){send('end')});v.bind('timechange',function(t){send('time',t,dur())});send('ready')}}];
addEventListener('message',function(e){if(e.source!==parent||!video||!e.data)return;var c=e.data.svWistiaDo;try{if(c==='play')video.play();else if(c==='pause')video.pause();else if(c==='seek')video.time(Number(e.data.a)||0)}catch(err){}});
})();</script><script async src="${EMBED_SCRIPTS.wistia}" onerror="parent.postMessage({svWistia:'blocked'},'*')"></script>`;

function createWistia({ embed, container, win, doc, startAt, events, title }) {
  return new Promise((resolve, reject) => {
    const src = embedPlayerSrc(embed, { start: startAt });
    if (!src || !isAllowedEmbedSrc(src)) { reject(new Error('wistia-bad-src')); return; }
    const name = String(title || 'Video').slice(0, 120);
    const frame = doc.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-presentation');   // an opaque origin: never add allow-same-origin
    frame.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('data-embed-isolated', 'wistia');
    frame.title = name;
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    let ready = false; let dead = false;
    const post = (what, a) => { try { frame.contentWindow?.postMessage({ svWistiaDo: what, a }, '*'); } catch { /* frame gone */ } };   // opaque origin: there is none to address
    const handle = {
      play: () => post('play'),
      pause: () => post('pause'),
      seek: (t) => post('seek', num(t)),
      destroy: () => { dead = true; win.removeEventListener('message', onMessage); frame.remove(); },
    };
    function onMessage(e) {
      if (dead || !frame.contentWindow || e.source !== frame.contentWindow || !e.data || typeof e.data !== 'object') return;   // only this frame; what it says is only ever an event name and two numbers
      const { svWistia: what, a, b } = e.data;
      if (what === 'blocked' && !ready) { handle.destroy(); reject(new Error('script blocked')); return; }
      if (what === 'ready' && !ready) { ready = true; resolve(handle); events.onReady(); return; }
      if (!ready) return;
      if (what === 'play') events.onPlay();
      else if (what === 'pause') events.onPause();
      else if (what === 'end') events.onEnded();
      else if (what === 'time') events.onTime(num(a), num(b));
    }
    win.addEventListener('message', onMessage);
    frame.srcdoc = wistiaFrameHtml({ id: embed.id, src, title: name });
    container.appendChild(frame);
  });
}

/** @returns {Promise<{ play:()=>void, pause:()=>void, seek:(t:number)=>void, destroy:()=>void }>} rejects when the provider cannot start. */
export function createEmbedPlayer({ embed, container, win = globalThis.window, doc = globalThis.document, startAt = 0, title = '', events = {} }) {
  const ev = { onReady: noop, onPlay: noop, onPause: noop, onEnded: noop, onTime: noop, onError: noop, ...events };
  const args = { embed, container, win, doc, startAt: num(startAt), events: ev, title };
  try {
    if (embed?.provider === 'youtube') return createYouTube(args);
    if (embed?.provider === 'vimeo') return createVimeo(args);
    if (embed?.provider === 'wistia') return createWistia(args);
  } catch (e) { return Promise.reject(e); }
  return Promise.reject(new Error('unsupported provider'));
}
