<?php

declare(strict_types=1);

namespace App\Host\Database;

use Doctrine\DBAL\Connection;

/**
 * Which database this process talks to, decided by DATABASE_URL alone (SQLite is the default; PostgreSQL is selected by a
 * `postgresql://` URL). Read from the connection's parameters, so nothing here opens a connection.
 */
final class DatabasePlatform
{
    public static function isPostgres(Connection $connection): bool
    {
        return self::isPostgresDriver((string) ($connection->getParams()['driver'] ?? ''));
    }

    public static function isPostgresDriver(string $driver): bool
    {
        return \in_array($driver, ['pdo_pgsql', 'pgsql'], true);
    }

    /** The schema the tables live in; a DATABASE_URL `?search_path=` wins, SMARTSALES_DB_SCHEMA is the fallback. */
    public static function schema(array $params): string
    {
        $schema = $params['search_path'] ?? $_SERVER['SMARTSALES_DB_SCHEMA'] ?? $_ENV['SMARTSALES_DB_SCHEMA'] ?? (false !== getenv('SMARTSALES_DB_SCHEMA') ? getenv('SMARTSALES_DB_SCHEMA') : null) ?? 'smartsales';
        $schema = \is_string($schema) && '' !== $schema ? $schema : 'smartsales';
        if (1 !== preg_match('/^[a-z_][a-z0-9_]{0,62}$/', $schema)) {
            throw new \InvalidArgumentException('The PostgreSQL schema name must be lower-case letters, digits and underscores (search_path / SMARTSALES_DB_SCHEMA).');
        }

        return $schema;
    }

    /**
     * Test set-up helper: make the schema droppable and re-creatable by Doctrine's SchemaTool.
     *
     * SQLite: the foreign-key switch (off while tables go, on again after). PostgreSQL has no such switch and constraints cannot be
     * suspended, but tables created by the migrations carry Row-Level-Security policies whose expressions reference other tables
     * (a policy on `mission` reads `member`), and PostgreSQL refuses to drop a table another object depends on. So "off" drops the
     * policies; the next migration run creates them again. Neither touches production code paths.
     */
    public static function foreignKeys(Connection $connection, bool $on): void
    {
        if (!self::isPostgres($connection)) {
            $connection->executeStatement('PRAGMA foreign_keys = '.($on ? 'ON' : 'OFF'));

            return;
        }
        if ($on && self::$rowLevelSecurityForTests) {
            self::applyRowLevelSecurity($connection);
        }
        if (!$on) {
            $connection->executeStatement(<<<'SQL'
                DO $drop$ DECLARE p record; BEGIN
                    FOR p IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = current_schema() LOOP
                        EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
                    END LOOP;
                END $drop$
                SQL);
        }
    }

    /** Set by tests that must run the application under the real PostgreSQL policies (see PostgresRlsFlowTest). */
    public static bool $rowLevelSecurityForTests = false;

    /** Installs the PostgreSQL migration's Row-Level Security on tables SchemaTool just created (test set-up only). */
    private static function applyRowLevelSecurity(Connection $connection): void
    {
        $file = \dirname(__DIR__, 3).'/migrations_pgsql/Version20261216100100.php';
        require_once $file;
        $class = 'DoctrineMigrationsPgsql\\Version20261216100100';
        $migration = new $class($connection, new \Psr\Log\NullLogger());
        $migration->up(new \Doctrine\DBAL\Schema\Schema());
        foreach ($migration->getSql() as $query) {
            $connection->executeStatement($query->getStatement());
        }
    }
}
