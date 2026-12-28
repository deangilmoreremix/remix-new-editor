<?php

declare(strict_types=1);

namespace App\Tests\Unit\Ai;

use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** AES-256-GCM for the stored key: layout, authentication, wrong/missing/invalid keys and rotation. */
final class OpenAiKeyCryptoTest extends TestCase
{
    private const SECRET = 'sk-test-1234567890abcdef';

    public static function key(int $seed = 1): string
    {
        return base64_encode(str_repeat(\chr($seed), 32));
    }

    public function testItRoundTripsAndUsesTheDocumentedLayout(): void
    {
        $crypto = new OpenAiKeyCrypto(self::key(1));
        $payload = $crypto->encrypt(self::SECRET);

        self::assertTrue($crypto->isAvailable());
        self::assertNull($crypto->error());
        self::assertSame(self::SECRET, $crypto->decrypt($payload));
        self::assertStringNotContainsString(self::SECRET, $payload);

        // base64(12-byte nonce . ciphertext . 16-byte tag): GCM is a stream mode, so the ciphertext is as long as the key.
        $raw = base64_decode($payload, true);
        self::assertSame(12 + \strlen(self::SECRET) + 16, \strlen($raw));
    }

    public function testEveryEncryptionUsesAFreshNonce(): void
    {
        $crypto = new OpenAiKeyCrypto(self::key(1));
        $nonces = [];
        for ($i = 0; $i < 20; ++$i) {
            $nonces[substr((string) base64_decode($crypto->encrypt(self::SECRET), true), 0, 12)] = true;
        }

        self::assertCount(20, $nonces, 'A repeated nonce under one key breaks GCM.');
    }

    #[DataProvider('tamperedPositions')]
    public function testAnyTamperedByteIsRejected(string $part): void
    {
        $crypto = new OpenAiKeyCrypto(self::key(1));
        $raw = (string) base64_decode($crypto->encrypt(self::SECRET), true);
        $at = match ($part) {
            'nonce' => 3,
            'ciphertext' => 12 + 4,
            'tag' => \strlen($raw) - 2,
        };
        $raw[$at] = \chr(\ord($raw[$at]) ^ 0x01);

        $this->expectException(OpenAiKeyException::class);
        $crypto->decrypt(base64_encode($raw));
    }

    /** @return iterable<string, array{string}> */
    public static function tamperedPositions(): iterable
    {
        yield 'nonce' => ['nonce'];
        yield 'ciphertext' => ['ciphertext'];
        yield 'tag' => ['tag'];
    }

    #[DataProvider('unreadableValues')]
    public function testTruncatedOrForeignValuesAreRejected(string $value): void
    {
        $this->expectException(OpenAiKeyException::class);
        (new OpenAiKeyCrypto(self::key(1)))->decrypt($value);
    }

    /** @return iterable<string, array{string}> */
    public static function unreadableValues(): iterable
    {
        yield 'empty' => [''];
        yield 'not base64' => ['***not base64***'];
        yield 'shorter than nonce and tag' => [base64_encode(str_repeat('a', 20))];
        yield 'nonce and tag, no ciphertext' => [base64_encode(str_repeat('a', 28))];
        yield 'plaintext key stored by mistake' => ['sk-test-1234567890abcdef'];
    }

    public function testATruncatedPayloadIsRejected(): void
    {
        $crypto = new OpenAiKeyCrypto(self::key(1));
        $raw = (string) base64_decode($crypto->encrypt(self::SECRET), true);

        $this->expectException(OpenAiKeyException::class);
        $crypto->decrypt(base64_encode(substr($raw, 0, -5)));
    }

    public function testAnotherKeyCannotReadIt(): void
    {
        $payload = (new OpenAiKeyCrypto(self::key(1)))->encrypt(self::SECRET);

        $this->expectException(OpenAiKeyException::class);
        (new OpenAiKeyCrypto(self::key(2)))->decrypt($payload);
    }

    #[DataProvider('invalidKeys')]
    public function testAnEmptyOrInvalidKeyEncryptsNothing(?string $smartsales, ?string $legacy, string $messagePart): void
    {
        $crypto = new OpenAiKeyCrypto($smartsales, $legacy);

        self::assertFalse($crypto->isAvailable());
        self::assertStringContainsString($messagePart, (string) $crypto->error());
        try {
            $crypto->encrypt(self::SECRET);
            self::fail('Nothing may be encrypted without a valid key.');
        } catch (OpenAiKeyException $e) {
            self::assertStringContainsString($messagePart, $e->getMessage());
        }
        try {
            $crypto->decrypt('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
            self::fail('Nothing may be decrypted without a valid key.');
        } catch (OpenAiKeyException) {
            self::addToAssertionCount(1);
        }
    }

    /** @return iterable<string, array{?string, ?string, string}> */
    public static function invalidKeys(): iterable
    {
        yield 'null' => [null, null, 'is not set'];
        yield 'empty' => ['', '', 'is not set'];
        yield 'blank' => ['   ', ' ', 'is not set'];
        yield 'not base64' => ['!!!not-base64!!!', null, 'exactly 32 bytes'];
        yield '16 bytes' => [base64_encode(str_repeat('a', 16)), null, 'exactly 32 bytes'];
        yield '33 bytes' => [base64_encode(str_repeat('a', 33)), null, 'exactly 32 bytes'];
        yield 'legacy variable, bad' => ['', 'short', 'exactly 32 bytes'];
    }

    public function testTheErrorNeverContainsKeyMaterial(): void
    {
        $bad = base64_encode(str_repeat('s', 20));
        $crypto = new OpenAiKeyCrypto($bad);

        self::assertStringNotContainsString($bad, (string) $crypto->error());
    }

    public function testTheSmartSalesVariableWinsOverTheLegacyOne(): void
    {
        $payload = (new OpenAiKeyCrypto(self::key(1)))->encrypt(self::SECRET);

        self::assertSame(self::SECRET, (new OpenAiKeyCrypto(self::key(1), self::key(2)))->decrypt($payload));
        self::assertSame(self::SECRET, (new OpenAiKeyCrypto('', self::key(1)))->decrypt($payload), 'The legacy variable is the fallback.');
    }

    public function testPreviousKeysOnlyDecrypt(): void
    {
        $old = (new OpenAiKeyCrypto(self::key(1)))->encrypt(self::SECRET);
        $rotating = new OpenAiKeyCrypto(self::key(2), null, self::key(1).', '.self::key(3));

        self::assertSame(self::SECRET, $rotating->decrypt($old));
        self::assertFalse($rotating->isCurrent($old));

        // New writes always use the primary key: the previous one cannot read them.
        $fresh = $rotating->encrypt(self::SECRET);
        self::assertTrue($rotating->isCurrent($fresh));
        $this->expectException(OpenAiKeyException::class);
        (new OpenAiKeyCrypto(self::key(1)))->decrypt($fresh);
    }

    public function testReencryptMovesAValueToThePrimaryKey(): void
    {
        $old = (new OpenAiKeyCrypto(self::key(1)))->encrypt(self::SECRET);
        $rotating = new OpenAiKeyCrypto(self::key(2), null, self::key(1));

        $new = $rotating->reencrypt($old);

        self::assertNotSame($old, $new);
        self::assertTrue($rotating->isCurrent($new));
        // After the previous key is dropped, it still reads.
        self::assertSame(self::SECRET, (new OpenAiKeyCrypto(self::key(2)))->decrypt($new));
    }

    public function testAValueNoKnownKeyReadsCannotBeRotated(): void
    {
        $foreign = (new OpenAiKeyCrypto(self::key(9)))->encrypt(self::SECRET);
        $rotating = new OpenAiKeyCrypto(self::key(2), null, self::key(1));

        self::assertFalse($rotating->isCurrent($foreign));
        $this->expectException(OpenAiKeyException::class);
        $rotating->reencrypt($foreign);
    }

    public function testABadPreviousKeyIsReportedAndNeverUsed(): void
    {
        $crypto = new OpenAiKeyCrypto(self::key(1), null, 'nope, '.self::key(2));

        self::assertTrue($crypto->isAvailable(), 'The primary key still works.');
        self::assertStringContainsString('OPENAI_ENCRYPTION_KEY_PREVIOUS', (string) $crypto->error());
        self::assertCount(2, $crypto->rawKeys(), 'Only the valid previous key is kept.');
    }
}
