const m = await import('./pc.ts')
const status = (e) => e.verdict === 'enabled' ? 'Implemented but unverified' : e.verdict === 'blocked' ? 'Blocked by developer application requirements' : e.verdict === 'unsupported' ? 'Unsupported' : 'Upstream available but not connected'
const media = (e) => { const p = []; if (e.maxMedia === 0) p.push('text only'); else { p.push(`${e.image ? 'image' : ''}${e.video ? (e.image ? ', video' : 'video') : ''} (up to ${e.maxMedia})`) } ; p.push(e.maxLength === null ? 'limit from the server/account' : `${e.maxLength} chars`); return p.join('; ') }
const AUTH = { oauth1: 'OAuth 1.0a', oauth2: 'OAuth 2.0', token: 'token', direct: 'direct credential' }
const rows = m.PROVIDER_CLASSIFICATION.map((e) => {
  const route = e.route === 'muapi' ? 'MuAPI (exclusive; native module never registered)' : (e.verdict === 'enabled' ? 'Postmill native (approval gate)' : 'none (native module not registered)')
  const blocker = e.verdict === 'blocked' ? (e.route === 'muapi' ? 'MuAPI is the exclusive publisher; native needs a developer application (' + e.credential + ')' : 'needs a developer application: ' + e.credential) : e.verdict === 'enabled' ? 'none known; never run live' + (e.id === 'medium' ? '; Medium may not issue new integration tokens' : '') : (e.reason.length > 420 ? e.reason.slice(0, 417) + '...' : e.reason)
  return `| ${e.label} (\`${e.id}\`) | \`vendor/postmill/libraries/providers/${e.id}/src/v1/social.adapter.ts\` | ${AUTH[e.auth]}: ${e.credential} | ${e.devApp ? 'yes' : 'no'} | ${route} | ${media(e)} | ${status(e)} | ${blocker.replace(/\|/g, '/')} | none (not live-verified) |`
})
console.log('| Provider | Upstream implementation | Authentication | Developer app required | Route | Supported media and text | Implementation status | Remaining blockers | Live verification |')
console.log('|---|---|---|---|---|---|---|---|---|')
console.log(rows.join('\n'))
