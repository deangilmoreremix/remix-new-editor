/**
 * Registration, in the shape upstream uses: `toolList` is an array of `AgentToolInterface` (`name` + `run()` returning a
 * `createTool` result) and `loadTools()` turns it into a `{ [name]: tool }` map that is then wrapped by the comms gate and the
 * tool firewall. These helpers produce both forms. The permission layer is part of every tool built here, so the upstream
 * firewall and comms gate wrap it from the outside and it cannot be skipped.
 */
import { buildGuardedTool, type AnySpec } from './permissions';
import { ALL_SPECS } from './tools';
import type { SmartVideoToolDeps } from './ports';
import type { AgentToolInterface, SideEffectClass, SmartVideoTool } from './types';

export interface ToolPolicy { readonly name: string; readonly sideEffect: SideEffectClass; readonly feature: string }

/** name -> fixed policy. Frozen; nothing at run time can change a tool's class. */
export const SMARTVIDEO_TOOL_POLICIES: Readonly<Record<string, ToolPolicy>> = Object.freeze(
  Object.fromEntries(ALL_SPECS.map((s) => [s.name, Object.freeze({ name: s.name, sideEffect: s.sideEffect as SideEffectClass, feature: s.feature as string })])),
);

export const SMARTVIDEO_TOOL_NAMES: readonly string[] = Object.freeze(ALL_SPECS.map((s) => s.name));

function assertDeps(deps: SmartVideoToolDeps): void {
  for (const k of ['smartvideoFor', 'projects', 'postmill', 'muapi', 'entitlements'] as const) {
    if (!deps?.[k]) throw new Error(`SmartVideo agent tools: missing dependency "${k}"`);
  }
}

/** One `AgentToolInterface` per tool, like upstream's classes. `run()` builds the guarded tool once and returns the same one after. */
export function buildSmartVideoToolList(deps: SmartVideoToolDeps, specs: readonly AnySpec[] = ALL_SPECS): AgentToolInterface[] {
  assertDeps(deps);
  return specs.map((spec) => {
    let built: SmartVideoTool | undefined;
    return { name: spec.name as string, run: () => (built ??= buildGuardedTool(spec, deps)) };
  });
}

/** The `{ name: tool }` map `loadTools()` produces upstream. */
export function buildSmartVideoTools(deps: SmartVideoToolDeps): Record<string, SmartVideoTool> {
  return Object.fromEntries(buildSmartVideoToolList(deps).map((t) => [t.name, t.run()]));
}

/** Add the SmartVideo tools to an existing map. A name that already exists is an error, never silently replaced. */
export function registerSmartVideoTools(existing: Record<string, unknown>, deps: SmartVideoToolDeps): Record<string, unknown> {
  const mine = buildSmartVideoTools(deps);
  for (const name of Object.keys(mine)) {
    if (name in existing) throw new Error(`SmartVideo agent tools: tool name "${name}" is already registered`);
  }
  return { ...existing, ...mine };
}

/**
 * Which upstream specialist each tool is given. The supervisor reaches tools only through specialists. Every tool appears in
 * exactly one list. There is no publishing tool anywhere in this bundle.
 */
export const SMARTVIDEO_SPECIALIST_ASSIGNMENT: Readonly<{ media: readonly string[]; ops: readonly string[] }> = Object.freeze({
  media: Object.freeze([
    'smartvideoBusinessProfileList', 'smartvideoBusinessProfileGet', 'smartvideoBulkCampaignStatus',
    'smartvideoOpenverseSearch', 'smartvideoPexelsSearch', 'smartvideoPixabaySearch',
    'smartvideoBulkProjectsCreate', 'smartvideoRenderBatchPrepare', 'smartvideoBulkGenerationPlan',
    'smartvideoMuapiGenerate', 'smartvideoMuapiJobStatus',
    'smartvideoBusinessDiscover', 'smartvideoProfileProjectsCreate', 'smartvideoMediaLibraryList', 'smartvideoVideoPagesList',
  ]),
  ops: Object.freeze([
    'smartvideoPostmillDraftCreate', 'smartvideoPostmillDraftGet', 'smartvideoCampaignCreate', 'smartvideoCalendarPlanEntry', 'smartvideoMuapiAccountList', 'smartvideoOutreachCampaignList',
  ]),
});

export type HookPermission = { resource: string; action: 'create' | 'read' | 'update' | 'delete' };
export interface HookPolicy { sideEffect: 'read' | 'write' | 'paid'; permissions: HookPermission[] }

const R = (resource: string): HookPermission[] => [{ resource, action: 'read' }];
const W = (resource: string, action: 'create' | 'update' = 'create'): HookPermission[] => [{ resource, action }];

/**
 * The policy map patch 0003's loader requires: one entry per tool, class `read | write | paid` and the organization permission
 * the acting member needs (resources and actions upstream already uses: tool-permissions.ts). Read tools list only `read`
 * actions, write and paid tools none (a read-only role must not satisfy them). Mirrors the conventions of upstream's own tools:
 * stockSearch/mediaJobStatus are `media:read`, campaignCreate is `posts:create`, generateVideoTool is `media:create`.
 */
export const SMARTVIDEO_HOOK_POLICIES: Readonly<Record<string, Readonly<HookPolicy>>> = Object.freeze(Object.fromEntries(Object.entries({
  smartvideoBusinessProfileList: { sideEffect: 'read', permissions: R('brands') },
  smartvideoBusinessProfileGet: { sideEffect: 'read', permissions: R('brands') },
  smartvideoBulkCampaignStatus: { sideEffect: 'read', permissions: R('brands') },
  smartvideoOpenverseSearch: { sideEffect: 'read', permissions: R('media') },
  smartvideoPexelsSearch: { sideEffect: 'read', permissions: R('media') },
  smartvideoPixabaySearch: { sideEffect: 'read', permissions: R('media') },
  smartvideoRenderBatchPrepare: { sideEffect: 'read', permissions: R('media') },
  smartvideoBulkGenerationPlan: { sideEffect: 'read', permissions: R('media') },
  smartvideoMuapiJobStatus: { sideEffect: 'read', permissions: R('media') },
  smartvideoMuapiAccountList: { sideEffect: 'read', permissions: R('channels') },
  smartvideoPostmillDraftGet: { sideEffect: 'read', permissions: R('posts') },
  smartvideoBusinessDiscover: { sideEffect: 'read', permissions: R('brands') },
  smartvideoMediaLibraryList: { sideEffect: 'read', permissions: R('media') },
  smartvideoVideoPagesList: { sideEffect: 'read', permissions: R('media') },
  smartvideoOutreachCampaignList: { sideEffect: 'read', permissions: R('brands') },
  smartvideoProfileProjectsCreate: { sideEffect: 'write', permissions: W('media') },
  smartvideoBulkProjectsCreate: { sideEffect: 'write', permissions: W('media') },
  smartvideoPostmillDraftCreate: { sideEffect: 'write', permissions: W('posts') },
  smartvideoCampaignCreate: { sideEffect: 'write', permissions: W('posts') },
  smartvideoCalendarPlanEntry: { sideEffect: 'write', permissions: W('posts', 'update') },
  smartvideoMuapiGenerate: { sideEffect: 'paid', permissions: W('media') },
} satisfies Record<string, HookPolicy>).map(([k, v]) => [k, Object.freeze({ sideEffect: v.sideEffect, permissions: Object.freeze(v.permissions.map((p) => Object.freeze({ ...p }))) as unknown as HookPermission[] })])));

export interface SmartVideoToolBundle {
  tools: Record<string, SmartVideoTool>;
  policies: Record<string, HookPolicy>;
  assignment: { media: string[]; ops: string[] };
}

/**
 * What the Postmill hook (patch 0003) expects from the host's composition root:
 *   export const createSmartVideoTools = ({ createTool }) => createSmartVideoToolBundle({ ...boundPorts, createTool });
 * The policies are checked here against the tool class declared in each tool's own spec, so the two can never disagree.
 */
export function createSmartVideoToolBundle(deps: SmartVideoToolDeps): SmartVideoToolBundle {
  const tools = buildSmartVideoTools(deps);
  const policies: Record<string, HookPolicy> = {};
  for (const name of Object.keys(tools)) {
    const declared = SMARTVIDEO_HOOK_POLICIES[name];
    if (!declared) throw new Error(`SmartVideo agent tools: tool "${name}" has no hook policy`);
    if (declared.sideEffect !== SMARTVIDEO_TOOL_POLICIES[name].sideEffect) throw new Error(`SmartVideo agent tools: tool "${name}" policy class disagrees with its spec`);
    policies[name] = { sideEffect: declared.sideEffect, permissions: declared.permissions.map((p) => ({ ...p })) };
  }
  for (const name of Object.keys(SMARTVIDEO_HOOK_POLICIES)) if (!(name in tools)) throw new Error(`SmartVideo agent tools: policy for unknown tool "${name}"`);
  return { tools, policies, assignment: { media: [...SMARTVIDEO_SPECIALIST_ASSIGNMENT.media], ops: [...SMARTVIDEO_SPECIALIST_ASSIGNMENT.ops] } };
}
