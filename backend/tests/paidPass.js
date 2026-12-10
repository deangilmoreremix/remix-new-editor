// Test helper: requests as a SmartVideo buyer, with the Director pass Netlify's /api/director-pass would issue
// (netlify/functions/_shared/directorPass.mjs). The secret is read per request, so setting it here is enough.
import crypto from 'node:crypto';

export const TEST_PASS_SECRET = 'videoagent-pass-test-secret-0123456789abcdef';
process.env.VIDEOAGENT_PASS_SECRET = TEST_PASS_SECRET;

export function passFor(userId, { secret = TEST_PASS_SECRET, now = Date.now() } = {}) {
  const enc = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const iat = Math.floor(now / 1000);
  const head = enc({ alg: 'HS256', typ: 'JWT' });
  const body = enc({ sub: userId, aud: 'smartvideo-videoagent', ent: 'smartvideo_full_access', iat, exp: iat + 300 });
  return `${head}.${body}.${crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
}

/** supertest, with every request carrying a pass for `userId`. */
export function buyerClient(request, app, userId = 'user_test_buyer') {
  const auth = () => `Bearer ${passFor(userId)}`;
  return {
    get: (path) => request(app).get(path).set('Authorization', auth()),
    post: (path) => request(app).post(path).set('Authorization', auth()),
  };
}
