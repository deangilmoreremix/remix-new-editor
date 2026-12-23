<?php

declare(strict_types=1);

namespace App\Host;

use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyException;
use App\Ai\TenantCredentialProvider;
use App\Ai\TenantCredentialStatus;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Customer-managed keys (BYOK), per tenant, encrypted at rest.
 *
 * Why this shape: the AI platform is configured with the platform key at container build time. A customer's key must not be
 * swapped into global environment variables (that would leak between tenants and requests). The platform's HTTP client is
 * decorated instead (App\Ai\OpenAiKeyAuthClient), which asks OpenAiKeyResolver for the key and gets it from here while a
 * tenant is in context: that tenant's key and no other, with no fallback to another tenant's or the instance's key.
 *
 * One cipher for every stored key: App\Ai\OpenAiKeyCrypto (AES-256-GCM, authenticated, random 12-byte nonce, 16-byte tag), so
 * the instance row and the tenant rows share their key management and rotation (OPENAI_ENCRYPTION_KEY_PREVIOUS,
 * `app:openai-key:rotate`). Rows written by the first host release used libsodium secretbox (base64(24-byte nonce . MAC .
 * ciphertext)); they are still read, under any known key, and rewritten as AES-GCM by the rotate command. Both are
 * authenticated, so a tampered row is rejected rather than decrypted to garbage.
 *
 * Enabled only when an encryption key is configured (SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY, else OPENAI_ENCRYPTION_KEY);
 * without it, BYOK endpoints answer "not configured" and nothing is stored or sent.
 */
final class TenantApiKeyStore implements TenantCredentialProvider, TenantCredentialStatus
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly HttpClientInterface $http,
        private readonly OpenAiKeyCrypto $crypto,
        #[Autowire('%env(AI_BASE_URL)%')]
        private readonly string $baseUrl,
    ) {
    }

    public function supported(): bool
    {
        return $this->crypto->isAvailable();
    }

    /** A tenant is in context: this store, and only this tenant's row, answers for the request. */
    public function active(): bool
    {
        return null !== TenantContext::current();
    }

    public function key(): ?string
    {
        $tenant = TenantContext::current();

        return null === $tenant ? null : $this->reveal($tenant);
    }

    public function hasKey(): bool
    {
        $tenant = TenantContext::current();

        return null !== $tenant && null !== $this->find($tenant);
    }

    public function mask(): ?string
    {
        $tenant = TenantContext::current();

        return null === $tenant ? null : $this->find($tenant)?->mask;
    }

    public function keyStatus(): ?string
    {
        $tenant = TenantContext::current();

        return null === $tenant ? null : $this->find($tenant)?->status;
    }

    /**
     * The provider answered 401 to a request this tenant made with `$key`: show the key as invalid. Only when that key is still the
     * stored one (a replacement saved while the request was in flight is not condemned for its predecessor's failure).
     */
    public function markRejected(#[\SensitiveParameter] string $key): void
    {
        $tenant = TenantContext::current();
        $row = null === $tenant ? null : $this->find($tenant);
        if (null === $row || $this->open($row->ciphertext) !== $key) {
            return;
        }
        $row->mark('invalid', $row->provider ?? $this->providerName());
        $this->em->flush();
    }

    public function save(string $key): void
    {
        $tenant = TenantContext::current() ?? throw new OpenAiKeyException('No account is signed in.');
        try {
            $this->store($tenant, $key);
        } catch (HostSsoException $e) {
            throw new OpenAiKeyException(match ($e->reason) {
                'key_rejected' => 'The provider rejected this key.',
                'byok_not_configured' => 'Saving keys is not configured on this server.',
                default => 'This is not a valid OpenAI key.',
            }, previous: $e);
        }
    }

    public function clear(): void
    {
        $tenant = TenantContext::current();
        if (null !== $tenant) {
            $this->forget($tenant);
        }
    }

    public function reencryptAll(OpenAiKeyCrypto $crypto, bool $dryRun = false): array
    {
        $rotated = $current = $failed = 0;
        foreach ($this->em->getRepository(TenantApiKey::class)->findAll() as $row) {
            if ($crypto->isCurrent($row->ciphertext)) {
                ++$current;
                continue;
            }
            $plain = $this->open($row->ciphertext);
            if (null === $plain) {
                ++$failed;
                continue;
            }
            if (!$dryRun) {
                $row->ciphertext = $crypto->encrypt($plain);
            }
            ++$rotated;
        }
        if ($rotated > 0 && !$dryRun) {
            $this->em->flush();
        }

        return ['rotated' => $rotated, 'current' => $current, 'failed' => $failed];
    }

    /** @return array{configured:bool,supported:bool,mask:?string,status:?string,provider:?string,checkedAt:?string} */
    public function status(Tenant $tenant): array
    {
        $row = $this->find($tenant);

        return [
            'configured' => null !== $row,
            'supported' => $this->supported(),
            'mask' => $row?->mask,
            'status' => $row?->status,
            'provider' => $row?->provider ?? 'openai',
            'checkedAt' => $row?->checkedAt?->format(\DateTimeInterface::ATOM),
        ];
    }

    /** Validates then stores (or replaces) the tenant's key. Returns the status array; throws on an invalid key. */
    public function store(Tenant $tenant, string $plaintextKey): array
    {
        if (!$this->supported()) {
            throw new HostSsoException('byok_not_configured');
        }
        $key = trim($plaintextKey);
        if (strlen($key) < 20 || strlen($key) > 400 || preg_match('/[^\x21-\x7e]/', $key)) {
            throw new HostSsoException('key_malformed');
        }

        [$status, $provider] = $this->check($key);
        if ('invalid' === $status) {
            throw new HostSsoException('key_rejected');
        }

        $row = $this->find($tenant);
        $ciphertext = $this->crypto->encrypt($key);
        if (null === $row) {
            $row = new TenantApiKey($tenant, $ciphertext, $this->maskOf($key));
            $this->em->persist($row);
        } else {
            $row->ciphertext = $ciphertext;
            $row->mask = $this->maskOf($key);
        }
        $row->mark($status, $provider);
        $this->em->flush();

        return $this->status($tenant);
    }

    public function forget(Tenant $tenant): void
    {
        $row = $this->find($tenant);
        if (null !== $row) {
            $this->em->remove($row);
            $this->em->flush();
        }
    }

    /**
     * The plaintext key of THIS tenant, or null when it has none or the stored one cannot be read. Only the HTTP client
     * decorator ends up here (through key()); no endpoint, template or log returns it.
     */
    public function reveal(Tenant $tenant): ?string
    {
        if (!$this->supported()) {
            return null;
        }
        $row = $this->find($tenant);

        return null === $row ? null : $this->open($row->ciphertext);
    }

    private function find(Tenant $tenant): ?TenantApiKey
    {
        return $this->em->getRepository(TenantApiKey::class)->findOneBy(['tenant' => $tenant]);
    }

    /** @return array{0:string,1:?string} status, provider */
    private function check(string $key): array
    {
        try {
            $response = $this->http->request('GET', rtrim($this->baseUrl, '/').'/models', [
                'headers' => ['Authorization' => 'Bearer '.$key],
                // GET /models only lists the provider's models; a slow provider must not hold the request open for 20 s.
                'timeout' => 5,
                'max_duration' => 8,
                // The key goes to the configured provider only: a redirect must not carry it anywhere else.
                'max_redirects' => 0,
            ]);
            $code = $response->getStatusCode();
            if (200 === $code) {
                // A 200 that is not the provider's JSON (a captive portal, a gateway's HTML page) confirms nothing about the key.
                $response->toArray(false);

                return ['ok', $this->providerName()];
            }
            if (401 === $code || 403 === $code) {
                return ['invalid', $this->providerName()];
            }

            return ['unverified', $this->providerName()];
        } catch (\Throwable) {
            return ['unverified', $this->providerName()];
        }
    }

    private function providerName(): string
    {
        $host = parse_url($this->baseUrl, PHP_URL_HOST);

        return is_string($host) && '' !== $host ? $host : 'openai';
    }

    /** Only the last four characters: neither the provider's prefix nor the key's length is shown. */
    private function maskOf(string $key): string
    {
        return '••••'.substr($key, -4);
    }

    /** AES-256-GCM (OpenAiKeyCrypto), else the first release's libsodium secretbox, under any known key. */
    private function open(string $encoded): ?string
    {
        try {
            return $this->crypto->decrypt($encoded);
        } catch (OpenAiKeyException) {
            // not AES-GCM under any known key: maybe the legacy format
        }

        $raw = base64_decode($encoded, true);
        if (false === $raw || strlen($raw) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES) {
            return null;
        }
        $nonce = substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        foreach ($this->crypto->rawKeys() as $key) {
            $plain = sodium_crypto_secretbox_open(substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), $nonce, $key);
            if (false !== $plain) {
                return $plain;
            }
        }

        return null;
    }
}
