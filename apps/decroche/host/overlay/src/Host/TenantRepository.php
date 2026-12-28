<?php

declare(strict_types=1);

namespace App\Host;

use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Tenant>
 */
final class TenantRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Tenant::class);
    }

    public function findForExternalId(string $externalId): ?Tenant
    {
        return $this->findOneBy(['externalId' => $externalId]);
    }
}
