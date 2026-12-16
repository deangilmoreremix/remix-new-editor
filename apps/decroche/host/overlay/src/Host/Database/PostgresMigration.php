<?php

declare(strict_types=1);

namespace App\Host\Database;

use Doctrine\DBAL\Platforms\PostgreSQLPlatform;
use Doctrine\Migrations\AbstractMigration;

/**
 * Base of the PostgreSQL migration history (namespace DoctrineMigrationsPgsql, directory migrations_pgsql/).
 *
 * Every migration runs in the schema the connection's search_path names (default `smartsales`, see DatabasePlatform::schema()),
 * created beforehand by host/sql/postgres-bootstrap.sql: Doctrine's own bookkeeping table has to live somewhere before the first
 * migration runs. PostgreSQL DDL is transactional, so each migration is all-or-nothing.
 */
abstract class PostgresMigration extends AbstractMigration
{
    protected function onlyPostgres(): void
    {
        $this->skipIf(!$this->connection->getDatabasePlatform() instanceof PostgreSQLPlatform, 'PostgreSQL migration: skipped on another platform.');
    }

    /** The runtime role that gets the grants (never the owner). */
    protected function appRole(): string
    {
        $role = $_SERVER['SMARTSALES_PG_APP_ROLE'] ?? $_ENV['SMARTSALES_PG_APP_ROLE'] ?? (false !== getenv('SMARTSALES_PG_APP_ROLE') ? getenv('SMARTSALES_PG_APP_ROLE') : 'smartsales_app');
        if (!\is_string($role) || 1 !== preg_match('/^[a-z_][a-z0-9_]{0,62}$/', $role)) {
            throw new \InvalidArgumentException('SMARTSALES_PG_APP_ROLE must be a plain lower-case role name.');
        }

        return $role;
    }

    /**
     * Grants the runtime role the data privileges on tables of this migration, if that role exists yet (an operator may create it
     * after the first migration; then bootstrap/grants are re-applied by re-running host/sql/postgres-bootstrap.sql).
     */
    protected function grantRuntime(string ...$tables): void
    {
        $role = $this->appRole();
        $list = implode(', ', $tables);
        $this->addSql(<<<SQL
            DO \$grant\$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$role') THEN
                    EXECUTE format('GRANT USAGE ON SCHEMA %I TO "$role"', current_schema());
                    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE $list TO "$role";
                    -- Identity columns: Doctrine reads the new id back with currval(), which needs the sequence privilege.
                    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO "$role"', current_schema());
                ELSE
                    RAISE NOTICE 'role $role does not exist yet: run host/sql/postgres-bootstrap.sql to create it and grant access';
                END IF;
            END \$grant\$
            SQL);
    }

    /** Read-only privilege for the runtime role, e.g. on Doctrine's version table so a start-up `migrate` finds "nothing to do". */
    protected function grantRead(string $table): void
    {
        $role = $this->appRole();
        $list = $table;
        $this->addSql(<<<SQL
            DO \$grant\$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$role') AND to_regclass('$list') IS NOT NULL THEN
                    GRANT SELECT ON TABLE $list TO "$role";
                END IF;
            END \$grant\$
            SQL);
    }
}
