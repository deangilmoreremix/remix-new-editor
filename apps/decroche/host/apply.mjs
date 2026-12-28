#!/usr/bin/env node
/**
 * Applies the SmartVideo host layer to the vendored Décroche app.
 *
 * Why an overlay instead of editing the vendored files: apps/decroche is a verbatim import of
 * https://github.com/mbetixio/decroche (AGPL-3.0). Keeping upstream files pristine means `rsync` can bring a new upstream
 * release in, and this script tells us immediately (non-zero exit) when a file it patches has changed shape.
 *
 * Two kinds of change, both anchored and exact:
 *   1. overlay/  — new files this project owns (tenants, SSO, BYOK, health, the migration). Copied over the tree.
 *   2. PATCHES   — small insertions into upstream files, each with an exact `find` string that must occur exactly once.
 *                  A patch that is already present counts as applied, so running this twice is safe.
 *
 * Usage, from apps/decroche:
 *   node host/apply.mjs                 # report what would change (exit 0, changes nothing)
 *   node host/apply.mjs --apply         # make the changes (used by the Docker build)
 *   node host/apply.mjs --check         # verify everything is applied (exit 1 if not; used after --apply and by tests)
 *   node host/apply.mjs --target <dir>  # operate on a copy (tests)
 *   node host/apply.mjs --without-tests # image builds only: skip every patch and overlay file under tests/ (see below)
 *   node host/apply.mjs --list          # list the overlay files and patches
 *
 * The Dockerfile.beam flow is: `node host/apply.mjs --apply --without-tests && node host/apply.mjs --check --without-tests`.
 * Why --without-tests: upstream's .dockerignore keeps tests/ out of the build context, so in the image build those test files do not
 * exist and the three test patches would fail as "missing". The image does not ship tests. The flag skips ONLY paths under tests/ and
 * reports how many it skipped; every other patch is still validated, and without the flag the check stays strict (CI and local runs).
 * If upstream renames something, --apply fails loudly and prints the file and anchor; fix the overlay, do not disable this.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const OVERLAY = join(HERE, 'overlay');

const SECURITY_ANCHOR = `        - { path: ^/(login|welcome|join)(/|$), roles: PUBLIC_ACCESS }`;

export const PATCHES = [
  {
    id: 'security-host-access',
    file: 'config/packages/security.yaml',
    find: SECURITY_ANCHOR,
    replace: `${SECURITY_ANCHOR}
        # SmartSales AI host layer: the whole /api/host JSON API is PUBLIC_ACCESS at the firewall, and each controller answers its
        # own JSON 401. With ROLE_USER an expired session was redirected (302 to the HTML login page) and the dashboard's
        # fetch() could not tell that from an outage. The sign-in handshake verifies its own signed token; the health probe is
        # public too, because Beam's probe carries no session.
        - { path: ^/api/host, roles: PUBLIC_ACCESS }
        - { path: ^/health$, roles: PUBLIC_ACCESS }`,
    why: 'let the signed handshake, the health probe and the self-authenticating JSON endpoints in without a redirect on expiry',
  },
  {
    id: 'company-import-tenant',
    file: 'src/Entity/Company.php',
    find: 'use App\\Model\\Criterion;',
    replace: 'use App\\Host\\Tenant;\nuse App\\Model\\Criterion;',
    why: 'Company now knows its tenant',
  },
  {
    id: 'company-tenant-property',
    file: 'src/Entity/Company.php',
    find: `    #[ORM\\Id, ORM\\GeneratedValue, ORM\\Column]
    public private(set) ?int $id = null;
`,
    replace: `    #[ORM\\Id, ORM\\GeneratedValue, ORM\\Column]
    public private(set) ?int $id = null;

    /** The SmartVideo customer this company belongs to (null only on an install that predates the host layer). */
    #[ORM\\OneToOne(targetEntity: Tenant::class, inversedBy: 'company')]
    #[ORM\\JoinColumn(name: 'tenant_id', nullable: true, onDelete: 'CASCADE')]
    public private(set) ?Tenant $tenant = null;

    public function attachToTenant(Tenant $tenant): void
    {
        $this->tenant = $tenant;
    }
`,
    why: 'one company per tenant',
  },
  {
    id: 'member-import-tenant',
    file: 'src/Entity/Member.php',
    find: 'use App\\Enum\\MemberRole;',
    replace: 'use App\\Enum\\MemberRole;\nuse App\\Host\\Tenant;',
    why: 'Member now knows its tenant',
  },
  {
    id: 'member-tenant-property',
    file: 'src/Entity/Member.php',
    find: `    #[ORM\\Column(length: 180, unique: true)]
    public private(set) string $email;
`,
    replace: `    #[ORM\\Column(length: 180, unique: true)]
    public private(set) string $email;

    /** The workspace this person belongs to. Upstream has one company per instance; the host layer has one per customer. */
    #[ORM\\ManyToOne(targetEntity: Tenant::class)]
    #[ORM\\JoinColumn(name: 'tenant_id', nullable: true, onDelete: 'CASCADE')]
    public private(set) ?Tenant $tenant = null;

    public function attachToTenant(Tenant $tenant): void
    {
        $this->tenant = $tenant;
    }
`,
    why: 'members are scoped to the tenant that created them',
  },
  {
    id: 'company-repository-tenant',
    file: 'src/Repository/CompanyRepository.php',
    find: `    public function get(): Company
    {
        $company = (null !== $this->id ? $this->find($this->id) : null) ?? $this->findOneBy([], ['id' => 'ASC']);
        if (null === $company) {
            $company = new Company();
            $this->getEntityManager()->persist($company);
            $this->getEntityManager()->flush();
        }
        $this->id = $company->id;

        return $company;
    }`,
    replace: `    public function get(): Company
    {
        $tenant = \\App\\Host\\TenantContext::current();

        // Every page reaches the company here, so this is the one place tenancy has to be enforced. With a tenant, the id
        // cache is skipped on purpose: a worker may serve another customer's request next, and the cache would hand it the
        // previous company.
        if (null !== $tenant) {
            $company = $this->findOneBy(['tenant' => $tenant], ['id' => 'ASC']);
            if (null === $company) {
                $company = new Company();
                $company->attachToTenant($tenant);
                $this->getEntityManager()->persist($company);
                $this->getEntityManager()->flush();
            }

            return $company;
        }

        $company = (null !== $this->id ? $this->find($this->id) : null) ?? $this->findOneBy([], ['id' => 'ASC']);
        if (null === $company) {
            $company = new Company();
            $this->getEntityManager()->persist($company);
            $this->getEntityManager()->flush();
        }
        $this->id = $company->id;

        return $company;
    }`,
    why: 'CompanyRepository::get() returns the calling tenant’s company',
  },
  {
    id: 'services-frame-ancestors',
    file: 'config/services.yaml',
    find: `    sessions_dir: '%kernel.project_dir%/var/sessions/%kernel.environment%'`,
    replace: `    sessions_dir: '%kernel.project_dir%/var/sessions/%kernel.environment%'
    # Which origins may frame the app. Override with SMARTSALES_FRAME_ANCESTORS (space-separated). The listener appends this to
    # the Content-Security-Policy of every response and drops X-Frame-Options.
    smartsales_frame_ancestors: 'https://smartvid.app https://www.smartvid.app'
    # Fallbacks for env vars the host layer reads; they can be set for real in the environment (Beam secrets).
    smartsales_sso_secret: ''`,
    why: 'a configurable framing allow-list',
  },
  {
    id: 'access-test-framing',
    file: 'tests/Functional/AccessTest.php',
    find: `        self::assertResponseHeaderSame('X-Frame-Options', 'DENY');
        self::assertResponseHeaderSame('X-Content-Type-Options', 'nosniff');
        self::assertResponseHeaderSame('Referrer-Policy', 'same-origin');
        self::assertStringContainsString("frame-ancestors 'none'", (string) $this->client->getResponse()->headers->get('Content-Security-Policy'));`,
    replace: `        // SmartSales AI host layer (HostRequestListener): framed by the SmartVideo origins only, instead of by nobody.
        self::assertResponseNotHasHeader('X-Frame-Options');
        self::assertResponseHeaderSame('X-Content-Type-Options', 'nosniff');
        self::assertResponseHeaderSame('Referrer-Policy', 'strict-origin-when-cross-origin');
        $csp = (string) $this->client->getResponse()->headers->get('Content-Security-Policy');
        self::assertStringNotContainsString("frame-ancestors 'none'", $csp);
        self::assertStringContainsString("frame-ancestors 'self' https://smartvid.app https://www.smartvid.app", $csp);`,
    why: 'the upstream test pins "never framed"; the hosted app is framed by the SmartVideo shell (and by it alone)',
  },
  // ---- Product name: every page a customer sees says SmartSales AI, not the upstream name. Only text that is shown to people is
  // rewritten (templates, interface translations). The agents' prompts, the MCP server's name and the licence notices keep
  // the upstream name on purpose (prompts are pinned byte for byte; the AGPL source link stays in the footer). `pattern` patches
  // rewrite every match and fail closed when the count drifts, so an upstream change cannot slip past unseen.
  {
    id: 'brand-name-sidebar',
    file: 'templates/components/Brand.html.twig',
    pattern: /<span>Décroche/g,
    expect: 1,
    replace: '<span>SmartSales AI',
    why: 'the sidebar mark on every signed-in page',
  },
  {
    id: 'brand-name-layout',
    file: 'templates/base.html.twig',
    pattern: /Décroche/g,
    expect: 5,
    replace: 'SmartSales AI',
    why: 'browser tab title, application name, home-screen title and social card name',
  },
  {
    id: 'brand-name-waiting',
    file: 'templates/onboarding/waiting.html.twig',
    pattern: /'Décroche'/g,
    expect: 1,
    replace: "'SmartSales AI'",
    why: 'the analysis-in-progress page falls back to the product name',
  },
  {
    id: 'brand-name-messages-en',
    file: 'translations/messages.en.yaml',
    pattern: /(?<=^[^#\n]*)\bDécroche\b/gm,
    expect: 9,
    replace: 'SmartSales AI',
    why: 'every English interface string (comments keep the upstream name)',
  },
  {
    id: 'brand-name-messages-fr',
    file: 'translations/messages.fr.yaml',
    pattern: /(?<=^[^#\n]*)\bDécroche\b/gm,
    expect: 9,
    replace: 'SmartSales AI',
    why: 'every French interface string (the verb "Décrocher" is untouched)',
  },
  // ---- Hosted wording for the key problems: the customer's OpenAI key is managed in SmartVideo (Settings, API keys), not in this app's
  // own settings page, so the messages say where to go. One text for every AI request (call, onboarding analysis, /prepare).
  {
    id: 'ai-problem-key-missing-en',
    file: 'translations/messages.en.yaml',
    find: `        key_missing: 'No OpenAI key is saved for this account: add yours in Settings, then try again.'`,
    replace: `        key_missing: 'Add your OpenAI key in SmartVideo Settings (API keys) to use Advanced AI. Free Practice, Local AI and the Academy never need a key.'`,
    why: 'a hosted customer adds the key in SmartVideo, not in a pod-native settings page',
  },
  {
    id: 'ai-problem-key-rejected-en',
    file: 'translations/messages.en.yaml',
    find: `        key_rejected: 'OpenAI refused your API key. Check it in Settings (OpenAI key), then try again.'`,
    replace: `        key_rejected: 'OpenAI refused your API key. Check it in SmartVideo Settings (API keys), then try again.'`,
    why: 'a hosted customer fixes the key in SmartVideo',
  },
  {
    id: 'ai-problem-key-missing-fr',
    file: 'translations/messages.fr.yaml',
    find: `        key_missing: 'Aucune clé OpenAI n''est enregistrée pour ce compte : ajoutez la vôtre dans les réglages, puis réessayez.'`,
    replace: `        key_missing: 'Ajoutez votre clé OpenAI dans les Réglages de SmartVideo (Clés API) pour utiliser l''IA avancée. L''entraînement gratuit, l''IA locale et l''Académie n''ont jamais besoin de clé.'`,
    why: 'a hosted customer adds the key in SmartVideo, not in a pod-native settings page',
  },
  {
    id: 'ai-problem-key-rejected-fr',
    file: 'translations/messages.fr.yaml',
    find: `        key_rejected: 'OpenAI a refusé votre clé d''API. Vérifiez-la dans les réglages (clé OpenAI), puis réessayez.'`,
    replace: `        key_rejected: 'OpenAI a refusé votre clé d''API. Vérifiez-la dans les Réglages de SmartVideo (Clés API), puis réessayez.'`,
    why: 'a hosted customer fixes the key in SmartVideo',
  },
  {
    id: 'brand-theme-color',
    file: 'templates/base.html.twig',
    pattern: /(<meta name="theme-color" content=")#(?:f6f5f1|14161b)/g,
    expect: 2,
    replace: '$1#050505',
    why: "the browser toolbar colour follows this app's dark surfaces in both colour schemes",
  },
  {
    id: 'theme-stylesheet',
    file: 'assets/app.js',
    find: "import './styles/app.css';",
    replace: "import './styles/app.css';\nimport './styles/host-theme.css';",
    why: "load this app's own palette (dark surfaces, accent colour) after the upstream design system; the README layout and fonts are kept",
  },
  {
    id: 'team-hosted-invite-button',
    file: 'templates/team/board.html.twig',
    find: `    <div class="page-actions"><a class="btn primary" href="#invitations"><twig:Icon name="plus" />{{ 'team.invite'|trans }}</a></div>`,
    replace: `    {% if not smartsales_hosted() %}<div class="page-actions"><a class="btn primary" href="#invitations"><twig:Icon name="plus" />{{ 'team.invite'|trans }}</a></div>{% endif %}`,
    why: 'a hosted customer has no /join page, so the Invite shortcut would lead to a form that makes dead links',
  },
  {
    id: 'team-hosted-invitations',
    file: 'templates/team/board.html.twig',
    find: `        {% if invitations %}<div class="stack">{{ include('team/_invitations.html.twig') }}</div>{% endif %}
        {{ form_start(inviteForm, {attr: {class: 'form' ~ (invitations ? ' mt-l' : '')}}) }}
            {{ form_rest(inviteForm) }}
            <div class="form-actions"><button class="btn">{{ 'team.create_links'|trans }}</button></div>
        {{ form_end(inviteForm) }}`,
    replace: `        {% if smartsales_hosted() %}
            <p class="muted">{{ 'team.hosted_invites'|trans }}</p>
        {% else %}
        {% if invitations %}<div class="stack">{{ include('team/_invitations.html.twig') }}</div>{% endif %}
        {{ form_start(inviteForm, {attr: {class: 'form' ~ (invitations ? ' mt-l' : '')}}) }}
            {{ form_rest(inviteForm) }}
            <div class="form-actions"><button class="btn">{{ 'team.create_links'|trans }}</button></div>
        {{ form_end(inviteForm) }}
        {% endif %}`,
    why: 'on a hosted instance /join is closed (one sign-in, the SmartVideo account), so say how people get in instead of offering links that fail',
  },
  {
    id: 'team-hosted-invites-text-en',
    file: 'translations/messages.en.yaml',
    find: `    create_links: 'Create the links'`,
    replace: `    create_links: 'Create the links'
    hosted_invites: 'There are no invitation links here: everyone signs in with their own SmartVideo account, and each account has its own SmartSales AI workspace.'`,
    why: 'the note shown in place of the invitation form on a hosted instance',
  },
  {
    id: 'team-hosted-invites-text-fr',
    file: 'translations/messages.fr.yaml',
    find: `    create_links: 'Créer les liens'`,
    replace: `    create_links: 'Créer les liens'
    hosted_invites: 'Il n''y a pas de lien d''invitation ici : chacun se connecte avec son propre compte SmartVideo, et chaque compte a son propre espace SmartSales AI.'`,
    why: 'the note shown in place of the invitation form on a hosted instance',
  },
  {
    id: 'table-wrap-focusable-members',
    file: 'templates/team/board.html.twig',
    find: `<h2 id="members-title" class="visually-hidden">{{ 'team.members'|trans }}</h2>
    <div class="table-wrap"><table>`,
    replace: `<h2 id="members-title" class="visually-hidden">{{ 'team.members'|trans }}</h2>
    <div class="table-wrap" role="region" aria-labelledby="members-title" tabindex="0"><table>`,
    why: 'on a phone the table scrolls sideways inside its wrapper; a keyboard user needs to be able to focus it to scroll',
  },
  {
    id: 'table-wrap-focusable-team-situations',
    file: 'templates/team/board.html.twig',
    find: `        {% if board.situations %}
            <div class="table-wrap"><table>`,
    replace: `        {% if board.situations %}
            <div class="table-wrap" role="region" aria-labelledby="by-situation-title" tabindex="0"><table>`,
    why: 'a scrolling table wrapper must be reachable by keyboard',
  },
  {
    id: 'table-wrap-focusable-progress-situations',
    file: 'templates/progress/_stats.html.twig',
    find: `<h2 id="by-situation-title">{{ 'progress.by_situation'|trans }}</h2></div>
        <div class="table-wrap"><table>`,
    replace: `<h2 id="by-situation-title">{{ 'progress.by_situation'|trans }}</h2></div>
        <div class="table-wrap" role="region" aria-labelledby="by-situation-title" tabindex="0"><table>`,
    why: 'a scrolling table wrapper must be reachable by keyboard',
  },
  {
    id: 'call-typed-line-open',
    file: 'assets/controllers/call_controller.js',
    find: `        if (!this.Recognition) {
            this.showKeypad(true);
            this.hintTarget.textContent = this.label('no_recognition');
        }`,
    replace: `        // SmartSales AI: the typed line is open from the first second, as on the upstream screens: the seller can speak or type,
        // and where the browser's speech recognition is missing or blocked (a frame without the microphone, Firefox) there is
        // always a way to answer. Not focused, so a phone's keyboard does not cover the call; the Keypad key still closes it.
        this.keypadTarget.hidden = false;
        this.toggleKey('keypad', true);
        if (!this.Recognition) {
            this.showKeypad(true);
            this.hintTarget.textContent = this.label('no_recognition');
        }`,
    why: 'the upstream call screen shows the typed-line box; with speech recognition available it stayed hidden behind the Keypad key, so a customer saw no way to type',
  },
  {
    id: 'call-captions-default-on',
    file: 'assets/controllers/call_controller.js',
    find: `        this.subs = pref('subs', '0') === '1';`,
    replace: `        // SmartSales AI: captions start on, so the customer's words are in the box as they are spoken (upstream: off, and only
        // shown with Sound off). A seller's own choice, saved by the Captions key, still wins: only the default changes.
        this.subs = pref('subs', '1') === '1';`,
    why: 'someone who types their answers needs to read the customer\'s reply; the transcript box stayed empty while the reply was spoken',
  },
  {
    id: 'onboarding-hosted-lock',
    file: 'src/Controller/OnboardingController.php',
    find: `    private function account(Request $request, Company $company): Response
    {
        $data = new AccountData();`,
    replace: `    private function account(Request $request, Company $company): Response
    {
        // Hosted SmartSales AI: the manager and the workspace come from the SmartVideo sign-in handshake. A public form must
        // never be able to create the first manager of an instance.
        if ('1' === getenv('SMARTSALES_HOSTED')) {
            return $this->redirectToRoute('home');
        }

        $data = new AccountData();`,
    why: 'no public manager registration on a hosted instance',
  },
  {
    id: 'situation-drawer-library-sectors',
    file: 'src/Scenario/SituationDrawer.php',
    find: `        $sectors = $company->sectors ?: ['business services'];`,
    replace: `        // Hosted SmartSales AI: until the customer's own offer sheet names client sectors, scenarios are dressed in the practice library's
        // 25 industries (App\\Host\\SmartSalesLibrary), not in "business services".
        $sectors = $company->sectors ?: ('1' === getenv('SMARTSALES_HOSTED') ? \\App\\Host\\SmartSalesLibrary::sectors() : ['business services']);`,
    why: 'the hosted scenario writer uses the studio library industries as its default client sectors',
  },
  {
    id: 'onboarding-no-example-company',
    file: 'src/Controller/OnboardingController.php',
    find: `            // The example company: no analysis, its offer, situations and library are loaded at once.
            if ('example' === $request->request->getString('action')) {`,
    replace: `            // The example company: no analysis, its offer, situations and library are loaded at once.
            // Hosted SmartSales AI: a customer's workspace is built from their own business. The example company (a made-up business
            // and its library, which upstream adds without an author) is never loaded, even by a hand-made request.
            if ('example' === $request->request->getString('action') && '1' !== getenv('SMARTSALES_HOSTED')) {`,
    why: 'no demo content in a customer workspace: the example company is a standalone-install feature',
  },
  {
    id: 'onboarding-hide-example-panel',
    file: 'templates/onboarding/company.html.twig',
    find: `    <div class="panel tinted row between">
        <div class="grow"><p class="list-title">{{ 'onboarding.company.example_title'|trans }}</p><p class="small muted">{{ 'onboarding.company.example'|trans }}</p></div>
        <button class="btn" name="action" value="example" formnovalidate>{{ 'onboarding.company.example_button'|trans }}</button>
    </div>`,
    replace: `    {% if not smartsales_hosted() %}
    <div class="panel tinted row between">
        <div class="grow"><p class="list-title">{{ 'onboarding.company.example_title'|trans }}</p><p class="small muted">{{ 'onboarding.company.example'|trans }}</p></div>
        <button class="btn" name="action" value="example" formnovalidate>{{ 'onboarding.company.example_button'|trans }}</button>
    </div>
    {% endif %}`,
    why: 'no "Load the example" button in a customer workspace',
  },
  {
    id: 'doctrine-host-mapping',
    file: 'config/packages/doctrine.yaml',
    find: `        mappings:
            App:
                type: attribute
                is_bundle: false
                dir: '%kernel.project_dir%/src/Entity'
                prefix: 'App\\Entity'
`,
    replace: `        mappings:
            App:
                type: attribute
                is_bundle: false
                dir: '%kernel.project_dir%/src/Entity'
                prefix: 'App\\Entity'
            # The host layer's entities (Tenant, TenantApiKey) live in src/Host. Without this mapping they are not entities,
            # so TenantRepository cannot be built and Company/Member's tenant associations cannot be resolved.
            AppHost:
                type: attribute
                is_bundle: false
                dir: '%kernel.project_dir%/src/Host'
                prefix: 'App\\Host'
`,
    why: 'map App\\Host so Tenant and TenantApiKey are Doctrine entities',
  },
  {
    id: 'onboarding-guard-host-routes',
    file: 'src/Onboarding/OnboardingGuard.php',
    find: `    private const array ALWAYS_OPEN = ['login', 'logout', 'login_link_check', 'join'];`,
    replace: `    private const array ALWAYS_OPEN = [
        'login', 'logout', 'login_link_check', 'join',
        // The SmartVideo host layer: the signed handshake must run before any workspace exists (it also creates the first
        // member), the practice route is the handshake's immediate redirect (it refuses to write a call before onboarding
        // itself), the re-auth bridge and the health probe answer without a session, and the dashboard/key endpoints answer
        // for a signed-in customer — access_control still decides who may call them.
        'host_sso_exchange', 'host_reauth', 'host_logout', 'host_health', 'host_training_summary',
        'host_key_status', 'host_key_save', 'host_key_delete', 'host_practice_start',
    ];`,
    why: 'the onboarding guard must not intercept the sign-in handshake, the health probe or the host JSON endpoints',
  },
  {
    id: 'onboarding-guard-hosted-step',
    file: 'src/Controller/OnboardingController.php',
    find: `        $hasAccount = $this->members->hasAny();
        if (OnboardingStep::Account === $step && $hasAccount) {
            return $this->getUser() instanceof Member ? $this->redirectToRoute('onboarding', ['step' => OnboardingStep::Company->value]) : $this->redirectToRoute('login');
        }`,
    replace: `        $hasAccount = $this->members->hasAny();
        if (OnboardingStep::Account === $step && $hasAccount) {
            // Hosted SmartSales AI: the manager was created by the sign-in handshake, so the account step never runs and
            // "Company" stays unreached — every later step would bounce back here and the onboarding could never finish.
            if ('1' === getenv('SMARTSALES_HOSTED') && !$company->hasReached(OnboardingStep::Company)) {
                $company->reach(OnboardingStep::Company);
                $this->em->flush();
            }

            return $this->getUser() instanceof Member ? $this->redirectToRoute('onboarding', ['step' => OnboardingStep::Company->value]) : $this->redirectToRoute('login');
        }`,
    why: 'a hosted manager must be able to advance past the account step their handshake already created',
  },
  {
    id: 'prepare-host-prefill',
    file: 'src/Controller/LibraryController.php',
    find: `        $data = new PrepareData();
        $form = $this->createForm(PrepareType::class, $data);`,
    replace: `        $data = new PrepareData();
        // SmartSales AI host layer: a practice link from the studio (Academy, practice library, Lead Finder, a video) whose
        // context is too thin to write a call from leaves a prefill in the session (see HostPracticeController). It is consumed
        // here, so the seller reviews or completes the form and only then spends a model call. No session value, no change.
        \\App\\Host\\HostPracticeContext::prefill($data, $request);
        $form = $this->createForm(PrepareType::class, $data);`,
    why: 'the rehearsal form is prefilled from a practice link that could not honestly name a scenario',
  },
  {
    id: 'locale-after-firewall',
    file: 'src/EventListener/LocaleListener.php',
    find: `#[AsEventListener(event: KernelEvents::REQUEST, priority: 20)]`,
    replace: `// After the firewall (priority 8) and the host listener (priority 7): the company must be the signed-in customer's one,
// not the first row of an instance that serves many.
#[AsEventListener(event: KernelEvents::REQUEST, priority: 6)]`,
    why: 'read the locale from the request tenant’s company, not from the first company in the table',
  },
  {
    id: 'member-repository-tenant',
    file: 'src/Repository/MemberRepository.php',
    find: `    /**
     * @return list<Member> the whole team, by name
     */
    public function team(): array
    {
        return $this->findBy([], ['name' => 'ASC']);
    }`,
    replace: `    /**
     * @return list<Member> the whole team, by name
     */
    public function team(): array
    {
        $qb = $this->createQueryBuilder('m')->orderBy('m.name', 'ASC');

        // SmartSales AI: a team is one workspace's team. With no tenant (CLI, a legacy single-company install) the whole table
        // is the team, exactly as upstream means it.
        $tenant = \\App\\Host\\TenantContext::current();
        if (null !== $tenant) {
            $qb->andWhere('m.tenant = :tenant')->setParameter('tenant', $tenant);
        }

        /* @var list<Member> */
        return $qb->getQuery()->getResult();
    }`,
    why: 'the team listing must not show every tenant’s members',
  },
  {
    id: 'call-repository-tenant',
    file: 'src/Repository/CallRepository.php',
    find: `    public function all(?int $limit = null): array
    {
        /* @var list<Call> */
        return $this->createQueryBuilder('c')
            ->addSelect('m', 's')
            ->join('c.member', 'm')
            ->join('c.scenario', 's')
            ->orderBy('c.startedAt', 'DESC')
            ->addOrderBy('c.id', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()->getResult();
    }`,
    replace: `    public function all(?int $limit = null): array
    {
        $qb = $this->createQueryBuilder('c')
            ->addSelect('m', 's')
            ->join('c.member', 'm')
            ->join('c.scenario', 's')
            ->orderBy('c.startedAt', 'DESC')
            ->addOrderBy('c.id', 'DESC')
            ->setMaxResults($limit);

        // SmartSales AI: the team board shows this workspace's calls, never another customer's. A null tenant (CLI, legacy
        // install) keeps the upstream "every call in the instance" behaviour.
        $tenant = \\App\\Host\\TenantContext::current();
        if (null !== $tenant) {
            $qb->join('m.tenant', 't')->andWhere('t = :tenant')->setParameter('tenant', $tenant);
        }

        /* @var list<Call> */
        return $qb->getQuery()->getResult();
    }`,
    why: 'the team reviews must not list every tenant’s calls',
  },
  {
    id: 'scenario-repository-library',
    file: 'src/Repository/ScenarioRepository.php',
    find: `        $qb = $this->createQueryBuilder('s')
            ->addSelect('a')
            ->leftJoin('s.author', 'a')
            ->where('s.active = true')
            ->andWhere('s.situation IS NULL')`,
    replace: `        $qb = $this->createQueryBuilder('s')
            ->addSelect('a')
            ->leftJoin('s.author', 'a')
            // The author's tenant is fetched along too: visibleTo() compares it for every scenario, and loading it one query
            // per author would make the library page N+1.
            ->leftJoin('a.tenant', 'at')
            ->addSelect('at')
            ->where('s.active = true')
            ->andWhere('s.situation IS NULL')`,
    why: 'load the authors’ tenants with the library so visibleTo() can compare them without N+1',
  },
  {
    id: 'scenario-repository-all-library-tenant',
    file: 'src/Repository/ScenarioRepository.php',
    find: `    public function allLibrary(): array
    {
        /* @var list<Scenario> */
        return $this->createQueryBuilder('s')->where('s.situation IS NULL')->orderBy('s.title', 'ASC')->getQuery()->getResult();
    }`,
    replace: `    public function allLibrary(): array
    {
        $qb = $this->createQueryBuilder('s')
            ->leftJoin('s.author', 'a')
            ->leftJoin('a.tenant', 'at')
            ->where('s.situation IS NULL')
            ->orderBy('s.title', 'ASC');

        // SmartSales AI: the example library (no author) is shared; a written scenario belongs to its author's workspace.
        $tenant = \\App\\Host\\TenantContext::current();
        if (null !== $tenant) {
            // Parenthesised on purpose: QueryBuilder joins this condition with AND and does not add parentheses itself.
            $qb->andWhere('(s.author IS NULL OR at = :tenant)')->setParameter('tenant', $tenant);
        }

        /* @var list<Scenario> */
        return $qb->getQuery()->getResult();
    }`,
    why: 'the team board’s library must not show another tenant’s scenarios',
  },
  {
    id: 'mission-repository-tenant',
    file: 'src/Repository/MissionRepository.php',
    find: `    /**
     * @return list<Mission> every mission, newest first, with its assignee
     */
    public function all(): array
    {
        /* @var list<Mission> */
        return $this->createQueryBuilder('m')
            ->addSelect('a')
            ->leftJoin('m.assignee', 'a')
            ->orderBy('m.createdAt', 'DESC')
            ->getQuery()->getResult();
    }

    /**
     * @return list<Mission> the missions given to this member or to the whole team
     */
    public function forMember(Member $member): array
    {
        /* @var list<Mission> */
        return $this->createQueryBuilder('m')
            ->where('m.assignee IS NULL OR m.assignee = :member')
            ->setParameter('member', $member)
            ->orderBy('m.createdAt', 'DESC')
            ->getQuery()->getResult();
    }`,
    replace: `    /**
     * @return list<Mission> every mission, newest first, with its assignee
     */
    public function all(): array
    {
        $qb = $this->createQueryBuilder('m')
            ->addSelect('a')
            ->leftJoin('m.assignee', 'a')
            ->leftJoin('m.createdBy', 'cb')
            ->leftJoin('a.tenant', 'at')
            ->leftJoin('cb.tenant', 'cbt')
            ->orderBy('m.createdAt', 'DESC');

        // SmartSales AI: a mission belongs to the workspace of the member it targets, or of the manager who gave it (a
        // team-wide mission has no assignee). With no tenant (CLI, legacy install) every mission, as upstream.
        $tenant = \\App\\Host\\TenantContext::current();
        if (null !== $tenant) {
            $qb->andWhere('(at = :tenant OR cbt = :tenant)')->setParameter('tenant', $tenant);
        }

        /* @var list<Mission> */
        return $qb->getQuery()->getResult();
    }

    /**
     * @return list<Mission> the missions given to this member or to the whole team
     */
    public function forMember(Member $member): array
    {
        $qb = $this->createQueryBuilder('m')
            ->leftJoin('m.createdBy', 'cb')
            ->leftJoin('cb.tenant', 'cbt')
            ->where('m.assignee = :member')
            ->setParameter('member', $member)
            ->orderBy('m.createdAt', 'DESC');

        // SmartSales AI: the team-wide missions a member sees are the ones their own workspace gave; another customer's
        // team-wide missions have no assignee and would otherwise reach everyone. A member with no tenant (legacy) keeps the
        // upstream behaviour.
        if (null !== $tenant = $member->tenant) {
            $qb->orWhere('(m.assignee IS NULL AND cbt = :tenant)')->setParameter('tenant', $tenant);
        } else {
            $qb->orWhere('(m.assignee IS NULL)');
        }

        /* @var list<Mission> */
        return $qb->getQuery()->getResult();
    }`,
    why: 'missions must not list or reach every tenant’s members',
  },
  {
    id: 'invitation-repository-tenant',
    file: 'src/Repository/InvitationRepository.php',
    find: `    public function pending(): array
    {
        return $this->findBy(['acceptedAt' => null], ['createdAt' => 'DESC']);
    }

    /**
     * The pending invitation sent to this address, if any.
     */
    public function findPendingByEmail(string $email): ?Invitation
    {
        return $this->findOneBy(['email' => mb_strtolower(trim($email)), 'acceptedAt' => null]);
    }`,
    replace: `    public function pending(): array
    {
        $qb = $this->createQueryBuilder('i')
            ->where('i.acceptedAt IS NULL')
            ->orderBy('i.createdAt', 'DESC');

        // SmartSales AI: the team board lists this workspace's invitations. With no tenant (CLI, legacy install): unchanged.
        $tenant = \\App\\Host\\TenantContext::current();
        if (null !== $tenant) {
            $qb->andWhere('i.tenant = :tenant')->setParameter('tenant', $tenant);
        }

        /* @var list<Invitation> */
        return $qb->getQuery()->getResult();
    }

    /**
     * The pending invitation sent to this address, if any.
     */
    public function findPendingByEmail(string $email): ?Invitation
    {
        $qb = $this->createQueryBuilder('i')
            ->where('i.email = :email')
            ->andWhere('i.acceptedAt IS NULL')
            ->setParameter('email', mb_strtolower(trim($email)));

        $tenant = \\App\\Host\\TenantContext::current();
        if (null !== $tenant) {
            $qb->andWhere('i.tenant = :tenant')->setParameter('tenant', $tenant);
        }

        /* @var Invitation|null */
        return $qb->getQuery()->getOneOrNullResult();
    }`,
    why: 'pending invitations are per workspace; withdrawing another tenant’s must not be reachable',
  },
  {
    id: 'scenario-entity-tenant',
    file: 'src/Entity/Scenario.php',
    find: `    public function visibleTo(Member $member): bool
    {
        return null === $this->author || $this->author->isManager() || $member->isManager() || $this->author === $member;
    }

    public function editableBy(Member $member): bool
    {
        return $member->isManager() || (null !== $this->author && $this->author === $member);
    }`,
    replace: `    public function visibleTo(Member $member): bool
    {
        // SmartSales AI: a scenario written in another workspace is not visible in this one, not even to a manager. A null tenant on
        // either side is a legacy row (or the shared example library, authored by nobody): unchanged, as upstream wrote it.
        if (null !== $member->tenant && null !== $this->author?->tenant
            && $member->tenant->id !== $this->author->tenant->id) {
            return false;
        }

        return null === $this->author || $this->author->isManager() || $member->isManager() || $this->author === $member;
    }

    public function editableBy(Member $member): bool
    {
        if (null !== $this->author && null !== $member->tenant && null !== $this->author->tenant
            && $member->tenant->id !== $this->author->tenant->id) {
            return false;
        }

        return $member->isManager() || (null !== $this->author && $this->author === $member);
    }`,
    why: 'a manager must not see or edit another tenant’s scenario',
  },
  {
    id: 'call-voter-tenant',
    file: 'src/Security/Voter/CallVoter.php',
    find: `        $member = $token->getUser();
        if (!$member instanceof Member) {
            return false;
        }

        return $subject->member === $member || (self::VIEW === $attribute && $member->isManager());`,
    replace: `        $member = $token->getUser();
        if (!$member instanceof Member) {
            return false;
        }

        // SmartSales AI: a manager follows their own team only. A null tenant on either side is a legacy row: unchanged.
        if (null !== $member->tenant && null !== $subject->member->tenant
            && $member->tenant->id !== $subject->member->tenant->id) {
            return false;
        }

        return $subject->member === $member || (self::VIEW === $attribute && $member->isManager());`,
    why: 'a manager must not view another tenant’s call',
  },
  {
    id: 'team-controller-tenant',
    file: 'src/Controller/TeamController.php',
    find: `    #[Route('/{id<\\d+>}', name: 'team_member', methods: ['GET'])]
    public function member(Member $member): Response
    {
        return $this->memberPage($member);
    }

    #[Route('/{id<\\d+>}/role', name: 'team_role', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"role-" ~ args["member"].id'))]
    public function role(Member $member, #[CurrentUser] Member $me): Response
    {
        try {
            $this->team->toggleRole($member, $me);
            $this->addFlash('success', 'team.role_changed');
        } catch (\\DomainException $e) {
            $this->addFlash('error', $e->getMessage());
        }

        return $this->redirectToRoute('team_member', ['id' => $member->id]);
    }

    /**
     * A new password for a member who lost theirs, shown once to the manager.
     */
    #[Route('/{id<\\d+>}/password', name: 'team_password', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"password-" ~ args["member"].id'))]
    public function password(Member $member): Response
    {
        $response = $this->memberPage($member, $this->team->resetPassword($member));
        // A secret: rendered rather than redirected to (it would have to wait in the session), and never cached.
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    #[Route('/invitations/{id<\\d+>}/withdraw', name: 'team_invitation_withdraw', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"withdraw-" ~ args["invitation"].id'))]
    public function withdraw(Invitation $invitation, Request $request): Response
    {
        $this->team->withdraw($invitation);
        // Back to where it was withdrawn (the team page or the onboarding), never to another site.
        $back = (string) $request->headers->get('referer');

        return $this->redirect(str_starts_with($back, $request->getSchemeAndHttpHost().'/') ? $back : $this->generateUrl('team'));
    }

    #[Route('/missions/{id<\\d+>}/remove', name: 'team_mission_remove', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"mission-" ~ args["mission"].id'))]
    public function removeMission(Mission $mission): Response
    {
        $this->missionManager->remove($mission);

        return $this->redirectToRoute('team', ['_fragment' => 'missions']);
    }`,
    replace: `    #[Route('/{id<\\d+>}', name: 'team_member', methods: ['GET'])]
    public function member(Member $member): Response
    {
        $this->assertMine($member->tenant);

        return $this->memberPage($member);
    }

    #[Route('/{id<\\d+>}/role', name: 'team_role', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"role-" ~ args["member"].id'))]
    public function role(Member $member, #[CurrentUser] Member $me): Response
    {
        $this->assertMine($member->tenant);
        try {
            $this->team->toggleRole($member, $me);
            $this->addFlash('success', 'team.role_changed');
        } catch (\\DomainException $e) {
            $this->addFlash('error', $e->getMessage());
        }

        return $this->redirectToRoute('team_member', ['id' => $member->id]);
    }

    /**
     * A new password for a member who lost theirs, shown once to the manager.
     */
    #[Route('/{id<\\d+>}/password', name: 'team_password', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"password-" ~ args["member"].id'))]
    public function password(Member $member): Response
    {
        // Checked before the password is reset: the id in the URL must belong to this manager's workspace.
        $this->assertMine($member->tenant);
        $response = $this->memberPage($member, $this->team->resetPassword($member));
        // A secret: rendered rather than redirected to (it would have to wait in the session), and never cached.
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    #[Route('/invitations/{id<\\d+>}/withdraw', name: 'team_invitation_withdraw', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"withdraw-" ~ args["invitation"].id'))]
    public function withdraw(Invitation $invitation, Request $request): Response
    {
        $this->assertMine($invitation->tenant);
        $this->team->withdraw($invitation);
        // Back to where it was withdrawn (the team page or the onboarding), never to another site.
        $back = (string) $request->headers->get('referer');

        return $this->redirect(str_starts_with($back, $request->getSchemeAndHttpHost().'/') ? $back : $this->generateUrl('team'));
    }

    #[Route('/missions/{id<\\d+>}/remove', name: 'team_mission_remove', methods: ['POST'])]
    #[IsCsrfTokenValid(new Expression('"mission-" ~ args["mission"].id'))]
    public function removeMission(Mission $mission): Response
    {
        // A team-wide mission has no assignee: its workspace is the one of the manager who gave it.
        $this->assertMine($mission->assignee?->tenant ?? $mission->createdBy?->tenant);
        $this->missionManager->remove($mission);

        return $this->redirectToRoute('team', ['_fragment' => 'missions']);
    }

    /**
     * SmartSales AI: a manager acts inside their own workspace only. The id in the URL resolves any row in the database, so
     * every action that takes one re-checks it. Not found (not forbidden): another customer's row must not be disclosed.
     * A null tenant on the object is a legacy row (or a team-wide mission), which stays reachable as upstream allowed it.
     */
    private function assertMine(?\\App\\Host\\Tenant $tenant): void
    {
        $current = \\App\\Host\\TenantContext::current();
        if (null !== $current && null !== $tenant && $current->id !== $tenant->id) {
            throw $this->createNotFoundException();
        }
    }`,
    why: 'a manager must not reset, re-role or delete another tenant’s member, mission or invitation by id',
  },
  {
    id: 'team-manager-create-tenant',
    file: 'src/Team/TeamManager.php',
    find: `        $member = new Member(trim($name), $email, $role, $this->clock->now());
        $member->setPassword($this->hasher->hashPassword($member, $password));`,
    replace: `        $member = new Member(trim($name), $email, $role, $this->clock->now());
        // SmartSales AI: a new account belongs to the workspace that created it. With no tenant (CLI, a legacy install) the
        // member stays unscoped, as upstream has always meant it.
        if (null !== $tenant = \\App\\Host\\TenantContext::current()) {
            $member->attachToTenant($tenant);
        }
        $member->setPassword($this->hasher->hashPassword($member, $password));`,
    why: 'created members (an invited seller, the demo manager) get the current tenant',
  },
  {
    id: 'team-manager-invite-tenant',
    file: 'src/Team/TeamManager.php',
    find: `        $invitation = new Invitation($email, $role, $by, $this->clock->now());
        $this->em->persist($invitation);`,
    replace: `        $invitation = new Invitation($email, $role, $by, $this->clock->now());
        // SmartSales AI: the invitation carries the workspace, so the account it creates joins this tenant and no other.
        $invitation->attachToTenant(\\App\\Host\\TenantContext::current());
        $this->em->persist($invitation);`,
    why: 'invitations are stamped with the inviting manager’s tenant',
  },
  {
    id: 'team-manager-accept-tenant',
    file: 'src/Team/TeamManager.php',
    find: `    public function accept(Invitation $invitation, string $name, string $password): Member
    {
        if (!$invitation->isValid($this->clock->now())) {
            throw new \\DomainException('team.error.invitation_used');
        }

        // The account and the used invitation are saved together, or not at all.
        return $this->em->wrapInTransaction(function () use ($invitation, $name, $password): Member {
            $member = $this->create($name, $invitation->email, $password, $invitation->role);
            $invitation->accept($this->clock->now());
            $this->em->flush();

            return $member;
        });
    }`,
    replace: `    public function accept(Invitation $invitation, string $name, string $password): Member
    {
        if (!$invitation->isValid($this->clock->now())) {
            throw new \\DomainException('team.error.invitation_used');
        }

        // SmartSales AI: an invitation joins its own workspace, never another one. On a hosted instance an invitation with no
        // tenant cannot be trusted (the account would be created unscoped, visible to the legacy "first company" branch); a
        // local install keeps the legacy behaviour.
        $tenant = $invitation->tenant;
        if (null === $tenant && '1' === getenv('SMARTSALES_HOSTED')) {
            throw new \\DomainException('team.error.invitation_used');
        }
        $current = \\App\\Host\\TenantContext::current();
        if (null !== $tenant && null !== $current && $tenant->id !== $current->id) {
            throw new \\DomainException('team.error.invitation_used');
        }

        // The account and the used invitation are saved together, or not at all. The visitor joining is anonymous, so the
        // context is set to the invitation's workspace while the account is created.
        return $this->em->wrapInTransaction(function () use ($invitation, $tenant, $name, $password): Member {
            $member = \\App\\Host\\TenantContext::runAs($tenant, fn (): Member => $this->create($name, $invitation->email, $password, $invitation->role));
            $invitation->accept($this->clock->now());
            $this->em->flush();

            return $member;
        });
    }`,
    why: 'an invitation must never create an account in another tenant or with no tenant on a hosted instance',
  },
  {
    id: 'install-command-tenant',
    file: 'src/Command/InstallCommand.php',
    find: `        $manager = $this->team->create('Demo Manager', $email, $password, MemberRole::Manager);
        $company->completeOnboarding($this->clock->now());`,
    replace: `        $manager = $this->team->create('Demo Manager', $email, $password, MemberRole::Manager);
        // SmartSales AI: when the install runs on behalf of a tenant (TenantContext::runAs), the demo manager belongs to it
        // too, so the example team is not visible to the next customer. A local install has no tenant: nothing changes.
        if (null !== $tenant = \\App\\Host\\TenantContext::current()) {
            $manager->attachToTenant($tenant);
        }
        $company->completeOnboarding($this->clock->now());`,
    why: 'a demo manager created under a tenant context gets that tenant',
  },
  {
    id: 'services-database-middleware',
    file: 'config/services.yaml',
    find: `    Doctrine\\DBAL\\Driver\\AbstractSQLiteDriver\\Middleware\\EnableForeignKeys:
        tags: [doctrine.middleware]`,
    replace: `    # SmartSales AI: upstream registers the SQLite-only EnableForeignKeys, which sends PRAGMA to every driver and so breaks
    # PostgreSQL. This middleware does the same on SQLite, and on PostgreSQL sets the schema and the Row-Level-Security session.
    App\\Host\\Database\\PlatformMiddleware:
        tags: [doctrine.middleware]`,
    why: 'the foreign-keys middleware must not run PRAGMA on PostgreSQL; PostgreSQL gets its schema and RLS session instead',
  },
  {
    id: 'instance-reset-tenant-scope',
    file: 'src/Company/InstanceReset.php',
    find: `    public function reset(): void
    {
        $connection = $this->em->getConnection();`,
    replace: `    public function reset(): void
    {
        // SmartSales AI: on a hosted instance "everything goes" must mean THIS customer's workspace, never the other tenants'
        // (the loop below empties every table). With a tenant in context that tenant is erased; on PostgreSQL the PRAGMA below
        // does not exist. Otherwise (SQLite, no tenant) the upstream code runs unchanged.
        if (\\App\\Host\\InstanceResetScope::handled($this->em)) {
            return;
        }
        $connection = $this->em->getConnection();`,
    why: 'the settings "reset" must not wipe other tenants, and must not run SQLite PRAGMAs on PostgreSQL',
  },
  {
    id: 'test-functional-foreign-keys',
    file: 'tests/Functional/FunctionalTestCase.php',
    find: `        $em->getConnection()->executeStatement('PRAGMA foreign_keys = OFF');
        $schema->dropSchema($metadata);
        $schema->createSchema($metadata);
        $em->getConnection()->executeStatement('PRAGMA foreign_keys = ON');`,
    replace: `        // SmartSales AI: the PRAGMA only exists on SQLite (the suite also runs against PostgreSQL, see host/pg-test.sh).
        \\App\\Host\\Database\\DatabasePlatform::foreignKeys($em->getConnection(), false);
        $schema->dropSchema($metadata);
        $schema->createSchema($metadata);
        \\App\\Host\\Database\\DatabasePlatform::foreignKeys($em->getConnection(), true);`,
    why: 'the functional suite can run on PostgreSQL: PRAGMA foreign_keys is SQLite-only',
  },
  {
    id: 'test-command-foreign-keys',
    file: 'tests/Functional/CommandTest.php',
    find: `        $em->getConnection()->executeStatement('PRAGMA foreign_keys = OFF');
        new SchemaTool($em)->dropDatabase();
        $em->getConnection()->executeStatement('PRAGMA foreign_keys = ON');`,
    replace: `        \\App\\Host\\Database\\DatabasePlatform::foreignKeys($em->getConnection(), false);
        new SchemaTool($em)->dropDatabase();
        \\App\\Host\\Database\\DatabasePlatform::foreignKeys($em->getConnection(), true);`,
    why: 'the install test can run on PostgreSQL: PRAGMA foreign_keys is SQLite-only',
  },
  {
    id: 'invitation-import-tenant',
    file: 'src/Entity/Invitation.php',
    find: 'use App\\Enum\\MemberRole;',
    replace: 'use App\\Enum\\MemberRole;\nuse App\\Host\\Tenant;',
    why: 'Invitation now knows its tenant',
  },
  {
    id: 'invitation-tenant-property',
    file: 'src/Entity/Invitation.php',
    find: `    #[ORM\\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    public private(set) ?\\DateTimeImmutable $acceptedAt = null;`,
    replace: `    #[ORM\\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    public private(set) ?\\DateTimeImmutable $acceptedAt = null;

    /** The workspace the invitation belongs to (null only on an install that predates the host layer). */
    #[ORM\\ManyToOne(targetEntity: Tenant::class)]
    #[ORM\\JoinColumn(name: 'tenant_id', nullable: true, onDelete: 'CASCADE')]
    public private(set) ?Tenant $tenant = null;

    public function attachToTenant(?Tenant $tenant): void
    {
        $this->tenant = $tenant;
    }`,
    why: 'the invitation carries the tenant, so accepting it cannot land in another workspace',
  },
  {
    id: 'member-serialize-tenant',
    file: 'src/Entity/Member.php',
    find: `    public function __serialize(): array
    {
        $data = (array) $this;
        $data["\\0".self::class."\\0password"] = hash('crc32c', $this->password);

        return $data;
    }`,
    replace: `    public function __serialize(): array
    {
        $data = (array) $this;

        // SmartSales AI: the session must not carry the tenant. Doctrine's native lazy objects can hold an association
        // half-initialised (only its id), and a Tenant unserialized from that state would be broken for every use on the next
        // request. HostRequestListener reloads the member, and so its tenant, by id from the repository instead.
        unset($data['tenant'], $data["\\0".self::class."\\0tenant"], $data["\\0*\\0tenant"]);

        $data["\\0".self::class."\\0password"] = hash('crc32c', $this->password);

        return $data;
    }`,
    why: 'keep a half-initialised Tenant out of the session payload; the tenant is reloaded per request',
  },
  {
    id: 'locale-skip-host-paths',
    file: 'src/EventListener/LocaleListener.php',
    find: `        $request = $event->getRequest();
        if (str_starts_with($request->getPathInfo(), '/_')) {
            return;
        }`,
    replace: `        $request = $event->getRequest();
        if (str_starts_with($request->getPathInfo(), '/_')) {
            return;
        }
        // SmartSales AI: the health probe and the host JSON API must answer even when the database is down or the visitor has
        // no tenant yet. CompanyRepository::get() would create an orphan company and turn a DB outage into an HTML 500 instead
        // of the health controller's 503 JSON.
        if (null === \\App\\Host\\TenantContext::current()) {
            $path = $request->getPathInfo();
            if ('/health' === $path || str_starts_with($path, '/api/host')) {
                return;
            }
        }`,
    why: 'no company lookup (and no orphan company) on /health or /api/host for a tenantless request',
  },
  {
    id: 'mission-type-assignee-tenant',
    file: 'src/Form/MissionType.php',
    find: `                'query_builder' => static fn (EntityRepository $r) => $r->createQueryBuilder('m')->orderBy('m.name', 'ASC'),`,
    replace: `                'query_builder' => static function (EntityRepository $r) {
                    $qb = $r->createQueryBuilder('m')->orderBy('m.name', 'ASC');
                    // SmartSales AI: the assignee list is this workspace's team, never another customer's members.
                    if (null !== $tenant = \\App\\Host\\TenantContext::current()) {
                        $qb->andWhere('m.tenant = :tenant')->setParameter('tenant', $tenant);
                    }

                    return $qb;
                },`,
    why: 'the mission form must not list another tenant’s members (nor accept their ids)',
  },
  {
    id: 'mcp-team-lookup-tenant',
    file: 'src/Mcp/TeamTools.php',
    find: `    private function member(string $email): Member
    {
        return $this->members->findOneByEmail(mb_strtolower(trim($email))) ?? throw new ToolCallException(\\sprintf('No member "%s": the team tool lists them.', $email));
    }`,
    replace: `    private function member(string $email): Member
    {
        $member = $this->members->findOneByEmail(mb_strtolower(trim($email)));
        // SmartSales AI: a manager's AI addresses the members of its own workspace only. A member without a tenant is a legacy
        // row and stays reachable, as upstream had it.
        $tenant = \\App\\Host\\TenantContext::current();
        if (null === $member || (null !== $tenant && null !== $member->tenant && $member->tenant->id !== $tenant->id)) {
            throw new ToolCallException(\\sprintf('No member "%s": the team tool lists them.', $email));
        }

        return $member;
    }`,
    why: 'member_progress and give_mission must not address another tenant’s member by e-mail',
  },
];

function walk(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push(relative(base, full));
  }
  return out;
}

export function plan({ target = APP, withoutTests = false } = {}) {
  const files = walk(OVERLAY);
  const copies = [];
  const patches = [];
  const errors = [];
  const skipped = [];

  for (const rel of files) {
    if (withoutTests && rel.startsWith('tests/')) {
      skipped.push(rel);
      continue;
    }
    const to = join(target, rel);
    const from = join(OVERLAY, rel);
    if (!existsSync(to) || !readFileSync(to).equals(readFileSync(from))) {
      copies.push({ from, to, rel });
    }
  }

  for (const patch of PATCHES) {
    if (withoutTests && patch.file.startsWith('tests/')) {
      skipped.push(patch.file);
      continue;
    }
    const path = join(target, patch.file);
    if (!existsSync(path)) {
      errors.push(`${patch.id}: ${patch.file} is missing (upstream moved or renamed it)`);
      continue;
    }
    const text = readFileSync(path, 'utf8');
    if (patch.pattern) {
      const hits = (text.match(patch.pattern) || []).length;
      if (hits === 0) patches.push({ ...patch, state: 'applied' });
      else if (hits !== patch.expect) errors.push(`${patch.id}: ${hits} matches in ${patch.file}, expected ${patch.expect} — upstream changed; update host/apply.mjs`);
      else patches.push({ ...patch, state: 'pending', path });
      continue;
    }
    if (text.includes(patch.replace)) {
      patches.push({ ...patch, state: 'applied' });
      continue;
    }
    const first = text.indexOf(patch.find);
    const last = text.lastIndexOf(patch.find);
    if (first === -1) {
      errors.push(`${patch.id}: anchor not found in ${patch.file} — upstream changed; update host/apply.mjs`);
      continue;
    }
    if (first !== last) {
      errors.push(`${patch.id}: anchor occurs more than once in ${patch.file}; make it more specific`);
      continue;
    }
    patches.push({ ...patch, state: 'pending', path });
  }

  return { target, copies, patches, errors, skipped };
}

export function apply({ target = APP, withoutTests = false } = {}) {
  const result = plan({ target, withoutTests });
  if (result.errors.length) return result;

  for (const copy of result.copies) {
    mkdirSync(dirname(copy.to), { recursive: true });
    copyFileSync(copy.from, copy.to);
  }
  for (const patch of result.patches) {
    if (patch.state !== 'pending') continue;
    const text = readFileSync(patch.path, 'utf8');
    writeFileSync(patch.path, patch.pattern ? text.replace(patch.pattern, patch.replace) : text.replace(patch.find, patch.replace));
  }

  return plan({ target, withoutTests });
}

function main(argv) {
  const targetFlag = argv.indexOf('--target');
  const target = targetFlag !== -1 ? resolve(argv[targetFlag + 1]) : APP;
  const write = argv.includes('--apply');
  const check = argv.includes('--check');
  const withoutTests = argv.includes('--without-tests');

  if (argv.includes('--list')) {
    for (const rel of walk(OVERLAY)) console.log(`overlay  ${rel}`);
    for (const patch of PATCHES) console.log(`patch    ${patch.file}  (${patch.id}) — ${patch.why}`);
    return 0;
  }

  if (targetFlag !== -1 && !argv[targetFlag + 1]) {
    console.error('--target needs a directory');
    return 2;
  }

  const result = write ? apply({ target, withoutTests }) : plan({ target, withoutTests });
  const pendingCopies = result.copies.length;
  const pendingPatches = result.patches.filter((p) => p.state === 'pending').length;
  const applied = result.patches.filter((p) => p.state === 'applied').length;

  for (const copy of result.copies) console.log(`${write ? 'copied ' : 'would copy'}  ${copy.rel}`);
  for (const patch of result.patches) {
    if (patch.state === 'pending') console.log(`${write ? 'patched' : 'would patch'} ${patch.file}  (${patch.id})`);
  }
  for (const error of result.errors) console.error(`error    ${error}`);

  if (withoutTests) console.log(`\nskipped ${result.skipped.length} path(s) under tests/ (--without-tests; the image ships no tests): ${result.skipped.join(', ')}`);
  console.log(
    `\n${applied}/${PATCHES.length - result.skipped.filter((f) => PATCHES.some((p) => p.file === f)).length} patches applied, ${pendingPatches} pending, ${pendingCopies} overlay file(s) to copy, ${result.errors.length} error(s) — target ${target}`,
  );

  if (result.errors.length) return 1;
  if (check && (pendingCopies > 0 || pendingPatches > 0)) {
    console.error('--check: the host layer is not fully applied.');
    return 1;
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
