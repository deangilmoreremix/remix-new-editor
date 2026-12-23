<?php

declare(strict_types=1);

namespace App\Repository;

/**
 * One encrypted OpenAI key per customer/workspace. id 1 with null customer_id preserves
 * standalone-installation compatibility (single company instance).
 */
interface OpenAiKeyRepository
{
    public function findEncrypted(?string $customerId = null): ?string;

    public function saveEncrypted(string $encrypted, ?string $customerId = null): void;

    public function clear(?string $customerId = null): void;

    /** @return list<array{customerId: ?string, encrypted: string}> every stored row, for key rotation */
    public function all(): array;
}
