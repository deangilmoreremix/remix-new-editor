<?php

declare(strict_types=1);

namespace App\Host;

/**
 * The tenant of the current request.
 *
 * A static holder on purpose: Doctrine repositories are built by Doctrine with the ManagerRegistry only, so a repository
 * (CompanyRepository::get(), the single chokepoint every page uses to reach the company) cannot be autowired with a tenant
 * service. Set it once per request by HostRequestListener (from the signed-in member) or by the SSO handshake, and clear it
 * at the end of the request. Never populate it from anything the browser sends directly.
 */
final class TenantContext
{
    private static ?Tenant $current = null;

    public static function set(?Tenant $tenant): void
    {
        self::$current = $tenant;
    }

    public static function current(): ?Tenant
    {
        return self::$current;
    }

    public static function clear(): void
    {
        self::$current = null;
    }

    /** For CLI (migrations, install): act on behalf of a known tenant. */
    public static function runAs(?Tenant $tenant, callable $work): mixed
    {
        $previous = self::$current;
        self::$current = $tenant;
        try {
            return $work();
        } finally {
            self::$current = $previous;
        }
    }
}
