/* global process */
// Checks for boot-lib.sh's secret refusals. Run: npm run test:smartwarmupai-beam
// Only variable names are ever printed: swai_check_secrets never echoes a value, and nothing here does either.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const bootLib = path.join(here, 'boot-lib.sh');
const devEnv = path.join(here, '..', 'native-stack', 'env.sh');

const PUBLISHED = ['KMS_LOCAL_MASTER_KEY', 'CREDENTIALS_ENCRYPTION_KEY', 'AUTH_SECRET', 'INTERNAL_API_TOKEN',
  'PORTAL_EDGE_TOKEN', 'POSTGRES_APP_PASSWORD'];

// Well-formed stand-ins for every required secret (none of them real).
const GOOD = {
  KMS_LOCAL_MASTER_KEY: Buffer.alloc(32, 7).toString('base64'),
  CREDENTIALS_ENCRYPTION_KEY: 'ab'.repeat(32),
  AUTH_SECRET: 'a'.repeat(40),
  PORTAL_EDGE_TOKEN: 'b'.repeat(40),
  INTERNAL_API_TOKEN: 'c'.repeat(40),
  POSTGRES_APP_PASSWORD: 'd'.repeat(30),
  CLERK_ISSUER: 'https://clerk.example.com',
  CLERK_SECRET_KEY: 'sk_test_standin123',
  CLERK_AUTHORIZED_PARTIES: 'https://example.com',
};

// check runs swai_check_secrets in a clean environment holding only env; prelude runs first in the same shell.
function check(env, prelude = '') {
  const r = spawnSync('bash', ['-c', `${prelude}\n. "$1"; swai_check_secrets`, 'check', bootLib],
    { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  return { ok: r.status === 0, stderr: r.stderr };
}

describe('boot-lib.sh published development values', () => {
  it('refuses every dev default in native-stack/env.sh, so the hashes still match it', () => {
    // env.sh carries the app password only inside PRIMARY_DB, so it is lifted from there.
    const prelude = `. "${devEnv}"
      pw=\${PRIMARY_DB#*://*:}; export POSTGRES_APP_PASSWORD=\${pw%%@*}`;
    const clerk = { CLERK_ISSUER: GOOD.CLERK_ISSUER, CLERK_SECRET_KEY: GOOD.CLERK_SECRET_KEY,
      CLERK_AUTHORIZED_PARTIES: GOOD.CLERK_AUTHORIZED_PARTIES };
    const { ok, stderr } = check(clerk, prelude);
    assert.ok(!ok, 'dev defaults were accepted');
    for (const v of PUBLISHED) {
      assert.ok(stderr.includes(`secret ${v} holds a published development value`),
        `${v} from native-stack/env.sh is not in SWAI_PUBLISHED_SHA256 (update its hash in boot-lib.sh)`);
    }
  });

  it('accepts well-formed values', () => {
    const { ok, stderr } = check(GOOD);
    assert.ok(ok, `refused good stand-ins: ${stderr}`);
  });
});

describe('boot-lib.sh Clerk settings', () => {
  const cases = {
    CLERK_ISSUER: {
      good: ['https://clerk.smartvid.app', 'https://clerk.smartvid.app/', 'https://happy-cat-12.clerk.accounts.dev'],
      bad: ['http://clerk.smartvid.app', 'https://clerk.smartvid.app/path', 'https://evil.example.com',
        'https://user@clerk.smartvid.app', 'https://clerk.smartvid.app?x=1', 'https://clerk.smartvid.app:8443',
        ' https://clerk.smartvid.app', 'https://clerk.smartvid.app\nhttps://evil.example.com'],
    },
    CLERK_SECRET_KEY: {
      good: ['sk_live_abcDEF123', 'sk_test_abc'],
      bad: ['pk_live_abc', 'sk_live_', 'sk_live_a b', 'sk_prod_abc', ' sk_live_abc'],
    },
    CLERK_AUTHORIZED_PARTIES: {
      good: ['https://smartvid.app', 'https://smartvid.app, https://www.smartvid.app', 'https://localhost:8443'],
      bad: ['https://smartvid.app/', 'http://smartvid.app', 'https://a.com,', 'https://a.com,,https://b.com', '*',
        'https://a.com\nhttps://b.com', 'https://a.com/path'],
    },
  };
  for (const [name, { good, bad }] of Object.entries(cases)) {
    it(`${name} accepts well-formed values`, () => {
      good.forEach((value, i) => {
        const { ok } = check({ ...GOOD, [name]: value });
        assert.ok(ok, `${name} good case #${i} was refused`);
      });
    });
    it(`${name} refuses malformed values without echoing them`, () => {
      bad.forEach((value, i) => {
        const { ok, stderr } = check({ ...GOOD, [name]: value });
        assert.ok(!ok && stderr.includes(`secret ${name} must`), `${name} bad case #${i} was accepted`);
        // A bare prefix such as sk_live_ is part of the hint itself, so only longer values are looked for.
        if (value.trim().length > 8) assert.ok(!stderr.includes(value.trim()), `${name} bad case #${i} was echoed`);
      });
    });
  }
});
