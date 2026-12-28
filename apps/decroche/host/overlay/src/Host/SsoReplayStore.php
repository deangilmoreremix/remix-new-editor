<?php

declare(strict_types=1);

namespace App\Host;

use Doctrine\DBAL\Connection;

/**
 * Single-use sign-in tokens, enforced by the database (SQLite and PostgreSQL alike): `INSERT ... ON CONFLICT DO NOTHING` on the
 * primary key is atomic, so of any number of simultaneous redemptions of one token exactly one is told it was first.
 */
class SsoReplayStore
{
    public function __construct(private readonly Connection $connection)
    {
    }

    /**
     * @return bool true: first use, proceed; false: this id was already redeemed (a replay)
     */
    public function claim(string $id, int $expiresAt, int $now): bool
    {
        // Expired ids are dead weight; the index on expires_at keeps this cheap, and every claim does it so no cron is needed.
        $this->connection->executeStatement('DELETE FROM host_sso_replay WHERE expires_at < ?', [$now]);

        return 1 === $this->connection->executeStatement(
            'INSERT INTO host_sso_replay (id, expires_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING',
            [$id, $expiresAt],
        );
    }
}
