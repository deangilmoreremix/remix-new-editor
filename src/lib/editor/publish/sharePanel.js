/**
 * Share panel: publish the timeline as an interactive video, then copy its
 * link or embed code, see views and leads, update or unpublish it.
 */
import { watchUrl, embedCode, canonicalUrl, validateSlug, slugify, personalizedUrl } from './publishClient.js';
import { effectiveVariables } from './personalLinksClient.js';
import { GUEST_NOTICE, friendlyPublishError } from './guestMessages.js';
import { EMAIL_PROVIDERS, emailProviderByKey, mergeTagLink, recipientIdTagFor, previewLink, emailSnippet } from '../personalize/emailMergeLink.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * @param {HTMLElement} container
 * @param {object} o
 *   getInfo()      → { id, title, published, view_count, updated_at } | null (current project's video)
 *   publish({ title }) → Promise<info>     (create or update)
 *   setPublished(bool) → Promise
 *   countLeads()   → Promise<number|null>
 *   copy(text)     → Promise
 *   personalLinks(link) → [{ name, email, company, link }]   one link per contact
 *   mergeTokens()  → string[]   tokens the video uses; enables the one-link email merge-tag section
 *   parseRecipients(text) → { error? }, saveRecipients(text, { replace }) → { saved, skippedColumns, invalid, duplicates, truncated },
 *   countRecipients() → number   enable "Keep names out of the link" (recipient details looked up from the id)
 *   downloadCsv(rows)
 *   fetchStats()   → Promise<[{ contactId, views, plays, completes, ctaClicks, leads, lastSeen }]>
 *   contactLabel(id) → display name for a contact id
 *   defaultTitle
 *   linksOnly      true → draws only the personal links list (view, edit, new address, turn off, remove, CSV) for an
 *                  already published video; the host page owns publishing, the link, embed code and stats
 *   guest()        → boolean   true while nobody is signed in: shows the no-account notice, hides readable link names / privacy
 *   saveLink({ business?, slug }) → Promise<info>   claim business name (if given) and set the video's slug
 *   setPrivacy('public'|'unlisted') → Promise
 *   listRevisions() → Promise<[{ revision, title, created_at }]>
 *   links          stored personal links (?p=<id>), optional; without it (or before the database update) the panel
 *                  falls back to the older address-carried links from personalLinks():
 *     list() → Promise<[link]>            sync() → Promise<{ links, created, updated }>   one link per contact
 *     update(id, { overrides?, revoked? }) → Promise<link>   regenerate(id) → Promise<link>   remove(id)
 *     tokens() → [key]   label(key) → name   contact(contactId) → { name, email, company }
 *   (a link is { id, contactId, name, variables, overrides, revoked })
 */
export function renderSharePanel(container, opts) {
  const ui = { info: null, busy: false, error: '', leads: null, copied: '', stats: null, statsError: '', revisions: null, linkMsg: '', links: null, linksUnavailable: false, linksMsg: '', linksBusy: false, editing: null, confirm: null };
  const urlOf = (info) => canonicalUrl(info);

  // Views, plays, completions, CTA clicks and leads per contact (personal
  // links carry ?c=<contactId>; plain links count as "Everyone else").
  const statsHtml = () => {
    if (!opts.fetchStats) return '';
    if (ui.statsError) return `<div class="share-stats-table pz-ui"><p class="pz-warning">${esc(ui.statsError)}</p></div>`;
    if (!ui.stats) return '<div class="share-stats-table pz-ui"><p class="pz-hint">Loading views by contact…</p></div>';
    const rows = ui.stats;
    const body = rows.length
      ? rows.map((r) => `<tr><td>${esc(r.contactId ? (opts.contactLabel?.(r.contactId) || `Recipient ${r.contactId}`) : 'Everyone else')}</td><td>${r.views}</td><td>${r.plays}</td><td>${r.completes}</td><td>${r.ctaClicks}</td><td>${r.leads}</td></tr>`).join('')
      : '<tr><td colspan="6"><span class="pz-hint">No views yet. Send personal links to see who watched.</span></td></tr>';
    return `<div class="share-stats-table pz-ui">
      <div class="share-personal__head"><span class="pz-label" style="margin:0;flex:1">Views by contact</span><button type="button" class="pz-btn pz-btn-secondary pz-btn-xs" data-help="personal links refresh" data-share-stats-refresh>Refresh</button></div>
      <div style="max-height:240px;overflow:auto"><table class="pz-table"><thead><tr><th>Contact</th><th>Opened</th><th>Played</th><th>Finished</th><th>Clicked</th><th>Leads</th></tr></thead><tbody>${body}</tbody></table></div>
    </div>`;
  };
  const loadStats = async () => {
    if (!opts.fetchStats || !ui.info?.published) return;
    try {
      ui.stats = await opts.fetchStats();
      ui.statsError = '';
    } catch (err) {
      ui.statsError = /video_events_by_contact|does not exist|PGRST202/i.test(String(err?.message || err?.code || ''))
        ? 'Views by contact will appear once the analytics update is installed on the database.'
        : `Couldn't load views by contact: ${err?.message || err}`;
    }
    draw();
  };

  // Personalized images a contact's link can't show.
  const rowIssue = (r) => {
    const parts = [
      ...(r.missing || []).map((m) => `no ${m}`),
      ...((r.localImages || []).length ? ['image saved only in this browser'] : []),
    ];
    return parts.length ? ` <span class="pz-chip pz-chip-warn share-personal__issue" title="Add or re-save it in the Personalize window's image finder">⚠ ${esc(parts.join(', '))}</span>` : '';
  };
  const imageNote = (rows) => {
    const n = rows.filter((r) => (r.missing || []).length || (r.localImages || []).length).length;
    return n ? `<p class="pz-warning">${n} contact${n === 1 ? "'s link is" : "s' links are"} missing a personalized image (marked ⚠). Add the image in the Personalize window's image finder, or set a fallback image on the Personalized Image.</p>` : '';
  };

  // Readable link: /v/<business>/<slug>. The database validates, reserves and
  // guarantees uniqueness; the inputs only give instant feedback.
  const linkEditorHtml = (info) => {
    if (!opts.saveLink || opts.guest?.()) return '';
    const biz = info.business || '';
    const slug = info.slug || slugify(info.title, '');
    return `<div class="share-link-editor">
      <div class="addon-field"><span>Custom link</span>
        <span class="share-copy">
          ${biz ? `<code class="share-prefix">/v/${esc(biz)}/</code>` : '<input type="text" data-share-business maxlength="48" placeholder="your-business" aria-label="Business name in link" />'}
          <input type="text" data-share-slug maxlength="48" value="${esc(slug)}" placeholder="video-name" aria-label="Video name in link" />
          <button type="button" class="mini-btn" data-share-savelink>Save link</button>
        </span></div>
      <p class="addon-field__hint" data-share-linkmsg role="status">${esc(ui.linkMsg || (biz ? 'Old links keep working when you rename.' : 'Pick a business name once; it is yours alone and appears in all your links.'))}</p>
      <label class="addon-field"><span>Who can find it</span>
        <select data-share-privacy aria-label="Privacy">
          <option value="public" ${info.privacy !== 'unlisted' ? 'selected' : ''}>Public — search engines may list it</option>
          <option value="unlisted" ${info.privacy === 'unlisted' ? 'selected' : ''}>Unlisted — only people with the link</option>
        </select></label>
    </div>`;
  };
  const revisionsHtml = () => {
    if (!opts.listRevisions) return '';
    const rows = ui.revisions;
    const body = rows == null ? '<li class="pz-hint">Loading…</li>'
      : rows.length ? rows.map((r) => `<li>Revision ${Number(r.revision)} · ${esc(new Date(r.created_at).toLocaleString())}</li>`).join('')
        : '<li class="pz-hint">No published revisions yet.</li>';
    return `<details class="share-revisions" data-share-revisions><summary>Published revisions</summary><ul>${body}</ul></details>`;
  };

  // ---- stored personal links (?p=<id>): the owner can change what each one shows, give it a new
  // address, turn it off, or remove it.
  const useStored = () => !!opts.links && !ui.linksUnavailable;
  const linkUrl = (l) => personalizedUrl(ui.info, l.id);
  const rowChips = (l) => [
    l.revoked ? '<span class="pz-chip pz-chip-warn">Off</span>' : '',
    Object.keys(l.overrides || {}).length ? '<span class="pz-chip" title="This link shows values you edited">Edited</span>' : '',
  ].join(' ');
  const editorFor = (l) => {
    const eff = effectiveVariables(l);
    const keys = [...new Set([...(opts.links.tokens?.() || []), ...Object.keys(eff).filter((k) => !/__(f|l)$/.test(k))])];
    return `<div class="share-link-edit pz-ui" data-link-edit-form="${esc(l.id)}">
      <p class="addon-field__hint">What ${esc(l.name || 'this person')}'s link shows. The address stays the same. Clear a field to go back to the contact's own value.</p>
      ${keys.map((k) => {
        const own = (l.overrides || {})[k];
        return `<label class="addon-field"><span>${esc(opts.links.label?.(k) || k)}${own !== undefined ? ' <em>(edited)</em>' : ''}</span>
          <input type="text" data-link-field="${esc(k)}" value="${esc(eff[k] ?? '')}" placeholder="${esc((l.variables || {})[k] ?? '')}" maxlength="500" /></label>`;
      }).join('')}
      <div class="cap-actions">
        <button type="button" class="mini-btn cap-primary" data-help="personal links save" data-link-save="${esc(l.id)}">Save changes</button>
        <button type="button" class="mini-btn" data-help="personal links reset" data-link-reset="${esc(l.id)}">Back to contact's details</button>
        <button type="button" class="mini-btn" data-help="personal links cancel" data-link-cancel>Cancel</button>
      </div></div>`;
  };
  const storedHtml = () => {
    if (ui.links == null) return '<div class="share-personal pz-ui"><p class="pz-hint">Loading personal links…</p></div>';
    const rows = ui.links;
    const sure = (kind, id, label, sureLabel) => `<button type="button" class="mini-btn${ui.confirm === `${kind}:${id}` ? ' share-link-confirm' : ''}" data-help="personal links ${kind}" data-link-${kind}="${esc(id)}">${ui.confirm === `${kind}:${id}` ? esc(sureLabel) : esc(label)}</button>`;
    return `<div class="share-personal pz-ui">
      <div class="share-personal__head"><strong>Personal links</strong><span>${rows.length} link${rows.length === 1 ? '' : 's'}</span>
        <button type="button" class="mini-btn" data-help="personal links sync" data-link-sync title="Adds a link for each new contact and refreshes the details of existing links. Your own edits stay." ${ui.linksBusy ? 'disabled' : ''}>${ui.linksBusy ? 'Working…' : rows.length ? 'Add / refresh links' : 'Create a link for each contact'}</button>
        ${rows.length ? '<button type="button" class="mini-btn" data-help="personal links csv" data-share-csv>Download CSV</button>' : ''}</div>
      ${ui.linksMsg ? `<p class="addon-field__hint" role="status">${esc(ui.linksMsg)}</p>` : '<p class="addon-field__hint">Each link opens this video filled with that person\'s details. Edit what a link shows, give it a new address (the old one stops working), turn it off, or remove it.</p>'}
      <ul class="share-personal__list share-personal__list--stored">${rows.slice(0, 100).map((l) => `<li class="share-link-row"><span class="share-link-row__name" title="${esc(l.contactId || '')}">${esc(l.name || 'Link')} ${rowChips(l)}</span>
        <span class="share-link-row__actions">
        <button type="button" class="mini-btn" data-help="personal links copy" data-link-copy="${esc(l.id)}" ${l.revoked ? 'disabled' : ''}>${ui.copied === `l${l.id}` ? 'Copied ✓' : 'Copy link'}</button>
        <button type="button" class="mini-btn" data-help="personal links edit" data-link-edit="${esc(l.id)}">${ui.editing === l.id ? 'Close' : 'Edit'}</button>
        ${sure('new', l.id, 'New link', 'Sure? Old link stops')}
        <button type="button" class="mini-btn" data-help="personal links toggle" data-link-revoke="${esc(l.id)}">${l.revoked ? 'Turn on' : 'Turn off'}</button>
        ${sure('remove', l.id, 'Remove', 'Sure? Remove')}</span></li>${ui.editing === l.id ? `<li class="share-personal__editor">${editorFor(l)}</li>` : ''}`).join('')}</ul>
      ${rows.length > 100 ? `<p class="addon-field__hint">Showing 100 of ${rows.length}. The CSV has them all.</p>` : ''}
    </div>`;
  };
  const loadLinks = async (keepMsg = false) => {
    if (!opts.links || !ui.info?.published) return;
    try {
      ui.links = await opts.links.list();
      if (!keepMsg) ui.linksMsg = '';
    } catch (err) {
      if (err?.code === 'links_unavailable') ui.linksUnavailable = true;
      else { ui.links = ui.links || []; ui.linksMsg = err?.message || 'Could not load personal links'; }
    }
    draw();
  };
  const linkAction = async (fn, okMsg) => {
    ui.linksBusy = true; ui.linksMsg = ''; draw();
    try { await fn(); if (okMsg) ui.linksMsg = okMsg; } catch (err) { ui.linksMsg = friendlyPublishError(err, 'That did not work'); }
    ui.linksBusy = false; ui.confirm = null;
    await loadLinks(true);
  };

  // One link per Personalization Studio contact: their details fill the
  // video and their own Smart Speech line plays.
  const personalHtml = (link) => {
    if (useStored()) return storedHtml();
    const rows = opts.personalLinks?.(link) || [];
    if (!opts.personalLinks) return '';
    const note = ui.linksUnavailable ? '<p class="pz-hint">Saved personal links (editable, with a new address option) turn on once the database update is installed. These links carry the details in the address.</p>' : '';
    if (!rows.length) return `${note}<p class="addon-field__hint">Personal links: add contacts in the Personalize window to get one link per contact.</p>`;
    ui.rows = rows;
    return `<div class="share-personal pz-ui">${note}
      <div class="share-personal__head"><strong>Personal links</strong><span>${rows.length} contact${rows.length === 1 ? '' : 's'}</span>
        <button type="button" class="mini-btn" data-help="personal links csv" data-share-csv>Download CSV</button></div>
      ${imageNote(rows)}
      <ul class="share-personal__list">${rows.slice(0, 100).map((r, i) => `<li><span title="${esc(r.email)}">${esc(r.name)}${rowIssue(r)}</span>
        <button type="button" class="mini-btn" data-help="personal links copy" data-share-personal="${i}">${ui.copied === `p${i}` ? 'Copied ✓' : 'Copy link'}</button></li>`).join('')}</ul>
      ${rows.length > 100 ? `<p class="addon-field__hint">Showing 100 of ${rows.length}. The CSV has them all.</p>` : ''}
    </div>`;
  };

  // ONE link for a whole email campaign: the provider (Mailchimp, Klaviyo, …)
  // swaps in each recipient's values when it sends.
  const mergeHtml = (link) => {
    if (!opts.mergeTokens) return '';
    const tokens = opts.mergeTokens() || [];
    if (!tokens.length) return '<p class="addon-field__hint">Email merge tags: use {{tokens}} like {{firstName}} in your text to get one link your email provider can personalize for every recipient.</p>';
    const prov = emailProviderByKey(ui.provider) || EMAIL_PROVIDERS[0];
    const idTag = ui.recipientId ?? recipientIdTagFor(prov);
    const { link: mlink, unmapped, skipped, excluded } = mergeTagLink(link, tokens, prov, { preload: ui.preload !== false, recipientId: idTag, utmCampaign: ui.utm || '', includePrivate: !!ui.includePrivate, valuesInLink: !(ui.lookup && opts.saveRecipients) });
    ui.mergeLink = mlink;
    ui.mergeSnippet = emailSnippet({ link: mlink, posterUrl: ui.poster || '' });
    return `<div class="share-merge pz-ui">
      <div class="share-personal__head"><strong>Email merge-tag link</strong></div>
      <label class="addon-field"><span>Email provider</span>
        <select data-share-provider aria-label="Email provider"><optgroup label="Checked against vendor docs">${EMAIL_PROVIDERS.filter((p) => !p.unverified).map((p) => `<option value="${esc(p.key)}"${p.key === prov.key ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</optgroup><optgroup label="More providers (not checked)">${EMAIL_PROVIDERS.filter((p) => p.unverified).map((p) => `<option value="${esc(p.key)}"${p.key === prov.key ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</optgroup></select></label>
      <label class="cap-row"><span>Preload video</span><input type="checkbox" data-share-preload ${ui.preload !== false ? 'checked' : ''}/></label>
      <label class="cap-row"><span>Recipient id tag</span><input type="text" data-share-recipientid value="${esc(idTag)}" placeholder="${esc(recipientIdTagFor(prov) || 'e.g. a unique-id tag from your provider')}"/></label>
      <label class="cap-row"><span>Campaign name (UTM)</span><input type="text" data-share-utm value="${esc(ui.utm || '')}" placeholder="optional"/></label>
      <label class="cap-row"><span>Put email/phone in the link</span><input type="checkbox" data-share-private ${ui.includePrivate ? 'checked' : ''}/></label>
      ${opts.saveRecipients ? `<div class="share-recipients">
        <label class="cap-row"><span>Keep names out of the link</span><input type="checkbox" data-share-lookup ${ui.lookup ? 'checked' : ''}/></label>
        <p class="addon-field__hint">${ui.lookup
          ? (idTag ? 'The link carries only the recipient id. Upload your list below so each id shows that person\'s details.' : '<span class="pz-warning">Add a recipient id tag above first: the link needs it to find each person.</span>')
          : 'Upload your list once and the email link carries just an id instead of names.'}</p>
        <label class="addon-field"><span>Recipient details${ui.recipientCount != null ? ` (${Number(ui.recipientCount)} saved)` : ''}</span>
          <textarea rows="4" data-share-recipients placeholder="id,firstName,company&#10;abc123,Ann,Acme&#10;def456,Bob,Globex">${esc(ui.recipientsText || '')}</textarea></label>
        <div class="cap-actions"><button type="button" class="mini-btn" data-share-saverecipients ${ui.busy ? 'disabled' : ''}>Save recipient details</button>
          <label class="cap-row"><span>Replace the saved list</span><input type="checkbox" data-share-replace ${ui.replaceRecipients ? 'checked' : ''}/></label></div>
        ${ui.recipientMsg ? `<p class="addon-field__hint" role="status">${esc(ui.recipientMsg)}</p>` : ''}
        <p class="addon-field__hint">First column = the id your provider fills in; the other columns = detail names. Email, phone and image columns are never uploaded. Anyone with a recipient id can see that person's saved details, so use ids your provider makes hard to guess.</p>
      </div>` : ''}
      <span class="share-copy"><textarea readonly rows="3" data-share-mergelink aria-label="Merge-tag link">${esc(mlink)}</textarea><button type="button" class="mini-btn" data-share-mergecopy>${ui.copied === 'merge' ? 'Copied ✓' : 'Copy'}</button></span>
      <p class="addon-field__hint">Paste this link into your ${esc(prov.label)} campaign; each recipient gets a video with their own details.</p>
      ${prov.unverified ? `<p class="pz-warning">Not checked against ${esc(prov.label)}'s own docs. Send yourself a test email and click the link to confirm the details fill in.</p>` : ''}
      ${idTag ? `<p class="addon-field__hint">Views will show per recipient (by that id).${prov.recipientUnverified && idTag === recipientIdTagFor(prov) ? ` ${esc(prov.label)} doesn't list this tag in its own docs: send yourself a test to confirm.` : ''}</p>` : '<p class="addon-field__hint">Add your provider\'s unique recipient-id tag above to see views per recipient.</p>'}
      ${excluded.length ? `<p class="addon-field__hint">Left out of the link so they don't show in the URL: ${excluded.map((k) => esc(k)).join(', ')}.</p>` : ''}
      <p class="addon-field__hint"><a href="${esc(previewLink(link, tokens))}" target="_blank" rel="noopener">Preview as a recipient ↗</a> (sample details)</p>
      <label class="addon-field"><span>Email snippet (poster image URL optional)</span>
        <input type="text" data-share-poster value="${esc(ui.poster || '')}" placeholder="https://… poster image"/>
        <button type="button" class="mini-btn" data-share-design-poster title="Make the poster picture in the free thumbnail designer (drawn in your browser, no credits)">${ui.designing ? 'Opening…' : 'Design a thumbnail'}</button>
        ${ui.posterError ? `<span class="pz-warning" role="alert" data-share-poster-error>${esc(ui.posterError)}</span>` : ''}
        <span class="share-copy"><textarea readonly rows="3" data-share-snippet aria-label="Email snippet">${esc(ui.mergeSnippet)}</textarea><button type="button" class="mini-btn" data-share-snippetcopy>${ui.copied === 'snippet' ? 'Copied ✓' : 'Copy'}</button></span></label>
      ${unmapped.length ? `<p class="pz-warning">${esc(prov.label)} has no standard field for ${unmapped.map((k) => esc(k)).join(', ')}. Create a custom field with that name there, or those values stay blank.</p>` : ''}
      ${skipped.length ? `<p class="addon-field__hint">Not in the link (images can't be merge tags): ${skipped.map((k) => esc(k)).join(', ')}. Use personal links for those.</p>` : ''}
    </div>`;
  };

  const draw = () => {
    const info = ui.info;
    const link = info ? urlOf(info) : '';
    if (opts.linksOnly) {
      container.innerHTML = `
      <div class="share-panel share-panel--links-only" data-testid="personal-links-panel">
        ${ui.error ? `<p class="agent-msg agent-msg--error" role="alert">${esc(ui.error)}</p>` : ''}
        ${info?.published ? personalHtml(link) : '<p class="addon-field__hint">Publish the video to create personal links.</p>'}
      </div>`;
      return;
    }
    container.innerHTML = `
      <div class="share-panel">
        ${opts.guest?.() ? `<p class="share-guest" role="note">${esc(GUEST_NOTICE)}</p>` : ''}
        <p class="addon-field__hint">Publish this timeline as an interactive video: viewers get your pauses, loops, skips, lead forms, CTA buttons and List Builder, and their leads come to you.</p>
        <label class="cap-row"><span>Title</span><input type="text" data-share-title maxlength="200" value="${esc(info?.title || opts.defaultTitle || 'Untitled video')}"/></label>
        ${ui.error ? `<p class="agent-msg agent-msg--error" role="alert">${esc(ui.error)}</p>` : ''}
        <div class="cap-actions">
          <button type="button" class="mini-btn cap-primary" data-share-publish ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Publishing…' : info ? (info.published ? 'Update published video' : 'Publish again') : 'Publish interactive video'}</button>
          ${info?.published ? '<button type="button" class="mini-btn" data-share-unpublish>Unpublish</button>' : ''}
        </div>
        ${info?.published ? `
          <div class="share-out">
            <label class="addon-field"><span>Link</span>
              <span class="share-copy"><input type="text" readonly value="${esc(link)}" data-share-link aria-label="Share link"/><button type="button" class="mini-btn" data-share-copy="link">${ui.copied === 'link' ? 'Copied ✓' : 'Copy'}</button></span></label>
            <label class="addon-field"><span>Embed code</span>
              <span class="share-copy"><textarea readonly rows="3" data-share-embed aria-label="Embed code">${esc(embedCode(info.id))}</textarea><button type="button" class="mini-btn" data-share-copy="embed">${ui.copied === 'embed' ? 'Copied ✓' : 'Copy'}</button></span></label>
            <p class="addon-field__hint">Personalize a link with the viewer's details, e.g. <code>${esc(link)}?firstname=Ann&amp;company=Acme</code> — {{tokens}} in your text fill in automatically.</p>
            <div class="share-stats"><span>👁 ${Number(info.view_count) || 0} views</span><span>✉️ ${ui.leads == null ? '–' : ui.leads} leads</span><a href="${esc(link)}" target="_blank" rel="noopener">Open ↗</a></div>
            ${linkEditorHtml(info)}
            ${mergeHtml(link)}
            ${personalHtml(link)}
            ${statsHtml()}
            ${revisionsHtml()}
            <p class="addon-field__hint">Changes in the editor go live when you press “Update published video”. Your editable project is never replaced by publishing.</p>
          </div>` : info ? '<p class="addon-field__hint">This video is unpublished — its link shows “not found”.</p>' : ''}
      </div>`;
  };

  const refresh = async () => {
    try {
      ui.info = await opts.getInfo?.();
      ui.leads = ui.info?.published ? await opts.countLeads?.().catch(() => null) : null;
      ui.recipientCount = ui.info?.published && opts.countRecipients ? await opts.countRecipients().catch(() => null) : null;
    } catch (err) {
      ui.error = err?.message || '';
    }
    draw();
    loadStats();
    loadLinks();
  };

  const onClick = async (e) => {
    const b = e.target.closest('button');
    if (!b || !container.contains(b)) return;
    const d = b.dataset;
    if (d.shareDesignPoster !== undefined) {
      // The shared designer: it saves the picture with the app's own upload and hands back its https address.
      ui.designing = true; ui.posterError = ''; draw();
      try {
        const open = opts.openDesigner || (async (ctx) => (await import('../../../components/thumbnail-free/designerDialog.js')).openThumbnailDesigner(ctx));
        const r = await open({ source: 'video-editor', videoUrl: opts.posterVideoUrl?.() || '', headline: opts.defaultTitle || '' });
        if (r?.url) ui.poster = r.url;
      } catch (err) { ui.posterError = err?.message || 'The thumbnail designer could not open.'; }
      ui.designing = false; draw();
      return;
    }
    if (d.sharePublish !== undefined) {
      // Read the title BEFORE redrawing: draw() rebuilds the input from saved state and would discard what was typed.
      const typedTitle = container.querySelector('[data-share-title]')?.value || opts.defaultTitle;
      ui.busy = true; ui.error = ''; draw();
      try {
        ui.info = await opts.publish({ title: typedTitle });
        ui.leads = await opts.countLeads?.().catch(() => null);
      } catch (err) {
        ui.error = friendlyPublishError(err, 'Publishing failed');
      }
      ui.busy = false;
      draw();
    } else if (d.shareUnpublish !== undefined) {
      try {
        await opts.setPublished(false);
        ui.info = { ...ui.info, published: false };
      } catch (err) {
        ui.error = err?.message || 'Could not unpublish';
      }
      draw();
    } else if (d.shareSavelink !== undefined) {
      const slug = container.querySelector('[data-share-slug]')?.value.trim().toLowerCase() || '';
      const business = container.querySelector('[data-share-business]')?.value.trim().toLowerCase() || null;
      const problem = validateSlug(slug) || (business ? validateSlug(business) : null);
      if (problem) { ui.linkMsg = problem; draw(); return; }
      if (!ui.info.business && !business) { ui.linkMsg = 'Choose a business name first.'; draw(); return; }
      try {
        ui.info = { ...ui.info, ...(await opts.saveLink({ business, slug })) };
        ui.linkMsg = 'Link saved. The old link still works.';
      } catch (err) {
        ui.linkMsg = err?.message || 'Could not save the link';
      }
      draw();
    } else if (d.shareStatsRefresh !== undefined) {
      ui.stats = null;
      draw();
      loadStats();
    } else if (d.shareCsv !== undefined) {
      opts.downloadCsv?.(useStored() && ui.links
        ? ui.links.map((l) => { const c = opts.links.contact?.(l.contactId) || {}; return { name: l.name || c.name || '', email: c.email || '', company: c.company || '', link: linkUrl(l) }; })
        : (ui.rows || []));
    } else if (d.linkSync !== undefined) {
      await linkAction(async () => {
        const r = await opts.links.sync();
        ui.linksMsg = `${r.created} new link${r.created === 1 ? '' : 's'}, ${r.updated} refreshed.`;
      });
    } else if (d.linkCopy) {
      const l = (ui.links || []).find((x) => x.id === d.linkCopy);
      if (!l) return;
      try { await opts.copy(linkUrl(l)); ui.copied = `l${l.id}`; } catch { ui.copied = ''; }
      draw();
      setTimeout(() => { ui.copied = ''; draw(); }, 1800);
    } else if (d.linkEdit) {
      ui.editing = ui.editing === d.linkEdit ? null : d.linkEdit;
      draw();
    } else if (d.linkCancel !== undefined) {
      ui.editing = null;
      draw();
    } else if (d.linkSave || d.linkReset) {
      const id = d.linkSave || d.linkReset;
      const overrides = {};
      if (d.linkSave) {
        const l = (ui.links || []).find((x) => x.id === id);
        container.querySelectorAll('[data-link-field]').forEach((input) => {
          const key = input.dataset.linkField;
          const value = input.value.trim();
          if (value && value !== String((l?.variables || {})[key] ?? '')) overrides[key] = value;
        });
      }
      await linkAction(async () => { await opts.links.update(id, { overrides }); ui.editing = null; }, d.linkReset ? 'Back to the contact\'s own details.' : 'Saved. The link now shows your changes.');
    } else if (d.linkRevoke) {
      const l = (ui.links || []).find((x) => x.id === d.linkRevoke);
      if (l) await linkAction(() => opts.links.update(l.id, { revoked: !l.revoked }), l.revoked ? 'Link turned on.' : 'Link turned off. It shows “no longer active”.');
    } else if (d.linkNew || d.linkRemove) {
      const kind = d.linkNew ? 'new' : 'remove';
      const id = d.linkNew || d.linkRemove;
      if (ui.confirm !== `${kind}:${id}`) { ui.confirm = `${kind}:${id}`; draw(); return; }
      await linkAction(
        () => (kind === 'new' ? opts.links.regenerate(id) : opts.links.remove(id)),
        kind === 'new' ? 'New link made. Copy it; the old link no longer works.' : 'Link removed.',
      );
    } else if (d.sharePersonal !== undefined) {
      const row = (ui.rows || [])[Number(d.sharePersonal)];
      if (!row) return;
      try { await opts.copy(row.link); ui.copied = `p${d.sharePersonal}`; } catch { ui.copied = ''; }
      draw();
      setTimeout(() => { ui.copied = ''; draw(); }, 1800);
    } else if (d.shareSaverecipients !== undefined) {
      const text = container.querySelector('[data-share-recipients]')?.value || ui.recipientsText || '';
      ui.recipientsText = text;
      const parsed = opts.parseRecipients ? opts.parseRecipients(text) : null;
      if (parsed?.error) { ui.recipientMsg = parsed.error; draw(); return; }
      ui.busy = true; ui.recipientMsg = ''; draw();
      try {
        const res = await opts.saveRecipients(text, { replace: !!ui.replaceRecipients });
        const parts = [`Saved ${res.saved} recipient${res.saved === 1 ? '' : 's'}.`];
        if (res.skippedColumns?.length) parts.push(`Not uploaded (contact data or images): ${res.skippedColumns.join(', ')}.`);
        if (res.invalid) parts.push(`${res.invalid} row${res.invalid === 1 ? '' : 's'} skipped (bad id or no details).`);
        if (res.duplicates) parts.push(`${res.duplicates} duplicate id${res.duplicates === 1 ? '' : 's'} ignored.`);
        if (res.truncated) parts.push('Only the first 20,000 rows were used.');
        ui.recipientMsg = parts.join(' ');
        ui.recipientCount = await opts.countRecipients?.().catch(() => null);
      } catch (err) {
        ui.recipientMsg = err?.message || 'Could not save the recipient details';
      }
      ui.busy = false;
      draw();
    } else if (d.shareSnippetcopy !== undefined) {
      try { await opts.copy(ui.mergeSnippet || ''); ui.copied = 'snippet'; } catch { ui.copied = ''; }
      draw();
      setTimeout(() => { ui.copied = ''; draw(); }, 1800);
    } else if (d.shareMergecopy !== undefined) {
      try { await opts.copy(ui.mergeLink || ''); ui.copied = 'merge'; } catch { ui.copied = ''; }
      draw();
      setTimeout(() => { ui.copied = ''; draw(); }, 1800);
    } else if (d.shareCopy) {
      const text = d.shareCopy === 'link' ? urlOf(ui.info) : embedCode(ui.info.id);
      try { await opts.copy(text); ui.copied = d.shareCopy; } catch { ui.copied = ''; }
      draw();
      setTimeout(() => { ui.copied = ''; draw(); }, 1800);
    }
  };

  const onChange = async (e) => {
    if (e.target.matches('[data-share-provider]')) { ui.provider = e.target.value; ui.recipientId = undefined; draw(); return; }
    if (e.target.matches('[data-share-preload]')) { ui.preload = e.target.checked; draw(); return; }
    if (e.target.matches('[data-share-private]')) { ui.includePrivate = e.target.checked; draw(); return; }
    if (e.target.matches('[data-share-lookup]')) { ui.lookup = e.target.checked; draw(); return; }
    if (e.target.matches('[data-share-replace]')) { ui.replaceRecipients = e.target.checked; return; }
    if (e.target.matches('[data-share-recipients]')) { ui.recipientsText = e.target.value; return; }
    if (e.target.matches('[data-share-recipientid]')) { ui.recipientId = e.target.value.trim(); draw(); return; }
    if (e.target.matches('[data-share-utm]')) { ui.utm = e.target.value.trim(); draw(); return; }
    if (e.target.matches('[data-share-poster]')) { ui.poster = e.target.value.trim(); draw(); return; }
    if (e.target.matches('[data-share-privacy]')) {
      try { await opts.setPrivacy(e.target.value); ui.info = { ...ui.info, privacy: e.target.value }; ui.linkMsg = 'Privacy updated.'; } catch (err) { ui.linkMsg = err?.message || 'Could not update privacy'; }
      draw();
    }
  };
  const onToggle = async (e) => {
    if (e.target.matches('[data-share-revisions]') && e.target.open && ui.revisions == null) {
      try { ui.revisions = await opts.listRevisions(); } catch { ui.revisions = []; }
      const open = container.querySelector('[data-share-revisions]');
      draw();
      container.querySelector('[data-share-revisions]')?.setAttribute('open', '');
      void open;
    }
  };

  container.addEventListener('click', onClick);
  container.addEventListener('change', onChange);
  container.addEventListener('toggle', onToggle, true);
  draw();
  refresh();
  return {
    refresh,
    destroy() { container.removeEventListener('click', onClick); container.removeEventListener('change', onChange); container.removeEventListener('toggle', onToggle, true); },
  };
}
