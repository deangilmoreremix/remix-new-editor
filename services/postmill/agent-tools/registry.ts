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
  for (const k of ['smartvideoFor', 'projects', 'postmill', 'publisher', 'muapi', 'entitlements'] as const) {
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
 * exactly one list; publish sits with the ops specialist, next to scheduling and approvals.
 */
export const SMARTVIDEO_SPECIALIST_ASSIGNMENT: Readonly<{ media: readonly string[]; ops: readonly string[] }> = Object.freeze({
  media: Object.freeze([
    'smartvideoBusinessProfileList', 'smartvideoBusinessProfileGet', 'smartvideoBulkCampaignStatus',
    'smartvideoOpenverseSearch', 'smartvideoPexelsSearch', 'smartvideoPixabaySearch',
    'smartvideoBulkProjectsCreate', 'smartvideoRenderBatchPrepare', 'smartvideoMuapiGenerate',
  ]),
  ops: Object.freeze([
    'smartvideoPostmillDraftCreate', 'smartvideoPostmillDraftGet', 'smartvideoCampaignCreate', 'smartvideoCalendarPlanEntry', 'smartvideoPostmillPublish',
  ]),
});

/**
 * What the Postmill hook (patch 0003) expects from the host's composition root:
 *   export const createSmartVideoTools = ({ createTool }) => createSmartVideoToolBundle({ ...boundPorts, createTool });
 */
export function createSmartVideoToolBundle(deps: SmartVideoToolDeps): { tools: Record<string, SmartVideoTool>; assignment: { media: string[]; ops: string[] } } {
  return { tools: buildSmartVideoTools(deps), assignment: { media: [...SMARTVIDEO_SPECIALIST_ASSIGNMENT.media], ops: [...SMARTVIDEO_SPECIALIST_ASSIGNMENT.ops] } };
}
