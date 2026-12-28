<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Company;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * One SmartVideo customer's workspace. Upstream Décroche is a single-company instance; the host layer makes the company
 * (and everything hanging off it) belong to a tenant, so one deployment serves many unrelated customers.
 *
 * The tenant is identified by the Clerk user id (`externalId`) that signed in through netlify/functions/smartsales-session.js.
 */
#[ORM\Entity(repositoryClass: TenantRepository::class)]
#[ORM\Table(name: 'tenant')]
#[ORM\UniqueConstraint(name: 'uniq_tenant_external_id', columns: ['external_id'])]
class Tenant
{
    #[ORM\Id, ORM\GeneratedValue, ORM\Column]
    public private(set) ?int $id = null;

    #[ORM\Column(name: 'external_id', length: 120)]
    public private(set) string $externalId;

    #[ORM\Column(length: 180)]
    public private(set) string $email;

    #[ORM\Column(length: 160)]
    public string $name;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    public private(set) \DateTimeImmutable $createdAt;

    #[ORM\OneToOne(targetEntity: Company::class, mappedBy: 'tenant')]
    public private(set) ?Company $company = null;

    public function __construct(string $externalId, string $email, string $name, ?\DateTimeImmutable $now = null)
    {
        $this->externalId = $externalId;
        $this->email = mb_strtolower(trim($email));
        $this->name = trim($name) ?: $this->email;
        $this->createdAt = $now ?? new \DateTimeImmutable();
    }

    /** The Clerk identity may change (renamed account, new verified address): keep the workspace, follow the identity. */
    public function identify(string $email, string $name): void
    {
        $this->email = mb_strtolower(trim($email));
        if ('' !== trim($name)) {
            $this->name = trim($name);
        }
    }
}
