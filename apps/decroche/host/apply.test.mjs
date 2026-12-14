// apps/decroche/host/apply.test.mjs
//
// The host overlay is the only thing standing between a verbatim upstream import and a multi-tenant deployment. These tests run
// with plain `node --test` (no PHP needed) and check the part that can break silently: the anchors.
//
//   node --test apps/decroche/host/apply.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, apply, PATCHES } from './apply.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const TOUCHED = [
  'config/packages/security.yaml',
  'config/services.yaml',
  'src/Entity/Company.php',
  'src/Entity/Member.php',
  'src/Repository/CompanyRepository.php',
  'src/Controller/OnboardingController.php',
];

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'decroche-host-'));
  for (const rel of TOUCHED) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    cpSync(join(APP, rel), join(dir, rel));
  }
  return dir;
}

test('every anchor still matches the vendored upstream tree', () => {
  const result = plan({ target: APP });
  assert.deepEqual(result.errors, [], 'anchors drifted from upstream: update host/apply.mjs');
  assert.equal(result.patches.length, PATCHES.length);
  assert.equal(result.copies.length, 15, 'overlay file count changed; keep UPSTREAM.md and the Dockerfile in sync');
});

test('applying on a copy patches everything, and checking it then passes', () => {
  const dir = fixture();
  try {
    const applied = apply({ target: dir });
    assert.deepEqual(applied.errors, []);
    assert.equal(applied.patches.filter((p) => p.state === 'pending').length, 0);
    assert.equal(applied.copies.length, 0, 'the second plan should have nothing left to copy');
    assert.deepEqual(plan({ target: dir }).copies, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the key patches really land: tenancy in the repository, the framing policy, the hosted lock', () => {
  const dir = fixture();
  try {
    apply({ target: dir });

    const repository = readFileSync(join(dir, 'src/Repository/CompanyRepository.php'), 'utf8');
    assert.match(repository, /TenantContext::current\(\)/);
    assert.match(repository, /findOneBy\(\['tenant' => \$tenant\]/);
    assert.match(repository, /attachToTenant\(\$tenant\)/);

    const security = readFileSync(join(dir, 'config/packages/security.yaml'), 'utf8');
    assert.match(security, /\^\/api\/host\/\(sso\|reauth\), roles: PUBLIC_ACCESS/);
    assert.match(security, /\^\/health\$, roles: PUBLIC_ACCESS/);

    const services = readFileSync(join(dir, 'config/services.yaml'), 'utf8');
    assert.match(services, /smartsales_frame_ancestors:/);
    assert.match(services, /decoration|decorates: ai\.http_client/);

    const onboarding = readFileSync(join(dir, 'src/Controller/OnboardingController.php'), 'utf8');
    assert.match(onboarding, /SMARTSALES_HOSTED/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('applying twice is a no-op (idempotent)', () => {
  const dir = fixture();
  try {
    apply({ target: dir });
    const before = readFileSync(join(dir, 'src/Entity/Member.php'), 'utf8');
    const second = apply({ target: dir });
    assert.equal(second.patches.filter((p) => p.state === 'pending').length, 0);
    assert.equal(readFileSync(join(dir, 'src/Entity/Member.php'), 'utf8'), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a changed upstream file fails loudly instead of half-patching', () => {
  const dir = fixture();
  try {
    const file = join(dir, 'src/Entity/Member.php');
    writeFileSync(file, readFileSync(file, 'utf8').replace('use App\\Enum\\MemberRole;', 'use App\\Enum\\Role;'));
    const result = plan({ target: dir });
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0], /member-import-tenant/);
    const applied = apply({ target: dir });
    assert.equal(applied.errors.length, 1, 'apply must refuse rather than write a partial overlay');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the vendored PHP files are left untouched in git (the overlay is applied to the build copy)', () => {
  // The Dockerfile applies the overlay in its `host` stage; the repository keeps upstream pristine so `rsync` updates work.
  const member = readFileSync(join(APP, 'src/Entity/Member.php'), 'utf8');
  assert.doesNotMatch(member, /App\\Host\\Tenant/, 'Member.php in git must stay upstream; the overlay adds the tenant at build');
});
