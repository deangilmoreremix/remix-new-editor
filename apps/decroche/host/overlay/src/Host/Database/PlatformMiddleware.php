<?php

declare(strict_types=1);

namespace App\Host\Database;

use Doctrine\DBAL\Driver;
use Doctrine\DBAL\Driver\Connection;
use Doctrine\DBAL\Driver\Middleware;
use Doctrine\DBAL\Driver\Middleware\AbstractDriverMiddleware;

/**
 * The one `doctrine.middleware` of the host layer. Replaces upstream's SQLite-only registration of `EnableForeignKeys`, which
 * sends `PRAGMA foreign_keys=ON` to whatever driver it wraps and so makes every PostgreSQL connection fail.
 *
 *  - SQLite: exactly what upstream did (foreign keys on, so ON DELETE CASCADE / SET NULL apply).
 *  - PostgreSQL: the schema (search_path) and the Row-Level-Security session, see PostgresSessionConnection.
 *  - Anything else: untouched.
 *
 * The platform is read from the connection parameters at connect time (not from the driver class): by the time this middleware
 * runs, the driver is usually already wrapped by Symfony's own middlewares and is no longer an AbstractPostgreSQLDriver.
 */
final class PlatformMiddleware implements Middleware
{
    public function wrap(Driver $driver): Driver
    {
        return new class($driver) extends AbstractDriverMiddleware {
            public function connect(#[\SensitiveParameter] array $params): Connection
            {
                $connection = parent::connect($params);
                $driver = (string) ($params['driver'] ?? '');
                if (\in_array($driver, ['pdo_sqlite', 'sqlite3'], true)) {
                    $connection->exec('PRAGMA foreign_keys=ON');
                } elseif (DatabasePlatform::isPostgresDriver($driver)) {
                    // Quoted by construction: DatabasePlatform::schema() only lets [a-z0-9_] through.
                    $connection->exec('SET search_path TO "'.DatabasePlatform::schema($params).'"');

                    return new PostgresSessionConnection($connection);
                }

                return $connection;
            }
        };
    }
}
