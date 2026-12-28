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
import { fileURLToPath, pathToFileURL } from 'node:url';
import { plan, apply, PATCHES } from './apply.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const TOUCHED = [
  'assets/app.js',
  'config/packages/security.yaml',
  'config/packages/doctrine.yaml',
  'config/services.yaml',
  'templates/components/Brand.html.twig',
  'templates/base.html.twig',
  'templates/onboarding/waiting.html.twig',
  'templates/onboarding/company.html.twig',
  'templates/team/board.html.twig',
  'assets/controllers/call_controller.js',
  'templates/progress/_stats.html.twig',
  'translations/messages.en.yaml',
  'translations/messages.fr.yaml',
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
  'src/Scenario/SituationDrawer.php',
  'src/Command/InstallCommand.php',
  'src/Form/MissionType.php',
  'src/Mcp/TeamTools.php',
  'tests/Functional/AccessTest.php',
  'src/Onboarding/OnboardingGuard.php',
  'src/EventListener/LocaleListener.php',
  'src/Company/InstanceReset.php',
  'tests/Functional/FunctionalTestCase.php',
  'tests/Functional/CommandTest.php',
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
  assert.equal(result.copies.length, 68, 'overlay file count changed; keep UPSTREAM.md and the Dockerfile in sync');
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
    // One BYOK decorator on ai.http_client, and it lives in our own src/Ai (AsDecorator), not in a services.yaml patch: the patch
    // could be silently overwritten by the App\\ prototype, and a second decorator would send two credentials.
    assert.doesNotMatch(services, /decorates: ai\.http_client/);
    assert.equal(existsSync(join(APP, 'host/overlay/src/Host/ByokHttpClient.php')), false, 'the old second decorator must stay deleted');
    assert.match(readFileSync(join(APP, 'src/Ai/OpenAiKeyAuthClient.php'), 'utf8'), /#\[AsDecorator\('ai\.http_client'\)\]/);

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
    context.includes("private const array KEYS = ['source', 'businessId', 'businessName', 'videoId', 'industryId', 'objectionId', 'difficulty', 'lessonId', 'scenarioId', 'playbookId', 'dealValue'];"),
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

test('the Docker image build context has no tests/ (upstream .dockerignore): strict mode names the three test files, --without-tests passes and still checks every other patch', () => {
  const dir = fixture();
  try {
    rmSync(join(dir, 'tests'), { recursive: true, force: true });
    const strict = plan({ target: dir });
    assert.deepEqual(
      strict.errors.map((e) => e.split(':')[0]).sort(),
      ['access-test-framing', 'test-command-foreign-keys', 'test-functional-foreign-keys'],
      'strict mode must keep failing when a test target is missing',
    );

    const image = apply({ target: dir, withoutTests: true });
    assert.deepEqual(image.errors, []);
    assert.equal(image.patches.filter((p) => p.state === 'pending').length, 0);
    assert.equal(image.copies.length, 0);
    assert.equal(image.skipped.filter((f) => f.startsWith('tests/Functional/')).length, 3);
    assert.ok(image.skipped.length > 3, 'the overlay test files are skipped as well');
    assert.ok(image.skipped.every((f) => f.startsWith('tests/')), 'only paths under tests/ may be skipped');
    assert.equal(existsSync(join(dir, 'tests')), false, 'the image gets no tests directory');
    assert.equal(image.patches.length, PATCHES.length - 3, 'every non-test patch is applied and checked');

    // A real upstream change in a non-test file still fails the image build.
    const broken = join(dir, 'src/Entity/Member.php');
    writeFileSync(broken, readFileSync(broken, 'utf8').replace('use App\\Enum\\MemberRole;', 'use App\\Enum\\Role;'));
    const again = plan({ target: dir, withoutTests: true });
    assert.equal(again.errors.length, 1);
    assert.match(again.errors[0], /member-import-tenant/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Dockerfile.beam runs the host layer with --without-tests for both apply and check', () => {
  const dockerfile = readFileSync(join(APP, 'Dockerfile.beam'), 'utf8');
  assert.match(dockerfile, /RUN node host\/apply\.mjs --apply --without-tests && node host\/apply\.mjs --check --without-tests/);
});

test('the vendored PHP files are left untouched in git (the overlay is applied to the build copy)', () => {
  // The Dockerfile applies the overlay in its `host` stage; the repository keeps upstream pristine so `rsync` updates work.
  const member = readFileSync(join(APP, 'src/Entity/Member.php'), 'utf8');
  assert.doesNotMatch(member, /App\\Host\\Tenant/, 'Member.php in git must stay upstream; the overlay adds the tenant at build');
});

test('the host layer shares the one BYOK decorator and cipher, and ships the logout and locale pieces', () => {
  const store = readFileSync(join(APP, 'host/overlay/src/Host/TenantApiKeyStore.php'), 'utf8');
  assert.match(store, /implements TenantCredentialProvider/, 'tenant keys plug into App\\Ai\\OpenAiKeyResolver; they are not applied by a second client');
  assert.match(store, /OpenAiKeyCrypto \$crypto/, 'one cipher (AES-256-GCM) for instance and tenant keys');
  assert.match(store, /'max_redirects' => 0/, 'the key check must not follow a redirect with the key');
  assert.doesNotMatch(store, /sodium_crypto_secretbox\(/, 'new rows are never written with the first release cipher');

  const sso = readFileSync(join(APP, 'host/overlay/src/Host/HostSsoController.php'), 'utf8');
  assert.match(sso, /name: 'host_logout', methods: \['POST'\]/);
  assert.match(sso, /\$sameOrigin/, 'logout must be same-origin only');

  const guard = PATCHES.find((p) => p.id === 'onboarding-guard-host-routes');
  assert.ok(guard.replace.includes("'host_logout'"), 'the onboarding guard must let the logout through');

  const listener = readFileSync(join(APP, 'host/overlay/src/Host/HostRequestListener.php'), 'utf8');
  assert.match(listener, /\/api\/host\/key.*\/settings\/ai-key/s, 'key endpoints and the key page are never cached');

  assert.ok(existsSync(join(APP, 'host/overlay/src/Host/HostLocaleListener.php')), 'without it the moved LocaleListener leaves the translator on the default language');
});

test('the database patches land: the platform middleware, the per-tenant instance reset, and PostgreSQL-safe test helpers', () => {
  const dir = fixture();
  try {
    apply({ target: dir });

    const services = readFileSync(join(dir, 'config/services.yaml'), 'utf8');
    assert.match(services, /App\\Host\\Database\\PlatformMiddleware/, 'the PRAGMA-only EnableForeignKeys middleware is replaced by the platform-aware one');
    assert.doesNotMatch(services, /EnableForeignKeys:/, "the upstream registration is gone");

    const reset = readFileSync(join(dir, 'src/Company/InstanceReset.php'), 'utf8');
    assert.match(reset, /InstanceResetScope::handled\(\$this->em\)/, 'a hosted reset must never wipe the other tenants');

    for (const file of ['tests/Functional/FunctionalTestCase.php', 'tests/Functional/CommandTest.php']) {
      const test = readFileSync(join(dir, file), 'utf8');
      assert.match(test, /DatabasePlatform::foreignKeys\(/, `${file} switches foreign keys through the platform helper`);
      assert.doesNotMatch(test, /PRAGMA foreign_keys/, `${file} must not send PRAGMA to PostgreSQL`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the overlay carries both migration histories and the PostgreSQL row-level security', () => {
  const sqlite = readFileSync(join(APP, 'host/overlay/migrations/Version20261216000000.php'), 'utf8');
  assert.match(sqlite, /ON DELETE CASCADE/);
  assert.match(sqlite, /isTransactional\(\): bool\s*\{\s*return false;/, 'the table rebuild manages its own transaction (PRAGMA foreign_keys is a no-op inside one)');

  const rls = readFileSync(join(APP, 'host/overlay/migrations_pgsql/Version20261216100100.php'), 'utf8');
  assert.match(rls, /FORCE ROW LEVEL SECURITY/);
  assert.match(rls, /app\.tenant_id/);

  const finder = readFileSync(join(APP, 'host/overlay/src/Host/Database/PlatformMigrationFinder.php'), 'utf8');
  assert.match(finder, /DoctrineMigrationsPgsql/);
});

test('every customer-facing page says SmartSales AI, and nothing else was renamed', () => {
  const dir = fixture();
  try {
    apply({ target: dir });
    const visible = ['templates/components/Brand.html.twig', 'templates/base.html.twig', 'templates/onboarding/waiting.html.twig'];
    for (const rel of visible) assert.doesNotMatch(readFileSync(join(dir, rel), 'utf8'), /Décroche/, `${rel} still shows the upstream name`);
    for (const rel of ['translations/messages.en.yaml', 'translations/messages.fr.yaml']) {
      const text = readFileSync(join(dir, rel), 'utf8');
      const shown = text.split('\n').filter((line) => !line.trimStart().startsWith('#'));
      assert.deepEqual(shown.filter((line) => /\bDécroche\b/.test(line)), [], `${rel} still shows the upstream name`);
      assert.match(text, /SmartSales AI/);
    }
    assert.match(readFileSync(join(dir, 'translations/messages.fr.yaml'), 'utf8'), /pick_up_name: 'Décrocher'/, 'the French verb must survive');
    assert.match(readFileSync(join(dir, 'public/site.webmanifest'), 'utf8'), /"name": "SmartSales AI"/);
    assert.doesNotMatch(readFileSync(join(dir, 'public/brand/logo.svg'), 'utf8'), /f2542d|aria-label="Décroche"/);
    // The raster icons, favicon and social card are this app's own too (binary files compared byte for byte, no orange left).
    for (const rel of ['public/brand/icon-512.png', 'public/brand/icon-192.png', 'public/brand/apple-touch-icon.png', 'public/brand/favicon-32.png', 'public/brand/og-image.png', 'public/favicon.ico']) {
      assert.ok(existsSync(join(dir, rel)), `${rel} missing`);
      assert.notDeepEqual(readFileSync(join(dir, rel)), readFileSync(join(APP, rel)), `${rel} is still the upstream image`);
    }
    // The upstream tree itself stays pristine: the rename only exists in the build copy.
    assert.match(readFileSync(join(APP, 'templates/base.html.twig'), 'utf8'), /Décroche/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the team board patches land: hosted note instead of invitation links, and focusable scrolling tables', () => {
  const dir = fixture();
  try {
    assert.deepEqual(apply({ target: dir }).errors, []);
    const board = readFileSync(join(dir, 'templates/team/board.html.twig'), 'utf8');
    assert.match(board, /\{% if not smartsales_hosted\(\) %\}<div class="page-actions">/);
    assert.match(board, /\{% if smartsales_hosted\(\) %\}\s*<p class="muted">\{\{ 'team\.hosted_invites'\|trans \}\}<\/p>/);
    assert.equal((board.match(/class="table-wrap" role="region" aria-labelledby="[a-z-]+" tabindex="0"/g) ?? []).length, 2);
    const stats = readFileSync(join(dir, 'templates/progress/_stats.html.twig'), 'utf8');
    assert.match(stats, /class="table-wrap" role="region" aria-labelledby="by-situation-title" tabindex="0"/);
    for (const lang of ['en', 'fr']) {
      assert.match(readFileSync(join(dir, `translations/messages.${lang}.yaml`), 'utf8'), /^ {4}hosted_invites: /m);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the call screen patch lands: the typed line is open from the start, not focused', () => {
  const dir = fixture();
  try {
    assert.deepEqual(apply({ target: dir }).errors, []);
    const js = readFileSync(join(dir, 'assets/controllers/call_controller.js'), 'utf8');
    assert.match(js, /this\.keypadTarget\.hidden = false;\s+this\.toggleKey\('keypad', true\);\s+if \(!this\.Recognition\) \{/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the call screen patch lands: captions start on, a saved choice still wins', () => {
  const dir = fixture();
  try {
    assert.deepEqual(apply({ target: dir }).errors, []);
    const js = readFileSync(join(dir, 'assets/controllers/call_controller.js'), 'utf8');
    assert.match(js, /this\.subs = pref\('subs', '1'\) === '1';/);
    assert.doesNotMatch(js, /pref\('subs', '0'\)/);
    assert.match(js, /keep\('subs', this\.subs \? '1' : '0'\)/, 'the Captions key must still save the seller\'s choice');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a hosted instance never offers or loads the example company or its demo data', () => {
  const dir = fixture();
  try {
    apply({ target: dir });
    const twig = readFileSync(join(dir, 'templates/onboarding/company.html.twig'), 'utf8');
    assert.match(twig, /\{% if not smartsales_hosted\(\) %\}[\s\S]*value="example"[\s\S]*\{% endif %\}/);
    const controller = readFileSync(join(dir, 'src/Controller/OnboardingController.php'), 'utf8');
    assert.match(controller, /'example' === \$request->request->getString\('action'\) && '1' !== getenv\('SMARTSALES_HOSTED'\)/);
    const entry = readFileSync(join(APP, 'docker/beam-entrypoint.sh'), 'utf8');
    assert.doesNotMatch(entry, /app:install --demo/, 'the hosted image must never install the example data');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pod mirrors the studio sales scenarios (56 scenarios, 9 categories) and never drifts from them', async () => {
  const { SALES_SCENARIOS, CATEGORIES } = await import(pathToFileURL(join(APP, '../../src/data/smartsales/salesScenarios.js')).href);
  const php = readFileSync(join(APP, 'host/overlay/src/Host/SmartSalesLibrary.php'), 'utf8');
  const unq = (t) => t.replace(/\\(['\\])/g, '$1');
  const plain = (t) => String(t).replace(/\{pain\}/g, 'a problem the business has').replace(/\{biz\}/g, 'the business').replace(/\{offer\}/g, 'the offer');
  const str = (k) => `'${k}' => '((?:[^'\\\\]|\\\\.)*)'`;
  const rowRe = new RegExp(`^\\s+'([a-z0-9-]+)' => \\[${str('name')}, ${str('category')}, ${str('role')}, ${str('objective')}, ${str('situation')}, ${str('hidden')}, 'pod' => (null|'[a-z_]+')\\],$`, 'gm');
  const section = php.slice(php.indexOf('const array SCENARIOS = ['), php.indexOf('\n    ];', php.indexOf('const array SCENARIOS = [')));
  const rows = [...section.matchAll(rowRe)].map((m) => ({ id: m[1], name: unq(m[2]), category: unq(m[3]), role: unq(m[4]), objective: unq(m[5]), situation: unq(m[6]), hidden: unq(m[7]), pod: m[8] === 'null' ? null : m[8].slice(1, -1) }));
  assert.equal(SALES_SCENARIOS.length, 56);
  assert.equal(rows.length, 56, 'SmartSalesLibrary::SCENARIOS must list every registry scenario on one line each');
  assert.deepEqual(rows, SALES_SCENARIOS.map((s) => ({ id: s.id, name: s.name, category: s.category, role: s.customerRole, objective: s.objective, situation: plain(s.situation), hidden: plain(s.hidden[0]), pod: s.podSituation || null })),
    'SmartSalesLibrary::SCENARIOS drifted from src/data/smartsales/salesScenarios.js (regenerate it from the registry)');
  const cats = [...php.slice(php.indexOf('const array SCENARIO_CATEGORIES = ['), php.indexOf('];', php.indexOf('const array SCENARIO_CATEGORIES = [')))
    .matchAll(/^\s+'([a-z-]+)' => '([^']*)',$/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(cats, CATEGORIES.map((c) => [c.id, c.label]));
  const context = readFileSync(join(APP, 'host/overlay/src/Host/HostPracticeContext.php'), 'utf8');
  assert.match(context, /SmartSalesLibrary::scenario\(\$value\)/, 'an unknown scenario id must be dropped');
  assert.match(context, /'dealValue' => preg_match\('\/\^\[1-9\]\[0-9\]\{2,6\}\$\/'/, 'the deal size is digits only');
  assert.match(context, /The buyer never agrees just because the seller asks for the sale/);
  assert.match(context, /MeetingType::Negotiation/);
});

test('the discovered business facts: same limits, allow-list and labels on the studio and the pod (no drift)', async () => {
  const ts = await import(pathToFileURL(join(APP, '../../src/lib/smartsales/discovered.ts')).href).catch(() => null);
  const context = readFileSync(join(APP, 'host/overlay/src/Host/HostPracticeContext.php'), 'utf8');
  const tsSource = readFileSync(join(APP, '../../src/lib/smartsales/discovered.ts'), 'utf8');
  const num = (src, re) => Number(src.match(re)?.[1]);
  assert.equal(num(context, /MAX_DISCOVERED_LENGTH = (\d+);/), num(tsSource, /DISCOVERED_TOTAL_MAX = (\d+);/), 'total cap');
  assert.equal(num(context, /MAX_DISCOVERED_NAME = (\d+);/), num(tsSource, /DISCOVERED_NAME_MAX = (\d+);/), 'name cap');
  assert.equal(num(context, /MAX_DISCOVERED_WEBSITE = (\d+);/), num(tsSource, /DISCOVERED_WEBSITE_MAX = (\d+);/), 'website cap');
  assert.equal(num(context, /MAX_DISCOVERED_ITEM = (\d+);/), num(tsSource, /DISCOVERED_ITEM_MAX = (\d+);/), 'item cap');
  assert.equal(num(context, /MAX_DISCOVERED_ITEMS = (\d+);/), num(tsSource, /DISCOVERED_ITEMS_MAX = (\d+);/), 'item count');
  void ts;
  assert.ok(context.includes("\"Discovered from the business's own website (real):\""));
  assert.ok(context.includes("'Simulated by the trainer (not real):'"));
  assert.ok(!/KEYS = \[[^\]]*discovered/.test(context), 'discovered is validated on its own, not as a 200-character key');
  assert.match(context, /looksSensitive/, 'emails, phones and keys are dropped');
});

test('the pod names the studio practice library by its own ids and never drifts from it (25 industries, 12 objections)', async () => {
  const { INDUSTRIES, OBJECTIONS } = await import(pathToFileURL(join(APP, '../../src/data/smartsales/industries.js')).href);
  const php = readFileSync(join(APP, 'host/overlay/src/Host/SmartSalesLibrary.php'), 'utf8');
  const entries = (block) => [...block.matchAll(/^\s+'((?:[^'\\]|\\.)+)' => '((?:[^'\\]|\\.)*)',$/gm)].map((m) => [m[1], m[2].replace(/\\(['\\])/g, '$1')]);
  const section = (name) => php.slice(php.indexOf(`const array ${name} = [`), php.indexOf('];', php.indexOf(`const array ${name} = [`)));
  assert.deepEqual(entries(section('INDUSTRIES')), INDUSTRIES.map((i) => [i.id, i.name]), 'SmartSalesLibrary::INDUSTRIES drifted from src/data/smartsales/industries.js');
  assert.deepEqual(entries(section('OBJECTIONS')), OBJECTIONS.map((o) => [o.id, o.label]), 'SmartSalesLibrary::OBJECTIONS drifted from src/data/smartsales/industries.js');
  assert.equal(INDUSTRIES.length, 25);
  assert.equal(OBJECTIONS.length, 12);
  const context = readFileSync(join(APP, 'host/overlay/src/Host/HostPracticeContext.php'), 'utf8');
  assert.match(context, /SmartSalesLibrary::industry\(\$value\)/);
  assert.match(context, /SmartSalesLibrary::objection\(\$value\)/);
  const dir = fixture();
  try {
    const r = plan({ target: dir });
    assert.deepEqual(r.errors, []);
    apply({ target: dir });
    assert.match(readFileSync(join(dir, 'src/Scenario/SituationDrawer.php'), 'utf8'), /\$company->sectors \?: \('1' === getenv\('SMARTSALES_HOSTED'\) \? \\App\\Host\\SmartSalesLibrary::sectors\(\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
