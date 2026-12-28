/**
 * Server-side publish enforcement (VP-044, VP-134, VP-105). The editor runs the same checks first; these make them hold
 * for any caller of the API. Only PUBLISHING is gated: saving a draft and unpublishing are never blocked here.
 */
import { checkPage, criticalIssues } from '../enhance/qualityGate.js';
import { endBeforeStart } from '../enhance/publishing.js';
import { HttpError } from './errors.js';

// Remix stores the page's sections under `config.editor` (the OpenHiggsBolt `puck` key was renamed when the editor was ported); `puck` is still read for older rows.
const sectionsOf = (config) => config?.editor ?? config?.puck;

/**
 * The data checks apply to pages made of editor sections. A classic template page (clean, dark, hero, minimal, sales: no `config.editor`)
 * has no sections to check, and checkPage would call it "empty" and block every publish of it, so it passes this gate (its
 * own settings are still checked by assertPublishSettings).
 */
const reportFor = (config, page) => (sectionsOf(config) == null
  ? { issues: [], critical: [], warnings: [], ok: true }
  : checkPage({ puck: sectionsOf(config), page: { ...page, samplesStrict: config?.publish?.samplesOk === false }, templateId: config?.template || '', imports: config?.businessProfile?.assets || [], profile: config?.businessProfile || null }));

/**
 * Refuses to publish a page whose saved content has a critical quality issue.
 * @param {{ config: object, page?: {video_url?:string, poster_url?:string, title?:string} }} input config is the SAVED (sanitized) config
 * @throws {HttpError} 422 PUBLISH_BLOCKED with `issues` (the critical ones) in the body
 */
export function assertPublishable({ config, page = {} }) {
  const report = reportFor(config, page);
  const critical = criticalIssues(report.issues);
  if (!critical.length) return report;
  const list = critical.map((i) => i.message).join(' ');
  throw new HttpError(422, 'PUBLISH_BLOCKED', `This page cannot be published yet. ${list}`.slice(0, 600), {
    issues: critical.map(({ severity, rule, message, componentId, prop }) => ({ severity, rule, message, ...(componentId ? { componentId } : {}), ...(prop ? { prop } : {}) })),
  });
}

const HTTPS_LINK = /^https:\/\/[^\s"'<>]{1,2000}$/i;

/**
 * Checks the RAW publish settings the caller sent (before sanitizePublish quietly repairs them) so a bad value is an
 * error instead of silently disappearing. Only runs when the page is being published or is already live.
 * @throws {HttpError} 400 BAD_SCHEDULE | BAD_EXPIRY_URL
 */
export function assertPublishSettings(rawPublish) {
  const r = rawPublish && typeof rawPublish === 'object' && !Array.isArray(rawPublish) ? rawPublish : null;
  if (!r) return;
  if (endBeforeStart(r.publishAt, r.expiresAt)) throw new HttpError(400, 'BAD_SCHEDULE', 'The end time must be after the time the page goes live.');
  const url = typeof r.expiredUrl === 'string' ? r.expiredUrl.trim() : '';
  if (url && !HTTPS_LINK.test(url)) throw new HttpError(400, 'BAD_EXPIRY_URL', 'The link shown after the page ends must be a secure (https) link.');
}

const criticalRulesOf = (config, page) => new Set(criticalIssues(reportFor(config, page).issues).map((i) => `${i.rule}|${i.componentId || ''}|${i.prop || ''}`));

/**
 * For a page that is already live: refuses a save that adds a critical problem the saved page did not have. Existing problems are left alone
 * (they never lock the owner out of fixing the page).
 * @throws {HttpError} 422 PUBLISH_BLOCKED
 */
export function assertNoNewCritical({ before, after, page = {} }) {
  const had = criticalRulesOf(before, page);
  const report = reportFor(after, page);
  const fresh = criticalIssues(report.issues).filter((i) => !had.has(`${i.rule}|${i.componentId || ''}|${i.prop || ''}`));
  if (!fresh.length) return report;
  throw new HttpError(422, 'PUBLISH_BLOCKED', `This change would put a problem on the live page. ${fresh.map((i) => i.message).join(' ')}`.slice(0, 600), {
    issues: fresh.map(({ severity, rule, message, componentId, prop }) => ({ severity, rule, message, ...(componentId ? { componentId } : {}), ...(prop ? { prop } : {}) })),
  });
}
