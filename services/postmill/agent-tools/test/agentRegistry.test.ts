/**
 * PORT-FIX-05 part B: what the original Postmill agents actually get from the SmartVideo bundle.
 *
 * Shared file: byte-identical in OpenHiggsBolt and remix-new-editor (it reads whichever host's actor-route list exists).
 *  1. REGISTERED   the real hook (patch 0003 code) accepts the bundle; the final tool names per specialist are the upstream lists plus
 *                  the bundle's assignment; every tool is in exactly one specialist list and in the flat agent / MCP map.
 *  2. READ-WORKS   every HTTP route a read tool uses is checked against the host's real actor-token allow-list (parsed from the host
 *                  source). Tools whose route the host does not accept an actor token on are listed explicitly (an honest gap).
 *  3. PAID-GATED   the paid tool starts nothing without a SpendAuthorization; the host approval panel exists.
 *  4. ENTITLEMENT  every tool answers an unpaid customer with an explicit, final "Entitlement required" refusal.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSmartVideoToolBundle, SMARTVIDEO_HOOK_POLICIES, SMARTVIDEO_TOOL_POLICIES } from '../registry';
import { ctx, makeDeps, MUAPI_ARGS, PLAN_HASH, VALID_ARGS } from './helpers';
import { hookSourcesPresent, loadRealHook } from './hookLoader';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const AGENTS = join(root, 'vendor/postmill/libraries/nestjs-libraries/src/chat/agents');
const ALL = Object.keys(VALID_ARGS).sort();

const listFrom = (file: string, name: string): string[] => {
  const src = readFileSync(join(AGENTS, file), 'utf8');
  const m = src.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\];`));
  if (!m) throw new Error(`${name} not found in ${file}`);
  return [...m[1].matchAll(/'([A-Za-z0-9]+)'/g)].map((x) => x[1]);
};

/** The host's own exact METHOD+PATH allow-list for actor tokens (OpenHiggsBolt and remix keep it in different files). */
function hostActorRoutes(): { file: string; routes: Set<string> } {
  const candidates = ['src/lib/postmill/actorRoutes.ts', 'netlify/functions/_shared/postmillActorAuth.js'].map((f) => join(root, f)).filter(existsSync);
  if (candidates.length !== 1) throw new Error(`expected exactly one host actor-route file, found ${candidates.length}`);
  const src = readFileSync(candidates[0], 'utf8');
  const block = src.match(/ACTOR_READ_ROUTES[^=]*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/);
  if (!block) throw new Error('ACTOR_READ_ROUTES not found');
  return { file: candidates[0], routes: new Set([...block[1].matchAll(/'((?:GET|POST) \/[^']*)'/g)].map((m) => m[1])) };
}

function findFile(dir: string, name: string, depth = 0): string | null {
  if (depth > 6 || !existsSync(dir)) return null;
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isFile() && e === name) return p;
    if (st.isDirectory()) { const f = findFile(p, name, depth + 1); if (f) return f; }
  }
  return null;
}

describe('1. registered: the final tool names the original agents see', () => {
  let hook: Awaited<ReturnType<typeof loadRealHook>>;
  beforeAll(async () => { hook = await loadRealHook(); }, 60000);

  it.runIf(hookSourcesPresent)('the real hook accepts the bundle and the 21 names are exactly the tools, policies and assignment', () => {
    const bundle = createSmartVideoToolBundle(makeDeps());
    const checked = hook.validateSmartVideoBundle(bundle, {});
    expect(Object.keys(checked.tools).sort()).toEqual(ALL);
    expect(Object.keys(checked.policies).sort()).toEqual(ALL);
    expect(ALL).toHaveLength(21);
    expect([...checked.assignment.media, ...checked.assignment.ops].sort()).toEqual(ALL);
    expect(new Set([...checked.assignment.media, ...checked.assignment.ops]).size).toBe(21);
  });

  it.runIf(hookSourcesPresent)('specialists: upstream list + assignment; no upstream name is renamed or removed; the supervisor reaches them through media and ops', () => {
    const checked = hook.validateSmartVideoBundle(createSmartVideoToolBundle(makeDeps()), {});
    const upMedia = listFrom('media.agent.ts', 'MEDIA_TOOL_NAMES');
    const upOps = listFrom('ops.agent.ts', 'OPS_TOOL_NAMES');
    const media = [...upMedia, ...checked.assignment.media];
    const ops = [...upOps, ...checked.assignment.ops];
    expect(media.filter((n) => n.startsWith('smartvideo')).sort()).toEqual([...checked.assignment.media].sort());
    expect(ops.filter((n) => n.startsWith('smartvideo')).sort()).toEqual([...checked.assignment.ops].sort());
    for (const n of ['listMediaProviders', 'mediaStudioGenerate', 'stockSearch', 'filesSearch']) expect(upMedia).toContain(n);
    expect(new Set(media).size).toBe(media.length);
    expect(new Set(ops).size).toBe(ops.length);
    // content (brand specialist) and analytics get none of them: the bundle never touches their lists
    expect(checked.assignment).not.toHaveProperty('content');
    expect(checked.assignment).not.toHaveProperty('analytics');
  });

  it('the media list holds the discovery, stock, library, bulk and paid generation tools; ops holds drafts, planning and accounts', () => {
    const b = createSmartVideoToolBundle(makeDeps());
    expect(b.assignment.media).toEqual(expect.arrayContaining([
      'smartvideoBusinessDiscover', 'smartvideoBusinessProfileList', 'smartvideoMediaLibraryList', 'smartvideoVideoPagesList',
      'smartvideoOpenverseSearch', 'smartvideoPexelsSearch', 'smartvideoPixabaySearch', 'smartvideoBulkProjectsCreate',
      'smartvideoProfileProjectsCreate', 'smartvideoBulkGenerationPlan', 'smartvideoMuapiGenerate', 'smartvideoMuapiJobStatus',
    ]));
    expect(b.assignment.ops).toEqual(expect.arrayContaining(['smartvideoPostmillDraftCreate', 'smartvideoPostmillDraftGet', 'smartvideoCampaignCreate', 'smartvideoCalendarPlanEntry', 'smartvideoMuapiAccountList', 'smartvideoOutreachCampaignList']));
  });

  it('no tool in the bundle can publish, schedule or approve, and none is named like an upstream tool', () => {
    const names = Object.keys(createSmartVideoToolBundle(makeDeps()).tools);
    for (const n of names) {
      expect(n.startsWith('smartvideo'), n).toBe(true);
      expect(n, n).not.toMatch(/publish|schedule|autopost|approve|reschedule|delete/i);
    }
    expect(Object.values(SMARTVIDEO_HOOK_POLICIES).every((p) => ['read', 'write', 'paid'].includes(p.sideEffect))).toBe(true);
  });
});

describe('2. read-works: routes against the host actor-token allow-list', () => {
  const READ = ALL.filter((n) => SMARTVIDEO_TOOL_POLICIES[n].sideEffect === 'read');
  /** Routes the tools call through the host ports (projects) rather than through a tool's own request; asserted against the source below. */
  const PORT_ROUTES: Record<string, string[]> = {
    smartvideoBulkProjectsCreate: ['GET /api/personalization/project', 'POST /api/personalization/project'],
    smartvideoProfileProjectsCreate: ['GET /api/personalization/project', 'POST /api/personalization/project'],
  };

  async function routesUsedBy(name: string): Promise<string[]> {
    const seen = new Set<string>();
    const client = { request: vi.fn(async (r: { method: string; path: string }) => { seen.add(`${r.method.toUpperCase()} ${r.path}`); return { status: 200, body: {} as unknown }; }) };
    const deps = makeDeps({ http: client, smartvideoFor: vi.fn(() => client) });
    const { buildSmartVideoTools } = await import('../registry');
    const t = buildSmartVideoTools(deps);
    try { await (t as any)[name].execute(VALID_ARGS[name], ctx()); } catch { /* only the requests matter */ }
    return [...seen];
  }

  it('actor routes are parsed from the host source (7 read routes, all GET but the free find-businesses search)', () => {
    const { routes } = hostActorRoutes();
    expect([...routes].sort()).toEqual([
      'GET /api/assets/library', 'GET /api/landing-pages', 'GET /api/outreach/campaigns', 'GET /api/personalization/bulk-campaigns',
      'GET /api/personalization/business-profiles', 'GET /api/postmill/agent-entitlement', 'POST /api/personalization/find-businesses',
    ]);
  });

  it('read tools that call SmartVideo HTTP: which routes the host accepts an actor token on (the contract, with the known gap listed)', async () => {
    const { routes } = hostActorRoutes();
    const works: string[] = [];
    const blocked: string[] = [];
    for (const n of READ) {
      const used = await routesUsedBy(n);
      if (used.length === 0) continue; // answered by a port (muapi, postmill, projects) or locally
      (used.every((r) => routes.has(r)) ? works : blocked).push(n);
    }
    expect(works.sort()).toEqual([
      'smartvideoBulkCampaignStatus', 'smartvideoBusinessDiscover', 'smartvideoBusinessProfileGet', 'smartvideoBusinessProfileList',
      'smartvideoMediaLibraryList', 'smartvideoOutreachCampaignList', 'smartvideoVideoPagesList',
    ]);
    // KNOWN GAP (documented in PUBLISHING_ARCHITECTURE section 16): the three stock-search routes are not on the actor allow-list in either
    // host, so over the actor token they answer 401 and the tool reports an error. Adding them is a host change, not a patch change.
    expect(blocked.sort()).toEqual(['smartvideoOpenverseSearch', 'smartvideoPexelsSearch', 'smartvideoPixabaySearch']);
  });

  it('the project tools reach the Bulk Create master through GET/POST /api/personalization/project, which no actor token may use (known gap)', () => {
    const { routes } = hostActorRoutes();
    const src = readFileSync(join(here, '../../host-agent-tools/src/projectsPort.ts'), 'utf8');
    expect(src).toContain('/api/personalization/project');
    for (const n of Object.keys(PORT_ROUTES)) for (const r of PORT_ROUTES[n]) expect(routes.has(r), `${n} ${r}`).toBe(false);
  });

  it('every read tool that is not HTTP-backed is answered by an in-process port, never by an unlisted route', async () => {
    for (const n of ['smartvideoBulkGenerationPlan', 'smartvideoMuapiJobStatus', 'smartvideoMuapiAccountList', 'smartvideoPostmillDraftGet', 'smartvideoRenderBatchPrepare']) {
      expect(await routesUsedBy(n), n).toEqual([]);
    }
  });
});

describe('3. paid-gated: spend authorization', () => {
  it('smartvideoMuapiGenerate starts nothing without a SpendAuthorization and returns the exact quote', async () => {
    const deps = makeDeps();
    const { buildSmartVideoTools } = await import('../registry');
    const out: any = await (buildSmartVideoTools(deps) as any).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx());
    expect(out).toMatchObject({ status: 'spend_authorization_required', executed: false, request: { planHash: PLAN_HASH, quotedCostUsd: 0.5 } });
    expect(deps.muapi.generate).not.toHaveBeenCalled();
  });
  it('is the only paid tool, and the host approval panel exists in this repository', () => {
    expect(ALL.filter((n) => SMARTVIDEO_TOOL_POLICIES[n].sideEffect === 'paid')).toEqual(['smartvideoMuapiGenerate']);
    expect(findFile(join(root, 'src'), 'AgentSpendApprovalPanel.tsx')).not.toBeNull();
  });
});

describe('4. entitlement required: an unpaid customer gets an explicit, final answer', () => {
  it.each(ALL)('%s refuses with "Entitlement required", names the feature, says do not retry, and touches no port', async (name) => {
    const deps = makeDeps({ entitlements: { check: vi.fn(async () => ({ allowed: false, reason: 'not entitled' })) } });
    const { buildSmartVideoTools } = await import('../registry');
    const out: any = await (buildSmartVideoTools(deps) as any)[name].execute(VALID_ARGS[name], ctx());
    expect(out).toMatchObject({ status: 'refused', code: 'not_entitled', entitlement: { required: true, verified: true, retry: false } });
    expect(out.entitlement.feature).toMatch(/^smartvideo\./);
    expect(out.message).toMatch(/^Entitlement required: /);
    expect(out.message).toContain(out.entitlement.feature);
    expect(out.message).toMatch(/do not retry/);
    expect(deps.smartvideoFor).not.toHaveBeenCalled();
    expect(deps.muapi.plan).not.toHaveBeenCalled();
    expect(deps.muapi.generate).not.toHaveBeenCalled();
    expect(deps.postmill.createDraft).not.toHaveBeenCalled();
  });

  it('a check that could not be completed is reported as unverified and retryable, not as "upgrade"', async () => {
    const { buildSmartVideoTools } = await import('../registry');
    for (const entitlements of [
      { check: vi.fn(async () => ({ allowed: false, reason: 'entitlement could not be checked' })) },
      { check: vi.fn(async () => { throw new Error('down'); }) },
    ]) {
      const out: any = await (buildSmartVideoTools(makeDeps({ entitlements })) as any).smartvideoMediaLibraryList.execute({}, ctx());
      expect(out).toMatchObject({ status: 'refused', code: 'not_entitled', entitlement: { required: true, verified: false, retry: true } });
      expect(out.message).toMatch(/could not confirm/);
      expect(out.message).not.toMatch(/upgrade/i);
    }
  });

  it('an entitled customer is not told anything about plans', async () => {
    const { buildSmartVideoTools } = await import('../registry');
    const out: any = await (buildSmartVideoTools(makeDeps()) as any).smartvideoMuapiAccountList.execute({}, ctx());
    expect(JSON.stringify(out)).not.toMatch(/Entitlement required|entitlement/);
  });

  it('a 403 from the host app itself is the same honest answer', async () => {
    const deps = makeDeps();
    deps.http.request.mockResolvedValue({ status: 403, body: {} });
    const { buildSmartVideoTools } = await import('../registry');
    const out: any = await (buildSmartVideoTools(deps) as any).smartvideoOutreachCampaignList.execute({}, ctx());
    expect(out).toMatchObject({ status: 'error', code: 'not_entitled' });
    expect(out.message).toMatch(/Entitlement required/);
  });
});
