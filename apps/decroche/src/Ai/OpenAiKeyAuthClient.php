<?php

declare(strict_types=1);

namespace App\Ai;

use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\AsDecorator;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireDecorated;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;
use Symfony\Contracts\HttpClient\ResponseStreamInterface;

/**
 * The HTTP client of the model platform (`ai.http_client`), and the ONE place a model credential enters a request.
 *
 * config/packages/ai.yaml gives the platform AI_API_KEY, which Symfony AI sets as `auth_bearer` on every request. This
 * decorator replaces it with the credential OpenAiKeyResolver says the request may use (the signed-in tenant's, the
 * instance's, or AI_API_KEY in platform mode) and keeps it from reaching anyone else:
 *
 *  - The credential is attached only when the final URL (resolved against base_uri) is https and its host is AI_BASE_URL's host
 *    or listed in AI_ALLOWED_CREDENTIAL_HOSTS. Any other destination never gets it, and the platform key the platform put
 *    there is removed from a request that would not be allowed to carry it (an http:// URL, say).
 *  - A request that carries it is sent with max_redirects = 0, so a redirect cannot forward it elsewhere.
 *  - When there is no credential to send (mode disabled, byok without a usable customer key) the request is refused with
 *    a ModelException before anything touches the network: failing closed, never falling back to the platform key.
 *
 * Headers a caller gave for some unrelated provider are left alone.
 *
 * What the provider says back is watched (never read: the body is not touched) so that a failure is told to the customer as what it
 * is and does not turn into a storm of identical requests:
 *  - 401: the key is marked invalid for its tenant, and the rest of the request does not send it again;
 *  - 429: the key rests for Retry-After seconds (default 20, at most 120): requests with that same key are refused locally until
 *    then. Another customer's key is another cache entry, so it is never affected.
 * A rejected or resting key is identified by its hash only.
 */
#[AsDecorator('ai.http_client')]
final class OpenAiKeyAuthClient implements HttpClientInterface
{
    /** @var list<string> */
    private array $approvedHosts;

    public function __construct(
        #[AutowireDecorated]
        private readonly HttpClientInterface $inner,
        private readonly OpenAiKeyResolver $resolver,
        #[Autowire(env: 'AI_BASE_URL')]
        string $baseUrl = '',
        #[Autowire(env: 'AI_ALLOWED_CREDENTIAL_HOSTS')]
        string $allowedHosts = '',
        private readonly ?string $baseUri = null,
        ?array $approvedHosts = null,
        private readonly ?ProviderProblem $problem = null,
        #[Autowire(service: 'cache.app')]
        private readonly ?CacheItemPoolInterface $cache = null,
    ) {
        $this->approvedHosts = $approvedHosts ?? self::hosts($baseUrl, $allowedHosts);
    }

    /** @return list<string> */
    public function approvedHosts(): array
    {
        return $this->approvedHosts;
    }

    public function request(string $method, string $url, array $options = []): ResponseInterface
    {
        // Symfony AI streams through an EventSourceHttpClient, which answers a dropped connection by waiting ten seconds and sending the
        // same request again with a Last-Event-ID header, then splices the new answer onto the half sentence already read. A model
        // answer cannot be resumed: that second request would only be billed again and the stored line would be corrupt. Refuse it.
        foreach (\is_array($options['headers'] ?? null) ? array_keys($options['headers']) : [] as $name) {
            if (\is_string($name) && 'last-event-id' === strtolower($name)) {
                throw new ModelException('The provider connection dropped in the middle of an answer; a model answer is not resumed or sent again.');
            }
        }

        $target = CredentialUrl::resolveTarget($url, $options['base_uri'] ?? $this->baseUri);

        if (null !== $target && 'https' === $target['scheme'] && \in_array($target['host'], $this->approvedHosts, true)) {
            $options = $this->withCredential($options);
        } else {
            $options = $this->withoutPlatformKey($options);
        }

        return $this->inner->request($method, $url, $options);
    }

    public function stream(ResponseInterface|iterable $responses, ?float $timeout = null): ResponseStreamInterface
    {
        // The responses already exist: their credential was decided when each request was made.
        return $this->inner->stream($responses, $timeout);
    }

    public function withOptions(array $options): static
    {
        $baseUri = $options['base_uri'] ?? $this->baseUri;

        return new self($this->inner->withOptions($options), $this->resolver, '', '', \is_string($baseUri) ? $baseUri : (null === $baseUri ? null : (string) $baseUri), $this->approvedHosts, $this->problem, $this->cache);
    }

    /** @param array<string, mixed> $options */
    private function withCredential(array $options): array
    {
        $key = $this->resolver->effective();
        if (null === $key) {
            $disabled = 'disabled' === $this->resolver->mode();
            $this->problem?->record($disabled ? ProviderProblem::DISABLED : ProviderProblem::KEY_MISSING);

            throw new ModelException($disabled
                ? 'AI is disabled on this instance.'
                : 'AI is not available: no OpenAI key is configured for this account. Add one in Settings.');
        }
        $hash = hash('sha256', $key);
        if (true === $this->problem?->isRejected($hash)) {
            $this->problem->record(ProviderProblem::KEY_REJECTED);

            throw new ModelException('The provider refused this OpenAI key a moment ago: not sending it again.');
        }
        if (null !== $wait = $this->resting($hash)) {
            $this->problem?->record(ProviderProblem::RATE_LIMITED, $wait);

            throw new ModelException(\sprintf('The provider is rate-limiting this OpenAI key: not sending anything for another %d s.', $wait));
        }

        unset($options['auth_basic'], $options['user']);
        if (isset($options['headers']) && \is_array($options['headers'])) {
            foreach ($options['headers'] as $name => $value) {
                $line = \is_string($name) ? $name : (\is_string($value) ? $value : '');
                if (str_starts_with(strtolower(ltrim($line)), 'authorization')) {
                    unset($options['headers'][$name]);
                }
            }
        }
        $options['auth_bearer'] = $key;
        $options['max_redirects'] = 0;
        $options['on_progress'] = $this->watch($key, $hash, \is_callable($options['on_progress'] ?? null) ? $options['on_progress'] : null);

        return $options;
    }

    /** Looks at the status line when it arrives (once per response); calls the caller's own progress callback after. */
    private function watch(#[\SensitiveParameter] string $key, string $hash, ?callable $next): \Closure
    {
        $seen = false;

        return function (int $downloaded, int $size, array $info) use ($key, $hash, $next, &$seen): void {
            $status = $info['http_code'] ?? 0;
            if (!$seen && \in_array($status, [401, 429], true)) {
                $seen = true;
                if (401 === $status) {
                    $this->problem?->reject($hash);
                    $this->problem?->record(ProviderProblem::KEY_REJECTED);
                    $this->resolver->rejected($key);
                } else {
                    $wait = self::retryAfter($info['response_headers'] ?? []);
                    $this->problem?->record(ProviderProblem::RATE_LIMITED, $wait);
                    $this->rest($hash, $wait);
                }
            }
            if (null !== $next) {
                $next($downloaded, $size, $info);
            }
        };
    }

    private function resting(string $hash): ?int
    {
        $until = $this->cache?->getItem('ai.rate_limited.'.$hash)->get();

        return \is_int($until) && $until > time() ? $until - time() : null;
    }

    private function rest(string $hash, int $seconds): void
    {
        if (null === $this->cache) {
            return;
        }
        $item = $this->cache->getItem('ai.rate_limited.'.$hash);
        $item->set(time() + $seconds)->expiresAfter($seconds);
        $this->cache->save($item);
    }

    /** @param list<string> $headers raw "name: value" lines */
    private static function retryAfter(array $headers): int
    {
        foreach ($headers as $line) {
            if (1 === preg_match('/^retry-after:\s*(.+?)\s*$/i', (string) $line, $m)) {
                $seconds = ctype_digit($m[1]) ? (int) $m[1] : (($at = strtotime($m[1])) ? $at - time() : 0);

                return max(1, min(120, $seconds ?: 20));
            }
        }

        return 20;
    }

    /** @param array<string, mixed> $options */
    private function withoutPlatformKey(array $options): array
    {
        if (isset($options['auth_bearer']) && \is_string($options['auth_bearer']) && $this->resolver->isPlatformKey($options['auth_bearer'])) {
            unset($options['auth_bearer']);
        }

        return $options;
    }

    /** @return list<string> */
    private static function hosts(string $baseUrl, string $allowed): array
    {
        $hosts = [];
        $base = parse_url(trim($baseUrl), PHP_URL_HOST);
        if (\is_string($base) && '' !== $base) {
            $hosts[] = strtolower(rtrim($base, '.'));
        }
        foreach (explode(',', $allowed) as $host) {
            $host = strtolower(rtrim(trim($host), '.'));
            if ('' !== $host && 1 === preg_match('/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/', $host)) {
                $hosts[] = $host;
            }
        }

        return array_values(array_unique($hosts));
    }
}
