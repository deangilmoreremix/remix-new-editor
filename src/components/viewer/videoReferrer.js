// video.twimg.com refuses (403) a request that names another site, so no address is sent while one is loading or open.
let holds = 0;

function write() {
  let meta = document.head.querySelector('meta[name="referrer"][data-video-hold]');
  if (!meta) {
    if (!holds) return;
    meta = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'referrer' }));
    meta.dataset.videoHold = '';
  }
  // Removing the tag would not undo it, so the browser default is written back.
  meta.content = holds ? 'no-referrer' : 'strict-origin-when-cross-origin';
}

// Returns the release for this hold; other addresses hold nothing.
export function holdReferrer(url) {
  if (!/^https:\/\/video\.twimg\.com\//.test(url || '')) return () => {};
  holds += 1;
  write();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holds -= 1;
    write();
  };
}
