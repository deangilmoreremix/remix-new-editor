/** Minimal robots.txt parser (longest-match Allow/Disallow with * and $, Crawl-delay, Sitemap). Pure. */
export const AUDIT_BOT_TOKEN = 'SmartVideoSiteAuditBot';

export function parseRobotsTxt(text, token = AUDIT_BOT_TOKEN) {
  const groups = []; let cur = null; let lastWasAgent = false; const sitemaps = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) continue;
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(); const v = m[2].trim();
    if (k === 'user-agent') { if (!cur || !lastWasAgent) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (k === 'sitemap') sitemaps.push(v);
    else if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push({ allow: k === 'allow', path: v });
    else if (cur && k === 'crawl-delay') { const n = Number(v); if (Number.isFinite(n)) cur.delay = n; }
  }
  const t = token.toLowerCase();
  const pick = groups.filter((g) => g.agents.some((a) => a !== '*' && t.includes(a)));
  const chosen = pick.length ? pick : groups.filter((g) => g.agents.includes('*'));
  const rules = chosen.flatMap((g) => g.rules).filter((r) => r.path !== '' || !r.allow);
  const delay = chosen.map((g) => g.delay).find((d) => d != null) ?? null;
  const re = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
  const compiled = rules.filter((r) => r.path).map((r) => ({ ...r, re: re(r.path), len: r.path.length }));
  const isAllowed = (pathAndQuery) => {
    let best = null;
    for (const r of compiled) if (r.re.test(pathAndQuery) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
    return best ? best.allow : true;
  };
  const disallowAll = compiled.some((r) => !r.allow && r.path === '/') && !compiled.some((r) => r.allow && r.path !== '/');
  return { status: disallowAll ? 'disallow-all' : compiled.length ? 'rules' : 'allow-all', isAllowed, crawlDelaySec: delay, sitemaps, rules: compiled.map(({ allow, path }) => ({ allow, path })) };
}

export const ROBOTS_NOT_FOUND = Object.freeze({ status: 'not-found', isAllowed: () => true, crawlDelaySec: null, sitemaps: [], rules: [] });
