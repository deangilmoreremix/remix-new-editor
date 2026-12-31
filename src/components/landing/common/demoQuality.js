// Quality verdicts for the studio demo videos (src/data/demoVideoQuality.json), from a frame-by-frame review.
//
// Scale: strong > ok > weak > broken. A video with no verdict has not been reviewed and is treated as ok, so
// adding a studio or a re-recorded video never hides it until someone reviews it.
import QUALITY from '../../../data/demoVideoQuality.json';

const RANK = { broken: 0, weak: 1, ok: 2, strong: 3 };
const UNREVIEWED = RANK.ok;

/** The verdict for one of a studio's videos ('tour', 'reel' or 'clip'), as a number; unreviewed counts as ok. */
export function qualityRank(slug, kind) {
  const verdict = QUALITY.studios?.[slug]?.[kind];
  return verdict in RANK ? RANK[verdict] : UNREVIEWED;
}

/** False only for a video reviewed as broken (an error page, title cards with no app, a wrong page). */
export function isShowable(slug, kind) {
  return qualityRank(slug, kind) > RANK.broken;
}

/** True unless the video was reviewed as weak or broken. */
export function isGoodEnough(slug, kind) {
  return qualityRank(slug, kind) >= RANK.ok;
}

export const OK_RANK = RANK.ok;
