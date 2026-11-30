/**
 * Audience, Retarget and Notifications tabs for the Projects detail view.
 * Plain DOM (matching the editor panels) using the supplied analytics design
 * classes (`sv-*`) so every tab looks like the Analytics tab. All figures come
 * from owner-only RPCs; nothing here is static or demo data.
 */
import {
  getProjectVideo, loadAudience, seedInterestMap, saveInterestMap, INTEREST_TYPES, loadFollowupComparison,
  listNotifications, markRead, NOTIFICATION_TYPES, NOTIFICATION_GROUPS, groupState, loadPreferences, savePreferences, effectivePushTypes, pushGroupState,
} from './tabsData.js';
import { quietToForm, quietFromForm, timeZoneOptions, browserTimeZone, QUIET_NOTE_SUMMARY, QUIET_NOTE_DROPPED } from './quietHours.js';
import { recommend, SEGMENT_LABELS, SCORE_EXPLANATION } from './retarget/recommendations.js';
import { listFollowups, loadProject } from './projectStore.js';
import { launchFollowup } from './retarget/followup.js';
import { sectionContext, suggestInput, aiRecommendations, aiLabels, aiPlan, planText } from './retarget/aiRetarget.js';
import { runLlm } from '../ai/timelineLlm.js';
import { canonicalUrl, setPublished } from '../publish/publishClient.js';
import { mountPushCard } from '../../push/pushCard.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const wrap = (panel, html) => { panel.innerHTML = `<div class="sv-analytics sv-editor">${html}</div>`; return panel.firstElementChild; };
const note = (text, role = 'status') => `<div class="sv-card"><p class="sv-subtitle" role="${role}">${esc(text)}</p></div>`;
const PERIOD_LABEL = { '7d': '7 days', '30d': '30 days', '90d': '90 days' };

async function withVideo(panel, ctx, deps, render) {
  wrap(panel, '<div class="prj-skel" aria-busy="true"><i></i><i></i></div>');
  try {
    const client = await deps.getClient();
    const video = await getProjectVideo(client, ctx.project.id, ctx.project.videoId);
    if (!video) { wrap(panel, `<div class="sv-card"><h3>Publish this video first</h3><p class="sv-subtitle">Viewer data is collected on the published video page. Publish it from Publish &amp; Share and this tab fills in as people watch.</p></div>`); return; }
    await render(client, video);
  } catch (err) {
    wrap(panel, `<div class="sv-card" role="alert"><h3>Could not load this view</h3><p class="sv-subtitle">${esc(err.message)}</p><button type="button" class="sv-primary-btn" data-retry>Try again</button></div>`);
    panel.querySelector('[data-retry]')?.addEventListener('click', () => withVideo(panel, ctx, deps, render));
  }
}

// ---------------------------------------------------------------- Audience
export function audienceTab(deps) {
  return (panel, ctx) => {
    let alive = true; let period = '30d';
    const draw = (client, video) => (async () => {
      const root = panel.querySelector('.sv-analytics');
      const a = await loadAudience(client, video.id, period, deps.now?.());
      if (!alive) return;
      const total = (a.segments.new_viewers || 0) + (a.segments.returning_viewers || 0);
      const maxScore = Math.max(1, ...a.interests.map((i) => i.decayed_score));
      root.innerHTML = `
        <div class="sv-heading"><div><div class="sv-breadcrumb">Observed engagement</div><h1>Audience insights</h1></div>
          <div class="sv-segment" role="group" aria-label="Reporting period">${Object.entries(PERIOD_LABEL).map(([k, l]) => `<button type="button" data-p="${k}" aria-pressed="${k === period}" class="${k === period ? 'active' : ''}">${l}</button>`).join('')}</div></div>
        <p class="sv-hint">${esc(SCORE_EXPLANATION)}</p>
        ${total === 0 ? note('No viewing sessions in this period yet. Segments and interests appear as people watch.') : `
        <div class="sv-stat-grid">${Object.entries(SEGMENT_LABELS).map(([k, l]) => `<div class="sv-stat"><div class="sv-stat-label">${esc(l)}</div><div class="sv-stat-value">${a.segments[k] ?? 0}</div></div>`).join('')}</div>
        <div class="sv-card"><h3>Interest in your topics</h3><p class="sv-subtitle">Sessions, with recent activity counting more. Map sections to interests in the Retarget tab.</p>
          ${a.interests.length ? `<div class="sv-bars">${a.interests.map((i) => `<div class="sv-bar-row"><div class="sv-bar-label" title="${esc(i.interest_type)}">${esc(i.interest)}</div><div class="sv-bar-track"><div class="sv-bar-fill" style="width:${(i.decayed_score / maxScore) * 100}%"></div></div><div class="sv-bar-number" title="${i.high_interest_sessions} high-interest">${i.sessions}</div></div>`).join('')}</div>` : '<p class="sv-subtitle sv-empty">No interests scored yet. Map video sections to products or services in the Retarget tab, then publish again.</p>'}
        </div>`}`;
      root.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { period = b.dataset.p; draw(client, video).catch(fail); }));
    })();
    const fail = (err) => { if (alive) wrap(panel, `<div class="sv-card" role="alert"><p class="sv-subtitle">${esc(err.message)}</p></div>`); };
    withVideo(panel, ctx, deps, (client, video) => draw(client, video));
    return () => { alive = false; };
  };
}

// ---------------------------------------------------------------- Retarget
export function retargetTab(deps) {
  return (panel, ctx) => {
    let alive = true;
    withVideo(panel, ctx, deps, async (client, video) => {
      // The list row omits the heavy `data` column; the mapping editor needs the project's scenes.
      const original = (await loadProject(client, ctx.project.id)) || ctx.project;
      const [aud, followups] = await Promise.all([loadAudience(client, video.id, '30d', deps.now?.()), listFollowups(client, original.id)]);
      if (!alive) return;
      const map = seedInterestMap(original.data, original.settings?.interestMap ?? video.project?.interestMap);
      const url = video.published ? canonicalUrl(video) : null;
      const recs = recommend({ interests: aud.interests, segments: aud.segments, project: { projectId: original.id, projectName: original.name, videoUrl: url } });
      const compare = await loadFollowupComparison(client, original, followups, deps.now?.());
      if (!alive) return;
      const root = wrap(panel, `
        <div class="sv-heading"><div><div class="sv-breadcrumb">Last 30 days</div><h1>Retarget</h1></div></div>
        <div class="sv-card"><div class="sv-panel-head"><h3>Recommended follow-ups</h3><span class="sv-pill">${recs.length}</span></div>
          <p class="sv-subtitle">Recommendations are suggestions based on observed engagement. Nothing is sent to anyone automatically.</p>
          ${recs.length ? recs.map((r, i) => `<div class="sv-opportunity" style="cursor:default"><span class="sv-op-content"><strong>${esc(r.title)}</strong><span><b>Observed:</b> ${esc(r.observed)}</span><b>Recommendation: ${esc(r.suggestion)}</b></span><button type="button" class="sv-primary-btn" data-rec="${i}">Create follow-up</button></div>`).join('') : '<p class="sv-subtitle sv-empty">No recommendations yet. They appear once viewers show interest in a mapped section, pricing or a call to action.</p>'}
          ${aud.interests.length ? `<div style="margin-top:12px"><button type="button" class="sv-primary-btn" data-ai-suggest>Improve with AI</button> <span class="sv-hint">Optional. Sends anonymous session counts and your section names to OpenAI, only when you press it, using your own OpenAI key. Nothing is sent to viewers.</span>
            <div data-ai-msg role="status" class="sv-hint"></div><div data-ai-recs></div></div>` : ''}
        </div>
        <div class="sv-card"><h3>Map sections to interests</h3>
          <p class="sv-subtitle">Tell SmartVideo what each part of your video is about. Sections come from your timeline scenes. Changes apply to viewers after you publish the video again.</p>
          ${map.length ? `<div data-map>${map.map((m, i) => `<div class="sv-section-bar" data-row="${i}"><div><span>${esc(m.title)} <small class="sv-subtitle">${fmtTime(m.start)}–${fmtTime(m.end)}${m.clipIds.length ? ` · ${m.clipIds.length} call${m.clipIds.length === 1 ? '' : 's'} to action` : ''}</small></span></div>
              <div class="sv-custom-range"><label>Type<select data-type="${i}">${INTEREST_TYPES.map((t) => `<option value="${t}" ${(m.interest?.type || 'service') === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
              <label>Product, service or topic<input type="text" maxlength="80" data-label="${i}" value="${esc(m.interest?.label || '')}" placeholder="e.g. Roof repair" /></label></div></div>`).join('')}
            <button type="button" class="sv-primary-btn" data-save-map>Save mapping</button> <button type="button" class="sv-secondary-btn" data-ai-labels>Suggest labels with AI</button> <span class="sv-hint" data-map-msg role="status"></span>
            <p class="sv-hint">Suggest labels uses your own OpenAI key and sends section names and on-screen text. Review before saving.</p></div>`
            : '<p class="sv-subtitle">This project has fewer than two scenes. Add scenes to the timeline to map sections to interests.</p>'}
        </div>
        ${compare.length > 1 ? `<div class="sv-card"><h3>Original vs follow-ups</h3><div style="overflow:auto"><table class="pz-table"><thead><tr><th></th><th>Plays</th><th>Completed</th><th>CTA</th><th>Leads</th></tr></thead><tbody>${compare.map((r) => `<tr><td>${esc(r.kind)}: ${esc(r.name)}</td>${r.published ? `<td>${r.plays}</td><td>${r.completion == null ? '—' : r.completion + '%'}</td><td>${r.cta}</td><td>${r.leads}</td>` : '<td colspan="4"><span class="sv-hint">Not published yet</span></td>'}</tr>`).join('')}</tbody></table></div><p class="sv-hint">Last 90 days. Counts are viewing sessions, so compare similar audiences with care.</p></div>` : ''}`);
      const flash = (m) => { const el = root.querySelector('[data-map-msg]'); if (el) el.textContent = m; };
      root.querySelector('[data-save-map]')?.addEventListener('click', async () => {
        const entries = map.map((m, i) => ({ ...m, interest: root.querySelector(`[data-label="${i}"]`).value.trim() ? { type: root.querySelector(`[data-type="${i}"]`).value, label: root.querySelector(`[data-label="${i}"]`).value } : null }));
        try { const saved = await saveInterestMap(client, original.id, original.settings, entries); original.settings = { ...(original.settings || {}), interestMap: saved }; deps.onInterestMapSaved?.(saved); flash(`Saved ${saved.length} mapping${saved.length === 1 ? '' : 's'}. Publish again to apply it to viewers.`); } catch (e) { flash(e.message); }
      });
      const launch = async (b, followup) => {
        b.disabled = true;
        try { await launchFollowup({ client, original, followup, navigate: deps.navigate, videoUrl: url, openFollowup: deps.openFollowup }); } catch (e) { b.disabled = false; deps.onToast?.(e.message, 'error'); }
      };
      root.querySelectorAll('[data-rec]').forEach((b) => b.addEventListener('click', () => launch(b, recs[Number(b.dataset.rec)].followup)));

      // Optional AI (OpenAI Responses API, the owner's own key). Suggestions only: nothing is applied or sent automatically.
      const ask = deps.runLlm || runLlm;
      const sections = sectionContext(original.data, map);
      const busy = async (btn, msgEl, working, job) => {
        btn.disabled = true; msgEl.textContent = working;
        try { await job(); } catch (e) { msgEl.textContent = e.message; } finally { if (alive) btn.disabled = false; }
      };
      const aiBtn = root.querySelector('[data-ai-suggest]');
      aiBtn?.addEventListener('click', () => {
        const msg = root.querySelector('[data-ai-msg]'); const box = root.querySelector('[data-ai-recs]');
        busy(aiBtn, msg, 'Asking OpenAI…', async () => {
          const { data } = await ask('retarget-suggest', { data: suggestInput({ interests: aud.interests, segments: aud.segments, sections, projectName: original.name }) });
          if (!alive) return;
          const cards = aiRecommendations(data, { project: { projectId: original.id, projectName: original.name, videoUrl: url }, interests: aud.interests });
          msg.textContent = cards.length ? 'AI suggestions. Check them before using them.' : 'The AI had no suggestions for these topics.';
          box.innerHTML = cards.map((r, i) => `<div class="sv-opportunity" style="cursor:default"><span class="sv-op-content"><strong>${esc(r.title)} <span class="sv-pill">AI suggestion</span></strong><span><b>Observed:</b> ${esc(r.observed)}</span><span>${esc(r.why)}</span><b>Recommendation: ${esc(r.suggestion)}</b><span class="sv-hint" data-plan-out="${i}"></span></span><span><button type="button" class="sv-secondary-btn" data-ai-plan="${i}">Plan with AI</button> <button type="button" class="sv-primary-btn" data-ai-rec="${i}">Create follow-up</button></span></div>`).join('');
          box.querySelectorAll('[data-ai-rec]').forEach((b) => b.addEventListener('click', () => launch(b, cards[Number(b.dataset.aiRec)].followup)));
          box.querySelectorAll('[data-ai-plan]').forEach((b) => b.addEventListener('click', () => {
            const card = cards[Number(b.dataset.aiPlan)]; const out = box.querySelector(`[data-plan-out="${b.dataset.aiPlan}"]`);
            busy(b, out, 'Planning…', async () => {
              const res = await ask('followup-plan', { data: { topic: card.interest, interestType: card.interestType, suggestedMessage: card.followup.suggestedMessage, sections } });
              if (!alive) return;
              const plan = aiPlan(res.data, map); const body = planText(plan);
              card.followup.aiPlan = body; // carried in the follow-up brief; the timeline itself is never edited
              out.innerHTML = body ? `<br><b>AI plan (suggestion):</b><br>${esc(body).replace(/\n/g, '<br>')}<br>It is saved with the follow-up when you create it.` : 'The AI returned no plan.';
            });
          }));
        });
      });
      const labelBtn = root.querySelector('[data-ai-labels]');
      labelBtn?.addEventListener('click', () => busy(labelBtn, root.querySelector('[data-map-msg]'), 'Asking OpenAI…', async () => {
        const { data } = await ask('label-sections', { data: { sections } });
        if (!alive) return;
        const labels = aiLabels(data, map);
        labels.forEach((l) => { const i = map.findIndex((m) => m.id === l.id); root.querySelector(`[data-type="${i}"]`).value = l.type; root.querySelector(`[data-label="${i}"]`).value = l.label; });
        flash(labels.length ? `AI filled ${labels.length} label${labels.length === 1 ? '' : 's'}. Review them, then press Save mapping.` : 'No empty sections to label.');
      }));
    });
    return () => { alive = false; };
  };
}

// ---------------------------------------------------------------- Notifications
export function notificationsTab(deps) {
  return (panel, ctx, opts = {}) => {
    let alive = true;
    wrap(panel, '<div class="prj-skel" aria-busy="true"><i></i></div>');
    (async () => {
      try {
        const client = await deps.getClient();
        const [page, loadedPrefs] = await Promise.all([listNotifications(client, ctx.project.id), loadPreferences(client)]); let prefs = loadedPrefs;
        let notes = page.rows; let hasMore = page.hasMore; let pushCard = null;
        if (!alive) return;
        const typeLabel = Object.fromEntries(NOTIFICATION_TYPES);
        const grouped = new Set(NOTIFICATION_GROUPS.flatMap((g) => g.types));
        let pushUsable = false; // master "Send me push notifications" is on and push is set up here (reported by the push card)
        let pushed = new Set(effectivePushTypes(prefs)); // all derived from the SAVED prefs again on every draw()
        const typeRow = (k, l) => {
          const canPush = grouped.has(k);
          return `<div style="display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;justify-content:space-between" data-type-row="${k}">
            <span>${esc(l)}</span>
            <span style="display:flex;gap:16px;align-items:center">
              <label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" name="type" value="${k}" aria-label="${esc(l)}: Alert" ${prefs.enabled_types.includes(k) ? 'checked' : ''}/> Alert</label>
              ${canPush ? `<label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" name="pushtype" value="${k}" aria-label="${esc(l)}: Push" ${pushed.has(k) ? 'checked' : ''}/> Push</label>` : '<span class="sv-hint">Never sends a push</span>'}
            </span></div>`;
        };
        const groupsHtml = () => NOTIFICATION_GROUPS.map((g) => `<fieldset style="border:0;padding:0;margin:0 0 8px" data-group-box="${g.id}">
              <legend style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">${esc(g.label)}</legend>
              <div style="display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;justify-content:space-between">
                <span><strong>${esc(g.label)}</strong> <span class="sv-hint">(${esc(g.detail)})</span></span>
                <span style="display:flex;gap:16px;align-items:center">
                  <label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" data-group="${g.id}" aria-label="${esc(g.label)}: all Alert types" ${groupState(prefs.enabled_types, g.id) === 'all' ? 'checked' : ''}/> Alert</label>
                  <label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" data-group-push="${g.id}" aria-label="${esc(g.label)}: all Push types" ${pushGroupState(prefs.enabled_types, [...pushed], g.id) === 'all' ? 'checked' : ''}/> Push</label>
                </span></div>
              <div style="display:flex;flex-direction:column;gap:4px;margin:4px 0 0 24px">${g.types.map((k) => typeRow(k, typeLabel[k] || k)).join('')}</div></fieldset>`).join('')
          + NOTIFICATION_TYPES.filter(([k]) => !grouped.has(k)).map(([k, l]) => typeRow(k, l)).join('');
        const syncGroups = (form) => {
          // Pushes and e-mails are made from the in-app alert itself: with In-app alerts off no alert is created, so neither is ever sent.
          const inApp = form.querySelector('[name=inapp]')?.checked !== false;
          const inAppHint = form.querySelector('[data-inapp-hint]');
          if (inAppHint) inAppHint.textContent = !inApp && (pushUsable || form.querySelector('[name=email]')?.checked) ? 'In-app alerts is off, so no alerts are created and no push or e-mail is sent. Turn it on to receive them.' : '';
          form.querySelectorAll('[name=pushtype]').forEach((p) => {
            const alert = form.querySelector(`[name=type][value="${p.value}"]`);
            if (alert && !alert.checked) p.checked = false; // Push only exists for alerts that are on
            p.disabled = !pushUsable || !inApp || !alert?.checked;
          });
          NOTIFICATION_GROUPS.forEach((g) => {
            const box = form.querySelector(`[data-group="${g.id}"]`); if (!box) return;
            const kids = [...form.querySelectorAll(`[data-group-box="${g.id}"] [name=type]`)]; const n = kids.filter((k) => k.checked).length;
            box.checked = n === kids.length; box.indeterminate = n > 0 && n < kids.length;
            const pbox = form.querySelector(`[data-group-push="${g.id}"]`);
            const pkids = [...form.querySelectorAll(`[data-group-box="${g.id}"] [name=pushtype]`)].filter((k) => form.querySelector(`[name=type][value="${k.value}"]`)?.checked);
            const pn = pkids.filter((k) => k.checked).length;
            pbox.checked = pkids.length > 0 && pn === pkids.length; pbox.indeterminate = pn > 0 && pn < pkids.length;
            pbox.disabled = !pushUsable || !inApp || pkids.length === 0;
          });
        };
        const zoneNow = browserTimeZone();
        let quiet = quietToForm(prefs.quiet_hours, zoneNow);
        const quietHtml = () => `<fieldset style="border:0;padding:0;margin:12px 0" data-quiet>
              <legend><strong>Quiet hours</strong></legend>
              <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="quiet" ${quiet.enabled ? 'checked' : ''}/> Enable quiet hours</label>
              <div class="sv-custom-range"><label>From<input type="time" name="quiet-start" value="${esc(quiet.start)}" ${quiet.enabled ? '' : 'disabled'}/></label>
                <label>Until<input type="time" name="quiet-end" value="${esc(quiet.end)}" ${quiet.enabled ? '' : 'disabled'}/></label>
                <label>Time zone<select name="quiet-zone" ${quiet.enabled ? '' : 'disabled'}>${timeZoneOptions([quiet.timeZone, zoneNow]).map((z) => `<option value="${esc(z)}" ${z === quiet.timeZone ? 'selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('')}</select></label></div>
              <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="quiet-summary" ${quiet.summary ? 'checked' : ''} ${quiet.enabled ? '' : 'disabled'}/> Send me one summary push when quiet hours end</label>
              <p class="sv-hint" data-quiet-hint role="status"></p>
              <p class="sv-hint" data-quiet-note></p></fieldset>`;
        const readQuiet = (form) => quietFromForm({ enabled: form.querySelector('[name=quiet]').checked, start: form.querySelector('[name=quiet-start]').value, end: form.querySelector('[name=quiet-end]').value, timeZone: form.querySelector('[name=quiet-zone]').value, summary: form.querySelector('[name=quiet-summary]').checked }, deps.now?.());
        const syncQuiet = (form) => {
          const on = form.querySelector('[name=quiet]').checked;
          ['quiet-start', 'quiet-end', 'quiet-zone', 'quiet-summary'].forEach((n) => { form.querySelector(`[name=${n}]`).disabled = !on; });
          const r = readQuiet(form);
          form.querySelector('[data-quiet-note]').textContent = form.querySelector('[name=quiet-summary]').checked ? QUIET_NOTE_SUMMARY : QUIET_NOTE_DROPPED;
          form.querySelector('[data-quiet-hint]').textContent = r.error || (r.same ? 'From and Until are the same time, so quiet hours are off.' : '');
        };
        // Every preference write goes through one chain, and each payload is built from the latest saved prefs when it runs, so the push
        // toggle and the form (or two quick saves) can never overwrite each other's change with a stale copy.
        let writeChain = Promise.resolve();
        const savePrefs = (build, saveOpts) => {
          const run = writeChain.then(async () => { prefs = await savePreferences(client, build(prefs), saveOpts); return prefs; });
          writeChain = run.catch(() => {});
          return run;
        };
        const draw = () => {
          pushed = new Set(effectivePushTypes(prefs)); quiet = quietToForm(prefs.quiet_hours, zoneNow);
          const root = wrap(panel, `
            <div class="sv-heading"><div><div class="sv-breadcrumb">Owner alerts</div><h1>Notifications</h1></div>${notes.some((n) => !n.read_at) ? '<button type="button" class="sv-secondary-btn" data-read-all>Mark all as read</button>' : ''}</div>
            <div class="sv-card"><h3>History</h3>
              ${notes.length ? notes.map((n) => `<div class="sv-opportunity" data-n="${esc(n.id)}" style="cursor:default"><span class="sv-op-icon"><span class="sv-icon">${n.type === 'new_lead' || n.type === 'contact_cta' ? '♧' : n.type === 'pricing_cta' || n.type === 'interest_surge' || n.type === 'milestone' ? '↗' : '↻'}</span>${n.read_at ? '' : '<span class="sv-op-unread" role="img" aria-label="Unread"></span>'}</span>
                <span class="sv-op-content"><strong>${esc(n.title)}</strong><span>${esc(n.summary)}</span>${n.interest ? `<span>Interest: ${esc(n.interest)}</span>` : ''}${n.metrics?.score ? `<span>Observed engagement score: ${esc(n.metrics.score)}</span>` : ''}<span>${esc(typeLabel[n.type] || n.type)} · ${esc(new Date(n.created_at).toLocaleString())}</span>
                  <span class="sv-toolbar-actions" style="justify-content:flex-start;flex-wrap:wrap"><button type="button" class="sv-secondary-btn" data-go="analytics">View analytics</button><button type="button" class="sv-secondary-btn" data-go="audience">View engagement</button><button type="button" class="sv-secondary-btn" data-go="retarget">Open Retarget</button>${n.interest ? '<button type="button" class="sv-secondary-btn" data-follow>Create follow-up</button>' : ''}${n.read_at ? '' : '<button type="button" class="sv-secondary-btn" data-read>Mark as read</button>'}</span></span></div>`).join('') : '<p class="sv-subtitle sv-empty">No alerts for this video yet. You will be notified about new leads, high-interest viewers, pricing and contact clicks and milestones.</p>'}
              ${hasMore ? '<button type="button" class="sv-secondary-btn" data-more>Show older alerts</button>' : ''}
            </div>
            <form class="sv-card" data-prefs aria-label="Notification preferences"><h3>Preferences</h3>
              <p class="sv-subtitle">Applies to all of your videos. Alerts always appear in the app. Choose which ones also send a push to your devices.</p>
              <div class="sv-custom-range" style="flex-direction:column;align-items:stretch" data-groups>${groupsHtml()}</div>
              ${quietHtml()}
              <div class="sv-custom-range"><label>High-interest threshold<input type="number" name="threshold" min="10" max="500" value="${esc(prefs.interest_threshold)}"/></label>
                <label>Digest<select name="digest"><option value="off">Off</option><option value="daily" ${prefs.digest_frequency === 'daily' ? 'selected' : ''}>Daily</option><option value="weekly" ${prefs.digest_frequency === 'weekly' ? 'selected' : ''}>Weekly</option></select></label></div>
              <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="inapp" ${prefs.in_app ? 'checked' : ''}/> In-app alerts</label>
              <p class="sv-hint" data-inapp-hint role="status"></p>
              <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="email" ${prefs.email ? 'checked' : ''}/> Email alerts</label>
              <p class="sv-hint">Email alerts go to the address on your account. Pushes and email follow the same quiet hours.</p>
              <button type="submit" class="sv-primary-btn">Save preferences</button> <span class="sv-hint" data-prefs-msg role="status"></span></form>`);
          root.querySelectorAll('[data-n]').forEach((el) => {
            const n = notes.find((x) => x.id === el.dataset.n);
            el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => ctx.openTab(b.dataset.go)));
            el.querySelector('[data-read]')?.addEventListener('click', async () => { await markRead(client, [n.id]); n.read_at = new Date().toISOString(); deps.onUnreadChanged?.(); draw(); });
            el.querySelector('[data-follow]')?.addEventListener('click', async () => {
              try { await launchFollowup({ client, original: ctx.project, followup: { interest: n.interest, interestType: n.metrics?.type || 'topic', ctaPurpose: 'learn_more', suggestedMessage: `Follow up on ${n.interest}.` }, navigate: deps.navigate }); } catch (e) { deps.onToast?.(e.message, 'error'); }
            });
            if (opts.focusId === n.id) { el.scrollIntoView?.({ block: 'center' }); if (!n.read_at) markRead(client, [n.id]).then(() => { n.read_at = new Date().toISOString(); deps.onUnreadChanged?.(); draw(); }).catch(() => {}); }
          });
          root.querySelector('[data-more]')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget; // currentTarget is null after an await
            btn.disabled = true;
            try { const next = await listNotifications(client, ctx.project.id, { offset: notes.length }); notes = [...notes, ...next.rows]; hasMore = next.hasMore; draw(); } catch (err) { btn.disabled = false; btn.textContent = err.message || 'Could not load more'; }
          });
          root.querySelector('[data-read-all]')?.addEventListener('click', async () => {
            try {
              await markRead(client, notes.filter((n) => !n.read_at).map((n) => n.id));
              notes.forEach((n) => { n.read_at = n.read_at || new Date().toISOString(); }); deps.onUnreadChanged?.(); draw();
            } catch (err) { deps.onToast?.(err.message || 'Could not mark alerts as read', 'error'); }
          });
          const prefsForm = root.querySelector('[data-prefs]'); syncGroups(prefsForm); syncQuiet(prefsForm);
          prefsForm.addEventListener('change', (e) => {
            const g = e.target?.dataset?.group; const gp = e.target?.dataset?.groupPush;
            if (g) prefsForm.querySelectorAll(`[data-group-box="${g}"] [name=type]`).forEach((k) => { k.checked = e.target.checked; });
            if (gp) prefsForm.querySelectorAll(`[data-group-box="${gp}"] [name=pushtype]`).forEach((k) => { if (prefsForm.querySelector(`[name=type][value="${k.value}"]`)?.checked) k.checked = e.target.checked; });
            syncGroups(prefsForm); syncQuiet(prefsForm);
          });
          prefsForm.addEventListener('input', () => syncQuiet(prefsForm));
          pushCard?.destroy(); pushCard = mountPushCard(root, {
            getClient: () => deps.getClient(), pushEnabled: prefs.push, onToast: deps.onToast, ...(deps.push || {}),
            onState: ({ available, on }) => { pushUsable = available && on; const f = root.querySelector('[data-prefs]'); if (f) syncGroups(f); },
            onPushPref: async (v) => { await savePrefs((p) => ({ ...p, push: v })); },
          });
          root.querySelector('[data-prefs]').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const msg = f.querySelector('[data-prefs-msg]');
            const q = readQuiet(f);
            if (q.error) { msg.textContent = `Quiet hours: ${q.error}`; return; }
            try {
              let columnMissing = false;
              const fromForm = { // read now: the form is what the owner sees at the moment of saving
                enabled_types: [...f.querySelectorAll('[name=type]:checked')].map((x) => x.value), push_types: [...f.querySelectorAll('[name=pushtype]:checked')].map((x) => x.value),
                interest_threshold: f.querySelector('[name=threshold]').value, digest_frequency: f.querySelector('[name=digest]').value, in_app: f.querySelector('[name=inapp]').checked, email: f.querySelector('[name=email]').checked, quiet_hours: q.value,
              };
              await savePrefs((p) => ({ ...p, ...fromForm }), { onPushTypesMissing: () => { columnMissing = true; } });
              msg.textContent = columnMissing ? 'Saved. Per-type push choices need a database update, so push still follows your alert selection.' : 'Saved.';
            } catch (err) { msg.textContent = err.message; }
          });
        };
        draw();
      } catch (err) {
        if (alive) wrap(panel, `<div class="sv-card" role="alert"><h3>Could not load notifications</h3><p class="sv-subtitle">${esc(err.message)}</p></div>`);
      }
    })();
    return () => { alive = false; };
  };
}

// ---------------------------------------------------------------- Publish & Share
export const RETENTION_NOTE = 'Viewer data is kept for 90 days as individual sessions; daily totals are kept longer. Viewers are anonymous and no IP addresses are stored.';

/**
 * For the project open in the editor this embeds the full Share panel (publish, update, slug, privacy, revisions).
 * For any other project it shows the published video's status and link, and tells the owner how to change it.
 * Both get the analytics data controls (retention note + delete).
 *   deps.getOpenProjectId(), deps.mountShare(host) -> { destroy }
 */
export function shareTab(deps) {
  return (panel, ctx) => {
    let alive = true; let shared = null;
    wrap(panel, '<div class="prj-skel" aria-busy="true"><i></i></div>');
    (async () => {
      try {
        const client = await deps.getClient();
        const video = await getProjectVideo(client, ctx.project.id, ctx.project.videoId);
        if (!alive) return;
        const isOpen = deps.getOpenProjectId?.() === ctx.project.id && !!deps.mountShare;
        const url = video ? canonicalUrl(video) : null;
        const root = wrap(panel, `
          <div class="sv-heading"><div><div class="sv-breadcrumb">Hosted interactive player</div><h1>Publish &amp; share</h1></div>
            ${video ? `<span class="sv-status ${video.published ? 'sv-status-published' : ''}">${video.published ? '✓ published' : 'unpublished'}</span>` : ''}</div>
          <p class="sv-subtitle">Clicks, calls and forms are measured on the hosted page. An exported MP4 file cannot contain clickable overlays. Publishing never replaces your editable project.</p>
          ${isOpen ? '<div class="sv-card" data-share-host></div>' : `
          <div class="sv-card">
            ${video ? `<h3>${esc(video.title)}</h3>
              <div class="sv-custom-range" style="margin:12px 0"><label style="flex:1;min-width:220px">Link<input type="text" readonly value="${esc(url)}" aria-label="Share link" style="width:100%"/></label></div>
              <div class="sv-toolbar-actions" style="justify-content:flex-start">
                <button type="button" class="sv-secondary-btn" data-copy>Copy link</button>
                <button type="button" class="sv-secondary-btn" data-toggle>${video.published ? 'Unpublish' : 'Publish again'}</button></div>
              <p class="sv-hint" data-msg role="status">Revision ${esc(video.revision)} · ${esc(video.privacy === 'unlisted' ? 'unlisted' : 'public')}. To publish changes or edit the link, open this project in the editor.</p>`
            : '<h3>Not published yet</h3><p class="sv-subtitle">Open this project in the editor and use Publish &amp; share to create its hosted link.</p>'}
          </div>`}
          ${video ? `<div class="sv-card"><h3>Analytics data</h3><p class="sv-subtitle">${esc(RETENTION_NOTE)}</p>
            <button type="button" class="sv-secondary-btn" data-delete-analytics>Delete all analytics for this video</button>
            <p class="sv-hint" data-del-msg role="status"></p></div>` : ''}`);
        if (isOpen) shared = await deps.mountShare(root.querySelector('[data-share-host]'));
        root.querySelector('[data-copy]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); root.querySelector('[data-msg]').textContent = 'Link copied.'; } catch { root.querySelector('[data-msg]').textContent = 'Could not copy automatically; select the link and copy it.'; } });
        root.querySelector('[data-toggle]')?.addEventListener('click', async () => {
          try { await setPublished(client, video.id, !video.published); ctx.refresh?.(); ctx.openTab('share'); } catch (e) { root.querySelector('[data-msg]').textContent = e.message; }
        });
        root.querySelector('[data-delete-analytics]')?.addEventListener('click', async () => {
          if (!globalThis.confirm('Delete all collected analytics (sessions, events, daily totals) for this video? This cannot be undone. Notifications and leads are kept.')) return;
          const msg = root.querySelector('[data-del-msg]');
          try {
            const { data, error } = await client.rpc('delete_video_analytics', { p_video_id: video.id });
            if (error) throw new Error(error.message);
            msg.textContent = `Deleted ${Number(data?.sessions_deleted) || 0} viewing sessions and all daily totals.`;
            ctx.refresh?.();
          } catch (e) { msg.textContent = e.message || 'Could not delete analytics'; }
        });
      } catch (err) {
        if (alive) wrap(panel, `<div class="sv-card" role="alert"><h3>Could not load publishing details</h3><p class="sv-subtitle">${esc(err.message)}</p></div>`);
      }
    })();
    return () => { alive = false; try { shared?.destroy?.(); } catch { /* gone */ } };
  };
}
