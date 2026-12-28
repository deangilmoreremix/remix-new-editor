<?php

declare(strict_types=1);

namespace App\Ai;

use App\Repository\OpenAiKeyRepository;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/**
 * The credential a model call must use, and where it is kept.
 *
 * Modes (AI_PROVIDER_MODE; anything else is treated as "disabled", the safe reading of a typo):
 *  - byok:     the customer's own key only. AI_API_KEY is never a fallback, however the customer's key fails
 *              (missing, deleted, unreadable, wrong encryption key): that would silently bill the platform.
 *  - platform: the customer's key when there is one, else AI_API_KEY.
 *  - disabled: no provider request at all.
 *
 * Whose key: while a tenant is in context (TenantCredentialProvider::active(), the hosted multi-tenant app) only that tenant's
 * key counts: never another tenant's, never the instance's. Without a tenant (standalone install, CLI) the instance's
 * own key is used (encrypted, openai_key_settings; $customerId only selects a row explicitly, null = the instance's).
 *
 * The plaintext key leaves this class only through effective(), which feeds the HTTP client decorator. There is deliberately
 * no way to read it back for display: the UI shows masked().
 */
final class OpenAiKeyResolver
{
    /**
     * @param iterable<TenantCredentialProvider> $tenantProviders
     */
    public function __construct(
        private OpenAiKeyRepository $repository,
        private OpenAiKeyCrypto $crypto,
        #[Autowire(env: 'AI_PROVIDER_MODE')]
        private string $providerMode,
        #[Autowire(env: 'AI_API_KEY')]
        private string $envKey,
        private LoggerInterface $logger,
        #[AutowireIterator('app.ai.tenant_credentials')]
        private iterable $tenantProviders = [],
    ) {
    }

    public function mode(): string
    {
        $mode = strtolower(trim($this->providerMode));

        return \in_array($mode, ['byok', 'platform'], true) ? $mode : 'disabled';
    }

    public function providerMode(): string
    {
        return $this->mode();
    }

    /** The key a model request may carry, or null: it must then not be sent at all. */
    public function effective(?string $customerId = null): ?string
    {
        $mode = $this->mode();
        if ('disabled' === $mode) {
            return null;
        }

        $own = $this->ownKey($customerId);
        if (null !== $own) {
            return $own;
        }

        if ('platform' === $mode && '' !== trim($this->envKey)) {
            return trim($this->envKey);
        }

        // byok: a missing or unreadable customer credential disables the AI action, it does not create platform costs.
        return null;
    }

    /** True when this is AI_API_KEY (so the decorator can keep it away from destinations that may not carry a credential). */
    public function isPlatformKey(string $key): bool
    {
        return '' !== trim($this->envKey) && hash_equals(trim($this->envKey), $key);
    }

    public function hasStored(?string $customerId = null): bool
    {
        $tenant = $this->tenant($customerId);

        return null !== $tenant ? $tenant->hasKey() : null !== $this->repository->findEncrypted($customerId);
    }

    /** What the page may show of the saved key: bullets and its last four characters, never its length or start. */
    public function masked(?string $customerId = null): ?string
    {
        $tenant = $this->tenant($customerId);
        if (null !== $tenant) {
            return $tenant->mask();
        }

        $key = $this->instanceKey($customerId);

        return null === $key ? null : '••••••••'.substr($key, -4);
    }

    /** The provider answered 401 to this key: the current tenant's stored key is marked invalid (an instance key has no status to keep). */
    public function rejected(string $key): void
    {
        foreach ($this->tenantProviders as $provider) {
            if ($provider->active()) {
                if ($provider instanceof TenantCredentialStatus) {
                    $provider->markRejected($key);
                }

                return;
            }
        }
    }

    /** What the provider last said about the current tenant's key ('ok', 'invalid', 'unverified'), null when there is none to judge. */
    public function keyStatus(): ?string
    {
        foreach ($this->tenantProviders as $provider) {
            if ($provider->active()) {
                return $provider instanceof TenantCredentialStatus ? $provider->keyStatus() : null;
            }
        }

        return null;
    }

    public function save(string $raw, ?string $customerId = null): void
    {
        $key = trim($raw, " \t\n\r\"'");
        if (\strlen($key) < 8) {
            throw new OpenAiKeyException('The OpenAI key must be at least 8 characters long.');
        }
        if (\strlen($key) > 400 || 1 === preg_match('/[^\x21-\x7e]/', $key)) {
            throw new OpenAiKeyException('The OpenAI key contains characters a key never has.');
        }

        $tenant = $this->tenant($customerId);
        if (null !== $tenant) {
            $tenant->save($key);

            return;
        }

        if (null !== $this->crypto->error() && !$this->crypto->isAvailable()) {
            throw new OpenAiKeyException($this->crypto->error());
        }
        $this->repository->saveEncrypted($this->crypto->encrypt($key), $customerId);
    }

    public function clear(?string $customerId = null): void
    {
        $tenant = $this->tenant($customerId);
        if (null !== $tenant) {
            $tenant->clear();

            return;
        }
        $this->repository->clear($customerId);
    }

    public function encryptionError(): ?string
    {
        return $this->crypto->error();
    }

    /** The key of whoever the request is for, null when they have none (or it cannot be read). */
    private function ownKey(?string $customerId): ?string
    {
        $tenant = $this->tenant($customerId);
        if (null !== $tenant) {
            return $this->nonEmpty($tenant->key());
        }

        return $this->instanceKey($customerId);
    }

    private function instanceKey(?string $customerId): ?string
    {
        $encrypted = $this->repository->findEncrypted($customerId);
        if (null === $encrypted) {
            return null;
        }

        try {
            return $this->nonEmpty($this->crypto->decrypt($encrypted));
        } catch (OpenAiKeyException) {
            // The message names no key material; the stored value is not logged either.
            $this->logger->error('The stored OpenAI key cannot be read; it will not be used.');

            return null;
        }
    }

    /** An explicit customer id (tests, tooling) addresses the instance table directly and bypasses the tenant. */
    private function tenant(?string $customerId): ?TenantCredentialProvider
    {
        if (null !== $customerId) {
            return null;
        }
        foreach ($this->tenantProviders as $provider) {
            if ($provider->active()) {
                return $provider;
            }
        }

        return null;
    }

    private function nonEmpty(?string $key): ?string
    {
        return null === $key || '' === trim($key) ? null : $key;
    }
}
