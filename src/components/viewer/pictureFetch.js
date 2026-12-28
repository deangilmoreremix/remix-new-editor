// Many feed picture hosts refuse a cross-origin read, and the site's service worker answers those with a 503.
// Download, Get link and Save to Assets then read the picture the way Crop does, through the app's download route.
const loadViaApp = async (url, options) => (await import('../../features/personalization/shared/personalization/backgroundRemoval/loadImageBlob')).loadImageBlob(url, options);

export async function pictureFetch(url, init, { fetchImpl = (...a) => globalThis.fetch(...a), load = loadViaApp } = {}) {
  let res = null;
  let failure = null;
  try { res = await fetchImpl(url, init); } catch (err) { failure = err; }
  if (res?.ok || !/^https?:\/\//i.test(String(url))) { if (failure) throw failure; return res; }
  try {
    const blob = await load(url, { signal: init?.signal });
    return new Response(blob, { headers: { 'content-type': blob.type || 'image/jpeg' } });
  } catch {
    if (failure) throw failure;
    return res;
  }
}
