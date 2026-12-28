// Timeline Editor demo clips (src/data/timelineClips.json): one short clip per feature, served from
// public/timeline-demo/. Whether a clip has a voice-over is decided by that clip's own audio track, not by when it was recorded: many
// screen recordings are silent with on-screen captions, while others (the Analytics, Publish, Leads and Alerts clips among them) are narrated,
// so page copy must describe only what the clips it lists actually have (check with ffprobe). Pure helpers shared by the landing page, the guide pages, the Academy, the assistant and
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

/**
 * The clips the assistant may show under an answer. These clips are about the Timeline Editor only, so they appear only
 * when the user is in the Timeline Editor, or the question or a cited source is about it; a question about export or
 * email in another studio never gets them.
 */
export function clipsForQuestion(question, sources, studioId, manifest = MANIFEST) {
  const cited = Array.isArray(sources) ? sources : [];
  const about = studioId === 'timeline' || /\btimeline\b/i.test(String(question || '')) || cited.some((s) => s && (s.studioId === 'timeline' || /timeline editor/i.test(String(s.title || ''))));
  if (!about) return [];
  const titles = cited.map((s) => s && s.title).filter(Boolean).join(' ');
  return clipsForText(`${question || ''} ${titles}`, manifest);
}

export function formatClipDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
