/**
 * "Browser push notifications" card for the Alerts preferences. Plain DOM, styled with the analytics `sv-*`
 * classes. Hidden behind a short message when the site has no VAPID key; never throws.
 *
 *   mountPushCard(host, { getClient, pushEnabled, onPushPref, vapidKey?, env?, onToast? }) -> { destroy, ready }
 *   getClient()          Supabase client (verified identity) used for the owner_push_subscriptions row
 *   pushEnabled          current retarget_preferences.push value
 *   onState({ available, on })  called after every redraw: `available` = the push setup exists on this site and browser (the master checkbox is shown), `on` = its value
 *   onPushPref(boolean)  persists retarget_preferences.push (rejects -> the toggle is put back)
 */
import { inspectPush, subscribe, unsubscribe, sendTestNotification, vapidKeyFromEnv } from './pushClient.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mountPushCard(host, { getClient, pushEnabled = false, onPushPref, vapidKey = vapidKeyFromEnv(), env = globalThis, onToast, onState } = {}) {
  let alive = true; let busy = false; let saving = false; let info = null; let note = ''; let pref = !!pushEnabled;
  const card = host.ownerDocument.createElement('section');
  card.className = 'sv-card';
  card.setAttribute('data-push-card', '');
  card.setAttribute('aria-labelledby', 'sv-push-title');
  host.appendChild(card);

  const draw = () => {
    if (!alive) return;
    if (!info) { card.innerHTML = '<h3 id="sv-push-title">Browser push notifications</h3><p class="sv-subtitle" role="status">Checking this device...</p>'; return; }
    const usable = info.state === 'on' || info.state === 'off';
    const on = info.state === 'on';
    card.innerHTML = `<h3 id="sv-push-title">Browser push notifications</h3>
      <p class="sv-subtitle">Get an alert on this device even when the site is closed.</p>
      <p class="sv-hint" data-push-status role="status">${esc(note || info.message)}</p>
      ${usable ? `<div class="sv-toolbar-actions" style="justify-content:flex-start;flex-wrap:wrap;gap:8px;margin:8px 0">
        <button type="button" class="${on ? 'sv-secondary-btn' : 'sv-primary-btn'}" data-help="alerts push toggle" data-push-toggle ${busy ? 'disabled' : ''}>${on ? 'Disable on this device' : 'Enable on this device'}</button>
        ${on ? `<button type="button" class="sv-secondary-btn" data-help="alerts push test" data-push-test ${busy ? 'disabled' : ''}>Send test notification</button>` : ''}</div>` : ''}
      ${info.state === 'hidden' || info.state === 'unsupported' || info.state === 'no-service-worker' ? '' : `<label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="push" data-help="alerts push pref" ${pref ? 'checked' : ''} ${saving ? 'disabled' : ''}/> Send me push notifications</label>`}`;
    card.querySelector('[data-push-toggle]')?.addEventListener('click', onToggle);
    card.querySelector('[data-push-test]')?.addEventListener('click', onTest);
    card.querySelector('[name=push]')?.addEventListener('change', onPref);
    try { onState?.({ available: !!card.querySelector('[name=push]'), on: pref }); } catch { /* the host's callback must never break the card */ }
  };

  const refresh = async () => { try { info = await inspectPush({ vapidKey, env, client: await Promise.resolve().then(() => getClient()).catch(() => null) }); } catch { info = { state: 'unsupported', message: 'Push notifications are not available here.' }; } draw(); };

  // One preference save at a time: while one is pending the checkbox is drawn disabled (a redraw from another click must not
  // bring it back enabled) and a second request is ignored, so a failure always restores the value from before THIS save.
  async function savePref(value) {
    if (saving) return;
    const before = pref; pref = value; saving = true;
    try { await onPushPref?.(value); } catch (err) { pref = before; note = err?.message || 'Could not save this setting.'; } finally { saving = false; }
  }

  async function onToggle() {
    if (busy) return;
    busy = true; draw();
    try {
      if (info.state === 'on') {
        const r = await unsubscribe({ registration: info.registration, client: await getClient() });
        note = r.message;
      } else {
        // Permission is requested here, inside the click handler, never on page load.
        const r = await subscribe({ vapidKey, registration: info.registration, client: await getClient(), env });
        note = r.message;
        if (r.status === 'subscribed' && !pref) await savePref(true);
      }
    } catch (err) { note = err?.message || 'Something went wrong.'; }
    busy = false;
    await refresh();
  }

  async function onTest() {
    if (busy) return;
    const r = await sendTestNotification({ registration: info.registration, env });
    note = r.message; draw();
    if (r.status === 'error') onToast?.(r.message, 'error');
  }

  async function onPref(e) {
    const box = e.currentTarget;
    box.disabled = true;
    await savePref(box.checked);
    note = note || (pref ? 'Push alerts are on.' : 'Push alerts are off.');
    draw();
    note = '';
  }

  draw();
  const ready = refresh();
  return { ready, destroy() { alive = false; card.remove(); } };
}
