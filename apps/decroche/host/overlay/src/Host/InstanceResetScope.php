<?php

declare(strict_types=1);

namespace App\Host;

use App\Host\Database\DatabasePlatform;
use Doctrine\ORM\EntityManagerInterface;

/**
 * What upstream's Settings "reset" (InstanceReset::reset()) means once the instance has tenants and may run on PostgreSQL.
 * See the `instance-reset-tenant-scope` patch.
 */
final class InstanceResetScope
{
    /** Parents last, so every foreign key is satisfied at every step. */
    private const WIPE_ORDER = ['practice_call', 'mission', 'invitation', 'tenant_api_key', 'scenario', 'company', 'member', 'tenant', 'openai_key_settings', 'host_sso_replay'];

    /**
     * @return bool true: handled here, upstream's code must not run; false: not ours (SQLite with no tenant), carry on
     */
    public static function handled(EntityManagerInterface $em): bool
    {
        $tenant = TenantContext::current();
        if (null !== $tenant) {
            // A signed-in customer asked to start over: their workspace goes (and their saved key with it), the others stay.
            (new TenantEraser($em))->erase($tenant);

            return true;
        }
        $db = $em->getConnection();
        if (!DatabasePlatform::isPostgres($db)) {
            return false;
        }
        TenantContext::runAsSystem(static function () use ($db, $em): void {
            $db->beginTransaction();
            try {
                foreach (self::WIPE_ORDER as $table) {
                    $db->executeStatement('DELETE FROM '.$table);
                }
                $db->commit();
            } catch (\Throwable $e) {
                $db->rollBack();
                throw $e;
            }
            $em->clear();
        });

        return true;
    }
}
