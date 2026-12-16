# SmartAgentSDR brand layer

The vendored AgentSDR app (`apps/agentsdr`, MIT, see `../LICENSE` and `../UPSTREAM.md`) is shown in SmartVideo as **SmartAgentSDR**.
Like SmartVidDownloader (`apps/vidbee/brand`), the rename happens **at build time**: the files in this repository stay exactly as
upstream wrote them. `Dockerfile.beam` runs `bun brand/rebrand.mjs --apply` on its own copy of the source, then
`bun brand/rebrand.mjs --check`, before `next build`.

```bash
bun brand/rebrand.mjs           # dry run (default): counts, writes nothing
bun brand/rebrand.mjs --apply   # rewrites in place; only run it on a build copy
bun brand/rebrand.mjs --check   # fails if an allowlisted file still says AgentSDR
```

## Renamed (allowlist in `rebrand.mjs`)
Browser titles and layouts, sign-in / sign-up / setup / OAuth consent pages, the sidebar and logo text, Settings and CRM / WhatsApp /
calls / analytics copy, auth emails (reset, confirm, invitation) and the mailbox test email, Settings > integrations copy.

## Kept as AgentSDR on purpose
- Credit and links to the upstream project (LICENSE, UPSTREAM.md, THIRD_PARTY_NOTICES, `github.com/Kandid-ai/...`).
- Identifiers other systems or stored data depend on: the OpenRouter `X-Title` header, the `X-AgentSDR-Send-Id` header, the stored
  follow-up template marker, webhook / agent / action names created in Unipile, ElevenLabs and FullEnrich, call-status text that is
  matched against stored rows.
- The MCP server identity and its AI prompts (`src/lib/mcp`, `src/lib/prompts`), log lines, and demo-mode text.
- The WhatsApp "Call Recorder" Chrome extension name (the extension is not rebranded or shipped).

Changing the name: edit `brand.json`. Adding a file to the rename: add it to `ALLOW`.
