import { muapi } from '../lib/muapi.js';
import { createNotificationsBell } from '../lib/notificationsBell.js';
import { initNotifications } from '../lib/notifications/index.js';
import { installMuapiNotifications } from '../lib/notifications/muapiHooks.js';
import { createNotificationCenter } from './notifications/NotificationCenter.js';
import { focusAnchorFor } from './studio/StudioFocusBell.js'; // full screen hides this bar: the center then returns focus to the studio's mirror bell
import { showToast, dismissToast } from '../lib/loading.js';
import { supabase, rawClient, primeSupabaseIdentity, getSupabaseAccessToken, getClerkUserId } from '../lib/supabase.js';
import { createChecklistChip } from './ChecklistChip.js';
import { createSmartVidLogo } from './brand/SmartVidLogo.js';

// App top bar: logo, credit balance, API key and account.
// Studio navigation lives only in the left side menu (src/components/Sidebar.js),
// so the top bar deliberately has no menu of its own.
export function Header(navigate) {
  const header = document.createElement('header');
  header.className = 'w-full flex flex-col z-50 sticky top-0';

  const navBar = document.createElement('div');
  // On phones the side menu's fixed hamburger sits at the top-left, so leave room for it.
  navBar.className = 'w-full h-14 bg-app-bg flex items-center justify-between pl-16 pr-4 md:px-6 border-b border-white/5 backdrop-blur-md';

  const leftPart = document.createElement('div');
  leftPart.className = 'flex items-center gap-6';

  const logoContainer = document.createElement('div');
  logoContainer.className = 'cursor-pointer hover:scale-110 transition-transform';
  logoContainer.innerHTML = `
    <div class="w-8 h-8 bg-white rounded-lg flex items-center justify-center p-1.5 shadow-lg">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="black"/>
        <path d="M2 17L12 22L22 17" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M2 12L12 17L22 12" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>
  `;
  logoContainer.onclick = () => navigate('apps');
  logoContainer.setAttribute('data-tour', 'logo'); // guided tours (src/lib/tours)
  logoContainer.setAttribute('role', 'link');
  logoContainer.setAttribute('aria-label', 'All apps');

  // The animated SmartVid logo comes first on the left (plays on load and again on hover); it opens the home page.
  leftPart.appendChild(createSmartVidLogo({ href: '/', size: 28 }));
  leftPart.appendChild(logoContainer);

  const rightPart = document.createElement('div');
  rightPart.className = 'flex items-center gap-3';

  const keyBtn = document.createElement('button');
  keyBtn.className = 'p-2 text-secondary hover:text-white transition-colors';
  keyBtn.title = 'Update API Key';
  keyBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3m-3-3l-2.25-2.25"/></svg>';
  // Opens the API keys window. It used to delete the Muapi key and reload on a single click, which lost a saved key to a misclick.
  keyBtn.onclick = () => {
    window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'settings' } }));
  };

  // MuAPI credit balance, refreshed after each generation and when the tab
  // regains focus. Hidden until a balance has been read.
  const balanceChip = document.createElement('span');
  balanceChip.className = 'hidden px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-bold text-secondary whitespace-nowrap';
  balanceChip.title = 'MuAPI credit balance';
  const refreshBalance = async () => {
    try {
      const balance = await muapi.getBalance();
      if (balance === null) { balanceChip.classList.add('hidden'); return; }
      balanceChip.textContent = `$${balance.toFixed(2)}`;
      balanceChip.classList.remove('hidden');
    } catch {
      balanceChip.classList.add('hidden');
    }
  };
  let lastBalanceCheck = 0;
  const refreshBalanceOnFocus = () => {
    if (Date.now() - lastBalanceCheck < 30000) return;
    lastBalanceCheck = Date.now();
    refreshBalance();
  };
  refreshBalanceOnFocus();
  window.addEventListener('muapi:job-finished', refreshBalance);
  window.addEventListener('focus', refreshBalanceOnFocus);

  // Notifications: one place raises, stores and presents them (toast, sound, desktop, badge, cross-tab, offline).
  const getNotifyClient = async () => { await primeSupabaseIdentity(); return supabase; };
  let center = null;
  const notifications = initNotifications({
    getClient: getNotifyClient, getUserId: () => getClerkUserId() || '', showToast, dismissToast, navigate,
    viewing: () => !!center?.isOpen(), // the list is open and updating live: no toast on top of it
  });
  installMuapiNotifications({ muapi, notify: notifications.notify }); // one wrapper covers every generation studio (see muapiHooks.js)
  center = createNotificationCenter({ store: notifications.store, notifications, navigate, getClient: getNotifyClient, getUserId: () => getClerkUserId() || '' });

  // Unread alerts (owner-only; hidden when signed out). The bell opens the notification center.
  const bell = createNotificationsBell({
    navigate,
    onOpen: (btn) => center.toggle(() => focusAnchorFor(btn)),
    // A new alert arrived live (this or another device / a server event): refresh the counts and present it once.
    onInsertRow: (row) => {
      notifications.store.refresh();
      if (notifications.isShownHere(row.dedupe_key)) return; // this browser already presented it when it raised it
      notifications.notify({ type: row.type, category: row.category || 'system', priority: row.priority, title: row.title || row.summary || 'New alert', message: row.title ? row.summary : '', url: row.action_url, dedupe: row.dedupe_key || row.id, persist: false });
    },
    getClient: async () => { await primeSupabaseIdentity(); return supabase; },
    // The signed-in owner's id, read synchronously, so the bell drops alerts for a previous account immediately.
    getCurrentUserId: getClerkUserId,
    // Live alerts: the Realtime socket is authenticated with the same minted token as REST calls (null -> polling only).
    getRealtime: async () => {
      const userId = getClerkUserId();
      const token = userId ? await getSupabaseAccessToken() : null;
      if (!userId || !token || typeof rawClient?.channel !== 'function') return null;
      await rawClient.realtime.setAuth(token);
      return { client: rawClient, userId, token };
    },
  });
  notifications.store.subscribe(({ total }) => bell.setCount(total));
  // Replay the guided tour for the page you are on (src/lib/tours).
  const tourBtn = document.createElement('button');
  tourBtn.type = 'button';
  tourBtn.className = 'grid h-8 w-8 place-items-center rounded-full border border-white/10 text-sm font-bold text-secondary hover:text-white hover:border-white/30 transition-colors';
  tourBtn.textContent = '?';
  tourBtn.title = 'Replay the guided tour for this page';
  tourBtn.setAttribute('aria-label', 'Replay guided tour');
  tourBtn.setAttribute('data-tour', 'replay');
  tourBtn.onclick = () => window.dispatchEvent(new CustomEvent('tour:replay', { detail: {} }));

  // "Get started 2/4": the first steps after onboarding (hidden when done or dismissed).
  rightPart.appendChild(createChecklistChip(navigate).element);
  rightPart.appendChild(tourBtn);
  rightPart.appendChild(bell.element);
  rightPart.appendChild(balanceChip);
  rightPart.appendChild(keyBtn);

  const headerAuthSlot = document.createElement('div');
  headerAuthSlot.className = 'flex items-center';
  headerAuthSlot.setAttribute('data-tour', 'account'); // guided tours (src/lib/tours)
  rightPart.appendChild(headerAuthSlot);

  navBar.appendChild(leftPart);
  navBar.appendChild(rightPart);
  header.appendChild(navBar);

  return { header, headerAuthSlot };
}
