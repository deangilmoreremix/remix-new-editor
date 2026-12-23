// State inventory for the parity capture. Same list is run against both trees.
const fs = require('fs');
const path = require('path');
const ROOT = process.env.PARITY_ROOT || '/tmp/claude-0/s/590833020237/scratchpad';
const routesFile = path.join(ROOT, 'routes-upstream.txt');
const POSTS_UNUSED = 0;
const DESIGN_ID = 'cmxppm20b000d7d1m57v8dohn';
const POST_ID = 'cparity0post0000000000002';
const PLACEHOLDER = 'cparity0placeholder00000001';
function toUrl(f) {
  // ./(app)/(site)/campaigns/[id]/page.tsx -> /campaigns/<placeholder>
  let r = f.replace(/^\./, '').replace(/\/(page|route)\.tsx?$/, '');
  r = r.split('/').filter((s) => s && !/^\(.*\)$/.test(s)).join('/');
  r = '/' + r;
  r = r.replace('/[[...path]]', '').replace('/[[...tab]]', '');
  r = r.replace('/auth/activate/[code]', '/auth/activate/parity-code').replace('/auth/forgot/[token]', '/auth/forgot/parity-token');
  r = r.replace('/share/design/[token]', '/share/design/parity-share-token');
  r = r.replace('/share/analytics/[token]', '/share/analytics/parity-token').replace('/share/campaign/[token]', '/share/campaign/parity-token');
  r = r.replace('/auth/verify-email/[code]', '/auth/verify-email/parity-code').replace('/share/calendar/[token]', '/share/calendar/parity-calendar-token');
  r = r.replace('/modal/[style]/[platform]', '/modal/normal/x').replace('/provider/[p]', '/provider/x').replace('/integrations/social/[provider]', '/integrations/social/x');
  r = r.replace('/p/[id]', '/p/' + POST_ID).replace('/posts/post/[id]', '/posts/post/' + POST_ID).replace('/agents/[id]', '/agents/' + POST_ID);
  r = r.replace(/\[(id|token|code|p|style|platform|provider)\]/g, PLACEHOLDER);
  return r;
}
function routeStates() {
  const files = fs.readFileSync(routesFile, 'utf8').split('\n').filter(Boolean);
  const out = [];
  for (const f of files) {
    if (/route\.ts$/.test(f)) continue; // API handlers, not UI
    let url = toUrl(f);
    if (url === '/') url = '/';
    if (url === '/media/designer/view') url = '/media/designer/view?id=' + DESIGN_ID;
    const loggedOut_ = /^\/auth\//.test(url) || url === '/auth' || /^\/share\//.test(url) || /^\/p\//.test(url) && false;
    out.push({ id: 'r' + url.replace(/[?=&]/g, '_').replace(/\//g, '-').replace(/^-$/, '-root'), group: 'route', file: f.replace('./', ''), url, auth: !/^\/auth/.test(url) && !/^\/share\//.test(url) });
  }
  // extra: logged-out root, files root listing + additional auth entry
  out.push({ id: 'r-root-loggedout', group: 'route', file: '(app)/(site)/page.tsx', url: '/', auth: false });
  return out;
}
function extraStates() {
  const C = 'cparity0campaign0000000001';
  const mk = (id, url, auth = true) => ({ id, group: 'route-seeded', file: '(seeded data)', url, auth });
  return [
    mk('x-campaigns', '/campaigns'), mk('x-campaign-detail', '/campaigns/' + C), mk('x-campaign-report', '/campaigns/' + C + '/report'),
    mk('x-share-campaign', '/share/campaign/parity-campaign-token', false), mk('x-share-analytics', '/share/analytics/parity-analytics-token', false), mk('x-share-calendar', '/share/calendar/parity-calendar-token', false), mk('x-share-design', '/share/design/parity-share-token', false),
    mk('x-preview-post', '/p/parity-g2', false), mk('x-preview-post-loggedin', '/p/parity-g2', true), mk('x-dashboard-seeded', '/dashboard'),
    mk('x-posts-seeded', '/posts'), mk('x-analytics-seeded', '/analytics'),
  ];
}
module.exports = { extraStates, routeStates, DESIGN_ID, PLACEHOLDER, toUrl };
if (require.main === module) { for (const s of routeStates()) console.log(s.id, s.url, s.auth); }
