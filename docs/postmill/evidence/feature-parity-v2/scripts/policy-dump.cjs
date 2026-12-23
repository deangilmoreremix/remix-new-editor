// Dump the v2 tool-permission policy table (tool-permissions.ts, built) and a function-source fingerprint. usage: node policy-dump.cjs <tree> <out.json>
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const [tree, out] = process.argv.slice(2);
const m = require(path.join(tree, 'apps/backend/dist/libraries/nestjs-libraries/src/chat/tools/tool-permissions.js'));
const ser = (v) => (typeof v === 'function' ? { fn: v.toString().replace(/\s+/g, ' ') } : v);
const policies = {};
for (const [k, p] of Object.entries(m.TOOL_PERMISSIONS)) policies[k] = { access: ser(p.access), permissions: typeof p.permissions === 'function' ? ser(p.permissions) : p.permissions };
const res = { count: Object.keys(policies).length, policies, knownResources: m.knownPolicyResources ? m.knownPolicyResources() : null, externalNames: m.listExternalToolPolicyNames ? m.listExternalToolPolicyNames() : null,
  exports: Object.keys(m).sort() };
fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log('policies', res.count);
