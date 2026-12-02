/* global document, window, localStorage, btoa, MutationObserver */
// Lists the visible controls of a studio with the demo recorder's key/access stand-ins: node scripts/full-demos/probe.mjs <route>
import { chromium } from 'playwright';
const route = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.addInitScript(() => {
  const v = btoa('muapi_2024_demo-placeholder-key');
  for (const k of ['muapi_key', 'openai_key', 'pexels_key', 'pixabay_key', 'videodb_key']) localStorage.setItem(k, v);
  window.Clerk = { loaded: true, user: { id: 'user_demo', publicMetadata: { legacy_access: true } }, session: { getToken: async () => 'demo.token' }, addListener: () => () => {} };
  new MutationObserver(() => { for (const h of document.querySelectorAll('h2')) if (/set up your API keys/i.test(h.textContent || '')) (h.closest('.fixed') || h.parentElement?.parentElement)?.remove(); }).observe(document, { childList: true, subtree: true });
});
await p.goto(`http://localhost:3100/?dev=#/${route}`, { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(9000);
const rows = await p.evaluate(() => [...document.querySelectorAll('button,input,textarea,select,[role=tab]')].filter((e) => e.offsetParent && !e.closest('nav,aside')).map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} "${(e.getAttribute('aria-label') || e.title || e.placeholder || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`));
console.log(rows.join('\n'));
await b.close();
