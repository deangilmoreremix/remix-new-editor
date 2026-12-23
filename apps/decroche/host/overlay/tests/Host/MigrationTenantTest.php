<?php

declare(strict_types=1);

namespace App\Tests\Host;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/**
 * The two host-layer migrations, run for real against a fresh SQLite database: every upstream migration first (the base
 * schema is the real one, not a hand-written stand-in), then the tenant tables and columns, then their down() in reverse.
 *
 * The project has no other migration test: the functional suite builds its schema from the mapping with SchemaTool. This
 * executes the migrations' own SQL through the migrations' own AbstractMigration API, so a broken migration fails here.
 *
 * (Requires the patched tree: run `node host/apply.mjs --apply` first, or run inside the Docker image.)
 */
final class MigrationTenantTest extends TestCase
{
    private Connection $connection;

    protected function setUp(): void
    {
        $this->connection = DriverManager::getConnection(['driver' => 'pdo_sqlite', 'memory' => true]);
    }

    public function testTheHostMigrationsAddAndRemoveTheTenantSchema(): void
    {
        $this->migrateUp();

        $tables = $this->tableNames();
        self::assertContains('tenant', $tables);
        self::assertContains('tenant_api_key', $tables);
        self::assertContains('tenant_id', $this->columns('company'));
        self::assertContains('tenant_id', $this->columns('member'));
        self::assertContains('tenant_id', $this->columns('invitation'));

        // The corrective migration (tenant foreign keys, SQLite table rebuild) reverts first: it sits on top of both.
        $this->migrateDown('Version20261216000100');
        self::assertNotContains('host_sso_replay', $this->tableNames());
        $this->migrateDown('Version20261216000000');
        self::assertContains('tenant_id', $this->columns('invitation'));

        // The invitation migration reverts on its own: the tenants and their columns are still there.
        $this->migrateDown('Version20261214130000');
        self::assertNotContains('tenant_id', $this->columns('invitation'));
        self::assertContains('tenant', $this->tableNames());

        $this->migrateDown('Version20261214120000');
        $tables = $this->tableNames();
        self::assertNotContains('tenant', $tables);
        self::assertNotContains('tenant_api_key', $tables);
        self::assertNotContains('tenant_id', $this->columns('company'));
        self::assertNotContains('tenant_id', $this->columns('member'));
    }

    private function migrateUp(): void
    {
        foreach ($this->migrationFiles() as $file) {
            $this->runMigration($file, 'up');
        }
    }

    private function migrateDown(string $version): void
    {
        foreach ($this->migrationFiles() as $file) {
            if ($version === basename($file, '.php')) {
                $this->runMigration($file, 'down');

                return;
            }
        }
        self::fail('The migration '.$version.' is missing from migrations/.');
    }

    /**
     * @return list<string>
     */
    private function migrationFiles(): array
    {
        $files = glob(dirname(__DIR__, 2).'/migrations/Version*.php') ?: [];
        sort($files);

        return array_values($files);
    }

    private function runMigration(string $file, string $method): void
    {
        require_once $file;
        $class = 'DoctrineMigrations\\'.basename($file, '.php');
        /** @var AbstractMigration $migration */
        $migration = new $class($this->connection, new NullLogger());
        $migration->{$method}(new Schema());

        foreach ($migration->getSql() as $query) {
            $this->connection->executeStatement($query->getStatement(), $query->getParameters(), $query->getTypes());
        }
    }

    /**
     * @return list<string>
     */
    private function tableNames(): array
    {
        // DBAL 4 deprecates its list*() introspection helpers and the suite fails on deprecations: read SQLite directly.
        /** @var list<string> $names */
        $names = $this->connection->fetchFirstColumn("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");

        return $names;
    }

    /**
     * @return list<string>
     */
    private function columns(string $table): array
    {
        /** @var list<string> $names */
        $names = array_column($this->connection->fetchAllAssociative('PRAGMA table_info('.$table.')'), 'name');

        return $names;
    }
}
