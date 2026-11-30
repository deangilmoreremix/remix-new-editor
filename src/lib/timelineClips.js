// Timeline Editor demo clips (src/data/timelineClips.json): one short silent clip per feature, served from
// public/timeline-demo/. Pure helpers shared by the landing page, the guide pages, the Academy, the assistant and
// the in-app help, so each surface reads the same manifest. Nothing here touches the DOM.
import MANIFEST from '../data/timelineClips.json';

export const TIMELINE_STUDIO_SLUG = MANIFEST.studio;

/** A clip with its URLs, ready to render: {id, title, summary, keywords, featureIds, seconds, video, poster}. */
export function withUrls(clip, manifest = MANIFEST) {
  return { ...clip, video: `${manifest.base}/${clip.file}`, poster: `${manifest.base}/${clip.poster}` };
}

/** Every clip that has been published (file filled in by npm run publish:timeline-demo). */
export function allClips(manifest = MANIFEST) {
  return manifest.clips.filter((c) => c.file && c.poster).map((c) => withUrls(c, manifest));
}

export function clipById(id, manifest = MANIFEST) {
  const c = manifest.clips.find((x) => x.id === id && x.file && x.poster);
  return c ? withUrls(c, manifest) : null;
}

/** Clips for a studio slug (only the Timeline Editor has them today). */
export function clipsForStudio(slug, manifest = MANIFEST) {
  return slug === manifest.studio ? allClips(manifest) : [];
}

/** Clips that belong to a guide feature id, such as "lower-thirds" or "fill-gap". */
export function clipsForFeature(featureId, manifest = MANIFEST) {
  return allClips(manifest).filter((c) => (c.featureIds || []).includes(featureId));
}

/**
 * Clips whose keywords appear in a question, best match first. Used by the assistant, which never lets a model write
 * a video address: the question and the cited sources are matched here, against the manifest.
 */
export function clipsForText(text, manifest = MANIFEST, limit = 2) {
  const t = String(text || '').toLowerCase();
  if (!t.trim()) return [];
  const scored = [];
  for (const c of allClips(manifest)) {
    let score = 0;
    for (const k of c.keywords || []) {
      const kw = String(k).toLowerCase();
      if (kw && t.includes(kw)) score += kw.includes(' ') ? 3 : 1;
    }
    if (score) scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.c);
}

export function formatClipDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
