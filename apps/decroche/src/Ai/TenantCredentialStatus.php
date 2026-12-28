<?php

declare(strict_types=1);

namespace App\Ai;

/**
 * Optional companion of TenantCredentialProvider: a store that also remembers whether the provider accepted the key, so that a key
 * the provider answered 401 to is shown as invalid (in Settings and in the SmartVideo studio) rather than "saved".
 */
interface TenantCredentialStatus
{
    /** The provider refused this exact key (401) while the current tenant was in context. A key that was replaced meanwhile is left alone. */
    public function markRejected(string $key): void;

    /** 'ok' | 'invalid' | 'unverified' | null (no key) for the current tenant. */
    public function keyStatus(): ?string;
}
