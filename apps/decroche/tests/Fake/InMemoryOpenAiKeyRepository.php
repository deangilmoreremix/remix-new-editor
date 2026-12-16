<?php

declare(strict_types=1);

namespace App\Tests\Fake;

use App\Repository\OpenAiKeyRepository;

/** The instance's encrypted keys, in memory: one slot per customer id, null being the standalone instance. */
final class InMemoryOpenAiKeyRepository implements OpenAiKeyRepository
{
    /** @var array<string, string> */
    public array $rows = [];

    public function findEncrypted(?string $customerId = null): ?string
    {
        return $this->rows[self::slot($customerId)] ?? null;
    }

    public function saveEncrypted(string $encrypted, ?string $customerId = null): void
    {
        $this->rows[self::slot($customerId)] = $encrypted;
    }

    public function clear(?string $customerId = null): void
    {
        unset($this->rows[self::slot($customerId)]);
    }

    public function all(): array
    {
        $all = [];
        foreach ($this->rows as $slot => $encrypted) {
            $all[] = ['customerId' => '' === $slot ? null : $slot, 'encrypted' => $encrypted];
        }

        return $all;
    }

    private static function slot(?string $customerId): string
    {
        return $customerId ?? '';
    }
}
