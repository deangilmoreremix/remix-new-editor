/**
 * Disk check before a model download. Browsers report an estimate of free
 * storage; when it is known and too small we say so instead of starting a
 * download that will fail halfway. When it is unknown we do not block.
 */
const MB = 1024 * 1024;
const HEADROOM_MB = 100;

export const storageVerdict = (sizeMB, estimate) => {
  const need = Number(sizeMB) || 0;
  const quota = estimate?.quota, usage = estimate?.usage;
  if (!Number.isFinite(quota) || !Number.isFinite(usage)) return { ok: true, known: false, needMB: need, freeMB: null, message: '' };
  const freeMB = Math.max(0, Math.floor((quota - usage) / MB));
  const ok = freeMB >= need + HEADROOM_MB;
  return {
    ok, known: true, needMB: need, freeMB,
    message: ok ? '' : `This download needs about ${need} MB, but this browser only has about ${freeMB} MB of storage left. Free some space (Settings → delete downloaded models) and try again.`,
  };
};

export const checkStorage = async (sizeMB, nav = globalThis.navigator) => {
  let estimate = null;
  try { estimate = await nav?.storage?.estimate?.(); } catch { estimate = null; }
  return storageVerdict(sizeMB, estimate);
};
