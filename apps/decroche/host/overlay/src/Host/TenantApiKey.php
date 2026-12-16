<?php

declare(strict_types=1);

namespace App\Host;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * A customer's own OpenAI (or OpenAI-compatible) key, encrypted at rest, one per tenant.
 *
 * Only the ciphertext, a display mask and the last check result are stored. The plaintext key exists only in memory while a
 * request is being served; it is never returned to the browser, logged, written to the session or included in an error.
 */
#[ORM\Entity]
#[ORM\Table(name: 'tenant_api_key')]
#[ORM\UniqueConstraint(name: 'uniq_tenant_api_key_tenant', columns: ['tenant_id'])]
class TenantApiKey
{
    #[ORM\Id, ORM\GeneratedValue, ORM\Column]
    public private(set) ?int $id = null;

    #[ORM\OneToOne(targetEntity: Tenant::class)]
    #[ORM\JoinColumn(name: 'tenant_id', nullable: false, onDelete: 'CASCADE')]
    public private(set) Tenant $tenant;

    /** base64(nonce . secretbox(key, nonce, plaintext)). */
    #[ORM\Column(type: Types::TEXT)]
    public string $ciphertext;

    /** e.g. "sk-p…4f9a", safe to show. */
    #[ORM\Column(length: 40)]
    public string $mask;

    /** ok | invalid | unverified */
    #[ORM\Column(length: 20)]
    public string $status = 'unverified';

    #[ORM\Column(length: 120, nullable: true)]
    public ?string $provider = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    public ?\DateTimeImmutable $checkedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    public private(set) \DateTimeImmutable $updatedAt;

    public function __construct(Tenant $tenant, string $ciphertext, string $mask, ?\DateTimeImmutable $now = null)
    {
        $this->tenant = $tenant;
        $this->ciphertext = $ciphertext;
        $this->mask = $mask;
        $this->updatedAt = $now ?? new \DateTimeImmutable();
    }

    public function mark(string $status, ?string $provider, ?\DateTimeImmutable $now = null): void
    {
        $this->status = $status;
        $this->provider = $provider;
        $this->checkedAt = $now ?? new \DateTimeImmutable();
        $this->updatedAt = $this->checkedAt;
    }
}
