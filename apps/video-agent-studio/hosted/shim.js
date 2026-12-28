// Run by gate.mjs at the top of every editor page, before the editor's own scripts. A plain script, not a module: the gate inlines
// this file and calls smartcutShim(). `user` is who opened the tab; `siteOrigins` are the sites that may frame the editor.
function smartcutShim(window, { user, siteOrigins }) {
  const { location, document } = window;
  const INPUT_EVERY_MS = 30_000;
  const POLL_MS = 10_000;
  // An encoder that gets no frame for this long is taken for one that was never closed.
  const ENCODER_IDLE_MS = 5 * 60_000;

  const tell = (message) => {
    if (!window.parent || window.parent === window) return;
    for (const origin of siteOrigins) window.parent.postMessage(message, origin);
  };

  // The site cannot see input inside the frame, and pauses the editor when there is none.
  let toldAt = -Infinity;
  const active = () => {
    const now = window.Date.now();
    if (now - toldAt < INPUT_EVERY_MS) return;
    toldAt = now;
    tell({ type: 'smartcut.active' });
  };
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
    window.addEventListener(type, active, { capture: true, passive: true });
  }

  // Exports and uploads: requests still in flight, server render jobs, and encoders of an export rendered here in the browser.
  const pending = new Set();
  const jobs = new Set();
  const encoders = new Map(); // encoder -> when it was last used
  let busy = false;
  let timer = null;
  const update = () => {
    for (const [encoder, usedAt] of encoders) {
      if (encoder.state === 'closed' || window.Date.now() - usedAt > ENCODER_IDLE_MS) encoders.delete(encoder);
    }
    const now = pending.size > 0 || jobs.size > 0 || [...encoders.keys()].some((encoder) => encoder.state === 'configured');
    if (now !== busy) {
      busy = now;
      tell({ type: 'smartcut.busy', busy });
    }
    // Nothing reports the end of a job the page is not asking about, or of an encoder that failed, so look.
    const watch = jobs.size > 0 || encoders.size > 0;
    if (watch && timer === null) timer = window.setInterval(look, POLL_MS);
    if (!watch && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
  window.addEventListener('pagehide', () => {
    if (!busy) return;
    busy = false;
    tell({ type: 'smartcut.busy', busy });
  });

  let reloading = false;
  let asked = false;
  /** What the gate, and only the gate, says in x-sc-gate. */
  const gateSays = (action) => {
    if (action === 'reload' && !reloading) {
      reloading = true;
      location.reload();
    }
    if (action === 'reopen' && !asked) {
      asked = true;
      jobs.clear();
      update();
      const notice = document.createElement('div');
      notice.setAttribute('role', 'alert');
      notice.textContent = 'Reopen SmartCut to keep editing';
      notice.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:12px;text-align:center;'
        + 'background:#b3261e;color:#fff;font:600 14px system-ui,sans-serif';
      (document.body ?? document.documentElement).appendChild(notice);
    }
  };

  const sameOrigin = (url) => {
    try {
      const parsed = new window.URL(url, location.href);
      return parsed.origin === location.origin ? parsed : null;
    } catch {
      return null;
    }
  };
  const isRead = (method) => method === 'GET' || method === 'HEAD';

  /** Counts as busy until the returned function is called. */
  const hold = () => {
    const request = {};
    pending.add(request);
    update();
    return () => { pending.delete(request); update(); };
  };
  /** Whether a request adds media: the site must not pause the editor under it. */
  const isUpload = (method, path) => (method === 'POST' || method === 'PUT') && /^\/(upload(\/|$)|api\/(import-url|normalize-media)$)/.test(path);

  /** What to do with the answer to a request that starts, asks about or ends an export, or null for any other request. */
  function exportRequest(method, path) {
    const job = /^\/export\/job\/([^/]+)$/.exec(path)?.[1];
    if (job !== undefined && (method === 'GET' || method === 'DELETE')) {
      const id = decodeURIComponent(job);
      return {
        done(response) {
          if (response.status === 404 || (method === 'DELETE' && response.ok)) { jobs.delete(id); update(); return; }
          if (method !== 'GET' || !response.ok) return;
          response.clone().json().then((snapshot) => {
            if (snapshot?.status === 'queued' || snapshot?.status === 'running') jobs.add(id);
            else jobs.delete(id);
            update();
          }).catch(() => {});
        },
        fail() {},
      };
    }
    if (isUpload(method, path)) {
      const over = hold();
      return { done: over, fail: over };
    }
    if (method !== 'POST' || !['/export', '/export/job', '/export/stage', '/render-clip'].includes(path)) return null;
    const over = hold();
    return {
      done(response) {
        if (path !== '/export/job' || !response.ok) { over(); return; }
        response.clone().json().then((body) => {
          if (typeof body?.renderId === 'string') jobs.add(body.renderId);
        }).catch(() => {}).then(over);
      },
      fail: over,
    };
  }

  const originalFetch = window.fetch;
  window.fetch = async function fetch(input, init) {
    const request = typeof input === 'object' && input !== null && 'method' in input ? input : null;
    const url = sameOrigin(request ? request.url : input);
    if (!url) return originalFetch.call(window, input, init);
    const method = String(init?.method ?? request?.method ?? 'GET').toUpperCase();
    let options = init;
    if (!isRead(method)) {
      const headers = new window.Headers(init?.headers ?? request?.headers);
      headers.set('x-sc-user', user);
      options = { ...init, headers };
    }
    const exporting = exportRequest(method, url.pathname);
    let response;
    try {
      response = await originalFetch.call(window, input, options);
    } catch (error) {
      exporting?.fail();
      throw error;
    }
    gateSays(response.headers.get('x-sc-gate'));
    exporting?.done(response);
    return response;
  };

  function look() {
    for (const id of jobs) window.fetch(`/export/job/${encodeURIComponent(id)}`).catch(() => {});
    update();
  }

  const xhr = window.XMLHttpRequest.prototype;
  const { open, send } = xhr;
  const opened = new WeakMap(); // request -> its method and, when it goes to the editor, its address
  xhr.open = function (method, url, ...rest) {
    opened.set(this, { method: String(method).toUpperCase(), url: sameOrigin(url) });
    return open.call(this, method, url, ...rest);
  };
  xhr.send = function (body) {
    const { method, url } = opened.get(this) ?? {};
    // A file sent straight to storage elsewhere is an upload too.
    const uploading = url ? isUpload(method, url.pathname) : method === 'PUT' && body instanceof window.Blob;
    if (url && !isRead(method)) this.setRequestHeader('x-sc-user', user);
    if (url || uploading) {
      const over = uploading ? hold() : null;
      this.addEventListener('loadend', () => {
        over?.();
        if (url) gateSays(this.getResponseHeader('x-sc-gate'));
      }, { once: true });
    }
    return send.call(this, body);
  };

  const Encoder = window.VideoEncoder;
  if (!Encoder) return;
  window.VideoEncoder = class VideoEncoder extends Encoder {
    constructor(init) {
      super(init);
      encoders.set(this, window.Date.now());
      update();
    }

    configure(config) {
      super.configure(config);
      encoders.set(this, window.Date.now());
      update();
    }

    encode(frame, options) {
      super.encode(frame, options);
      const known = encoders.has(this);
      encoders.set(this, window.Date.now());
      if (!known) update();
    }

    close() {
      super.close();
      update();
    }
  };
}
