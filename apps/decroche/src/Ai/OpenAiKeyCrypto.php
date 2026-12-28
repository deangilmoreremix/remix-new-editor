<?php

declare(strict_types=1);

namespace App\Ai;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * AES-256-GCM for stored OpenAI keys. The payload is base64(nonce (12 random bytes) . ciphertext . tag (16 bytes)).
 *
 * Keys are base64 of exactly 32 bytes. The primary one (SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY, else OPENAI_ENCRYPTION_KEY)
 * encrypts and decrypts; OPENAI_ENCRYPTION_KEY_PREVIOUS (a comma-separated list) is only ever tried when decrypting, so a key
 * can be rotated without losing what is stored: set the new key as primary, move the old one to PREVIOUS, run
 * `app:openai-key:rotate`, then drop PREVIOUS.
 *
 * Without a usable primary key nothing is encrypted and the operations say why, instead of writing a key that could not be
 * read back. Messages never contain key material.
 */
final class OpenAiKeyCrypto
{
    private const NONCE = 12;
    private const TAG = 16;

    private ?string $key = null;

    /** @var list<string> raw 32-byte keys, decrypt only */
    private array $previous = [];

    private ?string $error = null;

    public function __construct(
        #[Autowire(env: 'SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY')]
        ?string $smartsalesKey = null,
        #[Autowire(env: 'OPENAI_ENCRYPTION_KEY')]
        ?string $legacyKey = null,
        #[Autowire(env: 'OPENAI_ENCRYPTION_KEY_PREVIOUS')]
        ?string $previousKeys = null,
    ) {
        $encoded = '' !== trim($smartsalesKey ?? '') ? trim($smartsalesKey ?? '') : trim($legacyKey ?? '');
        if ('' === $encoded) {
            $this->error = 'OPENAI_ENCRYPTION_KEY is not set. Set it to the base64 of 32 bytes to save a key in settings.';
        } else {
            $key = self::decodeKey($encoded);
            if (null === $key) {
                $this->error = 'OPENAI_ENCRYPTION_KEY must be the base64 of exactly 32 bytes.';
            } else {
                $this->key = $key;
            }
        }

        foreach (explode(',', $previousKeys ?? '') as $candidate) {
            $candidate = trim($candidate);
            if ('' === $candidate) {
                continue;
            }
            $old = self::decodeKey($candidate);
            if (null === $old) {
                $this->error ??= 'OPENAI_ENCRYPTION_KEY_PREVIOUS must be a comma-separated list of the base64 of exactly 32 bytes.';
                continue;
            }
            $this->previous[] = $old;
        }
    }

    public function isAvailable(): bool
    {
        return null !== $this->key;
    }

    public function error(): ?string
    {
        return $this->error;
    }

    public function encrypt(string $plain): string
    {
        $key = $this->primary();

        $nonce = random_bytes(self::NONCE);
        $tag = '';
        $ciphertext = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag, '', self::TAG);
        if (false === $ciphertext || self::TAG !== \strlen($tag)) {
            throw new OpenAiKeyException('The OpenAI key could not be encrypted.');
        }

        return base64_encode($nonce.$ciphertext.$tag);
    }

    /** Tries the primary key, then each previous one. */
    public function decrypt(string $encoded): string
    {
        $this->primary();

        return $this->decryptWith($encoded, [$this->key, ...$this->previous]) ?? throw new OpenAiKeyException('The stored OpenAI key could not be read.');
    }

    /** True when this value is readable under the primary key (nothing to rotate). */
    public function isCurrent(string $encoded): bool
    {
        if (null === $this->key) {
            return false;
        }
        try {
            return null !== $this->decryptWith($encoded, [$this->key]);
        } catch (OpenAiKeyException) {
            return false;
        }
    }

    /** Decrypts under any known key and encrypts again under the primary one. */
    public function reencrypt(string $encoded): string
    {
        return $this->encrypt($this->decrypt($encoded));
    }

    /**
     * Every raw key this instance knows, primary first, for ciphers of an older format (see TenantApiKeyStore).
     *
     * @return list<string>
     */
    public function rawKeys(): array
    {
        return null === $this->key ? [] : [$this->key, ...$this->previous];
    }

    /** @param list<string> $keys */
    private function decryptWith(string $encoded, array $keys): ?string
    {
        $raw = base64_decode($encoded, true);
        if (false === $raw || \strlen($raw) < self::NONCE + self::TAG + 1) {
            throw new OpenAiKeyException('The stored OpenAI key is not valid.');
        }

        $nonce = substr($raw, 0, self::NONCE);
        $tag = substr($raw, -self::TAG);
        $ciphertext = substr($raw, self::NONCE, -self::TAG);
        foreach ($keys as $key) {
            $plain = openssl_decrypt($ciphertext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag);
            if (false !== $plain) {
                return $plain;
            }
        }

        return null;
    }

    private function primary(): string
    {
        return $this->key ?? throw new OpenAiKeyException($this->error ?? 'OPENAI_ENCRYPTION_KEY is not set.');
    }

    private static function decodeKey(string $encoded): ?string
    {
        $key = base64_decode($encoded, true);

        return false !== $key && 32 === \strlen($key) ? $key : null;
    }
}
