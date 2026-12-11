/**
 * Generation notifications for every muapi studio, from ONE place.
 *
 * `muapi.js` has no single funnel (each studio calls its own generate or process method), so this wraps those methods on the
 * `muapi` singleton once at startup. A job is reported only when it really started (the provider gave a request id):
 *   - finished with an output URL  -> "<Studio> ready"   (recorded; shown only when the person is NOT on that studio)
 *   - failed after it started      -> "<Studio> failed"  (same rule)
 *   - cancelled by the person      -> nothing
 *   - validation / key / rate-limit errors before the job started -> nothing (the studio already tells the person)
 * Keys are `job:<requestId>`, the same key a resumed job uses, so a job is never recorded twice.
 * The prompt is never put in a notification (push text can appear on a lock screen). The wrapper never changes what a method
 * returns or throws, and a notification problem never reaches the studio.
 */

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Event types allow lowercase letters, digits, `_` and `.` only (the bus and the database both enforce it), so `video-tools` becomes `video_tools`.
const typeKey = (studioType) => String(studioType).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** studioType -> how a job in it is announced. `route` must be a real page (checked by the tests against STUDIO_ROUTES). */
export const STUDIO_NOTICES = Object.freeze({
  image: { label: 'Image', category: 'image_production', route: '/image' },
  video: { label: 'Video', category: 'video_production', route: '/video' },
  audio: { label: 'Audio', category: 'video_production', route: '/audio' },
  avatar: { label: 'Avatar video', category: 'video_production', route: '/avatar' },
  lipsync: { label: 'Lip-sync video', category: 'video_production', route: '/lipsync' },
  effects: { label: 'Effects video', category: 'video_production', route: '/effects' },
  'effects-image': { label: 'Effects image', category: 'image_production', route: '/effects' },
  edit: { label: 'Edit', category: 'image_production', route: '/edit' },
  'video-tools': { label: 'Video tool result', category: 'video_production', route: '/videotools' },
  commercial: { label: 'Product shot', category: 'image_production', route: '/commercial' },
  cinema: { label: 'Cinema shot', category: 'video_production', route: '/cinema' },
  'cinema-template': { label: 'Cinema template video', category: 'video_production', route: '/cinema-template' },
  storyboard: { label: 'Storyboard', category: 'image_production', route: '/storyboard' },
  'template-studio': { label: 'Template video', category: 'video_production', route: '/templates' },
  'ai-vfx': { label: 'AI VFX video', category: 'video_production', route: '/ai-vfx' },
  zackd: { label: 'Zack D video', category: 'video_production', route: '/zackd' },
  'personalize-recast': { label: 'Recast video', category: 'personalization', route: '/personalizer' },
  'personalize-faceswap': { label: 'Face-swap video', category: 'personalization', route: '/personalizer' },
  'timeline-personalize': { label: 'Personalized video', category: 'personalization', route: '/personalizer' },
});

// method -> where its params live and its studio when the caller passes none (mirrors muapi.js).
const METHODS = Object.freeze({
  generateImage: { studio: 'image' }, generateVideo: { studio: 'video' }, generateI2I: { studio: 'image' }, generateI2V: { studio: 'video' },
  processV2V: { studio: 'video' }, generateAvatar: { studio: 'avatar', fixed: true }, generateAudio: { studio: 'audio', fixed: true },
  generateMusic: { studio: 'audio', fixed: true }, generateVideoEffect: { studio: 'video' }, processVideoTool: { studio: 'video-tools', fixed: true },
  processLipSync: { studio: 'lipsync', fixed: true },
  _submitAndPoll: { studio: 'video', paramsAt: 2, optsAt: 4 }, // Recast, motion control, motion graphics and the public submitAndPoll
});

const CANCELLED = /^Request cancelled/i;

export function jobEvents(studioType, { rid, url, error } = {}) {
  const info = STUDIO_NOTICES[studioType];
  if (!info) return null;
  const base = { category: info.category, route: info.route, awayOnly: true, resourceType: 'generation', resourceId: rid || undefined };
  if (error) {
    return { ...base, type: `studio.${typeKey(studioType)}.failed`, priority: 'high', title: `${info.label} failed`, message: 'The generation did not finish. Open the studio for details.', url: info.route, dedupe: `job:${rid}:failed` };
  }
  return { ...base, type: `studio.${typeKey(studioType)}.completed`, priority: 'normal', title: `${info.label} ready`, message: 'Your generation finished. Open the Library to see it.', url: '/library', dedupe: rid ? `job:${rid}` : undefined };
}

/** Announce a job a studio recovered after the page was reopened (same key as the live path, so it is recorded once). */
export function notifyResumedJob(notify, job, url) {
  try {
    const ev = jobEvents(job?.studioType, { rid: job?.requestId, url });
    if (ev && url && job?.requestId) notify(ev);
  } catch { /* never reaches the studio */ }
}
export function notifyResumedFailure(notify, job, error) {
  try {
    if (!job?.requestId || CANCELLED.test(String(error?.message || ''))) return;
    const ev = jobEvents(job.studioType, { rid: job.requestId, error: error?.message || 'failed' });
    if (ev) notify(ev);
  } catch { /* never reaches the studio */ }
}

/** Wrap the muapi methods. `notify` is the bus function; returns an `uninstall` function (used by tests). */
export function installMuapiNotifications({ muapi, notify }) {
  if (!muapi || typeof notify !== 'function' || muapi.__notifyInstalled) return () => {};
  const originals = {};
  for (const [name, spec] of Object.entries(METHODS)) {
    const orig = muapi[name];
    if (typeof orig !== 'function') continue;
    originals[name] = orig;
    muapi[name] = async function wrapped(...args) {
      const at = spec.paramsAt ?? 0;
      const params = args[at] && typeof args[at] === 'object' ? args[at] : null;
      let rid = null;
      if (params) args[at] = { ...params, onRequestId: (id) => { rid = id; try { params.onRequestId?.(id); } catch { /* the studio's own tracker */ } } };
      const studio = spec.fixed ? spec.studio : (params?.studioType || (spec.optsAt != null ? args[spec.optsAt]?.studioType : null) || spec.studio);
      const signal = (name === '_submitAndPoll' ? args[3] : args[1]) ?? params?.signal;
      try {
        const result = await orig.apply(this, args);
        try {
          const id = rid || result?.request_id || result?.id || null;
          const url = result?.url || result?.outputs?.[0] || result?.output?.url;
          if (url && id) { const ev = jobEvents(studio, { rid: String(id), url }); if (ev) notify(ev); }
        } catch { /* notification problems never reach the studio */ }
        return result;
      } catch (err) {
        try {
          const cancelled = CANCELLED.test(String(err?.message || '')) || err?.name === 'AbortError' || signal?.aborted === true;
          if (rid && !cancelled) { const ev = jobEvents(studio, { rid: String(rid), error: err?.message || 'failed' }); if (ev) notify(ev); }
        } catch { /* notification problems never reach the studio */ }
        throw err;
      }
    };
  }
  muapi.__notifyInstalled = true;
  return () => { Object.assign(muapi, originals); delete muapi.__notifyInstalled; };
}
