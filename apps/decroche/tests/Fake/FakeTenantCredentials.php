<?php

declare(strict_types=1);

namespace App\Tests\Fake;

use App\Ai\OpenAiKeyCrypto;
use App\Ai\TenantCredentialProvider;

/** A multi-tenant key store in memory: whichever tenant is `$current` (null = none in context) sees only its own key. */
final class FakeTenantCredentials implements TenantCredentialProvider
{
    public ?string $current = null;

    /** @var array<string, string> tenant => plaintext key */
    public array $keys = [];

    /** @var list<string> tenants whose stored key cannot be read */
    public array $unreadable = [];

    public function active(): bool
    {
        return null !== $this->current;
    }

    public function key(): ?string
    {
        return null === $this->current || \in_array($this->current, $this->unreadable, true) ? null : ($this->keys[$this->current] ?? null);
    }

    public function hasKey(): bool
    {
        return null !== $this->current && isset($this->keys[$this->current]);
    }

    public function mask(): ?string
    {
        return $this->hasKey() ? '••••'.substr($this->keys[$this->current], -4) : null;
    }

    public function save(string $key): void
    {
        $this->keys[$this->current ?? throw new \LogicException('No tenant.')] = $key;
    }

    public function clear(): void
    {
        unset($this->keys[$this->current ?? '']);
    }

    public function reencryptAll(OpenAiKeyCrypto $crypto, bool $dryRun = false): array
    {
        return ['rotated' => 0, 'current' => \count($this->keys), 'failed' => 0];
    }
}
