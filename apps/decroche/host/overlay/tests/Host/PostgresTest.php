<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\Database\PlatformMiddleware;
use App\Host\Database\PlatformMigrationFinder;
use App\Host\SsoReplayStore;
use App\Host\TenantContext;
use Doctrine\DBAL\Configuration;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\DBAL\Exception\DriverException;
use Doctrine\DBAL\Tools\DsnParser;
use Doctrine\Migrations\Configuration\Connection\ExistingConnection;
use Doctrine\Migrations\Configuration\Migration\ConfigurationArray;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Finder\MigrationFinder;
use Doctrine\Migrations\MigratorConfiguration;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\TestCase;

/**
 * The PostgreSQL schema, delete rules, Row-Level Security, session scoping and single-use sign-in ids, against a REAL PostgreSQL.
 *
 * Skipped unless two connection URLs are given (see host/pg-test.sh, which starts a throw-away server and sets them):
 *   SMARTSALES_TEST_PG_OWNER_URL  the role that owns the schema and runs migrations (not a superuser)
 *   SMARTSALES_TEST_PG_APP_URL    the runtime role (not a superuser, no BYPASSRLS, owns nothing)
 * Each test builds its own schema (sstest_<random>) in that database and drops it afterwards; nothing else is touched.
 *
 *   SMARTSALES_TEST_PG_OWNER_URL=... SMARTSALES_TEST_PG_APP_URL=... vendor/bin/phpunit --group postgres
 */
#[Group('postgres')]
final class PostgresTest extends TestCase
{
    private const NS = 'DoctrineMigrationsPgsql';
    private const V1 = 'DoctrineMigrationsPgsql\Version20261216100000';
    private const V2 = 'DoctrineMigrationsPgsql\Version20261216100100';
    private const DATA_TABLES = ['tenant', 'company', 'member', 'invitation', 'scenario', 'practice_call', 'mission', 'tenant_api_key'];

    private string $schema;
    private string $ownerUrl;
    private string $appUrl;
    private Connection $owner;
    /** @var list<Connection> */
    private array $open = [];

    protected function setUp(): void
    {
        $owner = $_SERVER['SMARTSALES_TEST_PG_OWNER_URL'] ?? getenv('SMARTSALES_TEST_PG_OWNER_URL');
        $app = $_SERVER['SMARTSALES_TEST_PG_APP_URL'] ?? getenv('SMARTSALES_TEST_PG_APP_URL');
        if (!\is_string($owner) || '' === $owner || !\is_string($app) || '' === $app) {
            self::markTestSkipped('No PostgreSQL given (SMARTSALES_TEST_PG_OWNER_URL / SMARTSALES_TEST_PG_APP_URL): see host/pg-test.sh.');
        }
        if (!\extension_loaded('pdo_pgsql')) {
            self::markTestSkipped('pdo_pgsql is not installed.');
        }
        TenantContext::clear();
        $this->ownerUrl = $owner;
        $this->appUrl = $app;
        $this->schema = 'sstest_'.bin2hex(random_bytes(4));

        $admin = $this->connect($owner, 'public');
        $admin->executeStatement(\sprintf('CREATE SCHEMA %s', $this->schema));
        $admin->executeStatement(\sprintf('GRANT USAGE ON SCHEMA %s TO %s', $this->schema, $this->roleOf($app)));
        $this->owner = $this->connect($owner, $this->schema);
    }

    protected function tearDown(): void
    {
        TenantContext::clear();
        if (isset($this->schema, $this->ownerUrl)) {
            foreach ($this->open as $connection) {
                $connection->close();
            }
            $admin = $this->connect($this->ownerUrl, 'public');
            $admin->executeStatement(\sprintf('DROP SCHEMA IF EXISTS %s CASCADE', $this->schema));
            $admin->close();
        }
    }

    public function testTheMigrationsAreRepeatableAndReversible(): void
    {
        $this->migrate('latest');
        self::assertEqualsCanonicalizing(['company', 'doctrine_migration_versions', 'host_sso_replay', 'invitation', 'member', 'mission', 'openai_key_settings', 'practice_call', 'scenario', 'tenant', 'tenant_api_key'], $this->tables());
        self::assertSame(2, (int) $this->owner->fetchOne('SELECT COUNT(*) FROM doctrine_migration_versions'));

        // Run again: nothing to do, nothing changes.
        self::assertSame(0, $this->migrate('latest'));
        self::assertSame(2, (int) $this->owner->fetchOne('SELECT COUNT(*) FROM doctrine_migration_versions'));

        // Down to nothing: every table, policy and function this schema got is gone. Up again: same result.
        $this->migrate('first');
        self::assertSame(['doctrine_migration_versions'], $this->tables());
        self::assertSame(0, (int) $this->owner->fetchOne('SELECT COUNT(*) FROM pg_policies WHERE schemaname = ?', [$this->schema]));
        self::assertSame(0, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = ? AND p.proname IN ('app_tenant_id', 'app_is_system', 'member_purge_authored')", [$this->schema]));
        self::assertSame(2, $this->migrate('latest'));
        self::assertCount(11, $this->tables());
    }

    public function testTheMappingAndTheMigratedSchemaAgree(): void
    {
        $this->migrate('latest');
        // Same shape the entities describe: the foreign keys and their delete rules, as PostgreSQL stores them.
        $rules = $this->owner->fetchAllKeyValue(
            "SELECT conrelid::regclass::text || '.' || a.attname, CASE confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' ELSE confdeltype::text END
               FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
              WHERE c.contype = 'f' AND c.connamespace = ?::regnamespace ORDER BY 1",
            [$this->schema],
        );
        self::assertSame([
            'company.tenant_id' => 'CASCADE',
            'invitation.invited_by_id' => 'SET NULL',
            'invitation.tenant_id' => 'CASCADE',
            'member.tenant_id' => 'CASCADE',
            'mission.assignee_id' => 'CASCADE',
            'mission.created_by_id' => 'SET NULL',
            'practice_call.member_id' => 'CASCADE',
            'practice_call.replay_of_id' => 'SET NULL',
            'practice_call.scenario_id' => 'CASCADE',
            'scenario.author_id' => 'SET NULL',
            'tenant_api_key.tenant_id' => 'CASCADE',
        ], $this->stripSchema($rules));
        $types = $this->owner->fetchAllKeyValue("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = ? AND table_name = 'scenario'", [$this->schema]);
        self::assertSame('integer', $types['id']);
        self::assertSame('boolean', $types['active']);
        self::assertSame('json', $types['persona']);
        self::assertSame('timestamp without time zone', $types['created_at']);
        self::assertSame('YES', $this->owner->fetchOne("SELECT is_identity FROM information_schema.columns WHERE table_schema = ? AND table_name = 'member' AND column_name = 'id'", [$this->schema]));
        // E-mail identity is case-insensitive: a mixed-case address cannot be stored next to its lower-case twin.
        $this->system($this->owner);
        $this->expectException(DriverException::class);
        $this->owner->executeStatement("INSERT INTO member (created_at, email, password, profile, name, role) VALUES (now(), 'Ann@X.test', 'x', 'p', 'Ann', 'seller')");
    }

    public function testAnEarlierBaselineWithDataUpgradesToTheSecuredSchema(): void
    {
        $this->migrate(self::V1);
        self::assertSame(0, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM pg_class WHERE relrowsecurity AND relnamespace = ?::regnamespace", [$this->schema]));
        $this->seed($this->owner);
        $before = $this->counts($this->owner);

        $this->migrate(self::V2);

        self::assertSame(9, (int) $this->owner->fetchOne('SELECT COUNT(*) FROM pg_class WHERE relrowsecurity AND relforcerowsecurity AND relnamespace = ?::regnamespace', [$this->schema]));
        $this->system($this->owner);
        self::assertSame($before, $this->counts($this->owner), 'no row was lost or changed by enabling RLS');
        // The owner, without system scope, now sees nothing: FORCE applies to it as well.
        $this->owner->executeStatement("SELECT set_config('app.rls_system', 'off', false)");
        self::assertSame(0, (int) $this->owner->fetchOne('SELECT COUNT(*) FROM company'));
    }

    public function testDeletingATenantOrAMemberCascadesAsDesigned(): void
    {
        $this->migrate('latest');
        $app = $this->connect($this->appUrl, $this->schema, true);
        $this->seed($this->owner);
        $before = $this->counts($this->owner);
        $this->owner->executeStatement("SELECT set_config('app.rls_system', 'off', false)");

        // Through the application role, in system scope, exactly as TenantEraser does it.
        TenantContext::runAsSystem(static fn () => $app->executeStatement("DELETE FROM tenant WHERE external_id = 'alpha'"));

        $this->system($this->owner);
        $after = $this->counts($this->owner);
        $removed = [];
        foreach ($before as $table => $n) {
            $removed[$table] = $n - $after[$table];
        }
        self::assertEquals(['tenant' => 1, 'company' => 1, 'member' => 2, 'invitation' => 1, 'tenant_api_key' => 1, 'scenario' => 3, 'practice_call' => 3, 'mission' => 2], array_filter($removed));
        self::assertSame(1, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM scenario WHERE title = 'Shared example' AND author_id IS NULL"));
        self::assertSame(1, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM practice_call WHERE scenario_id = (SELECT id FROM scenario WHERE title = 'Shared example')"));
        self::assertSame(0, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM scenario WHERE author_id IS NULL AND title <> 'Shared example'"), 'nothing of alpha was handed to the shared library');
        self::assertSame(2, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM scenario WHERE title LIKE 'beta %'"));

        // A single member: their calls and assigned missions go, their scenarios go (not shared), the tenant stays.
        $manager = (int) $this->owner->fetchOne("SELECT id FROM member WHERE email = 'manager@beta.test'");
        TenantContext::runAsSystem(static fn () => $app->executeStatement('DELETE FROM member WHERE id = ?', [$manager]));
        self::assertSame(0, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM scenario WHERE title LIKE 'beta library'"));
        self::assertSame(0, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM scenario WHERE author_id IS NULL AND title <> 'Shared example'"));
        self::assertSame(1, (int) $this->owner->fetchOne("SELECT COUNT(*) FROM tenant WHERE external_id = 'beta'"));
        self::assertNull($this->owner->fetchOne("SELECT invited_by_id FROM invitation WHERE email = 'new@beta.test'") ?: null);
    }

    public function testRowLevelSecurityIsolatesTenantsForTheRuntimeRole(): void
    {
        $this->migrate('latest');
        $this->seed($this->owner);
        $app = $this->connect($this->appUrl, $this->schema, true);
        $alpha = (int) $this->owner->fetchOne("SELECT id FROM tenant WHERE external_id = 'alpha'");
        $beta = (int) $this->owner->fetchOne("SELECT id FROM tenant WHERE external_id = 'beta'");

        $flags = $app->fetchAssociative('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
        self::assertFalse((bool) $flags['rolsuper'] || (bool) $flags['rolbypassrls'], 'the runtime role must be subject to RLS');

        // Scoped to alpha: only alpha's rows, plus the shared example library.
        TenantContext::set($this->tenantStub($alpha));
        self::assertEquals(['tenant' => 1, 'company' => 1, 'member' => 2, 'invitation' => 1, 'tenant_api_key' => 1, 'scenario' => 4, 'practice_call' => 3, 'mission' => 2], $this->counts($app), 'alpha sees alpha');
        self::assertSame(0, (int) $app->fetchOne("SELECT COUNT(*) FROM member WHERE email LIKE '%@beta.test'"), 'alpha cannot see beta members, even by asking');
        self::assertSame(0, (int) $app->fetchOne('SELECT COUNT(*) FROM company WHERE tenant_id = ?', [$beta]));

        // ... cannot write into beta, cannot change or delete beta's rows (they are simply not there for it).
        try {
            $app->executeStatement("INSERT INTO company (name, language, about, offer, sectors, situations, step, tenant_id) VALUES ('x', 'en', 'a', 'o', '[]', '[]', 'done', ?)", [$beta]);
            self::fail('a cross-tenant INSERT must be refused');
        } catch (DriverException $e) {
            self::assertSame('42501', $e->getSQLState());
        }
        self::assertSame(0, (int) $app->executeStatement("UPDATE member SET name = 'pwned' WHERE tenant_id = ?", [$beta]));
        self::assertSame(0, (int) $app->executeStatement('DELETE FROM company WHERE tenant_id = ?', [$beta]));
        // Handing alpha's own row to beta is refused too (WITH CHECK on the new value).
        $this->expectRefused(static fn () => $app->executeStatement('UPDATE company SET tenant_id = ? WHERE tenant_id = ?', [$beta, $alpha]));
    }

    public function testNoTenantMeansNoDataAndAWorkerReuseResetsTheScope(): void
    {
        $this->migrate('latest');
        $this->seed($this->owner);
        $app = $this->connect($this->appUrl, $this->schema, true);
        $alpha = (int) $this->owner->fetchOne("SELECT id FROM tenant WHERE external_id = 'alpha'");

        // No tenant, no system scope: only the identity tables are readable (sign-in), and the shared library.
        $none = $this->counts($app);
        self::assertEquals(['tenant' => 2, 'member' => 4, 'scenario' => 1], array_filter($none), 'unscoped: identity + shared library only');
        $this->expectRefused(static fn () => $app->executeStatement("INSERT INTO company (name, language, about, offer, sectors, situations, step, tenant_id) VALUES ('x', 'en', 'a', 'o', '[]', '[]', 'done', NULL)"));
        $this->expectRefused(static fn () => $app->executeStatement("INSERT INTO tenant (external_id, email, name, created_at) VALUES ('sneaky', 'a@b.test', 'x', now())"));

        // A request for alpha runs, finishes (clear), and the same connection serves the next request: back to nothing.
        TenantContext::set($this->tenantStub($alpha));
        self::assertSame(1, (int) $app->fetchOne('SELECT COUNT(*) FROM company'));
        TenantContext::clear();
        self::assertSame(0, (int) $app->fetchOne('SELECT COUNT(*) FROM company'), 'the previous customer\'s scope does not leak into the next request');
        self::assertSame('', (string) $app->fetchOne("SELECT current_setting('app.tenant_id')"));

        // The scope also survives a rolled-back transaction: it is re-applied, not lost and not stale.
        TenantContext::set($this->tenantStub($alpha));
        $app->beginTransaction();
        $app->executeStatement('SELECT 1');
        $app->rollBack();
        self::assertSame(1, (int) $app->fetchOne('SELECT COUNT(*) FROM company'));
        TenantContext::clear();
        $app->beginTransaction();
        self::assertSame(0, (int) $app->fetchOne('SELECT COUNT(*) FROM company'));
        $app->rollBack();

        // System scope sees everything, and leaving it closes it again.
        self::assertSame(2, TenantContext::runAsSystem(static fn () => (int) $app->fetchOne('SELECT COUNT(*) FROM company')));
        self::assertSame(0, (int) $app->fetchOne('SELECT COUNT(*) FROM company'));
    }

    public function testASignInIdCanBeRedeemedOnceEvenWhenRedeemedAtTheSameTime(): void
    {
        $this->migrate('latest');
        $store = new SsoReplayStore($this->connect($this->appUrl, $this->schema, true));
        $now = time();
        self::assertTrue($store->claim('a', $now + 90, $now));
        self::assertFalse($store->claim('a', $now + 90, $now), 'the second redemption is a replay');
        self::assertTrue($store->claim('b', $now + 90, $now), 'another id is unaffected');
        self::assertTrue($store->claim('c', $now + 90, $now + 200), 'and an expired id is forgotten (pruned on the next claim)');
        self::assertSame(1, (int) $this->owner->fetchOne('SELECT COUNT(*) FROM host_sso_replay'));

        // Eight separate PHP processes, separate database sessions, one id, released together: exactly one wins.
        $script = <<<'PHP'
            require getenv('SS_AUTOLOAD');
            $p = (new Doctrine\DBAL\Tools\DsnParser(['postgresql' => 'pdo_pgsql']))->parse(getenv('SS_URL'));
            $p['search_path'] = getenv('SS_SCHEMA');
            $c = Doctrine\DBAL\DriverManager::getConnection($p);
            $c->executeStatement('SET search_path TO '.getenv('SS_SCHEMA'));
            $start = (float) getenv('SS_START');
            while (microtime(true) < $start) { usleep(200); }
            $ok = (new App\Host\SsoReplayStore($c))->claim('race', time() + 90, time());
            echo $ok ? 'WON' : 'LOST';
            PHP;
        $env = ['SS_AUTOLOAD' => \dirname(__DIR__, 2).'/vendor/autoload.php', 'SS_URL' => $this->appUrl, 'SS_SCHEMA' => $this->schema, 'SS_START' => (string) (microtime(true) + 1.5)] + getenv();
        $procs = [];
        for ($i = 0; $i < 8; ++$i) {
            $process = proc_open([\PHP_BINARY, '-r', $script], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, null, $env);
            self::assertIsResource($process);
            $procs[] = [$process, $pipes];
        }
        $results = [];
        foreach ($procs as [$process, $pipes]) {
            $results[] = trim((string) stream_get_contents($pipes[1])).trim((string) stream_get_contents($pipes[2]));
            proc_close($process);
        }
        self::assertSame(['LOST' => 7, 'WON' => 1], $this->tally($results), implode(' | ', $results));
    }

    public function testTheMigrationHistoryOfTheOtherPlatformIsNotOffered(): void
    {
        $finder = new PlatformMigrationFinder($this->owner);
        self::assertSame([], $finder->findMigrations(\dirname(__DIR__, 2).'/migrations', 'DoctrineMigrations'), 'SQLite DDL is never offered to PostgreSQL');
        self::assertCount(2, $finder->findMigrations(\dirname(__DIR__, 2).'/migrations_pgsql', self::NS));
    }

    // ---------------------------------------------------------------------------------------------------------------

    /** @param list<string> $results @return array<string, int> */
    private function tally(array $results): array
    {
        $counts = array_count_values($results);
        ksort($counts);

        return ['LOST' => $counts['LOST'] ?? 0, 'WON' => $counts['WON'] ?? 0];
    }

    private function expectRefused(callable $work): void
    {
        try {
            $work();
        } catch (DriverException $e) {
            self::assertSame('42501', $e->getSQLState());

            return;
        }
        self::fail('the statement must be refused by Row-Level Security');
    }

    private function tenantStub(int $id): \App\Host\Tenant
    {
        // TenantContext holds a Tenant; the session only reads its id, so a real entity with that id is used.
        $tenant = new \App\Host\Tenant('stub-'.$id, 'stub@x.test', 'stub');
        (new \ReflectionProperty($tenant, 'id'))->setRawValue($tenant, $id);

        return $tenant;
    }

    private function connect(string $url, string $schema, bool $unused = true): Connection
    {
        $params = (new DsnParser(['postgresql' => 'pdo_pgsql', 'postgres' => 'pdo_pgsql']))->parse($url);
        $params['search_path'] = $schema;
        $configuration = new Configuration();
        $configuration->setMiddlewares([new PlatformMiddleware()]);
        $connection = DriverManager::getConnection($params, $configuration);
        $this->open[] = $connection;

        return $connection;
    }

    private function roleOf(string $url): string
    {
        return (string) (new DsnParser(['postgresql' => 'pdo_pgsql']))->parse($url)['user'];
    }

    /** Applies the PG migrations up (or down) to a version / alias; returns how many ran. */
    private function migrate(string $to): int
    {
        $config = new ConfigurationArray(['migrations_paths' => [self::NS => \dirname(__DIR__, 2).'/migrations_pgsql'], 'all_or_nothing' => true]);
        $factory = DependencyFactory::fromConnection($config, new ExistingConnection($this->owner));
        $factory->setService(MigrationFinder::class, new PlatformMigrationFinder($this->owner));
        $factory->getMetadataStorage()->ensureInitialized();
        $version = $factory->getVersionAliasResolver()->resolveVersionAlias($to);
        $plan = $factory->getMigrationPlanCalculator()->getPlanUntilVersion($version);
        if ([] === $plan->getItems()) {
            return 0;
        }
        $factory->getMigrator()->migrate($plan, new MigratorConfiguration());

        return \count($plan->getItems());
    }

    /** @return list<string> */
    private function tables(): array
    {
        /** @var list<string> $names */
        $names = $this->owner->fetchFirstColumn("SELECT tablename FROM pg_tables WHERE schemaname = ? ORDER BY 1", [$this->schema]);

        return $names;
    }

    /** @param array<string, string> $rules @return array<string, string> */
    private function stripSchema(array $rules): array
    {
        $out = [];
        foreach ($rules as $key => $rule) {
            $out[preg_replace('/^"?'.preg_quote($this->schema, '/').'"?\./', '', $key)] = $rule;
        }

        return $out;
    }

    private function system(Connection $connection): void
    {
        $connection->executeStatement("SELECT set_config('app.rls_system', 'on', false)");
    }

    /** @return array<string, int> */
    private function counts(Connection $connection): array
    {
        $out = [];
        foreach (self::DATA_TABLES as $table) {
            $out[$table] = (int) $connection->fetchOne("SELECT COUNT(*) FROM $table");
        }

        return $out;
    }

    /** Two tenants and the shared example library, written the way the application would, in system scope. */
    private function seed(Connection $db): void
    {
        $this->system($db);
        $now = '2026-11-16 10:00:00';
        foreach (['alpha', 'beta'] as $n => $name) {
            $tenant = (int) $db->fetchOne('INSERT INTO tenant (external_id, email, name, created_at) VALUES (?, ?, ?, ?) RETURNING id', [$name, "$name@x.test", $name, $now]);
            $db->executeStatement("INSERT INTO company (name, language, about, offer, sectors, situations, step, tenant_id) VALUES (?, 'en', 'a', 'o', '[]', '[]', 'done', ?)", [$name, $tenant]);
            $ids = [];
            foreach (['manager', 'seller'] as $role) {
                $ids[$role] = (int) $db->fetchOne('INSERT INTO member (created_at, email, password, profile, name, role, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id', [$now, "$role@$name.test", 'x', 'p', "$name $role", $role, $tenant]);
            }
            $db->executeStatement("INSERT INTO invitation (created_at, email, token, role, invited_by_id, tenant_id) VALUES (?, ?, ?, 'seller', ?, ?)", [$now, "new@$name.test", "tok-$name", $ids['manager'], $tenant]);
            $db->executeStatement("INSERT INTO tenant_api_key (tenant_id, ciphertext, mask, status, updated_at) VALUES (?, 'c', 'sk-…1234', 'ok', ?)", [$tenant, $now]);
            $library = $this->scenario($db, "$name library", $ids['manager'], false);
            $own = $this->scenario($db, "$name prepared by seller", $ids['seller'], true);
            $first = (int) $db->fetchOne("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?) RETURNING id", [$now, $ids['seller'], $library]);
            $db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?)", [$now, $ids['seller'], $own]);
            $db->executeStatement("INSERT INTO mission (calls, target, note, created_at, assignee_id, created_by_id) VALUES (3, 70, 'for the seller', ?, ?, ?)", [$now, $ids['seller'], $ids['manager']]);
            $db->executeStatement("INSERT INTO mission (calls, target, note, created_at, assignee_id, created_by_id) VALUES (1, 60, 'for everyone', ?, NULL, ?)", [$now, $ids['manager']]);
            if (0 === $n) {
                $db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id, replay_of_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?, ?)", [$now, $ids['manager'], $library, $first]);
                $this->scenario($db, 'alpha extra', $ids['manager'], false);
            } else {
                $shared = $this->scenario($db, 'Shared example', null, false);
                $db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?)", [$now, $ids['seller'], $shared]);
            }
        }
    }

    private function scenario(Connection $db, string $title, ?int $author, bool $surprise): int
    {
        return (int) $db->fetchOne(
            "INSERT INTO scenario (created_at, active, situation, objectives, persona, brief, title, type, difficulty, minutes, context, goal, opening, author_id) VALUES ('2026-11-16 10:00:00', true, ?, '[]', '{}', '{}', ?, 'rehearsal', 2, 5, 'c', 'g', 'o', ?) RETURNING id",
            [$surprise ? '{"key":"x"}' : null, $title, $author],
        );
    }
}
