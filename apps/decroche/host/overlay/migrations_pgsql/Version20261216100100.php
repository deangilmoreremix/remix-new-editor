<?php

declare(strict_types=1);

namespace DoctrineMigrationsPgsql;

use App\Host\Database\PostgresMigration;
use Doctrine\DBAL\Schema\Schema;

/**
 * Row-Level Security: the database itself refuses to show or change another tenant's rows.
 *
 * It is a second wall behind the application's own tenant filters (TenantContext in the repositories), not a replacement: a
 * repository query that forgets its tenant condition returns nothing foreign instead of leaking. The application tells the
 * database who is asking through two session variables, kept in step with TenantContext by App\Host\Database\PostgresSessionConnection:
 *
 *   app.tenant_id    the signed-in customer's tenant.id, or '' (no tenant: anonymous / the sign-in handshake before it knows)
 *   app.rls_system   'on' only inside TenantContext::runAsSystem(): provisioning, bin/console, erasing a tenant
 *
 * Rules (every table is FORCEd, so even the table owner is subject to them; only a superuser or a BYPASSRLS role is not, and the
 * runtime role must be neither):
 *   company, invitation, tenant_api_key   tenant_id = app.tenant_id
 *   member, tenant                        same for writes; SELECT is also open when NO tenant is set, because authentication must read
 *                                         the member (session refresh, login lookup) and the sign-in must find its tenant BEFORE a tenant
 *                                         can be set. Once a tenant is set, only its own rows are visible.
 *   practice_call                         the member who made the call belongs to the tenant
 *   mission                               the assignee or the creator belongs to the tenant
 *   scenario                              the author belongs to the tenant; a scenario with no author is the shared example library,
 *                                         readable by everyone and writable only in system scope
 *   openai_key_settings                   system scope only (the instance's own key, never a customer's)
 *
 * With no tenant and no system scope, every other table answers with zero rows and refuses writes: fail closed.
 * What this does not do: it cannot stop code that is already running as the application role from setting the variables itself.
 * It protects against missing WHERE clauses and misrouted queries, not against SQL injection or a compromised app.
 */
final class Version20261216100100 extends PostgresMigration
{
    private const TABLES = ['tenant', 'company', 'member', 'invitation', 'scenario', 'practice_call', 'mission', 'tenant_api_key', 'openai_key_settings'];

    public function getDescription(): string
    {
        return 'PostgreSQL: Row-Level Security (FORCE) on every tenant-owned table, keyed on app.tenant_id / app.rls_system.';
    }

    public function up(Schema $schema): void
    {
        $this->onlyPostgres();

        $this->addSql(<<<'SQL'
            CREATE OR REPLACE FUNCTION app_tenant_id() RETURNS integer LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
                SELECT NULLIF(current_setting('app.tenant_id', true), '')::integer
            $fn$
            SQL);
        $this->addSql(<<<'SQL'
            CREATE OR REPLACE FUNCTION app_is_system() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
                SELECT COALESCE(current_setting('app.rls_system', true), 'off') = 'on'
            $fn$
            SQL);

        foreach (self::TABLES as $table) {
            $this->addSql(\sprintf('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', $table));
            $this->addSql(\sprintf('ALTER TABLE %s FORCE ROW LEVEL SECURITY', $table));
        }

        $own = 'tenant_id = app_tenant_id()';
        foreach (['company', 'invitation', 'tenant_api_key'] as $table) {
            $this->policy($table, 'tenant_isolation', 'ALL', "app_is_system() OR $own", "app_is_system() OR $own");
        }

        // Identity tables: strict for writes, readable with no tenant set (authentication, sign-in lookup).
        $this->policy('member', 'tenant_isolation', 'ALL', "app_is_system() OR $own", "app_is_system() OR $own");
        $this->policy('member', 'unscoped_read', 'SELECT', 'app_tenant_id() IS NULL');
        $this->policy('tenant', 'tenant_isolation', 'ALL', 'app_is_system() OR id = app_tenant_id()', 'app_is_system() OR id = app_tenant_id()');
        $this->policy('tenant', 'unscoped_read', 'SELECT', 'app_tenant_id() IS NULL');

        $ofTenant = static fn (string $column): string => "EXISTS (SELECT 1 FROM member m WHERE m.id = $column AND m.tenant_id = app_tenant_id())";
        $this->policy('practice_call', 'tenant_isolation', 'ALL', 'app_is_system() OR '.$ofTenant('practice_call.member_id'), 'app_is_system() OR '.$ofTenant('practice_call.member_id'));
        $mission = 'app_is_system() OR '.$ofTenant('mission.assignee_id').' OR '.$ofTenant('mission.created_by_id');
        $this->policy('mission', 'tenant_isolation', 'ALL', $mission, $mission);
        $this->policy('scenario', 'tenant_isolation', 'ALL', 'app_is_system() OR '.$ofTenant('scenario.author_id'), 'app_is_system() OR '.$ofTenant('scenario.author_id'));
        $this->policy('scenario', 'shared_library_read', 'SELECT', 'author_id IS NULL');
        $this->policy('openai_key_settings', 'system_only', 'ALL', 'app_is_system()', 'app_is_system()');

        $this->grantRuntime('tenant', 'company', 'member', 'invitation', 'scenario', 'practice_call', 'mission', 'tenant_api_key', 'openai_key_settings', 'host_sso_replay');
        $this->grantRead('doctrine_migration_versions');

        // The runtime role must be subject to all of this. Say so loudly if it is not (a superuser or BYPASSRLS role ignores RLS).
        $role = $this->appRole();
        $this->addSql(<<<SQL
            DO \$check\$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$role' AND (rolsuper OR rolbypassrls)) THEN
                    RAISE WARNING 'role $role is a superuser or has BYPASSRLS: Row-Level Security does NOT apply to it. Use a plain role.';
                END IF;
            END \$check\$
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->onlyPostgres();
        foreach (array_reverse(self::TABLES) as $table) {
            foreach (['tenant_isolation', 'unscoped_read', 'shared_library_read', 'system_only'] as $policy) {
                $this->addSql(\sprintf('DROP POLICY IF EXISTS %s ON %s', $policy, $table));
            }
            $this->addSql(\sprintf('ALTER TABLE %s NO FORCE ROW LEVEL SECURITY', $table));
            $this->addSql(\sprintf('ALTER TABLE %s DISABLE ROW LEVEL SECURITY', $table));
        }
        $this->addSql('DROP FUNCTION IF EXISTS app_is_system()');
        $this->addSql('DROP FUNCTION IF EXISTS app_tenant_id()');
    }

    private function policy(string $table, string $name, string $command, string $using, ?string $check = null): void
    {
        $this->addSql(\sprintf(
            'CREATE POLICY %s ON %s FOR %s USING (%s)%s',
            $name,
            $table,
            $command,
            $using,
            null === $check ? '' : \sprintf(' WITH CHECK (%s)', $check),
        ));
    }
}
