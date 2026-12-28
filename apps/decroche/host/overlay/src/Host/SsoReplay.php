<?php

declare(strict_types=1);

namespace App\Host;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * A redeemed sign-in token id (`jti`), kept until the token could no longer be accepted anyway.
 *
 * The primary key is the whole point: two requests redeeming the same link at the same instant both try to INSERT it, the database
 * lets exactly one succeed (on PostgreSQL the second waits for the first to commit, then conflicts), and the loser is refused as a
 * replay. A cache "is it there? then store it" does not give that: both can read "absent" before either writes.
 * Never loaded through the ORM; see SsoReplayStore.
 */
#[ORM\Entity]
#[ORM\Table(name: 'host_sso_replay')]
#[ORM\Index(name: 'idx_host_sso_replay_expires', columns: ['expires_at'])]
class SsoReplay
{
    /** sha256 of "audience|jti", hex. */
    #[ORM\Id, ORM\Column(length: 64)]
    public private(set) string $id;

    /** Unix time after which the id is no longer needed. */
    #[ORM\Column(name: 'expires_at', type: Types::BIGINT)]
    public private(set) string $expiresAt;
}
