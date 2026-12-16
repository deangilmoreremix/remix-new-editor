<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\OpenAiKeySetting;
use Doctrine\ORM\EntityManagerInterface;

/**
 * One encrypted OpenAI key per customer/workspace. id 1 with null customer_id preserves
 * standalone-installation compatibility (single company instance).
 */
final class DoctrineOpenAiKeyRepository implements OpenAiKeyRepository
{
    public function __construct(private EntityManagerInterface $em)
    {
    }

    public function findEncrypted(?string $customerId = null): ?string
    {
        $setting = $this->em->getRepository(OpenAiKeySetting::class)
            ->findOneBy(['customerId' => $customerId]);

        return null === $setting ? null : $setting->encryptedKey();
    }

    public function saveEncrypted(string $encrypted, ?string $customerId = null): void
    {
        $setting = $this->em->getRepository(OpenAiKeySetting::class)
            ->findOneBy(['customerId' => $customerId]);

        if (null === $setting) {
            $setting = new OpenAiKeySetting($customerId);
        }
        $setting->store($encrypted);
        $this->em->persist($setting);
        $this->em->flush();
    }

    public function clear(?string $customerId = null): void
    {
        $setting = $this->em->getRepository(OpenAiKeySetting::class)
            ->findOneBy(['customerId' => $customerId]);

        if (null === $setting) {
            return;
        }

        $this->em->remove($setting);
        $this->em->flush();
    }

    public function all(): array
    {
        $rows = [];
        foreach ($this->em->getRepository(OpenAiKeySetting::class)->findBy([], ['id' => 'ASC']) as $setting) {
            $rows[] = ['customerId' => $setting->customerId(), 'encrypted' => $setting->encryptedKey()];
        }

        return $rows;
    }
}
