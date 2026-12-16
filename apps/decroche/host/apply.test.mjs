// apps/decroche/host/apply.test.mjs
//
// The host overlay is the only thing standing between a verbatim upstream import and a multi-tenant deployment. These tests run
// with plain `node --test` (no PHP needed) and check the part that can break silently: the anchors.
//
//   node --test apps/decroche/host/apply.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, apply, PATCHES } from './apply.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const TOUCHED = [
  'assets/app.js',
  'config/packages/security.yaml',
  'config/packages/doctrine.yaml',
  'config/services.yaml',
  'src/Entity/Company.php',
  'src/Entity/Member.php',
  'src/Entity/Invitation.php',
  'src/Entity/Scenario.php',
  'src/Repository/CompanyRepository.php',
  'src/Repository/MemberRepository.php',
  'src/Repository/CallRepository.php',
  'src/Repository/ScenarioRepository.php',
  'src/Repository/MissionRepository.php',
  'src/Repository/InvitationRepository.php',
  'src/Security/Voter/CallVoter.php',
  'src/Controller/TeamController.php',
  'src/Controller/LibraryController.php',
  'src/Controller/OnboardingController.php',
  'src/Team/TeamManager.php',
  'src/Command/InstallCommand.php',
  'src/Form/MissionType.php',
  'src/Mcp/TeamTools.php',
  'src/Onboarding/OnboardingGuard.php',
  'src/EventListener/LocaleListener.php',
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
  assert.equal(result.copies.length, 25, 'overlay file count changed; keep UPSTREAM.md and the Dockerfile in sync');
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
    assert.match(security, /\^\/api\/host, roles: PUBLIC_ACCESS/);
    assert.match(security, /\^\/health\$, roles: PUBLIC_ACCESS/);

    const services = readFileSync(join(dir, 'config/services.yaml'), 'utf8');
    assert.match(services, /smartsales_frame_ancestors:/);
    assert.match(services, /decoration|decorates: ai\.http_client/);
    // A prototype definition registered later replaces an earlier one with the same id: the decorator must come after App\:.
    assert.ok(
      services.indexOf('decorates: ai.http_client') > services.indexOf("- '../src/Kernel.php'"),
      'the BYOK decorator must be registered after the App\\: prototype or it is silently overwritten',
    );

    const doctrinemapping = readFileSync(join(dir, 'config/packages/doctrine.yaml'), 'utf8');
    assert.match(doctrinemapping, /prefix: 'App\\Host'/);
    assert.match(doctrinemapping, /dir: '%kernel\.project_dir%\/src\/Host'/);

    const guard = readFileSync(join(dir, 'src/Onboarding/OnboardingGuard.php'), 'utf8');
    assert.match(guard, /'host_sso_exchange'/);
    assert.match(guard, /'host_health'/);

    const onboarding = readFileSync(join(dir, 'src/Controller/OnboardingController.php'), 'utf8');
    assert.match(onboarding, /SMARTSALES_HOSTED/);
    assert.match(onboarding, /reach\(OnboardingStep::Company\)/);

    const locale = readFileSync(join(dir, 'src/EventListener/LocaleListener.php'), 'utf8');
    assert.match(locale, /priority: 6/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('tenant isolation and the runtime fixes land in the patched tree', () => {
  const dir = fixture();
  try {
    apply({ target: dir });

    const members = readFileSync(join(dir, 'src/Repository/MemberRepository.php'), 'utf8');
    assert.match(members, /TenantContext::current\(\)/);
    assert.match(members, /m\.tenant = :tenant/);

    const callRepository = readFileSync(join(dir, 'src/Repository/CallRepository.php'), 'utf8');
    assert.match(callRepository, /join\('m\.tenant', 't'\)/);

    const scenarios = readFileSync(join(dir, 'src/Repository/ScenarioRepository.php'), 'utf8');
    assert.match(scenarios, /at = :tenant/);

    const missions = readFileSync(join(dir, 'src/Repository/MissionRepository.php'), 'utf8');
    assert.match(missions, /cbt = :tenant/);

    const invitations = readFileSync(join(dir, 'src/Repository/InvitationRepository.php'), 'utf8');
    assert.match(invitations, /i\.tenant = :tenant/);

    const scenario = readFileSync(join(dir, 'src/Entity/Scenario.php'), 'utf8');
    assert.match(scenario, /\$this->author\?->tenant/);

    const voter = readFileSync(join(dir, 'src/Security/Voter/CallVoter.php'), 'utf8');
    assert.match(voter, /\$subject->member->tenant/);

    const team = readFileSync(join(dir, 'src/Controller/TeamController.php'), 'utf8');
    assert.match(team, /throw \$this->createNotFoundException\(\)/);
    assert.equal((team.match(/assertMine\(/g) ?? []).length, 6, 'every id action must re-check the tenant');
    assert.match(team, /assertMine\(\$invitation->tenant\)/);
    assert.match(team, /assertMine\(\$mission->assignee\?->tenant/);

    const manager = readFileSync(join(dir, 'src/Team/TeamManager.php'), 'utf8');
    assert.match(manager, /attachToTenant\(\\App\\Host\\TenantContext::current\(\)\)/);
    assert.match(manager, /SMARTSALES_HOSTED/);
    assert.match(manager, /runAs\(\$tenant/);

    const invitation = readFileSync(join(dir, 'src/Entity/Invitation.php'), 'utf8');
    assert.match(invitation, /tenant_id/);
    assert.match(invitation, /attachToTenant/);

    const migration = readFileSync(join(dir, 'migrations/Version20261214130000.php'), 'utf8');
    assert.match(migration, /ALTER TABLE invitation ADD COLUMN tenant_id/);
    assert.match(migration, /IDX_INVITATION_TENANT/);

    const member = readFileSync(join(dir, 'src/Entity/Member.php'), 'utf8');
    assert.match(member, /unset\(\$data\['tenant'\]/);

    const security = readFileSync(join(dir, 'config/packages/security.yaml'), 'utf8');
    assert.doesNotMatch(security, /\^\/api\/host, roles: ROLE_USER/, 'an expired session must get JSON 401, not a login redirect');

    const locale = readFileSync(join(dir, 'src/EventListener/LocaleListener.php'), 'utf8');
    assert.match(locale, /'\/health' === \$path/);

    const mcp = readFileSync(join(dir, 'src/Mcp/TeamTools.php'), 'utf8');
    assert.match(mcp, /\$member->tenant->id !== \$tenant->id/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the overlay carries the SSO clock tolerance, the short key check and the exported hosted default', () => {
  const sso = readFileSync(join(APP, 'host/overlay/src/Host/SsoToken.php'), 'utf8');
  assert.match(sso, /EXPIRY_TOLERANCE_SECONDS = 30/);
  assert.match(sso, /\$exp < \$now - self::EXPIRY_TOLERANCE_SECONDS/);
  assert.match(sso, /\$exp \+ self::EXPIRY_TOLERANCE_SECONDS - \$now/, 'the jti must outlive the tolerance, or a replay passes');

  const store = readFileSync(join(APP, 'host/overlay/src/Host/TenantApiKeyStore.php'), 'utf8');
  assert.match(store, /'timeout' => 5/);
  assert.match(store, /'max_duration' => 8/);

  const entrypoint = readFileSync(join(APP, 'docker/beam-entrypoint.sh'), 'utf8');
  assert.match(entrypoint, /SMARTSALES_HOSTED="\$\{SMARTSALES_HOSTED:-1\}"/);
  assert.match(entrypoint, /export SMARTSALES_HOSTED/);
});

test('the framing policy replaces the upstream frame-ancestors directive instead of appending a second one', () => {
  // Browsers keep the first frame-ancestors directive of a policy, and upstream always writes 'none': appending ours kept the
  // app unframeable. The listener must strip the existing directive first.
  const listener = readFileSync(join(APP, 'host/overlay/src/Host/HostRequestListener.php'), 'utf8');
  assert.match(listener, /frame-ancestors\\b\[\^;\]\*/);
  assert.match(listener, /trim\(\$existing/);
});

test('the sign-in exchange validates the practice context, stores it once and hands it to the practice route', () => {
  const sso = readFileSync(join(APP, 'host/overlay/src/Host/HostSsoController.php'), 'utf8');
  assert.ok(sso.includes('HostPracticeContext::fromQuery($request->query->all())'), 'the exchange must read the studio context');
  assert.ok(sso.includes('$practice?->store($request)'), 'the validated context must be kept in the session');
  assert.ok(sso.includes("$this->urls->generate('host_practice_start')"), 'a context must redirect to the practice route');
  assert.ok(sso.includes("$target = null !== $practice ?"), 'no context must keep the historical home redirect');
  assert.ok(sso.includes("'Location' => $target, 'Cache-Control' => 'no-store'"));

  const context = readFileSync(join(APP, 'host/overlay/src/Host/HostPracticeContext.php'), 'utf8');
  assert.ok(
    context.includes("private const array KEYS = ['source', 'businessId', 'businessName', 'videoId', 'industryId', 'objectionId', 'difficulty', 'lessonId', 'scenarioId'];"),
    'only the studio CONTEXT_KEYS may be read from the query string',
  );
  assert.ok(
    context.includes("private const array SOURCES = ['leadfinder', 'video', 'academy', 'library', 'dashboard'];"),
    'an unknown source must not trigger a model call',
  );
  assert.ok(context.includes('private const int MAX_VALUE_LENGTH = 200;'), 'each value is length-capped');
  assert.ok(context.includes('private const int MAX_TOTAL_LENGTH = 1200;'), 'the whole context is length-capped');
  assert.ok(context.includes('private const int TTL_SECONDS = 600;'), 'a stored context expires');
  assert.ok(context.includes('strip_tags'), 'a business name is never kept as HTML');
  assert.ok(context.includes('mb_substr'), 'long values are cut, not trusted');
  assert.ok(context.includes('$request->getSession()->set(self::SESSION_KEY'), 'the context is session-stored');
  assert.ok(context.includes('$request->getSession()->remove(self::SESSION_KEY)'), 'the context is consumed, not replayed');
  assert.ok(context.includes('if (!\\is_string($raw) && !\\is_int($raw))'), 'arrays and objects in the query are refused');
  assert.doesNotMatch(context, /htmlspecialchars|innerHTML/, 'context values are never rendered as HTML');
});

test('the practice route replays a scenario or writes one through the upstream writer, and degrades home', () => {
  const practice = readFileSync(join(APP, 'host/overlay/src/Host/HostPracticeController.php'), 'utf8');
  assert.ok(practice.includes("Route('/api/host/practice/start', name: 'host_practice_start', methods: ['GET'])"));
  assert.ok(practice.includes('HostPracticeContext::take($request)'), 'the stored context is consumed exactly once');
  assert.ok(practice.includes('$this->scenarios->find($id)'), 'the dashboard replays an existing scenario');
  assert.ok(practice.includes('$scenario->visibleTo($member)'), 'another workspace’s scenario is refused');
  assert.ok(practice.includes('$this->writer->prepare('), 'a new rehearsal uses the upstream writer, never a hand-made scenario');
  assert.ok(practice.includes('$practice->difficulty()->minutes()'), 'the studio difficulty reaches the writer');
  assert.ok(practice.includes('$practice->storePrefill($request)'), 'a thin context only prefills the form');
  assert.ok(practice.includes("$this->redirectTo('prepare')"));
  assert.ok(practice.includes('$member->hasProfile()'));
  assert.ok(practice.includes('->isOnboarded()'));
  assert.ok(practice.includes('catch (\\Throwable $e)'), 'every failure is caught: no 500 in the framed app');
  assert.ok(practice.includes("return new RedirectResponse('/', Response::HTTP_FOUND"));
  assert.ok(practice.includes("$this->redirectTo('call_briefing'"), 'a written scenario lands on its briefing');
});

test('the practice patches land: the guard lets the route through and the rehearsal form is prefilled', () => {
  const dir = fixture();
  try {
    const applied = apply({ target: dir });
    assert.deepEqual(applied.errors, []);
    assert.ok(existsSync(join(dir, 'src/Host/HostPracticeContext.php')), 'the overlay carries the context class');
    assert.ok(existsSync(join(dir, 'src/Host/HostPracticeController.php')), 'the overlay carries the practice route');

    const guard = readFileSync(join(dir, 'src/Onboarding/OnboardingGuard.php'), 'utf8');
    assert.match(guard, /'host_practice_start'/, 'the onboarding guard must not intercept the handshake’s practice redirect');

    const library = readFileSync(join(dir, 'src/Controller/LibraryController.php'), 'utf8');
    assert.match(library, /new PrepareData\(\);/, 'the upstream form data is still created first');
    assert.ok(library.includes('\\App\\Host\\HostPracticeContext::prefill($data, $request);'), 'the prefill hook must land');
    assert.ok(library.includes('$form = $this->createForm(PrepareType::class, $data);'));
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
