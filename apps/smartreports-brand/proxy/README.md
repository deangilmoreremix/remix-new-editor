# smartreports.smartvid.app: the proxy in front of the Beam pod

Same job and same setup as `apps/agentsdr/proxy/`. A plain CNAME from `smartreports.smartvid.app` to Beam does not work (Beam's TLS certificate only
covers Beam's own names), so this folder is a tiny **Netlify** site that serves `smartreports.smartvid.app` and forwards every request to the pod.

## Set it up
1. Put the pod's address in `public/_redirects` (replace `BEAM-ADDRESS`; `beam deployment list` shows it).
2. Netlify: **Add new site > Deploy manually**, drag in `apps/smartreports-brand/proxy/public`, or `netlify deploy --prod --dir=apps/smartreports-brand/proxy/public`.
3. Site settings > **Domain management > Add a domain alias**: `smartreports.smartvid.app`, and add the DNS record (automatic if smartvid.app's DNS is on Netlify).
4. Check: `curl -sI https://smartreports.smartvid.app/_gate/health` is `200` with a `content-security-policy` header naming `frame-ancestors` and the SmartVideo sites.

## Limits
- Netlify cuts a proxied response after about 26 seconds and does not proxy WebSockets. SmartReports' requests are short: an audit returns at once and the page polls
  for the result, and exports are generated in a few seconds. Untested on the real deployment until the first deploy.
- The hostname must stay a subdomain of `smartvid.app`: the session cookie is `SameSite=Lax`, so it works inside the frames of `smartvid.app` and `go.smartvid.app` only because they are the same site.
