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
 *   node host/apply.mjs --list          # list the overlay files and patches
 *
 * The Dockerfile.beam flow is: `node host/apply.mjs --apply && node host/apply.mjs --check`.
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
        # SmartSales AI host layer: the sign-in handshake, its re-auth bridge and the health probe are reachable without a
        # session (the handshake verifies its own signed token); the customer key endpoints need a signed-in customer.
        - { path: ^/api/host/(sso|reauth), roles: PUBLIC_ACCESS }
        - { path: ^/health$, roles: PUBLIC_ACCESS }
        - { path: ^/api/host, roles: ROLE_USER }`,
    why: 'let the signed handshake and the health probe in, and scope the key endpoints to a signed-in customer',
  },
  {
    id: 'company-import-tenant',
    file: 'src/Entity/Company.php',
    find: 'use App\\Onboarding\\OnboardingStep;',
    replace: 'use App\\Host\\Tenant;\nuse App\\Onboarding\\OnboardingStep;',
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
    smartsales_sso_secret: ''
    smartsales_openai_key_encryption_key: ''`,
    why: 'a configurable framing allow-list',
  },
  {
    id: 'services-byok-decorator',
    file: 'config/services.yaml',
    find: `    _defaults:
        autowire: true
        autoconfigure: true
`,
    replace: `    _defaults:
        autowire: true
        autoconfigure: true

    # The AI platform's HTTP client (config/packages/ai.yaml): when the request's tenant saved its own OpenAI key, that key
    # replaces the platform key for this request only. Nothing global is mutated, and a failing customer key is the
    # customer's own failure — it never silently falls back to the platform key.
    App\\Host\\ByokHttpClient:
        decorates: ai.http_client
        arguments: ['@.inner']
`,
    why: 'per-tenant BYOK without touching the AI layer',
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

export function plan({ target = APP } = {}) {
  const files = walk(OVERLAY);
  const copies = [];
  const patches = [];
  const errors = [];

  for (const rel of files) {
    const to = join(target, rel);
    const from = join(OVERLAY, rel);
    if (!existsSync(to) || readFileSync(to, 'utf8') !== readFileSync(from, 'utf8')) {
      copies.push({ from, to, rel });
    }
  }

  for (const patch of PATCHES) {
    const path = join(target, patch.file);
    if (!existsSync(path)) {
      errors.push(`${patch.id}: ${patch.file} is missing (upstream moved or renamed it)`);
      continue;
    }
    const text = readFileSync(path, 'utf8');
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

  return { target, copies, patches, errors };
}

export function apply({ target = APP } = {}) {
  const result = plan({ target });
  if (result.errors.length) return result;

  for (const copy of result.copies) {
    mkdirSync(dirname(copy.to), { recursive: true });
    copyFileSync(copy.from, copy.to);
  }
  for (const patch of result.patches) {
    if (patch.state !== 'pending') continue;
    const text = readFileSync(patch.path, 'utf8');
    writeFileSync(patch.path, text.replace(patch.find, patch.replace));
  }

  return plan({ target });
}

function main(argv) {
  const targetFlag = argv.indexOf('--target');
  const target = targetFlag !== -1 ? resolve(argv[targetFlag + 1]) : APP;
  const write = argv.includes('--apply');
  const check = argv.includes('--check');

  if (argv.includes('--list')) {
    for (const rel of walk(OVERLAY)) console.log(`overlay  ${rel}`);
    for (const patch of PATCHES) console.log(`patch    ${patch.file}  (${patch.id}) — ${patch.why}`);
    return 0;
  }

  if (targetFlag !== -1 && !argv[targetFlag + 1]) {
    console.error('--target needs a directory');
    return 2;
  }

  const result = write ? apply({ target }) : plan({ target });
  const pendingCopies = result.copies.length;
  const pendingPatches = result.patches.filter((p) => p.state === 'pending').length;
  const applied = result.patches.filter((p) => p.state === 'applied').length;

  for (const copy of result.copies) console.log(`${write ? 'copied ' : 'would copy'}  ${copy.rel}`);
  for (const patch of result.patches) {
    if (patch.state === 'pending') console.log(`${write ? 'patched' : 'would patch'} ${patch.file}  (${patch.id})`);
  }
  for (const error of result.errors) console.error(`error    ${error}`);

  console.log(
    `\n${applied}/${PATCHES.length} patches applied, ${pendingPatches} pending, ${pendingCopies} overlay file(s) to copy, ${result.errors.length} error(s) — target ${target}`,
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
