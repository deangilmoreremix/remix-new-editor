# agentsdr.smartvid.app: the proxy in front of the Beam pod

A plain CNAME from `agentsdr.smartvid.app` to Beam does not work: Beam's TLS certificate only covers Beam's own names, so browsers refuse it (tested on the
real deployment), and Beam's CLI has no custom-domain command. This folder is a tiny **Netlify** site whose only job is to serve `agentsdr.smartvid.app`
and forward every request to the pod. The pod keeps `APP_URL=https://agentsdr.smartvid.app`, which is also the address the browser sees, so cookies and
sign-in redirects line up.

## Set it up (no new account)
1. Netlify: **Add new site > Deploy manually**, and drag in the folder `apps/agentsdr/proxy/public` (it holds the `_redirects` file). Or with the CLI:
   `netlify deploy --prod --dir=apps/agentsdr/proxy/public`.
2. Site settings > **Domain management > Add a domain alias**: `agentsdr.smartvid.app`.
3. DNS: if smartvid.app's DNS is on Netlify it is automatic. Otherwise add one record where your DNS lives: `CNAME  agentsdr  <your-site>.netlify.app`.
   (Find who hosts the DNS with `dig NS smartvid.app +short`.) Netlify then issues the certificate by itself.
4. Check: `curl -sI https://agentsdr.smartvid.app/sign-in` is `200` with a `content-security-policy` header naming `frame-ancestors https://smartvid.app ...`.

## Limits (untested from here; the first real sign-in is the proof)
- Netlify cuts a proxied response that takes longer than about 26 seconds and does not proxy WebSockets. AgentSDR's pages and API calls are short; WhatsApp call
  audio goes from the browser to the customer's R2 bucket, not through the app.
- The pod's sign-in check wants the browser's iframe labels, and falls back to a SmartVideo `Referer` if a proxy drops them (`host/README.md`), so either works.
- If you ever move DNS to Cloudflare, a small Cloudflare Worker doing the same forward also works; Netlify is the simplest start.
- Asking Beam for a custom domain on the pod would remove the proxy altogether.
