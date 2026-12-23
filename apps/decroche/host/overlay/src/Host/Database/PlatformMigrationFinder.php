<?php

declare(strict_types=1);

namespace App\Host\Database;

use Doctrine\DBAL\Connection;
use Doctrine\Migrations\Finder\MigrationFinder;
use Doctrine\Migrations\Finder\RecursiveRegexFinder;

/**
 * Two migration histories live side by side and the database picks one:
 *
 *   `DoctrineMigrations`          migrations/          SQLite DDL: upstream's four, BYOK, and the host layer's
 *   `DoctrineMigrationsPgsql`     migrations_pgsql/    the same schema in PostgreSQL DDL, plus Row-Level Security
 *
 * Upstream's migrations are SQLite DDL (`INTEGER PRIMARY KEY AUTOINCREMENT`, `CLOB`, `DATETIME`) and stay untouched, so on a
 * PostgreSQL connection they are not offered at all, and on SQLite the PostgreSQL ones are not. The decision is made from the
 * connection's driver, i.e. from DATABASE_URL, at the moment migrations are listed: nothing is baked into the compiled container.
 */
final class PlatformMigrationFinder implements MigrationFinder
{
    public const SQLITE_NAMESPACE = 'DoctrineMigrations';
    public const POSTGRES_NAMESPACE = 'DoctrineMigrationsPgsql';

    private readonly MigrationFinder $inner;

    public function __construct(private readonly Connection $connection)
    {
        $this->inner = new RecursiveRegexFinder();
    }

    public function findMigrations(string $directory, ?string $namespace = null): array
    {
        $postgres = DatabasePlatform::isPostgres($this->connection);
        if (self::POSTGRES_NAMESPACE === $namespace && !$postgres) {
            return [];
        }
        if (self::SQLITE_NAMESPACE === $namespace && $postgres) {
            return [];
        }

        return $this->inner->findMigrations($directory, $namespace);
    }
}
