// netlify/functions/_shared/chatcutToken.js
//
// Signs the ChatCut single sign-on token. The format is the pod's (apps/video-agent-studio/beam/supervisor.mjs, verifyToken):
//   base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, base64url(JSON claims)))
// Kept as a few lines here so the function does not import the pod's code; netlify/functions/__tests__/chatcut-session.test.js verifies
// tokens made here with the pod's own verifier.
import { createHmac } from 'node:crypto';

export function signToken(claims, secret) {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
