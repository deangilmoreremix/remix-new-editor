/**
 * "Create from website", last step: write the APPROVED part of a business profile into a fresh page config.
 *
 *   site profile (reviewed by the owner) -> approvedView -> buildProposals -> default (safe) proposals -> existing Puck
 *   components' props (and a ProfileCards / ImageGallery section where the design has no place) -> brand kit on the root.
 *
 * Unapproved facts never get here (approvedView drops them), proposals with warnings, suggestions and blocked items are not
 * applied by default, and the whole profile stays on `config.businessProfile` (private; never rendered). Pure; nothing is
 * published. The picker modal and the tests call this one function.
 */
import { planPublishLogos } from './logos.js';
import { approvedView } from './approvedView.js';
import { catalogSelections } from './catalogItems.js';
import { buildProposals, applyProposals, defaultSelection, restoreSenderOwned } from './profilePatch.js';
import { brandKitFrom, planBrandRoot } from './brand.js';
import { applyFeatured, applyFeaturedVideo, sanitizeFeatured } from './featuredItem.js';

/**
 * @param {object} cfg   a page config (defaultConfig output) with `puck`
 * @param {object} site  the owner-reviewed business profile
 * @param {string} [tone]
 * @param {{prefer?:{locationId?:string, branch?:string, city?:string}, catalog?:Record<string,{ids?:string[],pin?:string[]|string|false,limit?:number}>}} [opts]  the page's chosen branch / city: the matching approved location is the primary one;
 *   `catalog`: which approved products / services fill their sections, in what order, which keyword is pinned first and how many show (VP-017/018)
 */
export function applySiteProfile(cfg, site, tone = '', opts = {}) {
  const view = approvedView(site);
  // OpenHiggsBolt keeps the page data on `cfg.puck`; remix keeps it on `cfg.editor`. Whichever the config carries is read and written back.
  const key = cfg.puck === undefined && cfg.editor !== undefined ? 'editor' : 'puck';
  let puck = cfg[key];
  let brandRoot = null;
  if (puck) {
    const { proposals } = buildProposals(view, puck, { insert: true, prefer: { locationId: site?.locationId, ...(opts.prefer || {}) }, catalog: catalogSelections(view, opts.catalog) });
    puck = applyProposals(puck, proposals, defaultSelection(proposals)).data;
    brandRoot = planBrandRoot(puck.root?.props, brandKitFrom(view));
    puck = { ...puck, root: { ...(puck.root || {}), props: brandRoot.props } };
    // The sender's own booking links, button and form destinations and phone/email are never changed by what was found on the prospect's site.
    puck = restoreSenderOwned(cfg[key], puck);
    // The item and video the customer chose to promote (absent = nothing changes). After the sender-owned restore: it only fills an empty button address.
    const featured = sanitizeFeatured(opts.featured ?? site?.featured);
    if (featured) { puck = applyFeatured(puck, site, featured).puck; puck = applyFeaturedVideo(puck, site, featured).puck; }
  }
  // The kit kept with the page: approved name, tagline and logo, the site's colours and fonts, and the tone the owner chose.
  // The browser tab icon and the share image: only the ones the owner assigned to those slots (Task 08), and never over an address already set.
  const logoPub = planPublishLogos(view, cfg.publish || {}).filter((p) => p.state === 'apply');
  const publish = logoPub.length ? { ...(cfg.publish || {}), ...Object.fromEntries(logoPub.map((p) => [p.key, p.url])) } : cfg.publish;
  return { ...cfg, ...(puck ? { [key]: puck } : {}), ...(logoPub.length ? { publish } : {}), brandKit: { ...brandKitFrom(view, { tone: tone || undefined }), ...(brandRoot && Object.keys(brandRoot.applied).length ? { applied: brandRoot.applied } : {}) }, businessProfile: site };
}
