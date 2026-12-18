#!/usr/bin/env node
// Derive the SmartVideo nginx config from upstream's docker/nginx.prod.conf WITHOUT editing the vendored file.
// Adds exactly two things and fails (exit 2) if upstream's file no longer has the anchors this expects:
//   1. `location /sso/` on the main server -> the identity broker on 127.0.0.1:5100 (the host apps hand the browser to
//      <POSTMILL_URL>/sso/handoff, so the broker must answer on the Postmill origin).
//   2. A second `server` for the backend's own origin (API host) -> NestJS on 127.0.0.1:3000, WebSocket upgrade included.
//      Postmill's socket.io client needs the backend at the root of its own origin (see DEPLOYMENT_CONFIGURATION.md).
// Usage: node render-nginx.mjs <upstream nginx.prod.conf> <output> --api-host <host> [--broker-port 5100]
import { readFileSync, writeFileSync } from 'node:fs'

export function renderNginx(upstream, { apiHost, brokerPort = 5100 }) {
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(apiHost || '')) throw new Error(`--api-host must be a dotted lower-case host name, got "${apiHost}"`)
  if (!Number.isInteger(brokerPort) || brokerPort < 1024 || brokerPort > 65535) throw new Error('--broker-port must be 1024-65535')
  const apiAnchor = '        location /api/ {'
  if (upstream.split(apiAnchor).length !== 2) throw new Error('anchor "location /api/ {" not found exactly once in the upstream nginx config; review the upstream change')
  const lines = upstream.split('\n')
  let last = -1
  lines.forEach((l, i) => { if (/^}\s*$/.test(l)) last = i })
  if (last < 0) throw new Error('closing brace of the http block not found')
  const sso = `        # SmartVideo: identity broker (services/postmill/broker), same origin as the Postmill frontend.
        location /sso/ {
            proxy_pass http://127.0.0.1:${brokerPort};
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
        }

`
  const api = `
    # SmartVideo: the backend on its own origin (NEXT_PUBLIC_BACKEND_URL=https://${apiHost}); routes are at the root, no /api prefix.
    server {
        listen 5000;
        server_name ${apiHost};
        location / {
            proxy_pass http://127.0.0.1:3000;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_set_header Reload $http_reload;
            proxy_set_header Onboarding $http_onboarding;
            proxy_set_header Activate $http_activate;
            proxy_set_header Auth $http_auth;
            proxy_set_header Showorg $http_showorg;
            proxy_set_header Impersonate $http_impersonate;
            proxy_set_header Accept-Language $http_accept_language;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection $connection_upgrade;
            proxy_read_timeout 3600s;
        }
    }
`
  const withSso = upstream.replace(apiAnchor, sso + apiAnchor)
  const l2 = withSso.split('\n')
  let last2 = -1
  l2.forEach((l, i) => { if (/^}\s*$/.test(l)) last2 = i })
  l2.splice(last2, 0, api.replace(/\n$/, ''))
  return l2.join('\n')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [inp, out] = process.argv.slice(2)
  const opt = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
  try {
    writeFileSync(out, renderNginx(readFileSync(inp, 'utf8'), { apiHost: opt('--api-host'), brokerPort: opt('--broker-port') ? Number(opt('--broker-port')) : 5100 }))
    console.log(`wrote ${out}`)
  } catch (e) { console.error(`render-nginx: ${e.message}`); process.exit(2) }
}
