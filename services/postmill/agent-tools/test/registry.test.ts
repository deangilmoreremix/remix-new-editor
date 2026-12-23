import { describe, expect, it } from 'vitest';
import { buildSmartVideoToolList, buildSmartVideoTools, createSmartVideoToolBundle, registerSmartVideoTools, SMARTVIDEO_SPECIALIST_ASSIGNMENT, SMARTVIDEO_TOOL_NAMES } from '../registry';
import { ctx, makeDeps, VALID_ARGS } from './helpers';

describe('registration (upstream shape)', () => {
  it('produces AgentToolInterface entries: a name and run() returning a createTool-shaped tool', () => {
    const list = buildSmartVideoToolList(makeDeps());
    expect(list.map((t) => t.name)).toEqual([...SMARTVIDEO_TOOL_NAMES]);
    for (const t of list) {
      const tool = t.run();
      expect(tool.id).toBe(t.name);
      expect(typeof tool.description).toBe('string');
      expect(typeof tool.execute).toBe('function');
      expect(typeof tool.inputSchema.safeParse).toBe('function');
      expect(typeof tool.outputSchema.safeParse).toBe('function');
      expect(tool.mcp?.annotations).toMatchObject({ title: expect.any(String), readOnlyHint: expect.any(Boolean), destructiveHint: expect.any(Boolean), openWorldHint: expect.any(Boolean) });
      expect(t.run()).toBe(tool);
    }
  });
  it('names do not collide with the 37 upstream tool names or ids', () => {
    for (const n of SMARTVIDEO_TOOL_NAMES) expect(n.startsWith('smartvideo')).toBe(true);
  });
  it('registerSmartVideoTools merges into an existing map and refuses to overwrite', () => {
    const deps = makeDeps();
    const merged = registerSmartVideoTools({ integrationList: { id: 'integrationList' } }, deps);
    expect(Object.keys(merged)).toContain('integrationList');
    expect(Object.keys(merged)).toContain('smartvideoMuapiGenerate');
    expect(() => registerSmartVideoTools({ smartvideoMuapiGenerate: {} }, deps)).toThrow(/already registered/);
  });
  it('refuses to build with a missing dependency', () => {
    const { entitlements: _e, ...rest } = makeDeps();
    expect(() => buildSmartVideoTools(rest as any)).toThrow(/entitlements/);
  });
  it('every registered tool output validates its own refusals (so the wrapper chain cannot drop them)', async () => {
    const t = buildSmartVideoTools(makeDeps());
    for (const n of SMARTVIDEO_TOOL_NAMES) {
      const out = await t[n].execute(VALID_ARGS[n], ctx({ omit: ['access'] }));
      expect(t[n].outputSchema.safeParse(out).success, n).toBe(true);
    }
  });
  it('the success, approval-required and error shapes of each tool validate against its output schema', async () => {
    const deps = makeDeps();
    const t = buildSmartVideoTools(deps);
    for (const n of SMARTVIDEO_TOOL_NAMES) {
      const out = await t[n].execute(VALID_ARGS[n], ctx());
      expect(out.error, `${n}: ${JSON.stringify(out).slice(0, 200)}`).toBeUndefined();
      expect(t[n].outputSchema.safeParse(out).success, n).toBe(true);
    }
  });

  it('assigns every tool to exactly one upstream specialist, for the hook in patch 0003', () => {
    const { tools, assignment } = createSmartVideoToolBundle(makeDeps());
    const all = [...assignment.media, ...assignment.ops];
    expect(all.sort()).toEqual([...SMARTVIDEO_TOOL_NAMES].sort());
    expect(new Set(all).size).toBe(all.length);
    for (const n of all) expect(tools[n]).toBeDefined();
    expect([...SMARTVIDEO_SPECIALIST_ASSIGNMENT.media, ...SMARTVIDEO_SPECIALIST_ASSIGNMENT.ops].join(' ')).not.toMatch(/ublish\b/);
  });
  it('injects the real createTool when given one, and still guards through it', async () => {
    const seen: string[] = [];
    const createTool = (d: any) => { seen.push(d.id); return { ...d, viaMastra: true }; };
    const t = buildSmartVideoTools({ ...makeDeps(), createTool } as any);
    expect(seen).toHaveLength(SMARTVIDEO_TOOL_NAMES.length);
    expect((t.smartvideoMuapiGenerate as any).viaMastra).toBe(true);
    expect(await t.smartvideoMuapiGenerate.execute(VALID_ARGS.smartvideoMuapiGenerate, ctx({ omit: ['user'] }))).toMatchObject({ status: 'refused' });
  });
});
