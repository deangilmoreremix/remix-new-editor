<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * The instance's OpenAI key, encrypted at rest. One row per customer/workspace
 * (customer_id null preserves standalone-installation compatibility: a single company
 * instance keeps using the row with customer_id IS NULL).
 */
#[ORM\Entity]
#[ORM\Table(name: 'openai_key_settings')]
#[ORM\Index(name: 'idx_openai_key_settings_customer_id', columns: ['customer_id'])]
class OpenAiKeySetting
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: 'integer')]
    private int $id;

    #[ORM\Column(type: 'string', length: 255, nullable: true)]
    private ?string $customerId = null;

    #[ORM\Column(type: Types::TEXT)]
    private string $encryptedKey = '';

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    public function __construct(?string $customerId = null)
    {
        $this->customerId = $customerId;
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function id(): int
    {
        return $this->id;
    }

    public function customerId(): ?string
    {
        return $this->customerId;
    }

    public function encryptedKey(): string
    {
        return $this->encryptedKey;
    }

    public function store(string $encryptedKey): void
    {
        $this->encryptedKey = $encryptedKey;
        $this->updatedAt = new \DateTimeImmutable();
    }
}
