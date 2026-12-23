// Deterministic fixture for BOTH trees (local throwaway DB only). usage: node seed.cjs <treeDir>   (DATABASE_URL from the tree .env)
// Same ids in both databases so route probes compare like for like. Requires the app to have booted once (it creates the AppRole rows).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const T = process.argv[2];
for (const l of fs.readFileSync(path.join(T, '.env'), 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
const be = (m) => require(path.join(T, 'apps/backend/node_modules', m));
const { PrismaClient } = require(path.join(T, 'node_modules/@prisma/client'));
const { AuthService } = require(path.join(T, 'apps/backend/dist/libraries/helpers/src/auth/auth.service.js'));
const p = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
const UID = '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc', OID = '9f1c0a54-0000-4000-8000-0000000000a1';
const KEY = 'pm_local_parity_key_0123456789abcdef0123', KEY_RO = 'pm_local_parity_ro_key_0123456789abcdef', UID2 = '7c1e5b32-0000-4000-8000-0000000000b2';
(async () => {
  const roles = Object.fromEntries((await p.appRole.findMany()).map((r) => [r.key, r.id]));
  if (!roles.owner) throw new Error('no owner AppRole: boot the backend once first');
  await p.user.upsert({ where: { id: UID }, update: {}, create: { id: UID, email: 'parity@example.invalid', providerName: 'LOCAL', activated: true, tosAcceptedAt: new Date(), tosVersion: '1', password: AuthService.hashPassword ? AuthService.hashPassword('Parity-local-1!') : 'x' } });
  await p.organization.upsert({ where: { id: OID }, update: {}, create: { id: OID, name: 'parity-org', setupCompletedAt: new Date() } });
  await p.userOrganization.upsert({ where: { userId_organizationId: { userId: UID, organizationId: OID } }, update: {}, create: { userId: UID, organizationId: OID, roleId: roles.owner } });
  await p.apiKey.upsert({ where: { hashedKey: crypto.createHash('sha256').update(KEY).digest('hex') }, update: {}, create: { organizationId: OID, userId: UID, name: 'parity', hashedKey: crypto.createHash('sha256').update(KEY).digest('hex'), prefix: 'pm_local' } });
  await p.user.upsert({ where: { id: UID2 }, update: {}, create: { id: UID2, email: 'viewer@example.invalid', providerName: 'LOCAL', activated: true, tosAcceptedAt: new Date(), tosVersion: '1', password: 'x' } });
  await p.userOrganization.upsert({ where: { userId_organizationId: { userId: UID2, organizationId: OID } }, update: {}, create: { userId: UID2, organizationId: OID, roleId: roles.viewer } });
  const hRO = crypto.createHash('sha256').update(KEY_RO).digest('hex');
  await p.apiKey.upsert({ where: { hashedKey: hRO }, update: {}, create: { organizationId: OID, userId: UID2, name: 'parity-ro', hashedKey: hRO, prefix: 'pm_local' } });
  const mkI = (internalId, name, providerIdentifier) => p.integration.upsert({ where: { organizationId_internalId: { organizationId: OID, internalId } }, update: {}, create: { id: 'int-' + providerIdentifier, organizationId: OID, internalId, name, picture: '', providerIdentifier, providerVersion: 'v1', type: 'social', token: AuthService.fixedEncryption('fixture-token'), refreshToken: AuthService.fixedEncryption('fixture-refresh') } });
  for (const [identifier, name] of [['bluesky', 'Bluesky'], ['x', 'X']]) await p.orgProviderConfiguration.upsert({ where: { organizationId_identifier_name_version: { organizationId: OID, identifier, name, version: 'v1' } }, update: {}, create: { organizationId: OID, identifier, name, enabled: true, version: 'v1' } });
  const bsky = await mkI('did:plc:parityaaaaaaaaaaaaaaaaaa', 'Parity Bluesky', 'bluesky');
  await mkI('parity-x-1', 'Parity X', 'x');
  const mk = (id, content, state, days, extra = {}) => p.post.upsert({ where: { id }, update: {}, create: { id, organizationId: OID, integrationId: bsky.id, content, group: 'g-' + id, publishDate: new Date(Date.UTC(2027, 0, 10 + days)), state, image: '[]', settings: '{"__type":"bluesky"}', ...extra } });
  await mk('parity-queue', '<p>Planned post</p>', 'QUEUE', 1);
  await mk('parity-draft', '<p>A draft</p>', 'DRAFT', 2);
  await mk('parity-published', '<p>Already published</p>', 'PUBLISHED', -1, { releaseId: 'at://did:plc:parityaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/3kparity', releaseURL: 'https://bsky.invalid/post/3kparity' });
  console.log('seeded', { user: UID, org: OID });
  await p.$disconnect();
})().catch((e) => { console.error(String(e.stack || e).slice(0, 1200)); process.exit(1); });
