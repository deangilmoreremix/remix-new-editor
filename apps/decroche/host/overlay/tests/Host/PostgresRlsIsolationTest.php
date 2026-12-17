<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\Database\DatabasePlatform;
use App\Host\TenantContext;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\Group;

/**
 * TenantIsolationTest, unchanged, run on PostgreSQL with the real Row-Level Security policies installed on the tables (see
 * DatabasePlatform::applyRowLevelSecurity). The connecting role is the schema owner, which FORCE ROW LEVEL SECURITY subjects to the
 * policies exactly like the runtime role; the application's own tenant filters AND the database's policies must both hold.
 *
 * Needs DATABASE_URL to be a postgresql:// URL (APP_ENV=test appends `_test` to the database name); skipped otherwise.
 *   DATABASE_URL="postgresql://owner:pw@host/db?serverVersion=16&search_path=smartsales" vendor/bin/phpunit --group postgres-rls
 */
#[Group('postgres-rls')]
final class PostgresRlsIsolationTest extends TenantIsolationTest
{
    protected function setUp(): void
    {
        if (!str_starts_with((string) ($_SERVER['DATABASE_URL'] ?? getenv('DATABASE_URL')), 'postgres')) {
            self::markTestSkipped('DATABASE_URL is not PostgreSQL: see host/pg-test.sh.');
        }
        DatabasePlatform::$rowLevelSecurityForTests = true;
        parent::setUp();
        self::assertSame(9, (int) $this->service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT COUNT(*) FROM pg_class WHERE relrowsecurity AND relforcerowsecurity AND relnamespace = current_schema()::regnamespace'), 'RLS is on for the test');
    }

    protected function asSystem(callable $read): mixed
    {
        return TenantContext::runAsSystem($read);
    }

    protected function assertRefused(): void
    {
        self::assertContains($this->client->getResponse()->getStatusCode(), [403, 404], 'Refused by the policy, or hidden by the row level security.');
    }

    protected function tearDown(): void
    {
        DatabasePlatform::$rowLevelSecurityForTests = false;
        TenantContext::clear();
        // The policies must not outlive this class: the rest of the suite shares the database and runs without them.
        DatabasePlatform::foreignKeys($this->service(EntityManagerInterface::class)->getConnection(), false);
        parent::tearDown();
    }
}
