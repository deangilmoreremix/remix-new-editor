// Website Builder for the MCP: list and read the key owner's own sites, and publish one to their own Cloudflare Pages account.
// The builder keeps its own identity (wb_profiles maps a SmartVid account to a builder user), so the owner's builder id is looked up
// here from the verified MCP key, never taken from the request. No browser session is minted, no provider key is saved or read back,
// and the builder's key, connect, migration and admin routes are not reachable from here. Publishing runs the builder's own deployer
// with the owner's own stored Cloudflare credentials (BYOK); the operator pays for nothing.
import { createClient } from '@supabase/supabase-js';

export const WEBSITE_ACTIONS = { list: 'read', get: 'read', deploy: 'publish' };
const PROJECTS = 'wb_projects';
const PROFILES = 'wb_profiles';
const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HTML = 2_000_000;
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });

const defaultDb = (env) => (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  : null);

// The builder's own deployer, loaded only when publishing.
const defaultDeployer = async () => {
  const m = await import('../../../apps/openthorn/api/_shared.ts');
  return { hasEncryptionSecret: m.hasEncryptionSecret, getCloudflareCredentials: m.getCloudflareCredentials, runCloudflareDeploy: m.runCloudflareDeploy };
};

export function createWebsiteStudio({ env = process.env, db = defaultDb, deployer = defaultDeployer } = {}) {
  return async function websiteStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(WEBSITE_ACTIONS, action)) return err(400, 'Unknown action.');
    const client = typeof db === 'function' ? db(env) : db;
    if (!client) return err(503, 'Website Builder is not configured on this deployment.');
    try {
      const { data: profile, error: pe } = await client.from(PROFILES).select('id, suspended').eq('clerk_user_id', who.userId).maybeSingle();
      if (pe) return err(502, 'Could not reach Website Builder right now.');
      if (!profile?.id) return err(404, 'Open Website Builder once in the app first, so it has a profile for you.');
      if (profile.suspended) return err(403, 'Website Builder is not available for this account.');
      const owner = profile.id;

      if (action === 'list') {
        const limit = Math.min(Math.max(parseInt(body?.limit, 10) || 50, 1), 100);
        const { data, error } = await client.from(PROJECTS).select('id, title, preview_url, cf_pages_project_name, starred, updated_at').eq('user_id', owner).order('updated_at', { ascending: false }).limit(limit);
        if (error) return err(502, 'Could not read your sites right now.');
        const items = (data || []).map((r) => ({ id: r.id, title: r.title, preview_url: r.preview_url || null, live_url: r.cf_pages_project_name ? `https://${r.cf_pages_project_name}.pages.dev` : null, starred: !!r.starred, updated_at: r.updated_at }));
        return reply(200, { items, count: items.length });
      }

      const id = String(body?.id || '');
      if (!PROJECT_ID.test(id)) return err(400, 'Give a site id from website_builder_list.');
      const { data: rows, error: ge } = await client.from(PROJECTS).select('id, title, files, preview_url, cf_pages_project_name, updated_at').eq('id', id).eq('user_id', owner).limit(1);
      if (ge) return err(502, 'Could not read that site right now.');
      const row = rows?.[0];
      if (!row) return err(404, 'That site is not in your account.');

      if (action === 'get') {
        const files = row.files && typeof row.files === 'object' ? row.files : {};
        const names = Object.keys(files).slice(0, 200);
        const entry = typeof files['index.html'] === 'string' ? files['index.html'] : (typeof files['index.html']?.content === 'string' ? files['index.html'].content : null);
        return reply(200, {
          id: row.id, title: row.title, preview_url: row.preview_url || null,
          live_url: row.cf_pages_project_name ? `https://${row.cf_pages_project_name}.pages.dev` : null, updated_at: row.updated_at,
          files: names, index_html: entry && entry.length <= 200_000 ? entry : null,
        });
      }

      // deploy: publish the given HTML to the owner's own Cloudflare Pages account.
      const html = typeof body?.html === 'string' ? body.html : '';
      if (!html || html.length > MAX_HTML) return err(400, 'Give the page HTML to publish (up to 2 MB).');
      const d = await deployer();
      if (!d.hasEncryptionSecret()) return err(503, "Publishing isn't set up on this deployment yet.");
      const creds = await d.getCloudflareCredentials(owner);
      if (!creds) return err(409, 'Connect your Cloudflare account in Website Builder settings first (this cannot be done through MCP).');
      const result = await d.runCloudflareDeploy({ projectId: id, html, existingSiteId: row.cf_pages_project_name || null, title: row.title }, creds);
      if (result.siteId !== row.cf_pages_project_name) {
        await client.from(PROJECTS).update({ cf_pages_project_name: result.siteId }).eq('id', id).eq('user_id', owner);
      }
      return reply(200, { ok: true, url: result.url });
    } catch (e) {
      console.error('[mcp-website] failed:', e?.message || 'error');
      return err(502, 'Website Builder is unreachable right now.');
    }
  };
}
