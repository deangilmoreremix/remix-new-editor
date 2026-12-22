// MOCK hook module for the runtime proof of patch 0003 (not the real SmartVideo tools, which live in the host apps).
// Exports the contract documented in docs/postmill/AGENT_TOOLS_HOOK.md: one read tool and one write tool, each with a policy.
// MOCK_VARIANT=publish|nopolicy|collide makes the module violate the contract so the proof can show the load error.
const { createRequire } = require('module');
const z = createRequire(require('path').join(process.env.SV_TREE, 'package.json'))('zod');
module.exports.createSmartVideoTools = async ({ createTool }) => {
  const v = process.env.MOCK_VARIANT || '';
  const svRead = createTool({ id: 'svMockRead', description: 'MOCK read tool (patch 0003 proof)', inputSchema: z.object({ q: z.string().optional() }), mcp: { annotations: { readOnlyHint: true } },
    execute: async (_i, ctx) => ({ ok: true, org: JSON.parse(ctx.requestContext.get('organization')).id }) });
  const svWrite = createTool({ id: v === 'collide' ? 'listPosts' : 'svMockWrite', description: 'MOCK write tool (patch 0003 proof)', inputSchema: z.object({ title: z.string() }),
    execute: async (i, ctx) => ({ saved: i.title, org: JSON.parse(ctx.requestContext.get('organization')).id }) });
  const tools = { svMockRead: svRead, [v === 'collide' ? 'listPosts' : 'svMockWrite']: svWrite };
  const policies = {
    svMockRead: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
    [v === 'collide' ? 'listPosts' : 'svMockWrite']: { sideEffect: v === 'publish' ? 'publish' : 'write', permissions: [{ resource: 'posts', action: 'create' }] },
  };
  if (v === 'nopolicy') delete policies.svMockWrite;
  return { tools, policies, assignment: { media: ['svMockRead'], ops: [v === 'collide' ? 'listPosts' : 'svMockWrite'] } };
};
