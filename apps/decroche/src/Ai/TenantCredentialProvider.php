<?php

declare(strict_types=1);

namespace App\Ai;

use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/**
 * Where a multi-tenant host keeps each customer's model credential.
 *
 * The standalone app has no implementation: the instance key (OpenAiKeyResolver's own table) is then the only credential.
 * The SmartSales host layer (host/overlay) provides one; while a tenant is in context, that tenant's key is the ONLY
 * credential that can be used for the request: never another tenant's, never the instance's.
 */
#[AutoconfigureTag('app.ai.tenant_credentials')]
interface TenantCredentialProvider
{
    /** True while a tenant is in context (a signed-in customer's request); false for the CLI and a standalone install. */
    public function active(): bool;

    /** The current tenant's plaintext key; null when it has none, or when the stored one cannot be read. */
    public function key(): ?string;

    public function hasKey(): bool;

    /** Display mask of the current tenant's key (never the key itself). */
    public function mask(): ?string;

    /** @throws OpenAiKeyException when the key is malformed, rejected by the provider, or cannot be encrypted */
    public function save(string $key): void;

    public function clear(): void;

    /**
     * Re-encrypts every tenant key under the primary encryption key.
     *
     * @return array{rotated: int, current: int, failed: int}
     */
    public function reencryptAll(OpenAiKeyCrypto $crypto, bool $dryRun = false): array;
}
