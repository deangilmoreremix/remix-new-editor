<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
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
        $tenant = $this->tenants->findForExternalId($externalId);
        if (null === $tenant) {
            $tenant = new Tenant($externalId, $email, $name);
            $this->em->persist($tenant);
            $this->em->flush();
        } else {
            $tenant->identify($email, $name);
        }

        return TenantContext::runAs($tenant, function () use ($tenant, $email, $name): Member {
            $members = $this->em->getRepository(Member::class);

            $mine = $members->findOneBy(['email' => $email, 'tenant' => $tenant]);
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
