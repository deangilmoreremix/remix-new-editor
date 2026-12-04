/* global Buffer, process */
// Sign-in check for the Beam gate.
// The app's browser token is not a Supabase login session: netlify/functions/supabase-token.js exchanges the Clerk session for an
// HS256 token signed with SUPABASE_JWT_SECRET (sub = the Clerk user id, role = authenticated). Supabase's /auth/v1/user rejects such a
// token (400), so with SUPABASE_JWT_SECRET set the gate verifies the signature itself. Without it, it asks Supabase as before.
import crypto from 'node:crypto';

const b64urlJson = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/** The user ({ id, email, paid }) in a valid, unexpired, correctly signed token, or null. Never throws. */
export function verifyAppToken(token, secret, now = Date.now()) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || !secret) return null;
    const header = b64urlJson(parts[0]);
    if (header.alg !== 'HS256') return null; // never accept "none" or another algorithm
    const want = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
    const got = Buffer.from(parts[2], 'base64url');
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
    const claims = b64urlJson(parts[1]);
    if (!(Number(claims.exp) * 1000 > now)) return null;
    if (claims.nbf && Number(claims.nbf) * 1000 > now) return null;
    if (claims.role !== 'authenticated' || typeof claims.sub !== 'string' || !claims.sub) return null;
    // The minted token's audience is 'authenticated' (the same check as middleware/auth.js verifyLocalJwt).
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes('authenticated')) return null;
    // netlify/functions/guest-token.js signs anonymous guests with the same secret and role; a guest is not a signed-in user.
    if (claims.guest === true || claims.sub.startsWith('guest_')) return null;
    // sv_paid: netlify/functions/supabase-token.js sets it for buyers of SmartVideo full access; vidbeeProxy's isAllowed reads it.
    return { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null, paid: claims.sv_paid === true };
  } catch {
    return null;
  }
}

/** Express middleware: the app token first (when the secret is set), otherwise defer to `fallback` (the Supabase /auth/v1/user check). */
export const createGateAuth = (fallback, secret = process.env.SUPABASE_JWT_SECRET) => (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const user = secret ? verifyAppToken(token, secret) : null;
  if (user) { req.user = user; return next(); }
  return fallback(req, res, next);
};
