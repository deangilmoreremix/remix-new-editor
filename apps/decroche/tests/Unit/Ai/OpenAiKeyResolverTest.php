<?php

declare(strict_types=1);

namespace App\Tests\Unit\Ai;

use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyException;
use App\Ai\OpenAiKeyResolver;
use App\Tests\Fake\FakeTenantCredentials;
use App\Tests\Fake\InMemoryOpenAiKeyRepository;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;

/**
 * Whose key a model call uses, in each provider mode: the standalone instance's, a tenant's (only theirs), or the platform's.
 */
final class OpenAiKeyResolverTest extends TestCase
{
    private const PLATFORM = 'sk-platform-0000000000';

    private InMemoryOpenAiKeyRepository $repository;
    private OpenAiKeyCrypto $crypto;
    private FakeTenantCredentials $tenants;

    /** @var list<string> */
    private array $logged = [];

    protected function setUp(): void
    {
        $this->repository = new InMemoryOpenAiKeyRepository();
        $this->crypto = new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(1));
        $this->tenants = new FakeTenantCredentials();
        $this->logged = [];
    }

    private function resolver(string $mode, string $platformKey = self::PLATFORM, ?OpenAiKeyCrypto $crypto = null): OpenAiKeyResolver
    {
        $logger = new class($this->logged) extends AbstractLogger {
            /** @param list<string> $sink */
            public function __construct(private array &$sink)
            {
            }

            public function log($level, string|\Stringable $message, array $context = []): void
            {
                $this->sink[] = $level.': '.$message.' '.json_encode(array_keys($context));
            }
        };

        return new OpenAiKeyResolver($this->repository, $crypto ?? $this->crypto, $mode, $platformKey, $logger, [$this->tenants]);
    }

    public function testByokUsesTheInstanceKeyAndNeverThePlatformKey(): void
    {
        $resolver = $this->resolver('byok');
        self::assertNull($resolver->effective(), 'No customer key: nothing is sent, the platform key is not a fallback.');

        $resolver->save('  "sk-customer-1111111111"  ');
        self::assertSame('sk-customer-1111111111', $resolver->effective());
        self::assertTrue($resolver->hasStored());

        $resolver->clear();
        self::assertNull($resolver->effective());
        self::assertFalse($resolver->hasStored());
    }

    public function testByokWithAnUnreadableKeyFailsClosedInsteadOfUsingThePlatformKey(): void
    {
        $this->repository->saveEncrypted((new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(9)))->encrypt('sk-customer-1111111111'));
        self::assertNull($this->resolver('byok')->effective(), 'Encrypted under a key we no longer have.');

        $this->repository->saveEncrypted('garbage');
        self::assertNull($this->resolver('byok')->effective(), 'Not a valid envelope.');

        $this->repository->clear();
        self::assertNull($this->resolver('byok', crypto: new OpenAiKeyCrypto(''))->effective(), 'No encryption key at all.');
        self::assertNotEmpty($this->logged, 'Unreadable keys are logged (without the key).');
    }

    public function testNeitherTheLogsNorTheErrorsEverContainTheKey(): void
    {
        $this->repository->saveEncrypted((new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(9)))->encrypt('sk-customer-1111111111'));
        $resolver = $this->resolver('byok');
        $resolver->effective();

        self::assertNotEmpty($this->logged);
        self::assertStringNotContainsString('sk-customer', implode("\n", $this->logged));
        self::assertStringNotContainsString(self::PLATFORM, implode("\n", $this->logged));

        try {
            $this->resolver('byok', crypto: new OpenAiKeyCrypto(''))->save('sk-customer-1111111111');
            self::fail('A key cannot be saved without an encryption key.');
        } catch (OpenAiKeyException $e) {
            self::assertStringNotContainsString('sk-customer', $e->getMessage());
        }
    }

    public function testPlatformModeUsesTheCustomerKeyThenThePlatformKey(): void
    {
        $resolver = $this->resolver('platform');
        self::assertSame(self::PLATFORM, $resolver->effective());

        $resolver->save('sk-customer-1111111111');
        self::assertSame('sk-customer-1111111111', $resolver->effective());

        self::assertNull($this->resolver('platform', '')->effective('other-customer'), 'An empty platform key is no key.');
        self::assertNull($this->resolver('platform', '  ')->effective('other-customer'));
    }

    public function testDisabledSendsNothingWhateverIsConfigured(): void
    {
        $resolver = $this->resolver('disabled');
        $resolver->save('sk-customer-1111111111');
        $this->tenants->current = 'alpha';
        $this->tenants->keys['alpha'] = 'sk-alpha-aaaaaaaaaaaa';

        self::assertNull($resolver->effective());
        self::assertSame('disabled', $resolver->mode());
    }

    public function testAnUnknownModeIsTreatedAsDisabled(): void
    {
        foreach (['', 'Platfrom', 'on', '1'] as $mode) {
            $this->repository->saveEncrypted($this->crypto->encrypt('sk-customer-1111111111'));
            self::assertNull($this->resolver($mode)->effective(), "mode '$mode'");
            self::assertSame('disabled', $this->resolver($mode)->mode());
        }
        // The mode is case-insensitive and trimmed.
        self::assertSame('sk-customer-1111111111', $this->resolver(' BYOK ')->effective());
    }

    public function testTwoUnrelatedTenantsResolveTheirOwnKeys(): void
    {
        $resolver = $this->resolver('byok');
        $this->tenants->keys = ['alpha' => 'sk-alpha-aaaaaaaaaaaa', 'beta' => 'sk-beta-bbbbbbbbbbbbb'];
        // The standalone instance has a key too: no tenant may ever get it.
        $this->repository->saveEncrypted($this->crypto->encrypt('sk-instance-iiiiiiiiii'));

        $this->tenants->current = 'alpha';
        self::assertSame('sk-alpha-aaaaaaaaaaaa', $resolver->effective());
        $this->tenants->current = 'beta';
        self::assertSame('sk-beta-bbbbbbbbbbbbb', $resolver->effective());

        // A tenant without a key gets none: not another tenant's, not the instance's, not the platform's.
        $this->tenants->current = 'gamma';
        self::assertNull($resolver->effective());
        self::assertNull($this->resolver('platform', '')->effective());

        // Outside any tenant (CLI, standalone) the instance's own key is used.
        $this->tenants->current = null;
        self::assertSame('sk-instance-iiiiiiiiii', $resolver->effective());
    }

    public function testATenantWhoseKeyCannotBeReadGetsNothingInByok(): void
    {
        $this->tenants->keys['alpha'] = 'sk-alpha-aaaaaaaaaaaa';
        $this->tenants->unreadable = ['alpha'];
        $this->tenants->current = 'alpha';

        self::assertNull($this->resolver('byok')->effective());
        self::assertSame(self::PLATFORM, $this->resolver('platform')->effective(), 'Platform mode is the one place the platform pays.');
    }

    public function testATenantSavesAndClearsItsOwnKeyNotTheInstances(): void
    {
        $resolver = $this->resolver('byok');
        $this->repository->saveEncrypted($this->crypto->encrypt('sk-instance-iiiiiiiiii'));
        $this->tenants->current = 'alpha';

        $resolver->save('sk-alpha-aaaaaaaaaaaa');
        self::assertSame(['alpha' => 'sk-alpha-aaaaaaaaaaaa'], $this->tenants->keys);
        self::assertTrue($resolver->hasStored());
        self::assertSame('••••aaaa', $resolver->masked());

        $resolver->clear();
        self::assertSame([], $this->tenants->keys);
        self::assertSame(['sk-instance-iiiiiiiiii'], [$this->crypto->decrypt((string) $this->repository->findEncrypted())], 'The instance row is untouched.');
    }

    public function testTheMaskShowsOnlyTheLastFourCharacters(): void
    {
        $resolver = $this->resolver('byok');
        self::assertNull($resolver->masked());

        $resolver->save('sk-proj-abcdefghijklmnopqrstuvwxyz1234');
        $mask = (string) $resolver->masked();

        self::assertSame('••••••••1234', $mask);
        self::assertStringNotContainsString('sk-', $mask);
        self::assertStringNotContainsString('proj', $mask);
        $resolver->save('sk-short-key-9999');
        self::assertSame('••••••••9999', $resolver->masked(), 'The same mask whatever the key length.');
    }

    public function testShortOrMalformedKeysAreRefused(): void
    {
        $resolver = $this->resolver('byok');
        foreach (['', '  ', 'short', "sk-has space-1234567", "sk-line\nbreak-1234567", str_repeat('k', 401)] as $bad) {
            try {
                $resolver->save($bad);
                self::fail('Refused: '.json_encode($bad));
            } catch (OpenAiKeyException) {
                self::addToAssertionCount(1);
            }
        }
        self::assertSame([], $this->repository->rows);
    }

    public function testAnExplicitCustomerIdAddressesItsOwnInstanceRow(): void
    {
        $resolver = $this->resolver('byok');
        $resolver->save('sk-acme-aaaaaaaaaaaa', 'acme');
        $resolver->save('sk-globex-bbbbbbbbbb', 'globex');

        self::assertSame('sk-acme-aaaaaaaaaaaa', $resolver->effective('acme'));
        self::assertSame('sk-globex-bbbbbbbbbb', $resolver->effective('globex'));
        self::assertNull($resolver->effective(), 'The standalone instance row is another slot.');
        self::assertNull($resolver->effective('initech'));

        $resolver->clear('acme');
        self::assertNull($resolver->effective('acme'));
        self::assertSame('sk-globex-bbbbbbbbbb', $resolver->effective('globex'));
    }

    public function testThePlatformKeyIsRecognisedSoItCanBeKeptOffOtherHosts(): void
    {
        $resolver = $this->resolver('byok');

        self::assertTrue($resolver->isPlatformKey(self::PLATFORM));
        self::assertFalse($resolver->isPlatformKey('sk-customer-1111111111'));
        self::assertFalse($this->resolver('byok', '')->isPlatformKey(''), 'An empty platform key matches nothing.');
    }
}
