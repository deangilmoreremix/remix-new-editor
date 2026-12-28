// The page that signs a user in, in the frame that a site opened: `GET /_gate/exchange`. gate.mjs inlines this file and calls
// smartcutExchange(). The token is never in an address: whoever chooses the address of a frame on the site could otherwise sign their
// own editor in, in someone else's browser. Only the page around this one, and only if it is a site of ours, is listened to.
function smartcutExchange(window, { siteOrigins, reopen }) {
  const { parent, location, document } = window;
  if (!parent || parent === window) return;
  const tell = (type) => { for (const origin of siteOrigins) parent.postMessage({ type }, origin); };
  let taken = false;
  window.addEventListener('message', async (event) => {
    if (event.source !== parent || !siteOrigins.includes(event.origin)) return;
    if (taken || event.data?.type !== 'smartcut.token' || typeof event.data.token !== 'string') return;
    taken = true;
    let signedIn = false;
    try {
      signedIn = (await window.fetch(location.pathname, { method: 'POST', body: event.data.token })).ok;
    } catch { /* no answer */ }
    if (!signedIn) {
      document.body.textContent = reopen;
      tell('smartcut.refused');
      return;
    }
    tell('smartcut.signed-in');
    // The hash names the project to open.
    location.replace(`/${location.hash}`);
  });
  // After this page's own load event, so that the next one the site sees is the editor's.
  window.addEventListener('load', () => window.setTimeout(() => tell('smartcut.exchange'), 0));
}
