<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;
use Symfony\Contracts\HttpClient\ResponseStreamInterface;

/**
 * The AI platform's HTTP client, with the customer's own key applied per request when they have one.
 *
 * The platform is configured with the platform key at container build time (config/packages/ai.yaml). This decorator is the
 * only place a customer key enters an outbound request: it reads the key of the tenant the request belongs to and sets the
 * Authorization header. Nothing global changes, two tenants never share a key, and a customer's failing key fails for that
 * customer only — it never silently falls back to the platform key (a null key means "no BYOK", which is the platform case).
 */
final class ByokHttpClient implements HttpClientInterface
{
    public function __construct(
        private readonly HttpClientInterface $inner,
        private readonly TenantApiKeyStore $keys,
    ) {
    }

    public function request(string $method, string $url, array $options = []): ResponseInterface
    {
        $tenant = TenantContext::current();
        if (null !== $tenant && $this->keys->supported()) {
            $key = $this->keys->reveal($tenant);
            if (null !== $key && '' !== $key) {
                $options['headers'] = array_merge($options['headers'] ?? [], ['Authorization' => 'Bearer '.$key]);
            }
        }

        return $this->inner->request($method, $url, $options);
    }

    public function stream($responses, ?float $timeout = null): ResponseStreamInterface
    {
        return $this->inner->stream($responses, $timeout);
    }

    public function withOptions(array $options): static
    {
        return new self($this->inner->withOptions($options), $this->keys);
    }
}
