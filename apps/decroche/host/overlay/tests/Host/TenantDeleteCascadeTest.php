<?php

declare(strict_types=1);

namespace App\Tests\Host;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/**
 * What deleting a tenant (or a member) really does, on a database built by the migrations, not by the mapping:
 *
 *  - "fresh":  every migration, from empty;
 *  - "legacy": the schema as it stood before Version20261216000000 (tenant_id columns added with ALTER TABLE, so no foreign key),
 *              holding data, then migrated to latest.
 *
 * Both must end up the same and behave the same: the tenant's company, members, invitations, key, calls, scenarios and
 * missions are gone, a second tenant and the shared example library are untouched, no row points at nothing.
 *
 * (Requires the patched tree: run `node host/apply.mjs --apply` first, or run inside the Docker image.)
 */
final class TenantDeleteCascadeTest extends TestCase
{
    private const CORRECTIVE = 'Version20261216000000';
    private const TABLES = ['tenant', 'company', 'member', 'invitation', 'tenant_api_key', 'scenario', 'practice_call', 'mission'];

    private Connection $db;

    protected function setUp(): void
    {
        $this->db = DriverManager::getConnection(['driver' => 'pdo_sqlite', 'memory' => true]);
        $this->db->executeStatement('PRAGMA foreign_keys = ON');
    }

    /** @return iterable<string, array{bool}> */
    public static function schemas(): iterable
    {
        yield 'freshly migrated database' => [false];
        yield 'database migrated from the earlier schema' => [true];
    }

    #[DataProvider('schemas')]
    public function testDeletingATenantRemovesItsWorkAndNothingElse(bool $fromEarlier): void
    {
        $this->prepare($fromEarlier);
        $before = $this->counts();

        $this->db->executeStatement('DELETE FROM tenant WHERE external_id = ?', ['alpha']);

        $alpha = $this->tenantId('alpha');
        self::assertNull($alpha);
        $beta = $this->tenantId('beta');
        self::assertNotNull($beta);

        $after = $this->counts();
        // Alpha owned: 1 company, 2 members, 1 invitation, 1 key, 3 scenarios (two the manager wrote, one the seller prepared),
        // 3 calls (one a replay of another), 2 missions (one for the seller, one for the whole team).
        self::assertSame(['tenant' => 1, 'company' => 1, 'member' => 2, 'invitation' => 1, 'tenant_api_key' => 1, 'scenario' => 3, 'practice_call' => 3, 'mission' => 2], $this->subtract($before, $after));
        // Beta is exactly as it was.
        self::assertSame(1, $this->scalar('SELECT COUNT(*) FROM company WHERE tenant_id = ?', [$beta]));
        self::assertSame(2, $this->scalar('SELECT COUNT(*) FROM member WHERE tenant_id = ?', [$beta]));
        self::assertSame(1, $this->scalar('SELECT COUNT(*) FROM invitation WHERE tenant_id = ?', [$beta]));
        self::assertSame(1, $this->scalar('SELECT COUNT(*) FROM tenant_api_key WHERE tenant_id = ?', [$beta]));
        self::assertSame(2, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title LIKE 'beta %'"));
        self::assertSame(2, $this->scalar('SELECT COUNT(*) FROM mission WHERE assignee_id IN (SELECT id FROM member WHERE tenant_id = ?) OR created_by_id IN (SELECT id FROM member WHERE tenant_id = ?)', [$beta, $beta]));
        // The shared example library has no author: it survives, together with beta's call on it.
        self::assertSame(1, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title = 'Shared example' AND author_id IS NULL"));
        self::assertSame(1, $this->scalar("SELECT COUNT(*) FROM practice_call WHERE scenario_id = (SELECT id FROM scenario WHERE title = 'Shared example')"));
        // Nothing of alpha's was handed to the shared library, and nothing dangles.
        self::assertSame(0, $this->scalar("SELECT COUNT(*) FROM scenario WHERE author_id IS NULL AND title <> 'Shared example'"));
        self::assertSame([], $this->db->fetchAllAssociative('PRAGMA foreign_key_check'));
    }

    #[DataProvider('schemas')]
    public function testDeletingAMemberKeepsTheTenantAndItsOtherPeople(bool $fromEarlier): void
    {
        $this->prepare($fromEarlier);
        $sellerId = $this->scalar("SELECT id FROM member WHERE email = 'seller@alpha.test'");
        $managerId = $this->scalar("SELECT id FROM member WHERE email = 'manager@alpha.test'");

        $this->db->executeStatement('DELETE FROM member WHERE id = ?', [$sellerId]);

        // The seller's calls, their scenario, and the mission assigned to them go; the manager's work stays.
        self::assertSame(0, $this->scalar('SELECT COUNT(*) FROM practice_call WHERE member_id = ?', [$sellerId]));
        self::assertSame(0, $this->scalar('SELECT COUNT(*) FROM mission WHERE assignee_id = ?', [$sellerId]));
        self::assertSame(0, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title = 'alpha prepared by seller'"));
        self::assertSame(1, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title = 'alpha library'"));
        self::assertSame(1, $this->scalar('SELECT COUNT(*) FROM member WHERE id = ?', [$managerId]));
        // The invitation was the manager's: it still names them.
        self::assertSame($managerId, $this->scalar("SELECT invited_by_id FROM invitation WHERE email = 'new@alpha.test'"));
        self::assertSame([], $this->db->fetchAllAssociative('PRAGMA foreign_key_check'));

        // Deleting the manager: no scenario authored in this workspace is left behind as an authorless (shared) one.
        $this->db->executeStatement('DELETE FROM member WHERE id = ?', [$managerId]);
        self::assertSame(0, $this->scalar("SELECT COUNT(*) FROM scenario WHERE author_id IS NULL AND title LIKE 'alpha %'"));
        self::assertSame(0, $this->scalar("SELECT COUNT(*) FROM mission WHERE assignee_id IS NULL AND created_by_id IS NULL"));
        self::assertNull($this->db->fetchOne("SELECT invited_by_id FROM invitation WHERE email = 'new@alpha.test'") ?: null, 'invited_by is SET NULL');
        self::assertNotNull($this->tenantId('alpha'), 'the tenant itself is not deleted with a member');
        self::assertSame(2, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title LIKE 'beta %'"));
    }

    public function testTheEarlierSchemaIsRebuiltIntoTheFreshOne(): void
    {
        $fresh = $this->shape(true);
        $this->build(true);
        foreach (['company', 'member', 'invitation', 'tenant_api_key'] as $table) {
            self::assertSame([], array_filter($this->db->fetchAllAssociative("PRAGMA foreign_key_list($table)"), static fn (array $k): bool => 'tenant' === $k['table']), "$table has no tenant key yet");
        }
        $this->migrate(self::CORRECTIVE, 'up');
        foreach (['company', 'member', 'invitation', 'tenant_api_key'] as $table) {
            $keys = array_values(array_filter($this->db->fetchAllAssociative("PRAGMA foreign_key_list($table)"), static fn (array $k): bool => 'tenant' === $k['table']));
            self::assertCount(1, $keys, "$table has its tenant foreign key");
            self::assertSame('CASCADE', $keys[0]['on_delete']);
        }
        $this->migrate('Version20261216000100', 'up');
        self::assertSame($fresh, $this->shape(false), 'a migrated database has the same tables, columns, foreign keys, indexes and triggers as a fresh one');
    }

    public function testTheRebuildKeepsEveryRowAndTheIdSequence(): void
    {
        $this->build(true);
        $this->seedTwoTenantsAndTheSharedLibrary();
        // Hand out and delete a high id: AUTOINCREMENT must never reuse it.
        $this->db->executeStatement("INSERT INTO member (id, created_at, email, password, profile, name, role) VALUES (900, '2026-11-16 10:00:00', 'gone@x.test', 'x', 'p', 'Gone', 'seller')");
        $this->db->executeStatement('DELETE FROM member WHERE id = 900');
        $before = ['member' => $this->rows('member'), 'company' => $this->rows('company'), 'invitation' => $this->rows('invitation'), 'tenant_api_key' => $this->rows('tenant_api_key')];

        $this->migrate(self::CORRECTIVE, 'up');
        self::assertSame($before, ['member' => $this->rows('member'), 'company' => $this->rows('company'), 'invitation' => $this->rows('invitation'), 'tenant_api_key' => $this->rows('tenant_api_key')]);
        $this->db->executeStatement("INSERT INTO member (created_at, email, password, profile, name, role) VALUES ('2026-11-16 10:00:00', 'next@x.test', 'x', 'p', 'Next', 'seller')");
        self::assertSame(901, $this->scalar("SELECT id FROM member WHERE email = 'next@x.test'"), 'the id of a deleted member is not handed out again');

        // down() then up() again: same rows, still clean.
        $this->migrate(self::CORRECTIVE, 'down');
        self::assertSame([], array_filter($this->db->fetchAllAssociative('PRAGMA foreign_key_list(member)'), static fn (array $k): bool => 'tenant' === $k['table']));
        self::assertSame(0, $this->scalar("SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger'"));
        $this->migrate(self::CORRECTIVE, 'up');
        self::assertSame(1, $this->scalar("SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger'"));
        self::assertSame([], $this->db->fetchAllAssociative('PRAGMA foreign_key_check'));
        self::assertSame(1, $this->scalar('SELECT COUNT(*) FROM member WHERE email = ?', ['next@x.test']));
    }

    public function testRowsOrphanedByAnEarlierTenantDeletionAreRemovedNotKept(): void
    {
        $this->build(true);
        $this->seedTwoTenantsAndTheSharedLibrary();
        // On the earlier schema a deleted tenant left everything behind: delete alpha the way the old schema allowed.
        $this->db->executeStatement('PRAGMA foreign_keys = OFF');
        $this->db->executeStatement('DELETE FROM tenant WHERE external_id = ?', ['alpha']);
        $this->db->executeStatement('PRAGMA foreign_keys = ON');
        self::assertSame(2, $this->scalar('SELECT COUNT(*) FROM member WHERE tenant_id NOT IN (SELECT id FROM tenant)'), 'precondition: alpha members dangle');

        $this->migrate(self::CORRECTIVE, 'up');

        self::assertSame(0, $this->scalar('SELECT COUNT(*) FROM member WHERE tenant_id NOT IN (SELECT id FROM tenant)'));
        self::assertSame(['tenant' => 1, 'company' => 1, 'member' => 2, 'invitation' => 1, 'tenant_api_key' => 1], array_intersect_key($this->counts(), array_flip(['company', 'member', 'invitation', 'tenant_api_key', 'tenant'])));
        self::assertSame(0, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title LIKE 'alpha %'"), 'its scenarios were not left behind as authorless library entries');
        self::assertSame(1, $this->scalar("SELECT COUNT(*) FROM scenario WHERE title = 'Shared example'"));
        self::assertSame([], $this->db->fetchAllAssociative('PRAGMA foreign_key_check'));
    }

    // ---------------------------------------------------------------------------------------------------------------

    /** Seeds alpha (full graph) and beta (smaller), plus one shared example scenario that beta's seller practised on. */
    private function seedTwoTenantsAndTheSharedLibrary(): void
    {
        $now = '2026-11-16 10:00:00';
        foreach (['alpha', 'beta'] as $n => $name) {
            $this->db->executeStatement('INSERT INTO tenant (external_id, email, name, created_at) VALUES (?, ?, ?, ?)', [$name, "$name@x.test", $name, $now]);
            $tenant = (int) $this->db->lastInsertId();
            $this->db->executeStatement("INSERT INTO company (name, language, about, offer, sectors, situations, step, tenant_id) VALUES (?, 'en', 'a', 'o', '[]', '[]', 'done', ?)", [$name, $tenant]);
            foreach (['manager' => 'manager', 'seller' => 'seller'] as $key => $role) {
                $this->db->executeStatement('INSERT INTO member (created_at, email, password, profile, name, role, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [$now, "$key@$name.test", 'x', 'p', "$name $key", $role, $tenant]);
                $ids[$key] = (int) $this->db->lastInsertId();
            }
            $this->db->executeStatement("INSERT INTO invitation (created_at, email, token, role, invited_by_id, tenant_id) VALUES (?, ?, ?, 'seller', ?, ?)", [$now, "new@$name.test", "tok-$name", $ids['manager'], $tenant]);
            $this->db->executeStatement("INSERT INTO tenant_api_key (tenant_id, ciphertext, mask, status, updated_at) VALUES (?, 'c', 'sk-…1234', 'ok', ?)", [$tenant, $now]);
            $library = $this->scenario("$name library", $ids['manager'], false);
            $own = $this->scenario("$name prepared by seller", $ids['seller'], true);
            $this->db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?)", [$now, $ids['seller'], $library]);
            $this->db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?)", [$now, $ids['seller'], $own]);
            $this->db->executeStatement("INSERT INTO mission (calls, target, note, created_at, assignee_id, created_by_id) VALUES (3, 70, 'for the seller', ?, ?, ?)", [$now, $ids['seller'], $ids['manager']]);
            $this->db->executeStatement("INSERT INTO mission (calls, target, note, created_at, assignee_id, created_by_id) VALUES (1, 60, 'for everyone', ?, NULL, ?)", [$now, $ids['manager']]);
            if (0 === $n) {
                // alpha also has a call of its manager on the library, and a replay: calls referencing calls.
                $first = (int) $this->db->fetchOne('SELECT MIN(id) FROM practice_call');
                $this->db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id, replay_of_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?, ?)", [$now, $ids['manager'], $library, $first]);
                $this->scenario('alpha extra', $ids['manager'], false);
            } else {
                $shared = $this->scenario('Shared example', null, false);
                $this->db->executeStatement("INSERT INTO practice_call (started_at, status, lines, revealed, actions, member_id, scenario_id) VALUES (?, 'finished', '[]', '[]', '[]', ?, ?)", [$now, $ids['seller'], $shared]);
            }
        }
    }

    private function scenario(string $title, ?int $author, bool $surprise): int
    {
        $this->db->executeStatement(
            "INSERT INTO scenario (created_at, active, situation, objectives, persona, brief, title, type, difficulty, minutes, context, goal, opening, author_id) VALUES ('2026-11-16 10:00:00', 1, ?, '[]', '{}', '{}', ?, 'rehearsal', 2, 5, 'c', 'g', 'o', ?)",
            [$surprise ? '{"key":"x"}' : null, $title, $author],
        );

        return (int) $this->db->lastInsertId();
    }

    /** Fresh: every migration, then the data. Earlier: the schema before the corrective migration, the data, then the corrective migration. */
    private function prepare(bool $fromEarlier): void
    {
        $this->build($fromEarlier);
        $this->seedTwoTenantsAndTheSharedLibrary();
        if ($fromEarlier) {
            $this->migrate(self::CORRECTIVE, 'up');
        }
    }

    private function build(bool $fromEarlier): void
    {
        foreach ($this->files() as $file) {
            $version = basename($file, '.php');
            if ($fromEarlier && $version >= self::CORRECTIVE) {
                break;
            }
            $this->migrate($version, 'up');
        }
    }

    /** @return list<string> */
    private function files(): array
    {
        $files = glob(dirname(__DIR__, 2).'/migrations/Version*.php') ?: [];
        sort($files);

        return array_values($files);
    }

    private function migrate(string $version, string $method): void
    {
        $file = dirname(__DIR__, 2).'/migrations/'.$version.'.php';
        require_once $file;
        $class = 'DoctrineMigrations\\'.$version;
        /** @var AbstractMigration $migration */
        $migration = new $class($this->db, new NullLogger());
        $migration->{$method}(new Schema());
        foreach ($migration->getSql() as $query) {
            $this->db->executeStatement($query->getStatement(), $query->getParameters(), $query->getTypes());
        }
        if (method_exists($migration, 'post'.ucfirst($method))) {
            $migration->{'post'.ucfirst($method)}(new Schema());
        }
    }

    /** @return array<string, int> */
    private function counts(): array
    {
        $out = [];
        foreach (self::TABLES as $table) {
            $out[$table] = (int) $this->db->fetchOne("SELECT COUNT(*) FROM $table");
        }

        return $out;
    }

    /**
     * @param array<string, int> $before
     * @param array<string, int> $after
     *
     * @return array<string, int>
     */
    private function subtract(array $before, array $after): array
    {
        $out = [];
        foreach ($before as $table => $n) {
            $out[$table] = $n - $after[$table];
        }

        return array_filter($out);
    }

    private function scalar(string $sql, array $params = []): int
    {
        return (int) $this->db->fetchOne($sql, $params);
    }

    private function tenantId(string $externalId): ?int
    {
        $id = $this->db->fetchOne('SELECT id FROM tenant WHERE external_id = ?', [$externalId]);

        return false === $id ? null : (int) $id;
    }

    /** @return list<array<string, mixed>> */
    private function rows(string $table): array
    {
        return $this->db->fetchAllAssociative("SELECT * FROM $table ORDER BY id");
    }

    /**
     * Tables, columns, foreign keys and indexes (names included) of the database; with $fresh, of a database built in its own
     * connection the way the mapping describes it (every migration from empty).
     *
     * @return array<string, mixed>
     */
    private function shape(bool $fresh): array
    {
        if ($fresh) {
            $this->build(false);
        }
        $out = [];
        foreach ($this->db->fetchFirstColumn("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name") as $table) {
            $out[$table] = [
                'columns' => array_map(static fn (array $c): array => [$c['name'], strtoupper((string) $c['type']), $c['notnull'], $c['pk']], $this->db->fetchAllAssociative("PRAGMA table_info($table)")),
                'fks' => array_map(static fn (array $k): array => [$k['from'], $k['table'], $k['to'], $k['on_delete']], $this->db->fetchAllAssociative("PRAGMA foreign_key_list($table)")),
                'indexes' => array_map(static fn (array $i): array => [strtolower($i['name']), $i['unique']], array_filter($this->db->fetchAllAssociative("PRAGMA index_list($table)"), static fn (array $i): bool => 'c' === $i['origin'])),
            ];
            usort($out[$table]['fks'], static fn (array $a, array $b): int => $a <=> $b);
            usort($out[$table]['indexes'], static fn (array $a, array $b): int => $a <=> $b);
        }
        $out['triggers'] = $this->db->fetchFirstColumn("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name");
        $this->db->close();
        $this->setUp();

        return $out;
    }
}
