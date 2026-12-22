// The only HTML the broker serves: shown when Postmill is opened without a SmartVideo handoff. It has no form and no
// login of its own: customers sign in to their SmartVideo app (Clerk), and that sign-in is what Postmill uses.

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** `home` values come from the operator's SSO_HOST_APPS; still only ever link to plain http(s) URLs. */
export function safeHome(value) {
  try {
    const u = new URL(String(value))
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

export function openFromSmartVideoPage(hostApps = {}, { signedOut = false } = {}) {
  const apps = Object.values(hostApps).map((a) => ({ label: String(a?.label || '').trim(), home: safeHome(a?.home) })).filter((a) => a.label || a.home)
  const links = apps
    .filter((a) => a.home)
    .map((a) => `<li><a href="${esc(a.home)}" target="_top" rel="noopener">${esc(a.label || new URL(a.home).host)}</a></li>`)
    .join('')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Open Social from SmartVideo</title>
<style>
html{color-scheme:dark}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0e0e0e;color:#f4f4f5;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:420px;padding:32px}h1{font-size:24px;font-weight:600;margin:0 0 12px}p{margin:0 0 16px;color:#d4d4d8}ul{list-style:none;margin:0;padding:0}li{margin:0 0 8px}
a{display:inline-block;padding:10px 16px;border-radius:8px;background:#2b5cd3;color:#fff;text-decoration:none;font-weight:500}a:focus-visible{outline:2px solid #fff;outline-offset:2px}
</style></head>
<body><main>
<h1>${signedOut ? 'You are signed out of Social' : 'Open Social from SmartVideo'}</h1>
<p>${signedOut ? 'Your Social session has ended.' : 'Social has no separate sign-in.'} It opens from inside your SmartVideo account, so your existing sign-in is used.</p>
<p>Open it from ${apps.length > 1 ? 'the app you use:' : 'your SmartVideo app:'}</p>
${links ? `<ul>${links}</ul>` : '<p>Go back to your SmartVideo app and choose Social.</p>'}
</main></body></html>
`
}
