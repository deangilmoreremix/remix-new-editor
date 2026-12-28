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

    /** Privileged scope (provisioning, CLI, erasing a tenant): PostgreSQL Row-Level Security lets everything through. */
    private static bool $system = false;

    public static function set(?Tenant $tenant): void
    {
        self::$current = $tenant;
    }

    public static function current(): ?Tenant
    {
        return self::$current;
    }

    /** The tenant's database id, for the PostgreSQL session variable `app.tenant_id` (null: none, or not saved yet). */
    public static function currentId(): ?int
    {
        return self::$current?->id;
    }

    public static function clear(): void
    {
        self::$current = null;
        self::$system = false;
    }

    /** Whether the code is running in an explicit privileged scope (see runAsSystem()). */
    public static function isSystem(): bool
    {
        return self::$system;
    }

    /**
     * Runs work that legitimately spans tenants or happens before one is known: the sign-in handshake that finds or creates a
     * workspace, `bin/console` commands, erasing a tenant. On PostgreSQL this is the only way past Row-Level Security, so it is
     * kept to those call sites and never entered because of anything the browser sent.
     */
    public static function runAsSystem(callable $work): mixed
    {
        $previous = self::$system;
        self::$system = true;
        try {
            return $work();
        } finally {
            self::$system = $previous;
        }
    }

    /** For a long-running CLI command: on until the process ends. Never called from a request. */
    public static function enterSystem(): void
    {
        self::$system = true;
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
