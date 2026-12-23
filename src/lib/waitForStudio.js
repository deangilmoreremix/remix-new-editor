// Resolves true once a sleeping studio server answers, false when `timeoutMs` passes or `signal` aborts.
// Loads an image instead of using fetch: it needs no CORS headers, and it fails on the host's 502 while the
// container is still starting. The first request also wakes the server.
export async function waitForStudio(url, { signal, timeoutMs = 180_000, retryMs = 3_000, probe = probeImage } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (!signal?.aborted && Date.now() < deadline) {
    if (await probe(`${url}?t=${Date.now()}`, deadline - Date.now())) return !signal?.aborted;
    await new Promise((resolve) => setTimeout(resolve, retryMs));
  }
  return false;
}

function probeImage(src, limitMs) {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (ok) => { clearTimeout(timer); img.onload = img.onerror = null; resolve(ok); };
    const timer = setTimeout(done, limitMs, false);
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = src;
  });
}
