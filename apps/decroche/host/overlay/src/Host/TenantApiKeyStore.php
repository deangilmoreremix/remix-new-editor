<?php

declare(strict_types=1);

namespace App\Host;

use Doctrine\ORM\EntityManagerInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Customer-managed keys (BYOK), per tenant, encrypted at rest with libsodium.
 *
 * Why this shape: the AI platform is configured with the platform key at container build time. A customer's key must not be
 * swapped into global environment variables (that would leak between tenants and requests). The platform's HTTP client is
 * decorated instead (see ByokHttpClient), so the key used for a request is the key of the tenant that request belongs to.
 *
 * Enabled only when SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY is a base64-encoded 32-byte value; without it, BYOK endpoints answer
 * "not configured" and the platform key is used for everyone.
 */
final class TenantApiKeyStore
{
    private const CIPHER = 'sodium_crypto_secretbox';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly HttpClientInterface $http,
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire('%env(default:smartsales_openai_key_encryption_key:SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY)%')]
        private readonly string $encryptionKey,
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire('%env(AI_BASE_URL)%')]
        private readonly string $baseUrl,
    ) {
    }

    public function supported(): bool
    {
        return 32 === strlen($this->keyBytes());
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
        if (strlen($key) < 20 || strlen($key) > 400 || preg_match('/[^\\x20-\\x7e]/', $key)) {
            throw new HostSsoException('key_malformed');
        }

        [$status, $provider] = $this->check($key);
        if ('invalid' === $status) {
            throw new HostSsoException('key_rejected');
        }

        $row = $this->find($tenant);
        $ciphertext = $this->seal($key);
        if (null === $row) {
            $row = new TenantApiKey($tenant, $ciphertext, $this->mask($key));
            $this->em->persist($row);
        } else {
            $row->ciphertext = $ciphertext;
            $row->mask = $this->mask($key);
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

    /** The plaintext key for this request's tenant, or null when the customer has none (the platform key is used). */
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
            ]);
            $code = $response->getStatusCode();
            if (200 === $code) {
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

    private function mask(string $key): string
    {
        return strlen($key) > 12
            ? substr($key, 0, 4).'…'.substr($key, -4)
            : '…'.substr($key, -2);
    }

    private function seal(string $plaintext): string
    {
        $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $cipher = sodium_crypto_secretbox($plaintext, $nonce, $this->keyBytes());

        return base64_encode($nonce.$cipher);
    }

    private function open(string $encoded): ?string
    {
        $raw = base64_decode($encoded, true);
        if (false === $raw || strlen($raw) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES) {
            return null;
        }
        $nonce = substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $plain = sodium_crypto_secretbox_open(substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), $nonce, $this->keyBytes());

        return false === $plain ? null : $plain;
    }

    private function keyBytes(): string
    {
        $decoded = base64_decode(trim($this->encryptionKey), true);

        return false === $decoded ? '' : $decoded;
    }

    public function cipherName(): string
    {
        return self::CIPHER;
    }
}
