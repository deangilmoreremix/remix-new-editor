#!/usr/bin/env node
/**
 * Signs a SmartSales AI sign-in token for local verification (same wire format as src/lib/smartsalesToken.ts and
 * SsoToken.php: base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, body))). Never use a production secret here.
 *
 *   node host/sign-token.mjs --secret <32+ chars> --sub user_alpha --email alpha@example.test --name "Alpha" [--aud smartsalesai|smartsales-key] [--ttl 60]
 */
import { createHmac, randomUUID } from 'node:crypto';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const secret = arg('secret', process.env.SMARTSALES_SSO_SECRET);
if (!secret || secret.length < 32) {
  console.error('--secret (or SMARTSALES_SSO_SECRET) must be at least 32 characters');
  process.exit(2);
}
const now = Math.floor(Date.now() / 1000);
const claims = {
  v: 1,
  aud: arg('aud', 'smartsalesai'),
  iss: 'remix',
  sub: arg('sub', 'user_local'),
  email: arg('email', 'local@example.test'),
  name: arg('name', 'Local User'),
  iat: now,
  exp: now + Number(arg('ttl', '60')),
  jti: arg('jti', randomUUID()),
};
const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
process.stdout.write(`${body}.${createHmac('sha256', secret).update(body).digest('base64url')}\n`);
