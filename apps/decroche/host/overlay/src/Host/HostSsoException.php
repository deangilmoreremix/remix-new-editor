<?php

declare(strict_types=1);

namespace App\Host;

/** A refused sign-in. `reason` is safe to show in logs and in the redirect; it never contains the token or the secret. */
final class HostSsoException extends \RuntimeException
{
    public function __construct(public readonly string $reason)
    {
        parent::__construct('SmartSales AI sign-in refused: '.$reason);
    }
}
