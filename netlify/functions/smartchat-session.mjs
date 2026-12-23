// Sign-in for the embedded SmartChat (apps/video-agent-studio, on its own Beam origin). The editor has no accounts: everyone
// let in shares its projects and saved API keys and can run its agents, so this is a named list, not a plan.
//   1. The caller is signed in with Clerk.
//   2. Their Clerk user id is in SMARTCHAT_ALLOWED_USERS (comma-separated). Empty means nobody.
//   3. They get the editor's /_gate/exchange address with a token good for 60 seconds (apps/video-agent-studio/gateway).
// Environment (Netlify): CLERK_SECRET_KEY, SMARTCHAT_SSO_SECRET (>= 32 random characters, the same value as the Beam secret),
// SMARTCHAT_ALLOWED_USERS, VITE_VIDEO_AGENT_STUDIO_URL (https origin of the editor).
import { randomBytes } from 'node:crypto';
import { verifyClerkToken } from './_shared/clerkAuth.js';
import { bearerToken } from './_shared/paidAccess.mjs';
import { MIN_SECRET_LENGTH, TOKEN_TTL_SECONDS, signToken } from '../../apps/video-agent-studio/gateway/ssoToken.mjs';

const answer = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function editorOrigin(env) {
  try {
    const u = new URL(String(env.VITE_VIDEO_AGENT_STUDIO_URL || '').trim());
    return u.protocol === 'https:' ? u.origin : null;
  } catch {
    return null;
  }
}

export function createHandler({ verify = verifyClerkToken, env = process.env, now = Date.now } = {}) {
  return async function smartchatSession(req) {
    if (req.method !== 'POST') return answer(405, { error: 'Method not allowed' });
    const bearer = bearerToken(req);
    const auth = bearer ? await verify(bearer) : null;
    if (!auth?.userId) return answer(401, { error: 'not_signed_in' });

    const allowed = String(env.SMARTCHAT_ALLOWED_USERS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!allowed.includes(auth.userId)) return answer(403, { error: 'not_allowed' });

    const secret = env.SMARTCHAT_SSO_SECRET;
    const origin = editorOrigin(env);
    if (!secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[smartchat-session] not configured (SMARTCHAT_SSO_SECRET >= 32 chars, VITE_VIDEO_AGENT_STUDIO_URL https)');
      return answer(503, { error: 'not_configured' });
    }
    const iat = Math.floor(now() / 1000);
    const token = signToken({ sub: auth.userId, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') }, secret);
    return answer(200, { url: `${origin}/_gate/exchange?token=${encodeURIComponent(token)}` });
  };
}

let handler = null;
export default (req) => (handler ??= createHandler())(req);
