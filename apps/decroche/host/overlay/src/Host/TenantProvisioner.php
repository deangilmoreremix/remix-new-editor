<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use App\Host\Database\DatabasePlatform;
use App\Enum\MemberRole;
use App\Repository\CompanyRepository;
use App\Team\TeamManager;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Finds or creates the workspace behind a verified Clerk identity: one tenant, one company, one manager member.
 *
 * Idempotent: signing in twice reuses the same three rows. The company is created empty so the customer lands in a working
 * workspace; the onboarding then enriches it (website, offer, situations).
 *
 * The member lookup is scoped to the tenant. Member emails are globally unique upstream; a second workspace trying to claim an
 * email that already belongs to another tenant is refused rather than stealing that account.
 */
final class TenantProvisioner
{
    public function __construct(
        private readonly TenantRepository $tenants,
        private readonly CompanyRepository $companies,
        private readonly EntityManagerInterface $em,
        private readonly TeamManager $team,
    ) {
    }

    public function provision(string $externalId, string $email, string $name): Member
    {
        // System scope: this is the one request that has to look across tenants (is the address someone else's?) and create the
        // workspace before there is a tenant to scope to. Row-Level Security lets it through; nothing else in a request does.
        return TenantContext::runAsSystem(function () use ($externalId, $email, $name): Member {
            $connection = $this->em->getConnection();
            $connection->beginTransaction();
            try {
                $member = $this->provisionLocked($externalId, $email, $name);
                $connection->commit();

                return $member;
            } catch (\Throwable $e) {
                $connection->rollBack();
                throw $e;
            }
        });
    }

    private function provisionLocked(string $externalId, string $email, string $name): Member
    {
        $connection = $this->em->getConnection();
        if (DatabasePlatform::isPostgres($connection)) {
            // Two sign-ins of the same new customer at once (two tabs) would both find "no tenant, no member" and both insert: the
            // second would die on a unique key. Serialise them on the identity, then on the address, always in that order.
            foreach ([$externalId, mb_strtolower(trim($email))] as $key) {
                $connection->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', ['smartsales.provision:'.$key]);
            }
        }

        // Atomic find-or-create of the tenant row: ON CONFLICT DO NOTHING instead of "read, then insert", which races.
        $fresh = new Tenant($externalId, $email, $name);
        $connection->executeStatement(
            'INSERT INTO tenant (external_id, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (external_id) DO NOTHING',
            [$externalId, $fresh->email, $fresh->name, $fresh->createdAt->format('Y-m-d H:i:s')],
        );
        $tenant = $this->tenants->findForExternalId($externalId) ?? throw new HostSsoException('tenant_missing');
        $tenant->identify($email, $name);

        return TenantContext::runAs($tenant, function () use ($tenant, $email, $name): Member {
            $members = $this->em->getRepository(Member::class);

            // The Clerk identity IS the workspace, its e-mail is only an attribute: a customer who changed their primary address in
            // Clerk comes back to their own owner member (and their calls, scenarios and team), not to a second, empty manager.
            // The owner is the workspace's oldest manager: the one this method created when the identity first signed in.
            $mine = $members->findOneBy(['tenant' => $tenant, 'role' => MemberRole::Manager], ['id' => 'ASC'])
                ?? $members->findOneBy(['email' => $email, 'tenant' => $tenant]);
            if (null === $mine) {
                // Someone else's workspace already uses this address: refuse, never move an account between tenants.
                if (null !== $members->findOneBy(['email' => $email])) {
                    throw new HostSsoException('email_taken');
                }
                // A random password nobody knows: this account signs in through SmartVideo only.
                $mine = $this->team->create($name ?: $email, $email, bin2hex(random_bytes(32)), MemberRole::Manager);
            }
            $mine->attachToTenant($tenant);

            // The company is what every page reaches through CompanyRepository::get(); creating it here means the first page
            // after sign-in is usable, not an onboarding wall.
            $company = $this->companies->get();
            if ('' === trim($company->name)) {
                $company->name = $tenant->name;
            }

            $this->em->flush();

            return $mine;
        });
    }
}
