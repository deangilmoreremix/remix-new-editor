# How the live proof was run (local, throwaway; nothing here is a deploy)

1. Patched tree: `patched2` (patches 0001..0015 applied to a copy of `vendor/postmill` v2.0.0, built). Postgres 16 and Redis :6390 local. A scratch DB: `CREATE DATABASE pm_bundle_run TEMPLATE pm_patched_base`; Redis db index 7. Node 24.
2. Bundle the STUB module (the real tools, real guard, stub adapters): `npx esbuild docs/postmill/evidence/v2-agent-tools-bundle/scripts/stub-module.ts --bundle --platform=node --format=cjs --target=node22 --outfile=<scratch>/sv-agent-tools.cjs`
3. HTTP/MCP: start the built backend on :3250 with `SMARTVIDEO_AGENT_TOOLS_MODULE=<scratch>/sv-agent-tools.cjs`, then `node scripts/mcp-probe.cjs <out> 3250 <owner key> <viewer key>` (the two local fixture API keys of the throwaway DB). Output: `data/mcp-probe.json`, adapter calls: `data/mcp-stub-adapter-calls.log`.
4. Gate: `SMARTVIDEO_AGENT_TOOLS_MODULE=<scratch>/sv-agent-tools.cjs node --experimental-require-module scripts/gate-proof.cjs <patched tree> <out>`. Output: `data/gate-proof.json`.
5. Stopped afterwards: the backend started in step 3; the DB and the Redis db 7 keys were removed. Postgres and Redis themselves were already running and were left alone.
