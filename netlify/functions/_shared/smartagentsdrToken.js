// netlify/functions/_shared/smartagentsdrToken.js
//
// Signs the SmartAgentSDR single sign-on token. The format is the pod's (apps/agentsdr/host/overlay/src/lib/auth/ssoToken.ts):
//   base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, base64url(JSON claims)))
// Kept as a few lines here, not imported from the vendored TypeScript, so the function does not depend on how Netlify bundles that
// file; netlify/functions/__tests__/smartagentsdr-session.test.js verifies tokens made here with the pod's own verifier.
import { createHmac } from 'node:crypto';

export function signToken(claims, secret) {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
