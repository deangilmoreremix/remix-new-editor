<?php

declare(strict_types=1);

namespace App\Ai;

use Symfony\Contracts\Service\ResetInterface;

/**
 * What went wrong with the model provider during THIS request, in terms a customer can act on, as seen by the one place that
 * knows (OpenAiKeyAuthClient). It lets the page say "your OpenAI key was refused" instead of "the model is unreachable", and it
 * stops the rest of the request from sending a key the provider has just refused. It lives for one request (kernel.reset) and
 * never holds a key: a rejected key is remembered only as a hash.
 */
final class ProviderProblem implements ResetInterface
{
    public const KEY_MISSING = 'key_missing';
    public const DISABLED = 'disabled';
    public const KEY_REJECTED = 'key_rejected';
    public const RATE_LIMITED = 'rate_limited';

    private ?string $kind = null;
    private ?int $retryAfter = null;

    /** @var array<string, true> sha256 of the keys the provider refused during this request */
    private array $rejected = [];

    public function record(string $kind, ?int $retryAfter = null): void
    {
        $this->kind = $kind;
        $this->retryAfter = $retryAfter;
    }

    public function kind(): ?string
    {
        return $this->kind;
    }

    public function retryAfter(): ?int
    {
        return $this->retryAfter;
    }

    public function reject(string $keyHash): void
    {
        $this->rejected[$keyHash] = true;
    }

    public function isRejected(string $keyHash): bool
    {
        return isset($this->rejected[$keyHash]);
    }

    public function reset(): void
    {
        $this->kind = null;
        $this->retryAfter = null;
        $this->rejected = [];
    }
}
