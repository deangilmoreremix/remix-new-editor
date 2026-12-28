<?php

declare(strict_types=1);

namespace App\Host;

use App\Host\Database\DatabasePlatform;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Deletes one customer's workspace and everything in it, and nothing of anyone else's.
 *
 * The work is done by the database's own delete rules (see Version20261216000000 for SQLite, the PostgreSQL baseline for
 * PostgreSQL), so `DELETE FROM tenant` is equally safe typed by hand:
 *
 *   tenant  -> company, member, invitation, tenant_api_key           ON DELETE CASCADE
 *   member  -> practice_call, mission (assignee)                     ON DELETE CASCADE
 *   member  -> scenario they wrote, team-wide missions they gave     removed by a BEFORE DELETE trigger (an authorless scenario
 *                                                                    would otherwise join the library shared with every tenant)
 *   scenario -> practice_call                                        ON DELETE CASCADE
 *
 * This class adds the transaction, a count of what went, and a refusal to run on a SQLite connection that is not enforcing foreign keys.
 */
class TenantEraser
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /**
     * @return array<string, int> what was removed, by table (the tenant row itself included)
     */
    public function erase(Tenant $tenant): array
    {
        $id = $tenant->id ?? throw new \LogicException('The tenant is not saved.');

        return TenantContext::runAsSystem(function () use ($id): array {
            $db = $this->em->getConnection();
            if (!DatabasePlatform::isPostgres($db) && 1 !== (int) $db->fetchOne('PRAGMA foreign_keys')) {
                throw new \RuntimeException('SQLite foreign keys are off on this connection: erasing a tenant would leave its rows behind.');
            }

            $members = 'SELECT id FROM member WHERE tenant_id = ?';
            $counts = [
                'tenant' => 1,
                'company' => (int) $db->fetchOne('SELECT COUNT(*) FROM company WHERE tenant_id = ?', [$id]),
                'member' => (int) $db->fetchOne('SELECT COUNT(*) FROM member WHERE tenant_id = ?', [$id]),
                'invitation' => (int) $db->fetchOne('SELECT COUNT(*) FROM invitation WHERE tenant_id = ?', [$id]),
                'tenant_api_key' => (int) $db->fetchOne('SELECT COUNT(*) FROM tenant_api_key WHERE tenant_id = ?', [$id]),
                'scenario' => (int) $db->fetchOne("SELECT COUNT(*) FROM scenario WHERE author_id IN ($members)", [$id]),
                'practice_call' => (int) $db->fetchOne("SELECT COUNT(*) FROM practice_call WHERE member_id IN ($members) OR scenario_id IN (SELECT id FROM scenario WHERE author_id IN ($members))", [$id, $id]),
                'mission' => (int) $db->fetchOne("SELECT COUNT(*) FROM mission WHERE assignee_id IN ($members) OR (created_by_id IN ($members) AND assignee_id IS NULL)", [$id, $id]),
            ];

            $db->beginTransaction();
            try {
                $db->executeStatement('DELETE FROM tenant WHERE id = ?', [$id]);
                $db->commit();
            } catch (\Throwable $e) {
                $db->rollBack();
                throw $e;
            }
            $this->em->clear();
            TenantContext::set(null);

            return $counts;
        });
    }
}
