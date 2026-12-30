/**
 * "Preview as this prospect" (owner side, before anything is saved or shared). Builds EXACTLY what that prospect's own link will show:
 * the page's saved design, the prospect's public tokens only (never their email or notes), and the approved variant with the same
 * unapproved-picture strip the public server applies. Read-only: nothing here saves, sends or fetches (no discovery, no AI).
 */
import { PUBLIC_TOKEN_KEYS, fillTokens } from './templates.js';
import { applyVariantToPuck, stripUnapprovedAssets, unapprovedAssetUrls } from './enhance/variants.js';

/** The prospect's public tokens from a contact's fields (PUBLIC_TOKEN_KEYS only). */
export function publicTokensOf(fields) {
  const tk = {};
  const f = fields && typeof fields === 'object' ? fields : {};
  for (const k of PUBLIC_TOKEN_KEYS) if (typeof f[k] === 'string' && f[k]) tk[k] = f[k].slice(0, 200);
  return tk;
}

/** @returns {{data:object|null, tokens:object, applied:string[], fallbacks:string[], title:string}} data is null when the page has no editable design. */
export function buildProspectPreview(page, fields, variantRaw) {
  const cfg = page?.config && typeof page.config === 'object' ? page.config : {};
  const tokens = publicTokensOf(fields);
  const variant = stripUnapprovedAssets(variantRaw ?? fields?.variant ?? null, unapprovedAssetUrls(cfg));
  const title = fillTokens(page?.title || '', tokens).replace(/\{\{|\}\}/g, '');
  if (!cfg.editor) return { data: null, tokens, applied: [], fallbacks: ['This page has no editable design to preview'], title };
  const r = Object.keys(variant).length ? applyVariantToPuck(cfg.editor, variant) : { data: cfg.editor, applied: [], fallbacks: [] };
  return { data: r.data, tokens, applied: r.applied, fallbacks: r.fallbacks, title, poster: variant.poster || '' };
}

/** Draw the preview into `host`. The page's private business profile is removed first so it can never reach a rendered component. */
export async function mountProspectPreview(host, page, fields, variantRaw) {
  const built = buildProspectPreview(page, fields, variantRaw);
  if (!built.data) return { ...built, destroy: () => {} };
  const { mountEditablePage } = await import('./editor/mount.jsx');
  const { businessProfile: _p, imports: _i, ...publicConfig } = page.config || {};
  const view = mountEditablePage(host, { page: { ...page, title: built.title, ...(built.poster ? { variantPoster: built.poster } : {}), config: publicConfig }, data: built.data, tokens: built.tokens, handlers: {}, preview: true, personalLink: true });
  return { ...built, destroy: () => view.destroy() };
}
