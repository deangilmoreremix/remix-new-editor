const { chromium } = require('playwright');
// Retakes the Help site's app screenshots from a running, rebranded AgentSDR (see ../overrides/README.md).
//   BASE  the app's address (default http://localhost:3100)    OUT  folder for the PNGs (default ./shots)
//   LOGIN_EMAIL / LOGIN_PASSWORD  the demo user's sign-in (required; `bun run db:seed:demo` prints them)
// Usage: node tools/retake-screenshots.cjs [name ...]   (no names = all 33; needs the `playwright` package)
const LOGIN_EMAIL = process.env.LOGIN_EMAIL, LOGIN_PASSWORD = process.env.LOGIN_PASSWORD;
if (!LOGIN_EMAIL || !LOGIN_PASSWORD) { console.error('Set LOGIN_EMAIL and LOGIN_PASSWORD (the seeded demo user; `bun run db:seed:demo` prints them).'); process.exit(1); }
const OUT = process.env.OUT || './shots';
const BASE = process.env.BASE || 'http://localhost:3100';
require('fs').mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  try {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light', locale: 'en-US', timezoneId: 'Asia/Kolkata' });
  const pg = await ctx.newPage();
  const settle = async (ms = 1500) => { await pg.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {}); await pg.addStyleTag({ content: 'nextjs-portal,[data-nextjs-toast],[data-next-badge-root]{display:none!important}' }).catch(() => {}); await pg.evaluate(() => document.querySelectorAll('img').forEach((i) => { if (i.complete && i.naturalWidth === 0) i.style.visibility = 'hidden'; })).catch(() => {}); await pg.waitForTimeout(ms); };
  const go = async (p) => { await pg.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 120000 }); await settle(); };
  const click = async (sel) => { await pg.locator(sel).first().click({ timeout: 15000 }); await settle(1000); };
  const href = async (sel) => pg.locator(sel).first().getAttribute('href');
  await pg.goto(BASE + '/login', { waitUntil: 'domcontentloaded', timeout: 120000 }); await settle(3000);
  await pg.locator('input[type=email], input[name=email]').first().fill(LOGIN_EMAIL);
  await pg.locator('input[type=password]').first().fill(LOGIN_PASSWORD);
  await pg.locator('button[type=submit]').first().click(); await pg.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120000 }); await settle(3000);
  const shots = {
    'analytics': async () => go('/analytics'),
    'help-menu': async () => { await go('/analytics'); await click('text=Help'); },
    'crm-action-required': async () => go('/crm/actions'),
    'crm-pipeline': async () => go('/crm/pipeline'),
    'crm-record': async () => { await go('/crm/actions'); const h = await href('a[href^="/crm/records/"]'); await go(h); },
    'crm-sequence-editor': async () => { await go('/crm/sequences'); await click('button:has-text("Create sequence")'); },
    'email-campaigns': async () => go('/outreach/campaigns'),
    'email-campaign-new': async () => { await go('/outreach/campaigns/new'); await pg.locator('input[placeholder*="Q3"]').first().click(); await settle(500); },
    'email-campaign-detail': async () => { await go('/outreach/campaigns'); await pg.getByText('Agency partners').first().click(); await pg.waitForURL(/\/outreach\/campaigns\/[0-9a-f-]{36}/, { timeout: 30000 }); await settle(); },
    'email-connection': async () => go('/settings/email-connection'),
    'email-rules': async () => go('/settings/email-rules'),
    'google-workspace-connect': async () => { await go('/settings/email-connection'); await click('button:has-text("Connect")'); },
    'instructions': async () => go('/settings/instructions'),
    'knowledge': async () => go('/settings/knowledge'),
    'lead-categories': async () => go('/settings/lead-categories'),
    'lead-columns': async () => go('/settings/columns'),
    'leads-companies': async () => { await go('/leads'); await click('text=Companies'); },
    'leads-people': async () => go('/leads'),
    'leads-import': async () => { await go('/leads'); await click('button:has-text("Import people")'); },
    'linkedin-connection': async () => go('/settings/linkedin-connection'),
    'linkedin-not-connected': async () => go('/linkedin/campaigns'),
    'linkedin-rules': async () => go('/settings/linkedin-rules'),
    'members': async () => go('/settings/members'),
    'openrouter-connect': async () => { await go('/settings/ai'); await click('button:has-text("Connect")'); },
    'ai-provider': async () => go('/settings/ai'),
    'organization': async () => go('/settings/organization'),
    'r2-connect': async () => { await go('/settings/whatsapp-connection'); await pg.locator('button:has-text("Connect")').nth(1).click(); await settle(1000); },
    'table-grid': async () => { await go('/tables'); const h = await href('a[href^="/tables/"]'); await go(h); },
    'tables-list': async () => go('/tables'),
    'teams': async () => go('/settings/teams'),
    'unipile-connect': async () => { await go('/settings/linkedin-connection'); await click('button:has-text("Connect")'); },
    'whatsapp-integrations': async () => go('/settings/whatsapp-connection'),
    'whatsapp-rules': async () => go('/settings/whatsapp-rules'),
  };
  for (const [name, fn] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(); await pg.screenshot({ path: `${OUT}/${name}.png` }); console.log('ok', name, pg.url().replace(BASE, '')); }
    catch (e) { process.exitCode = 1; console.log('FAIL', name, String(e.message).split('\n')[0]); }
  }
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
