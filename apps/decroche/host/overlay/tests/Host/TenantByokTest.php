<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Ai\ModelException;
use App\Ai\OpenAiKeyAuthClient;
use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyException;
use App\Ai\OpenAiKeyResolver;
use App\Host\HostSsoException;
use App\Host\Tenant;
use App\Host\TenantApiKey;
use App\Host\TenantApiKeyStore;
use App\Host\TenantContext;
use App\Host\TenantProvisioner;
use App\Tests\Functional\FunctionalTestCase;
use App\Tests\Fake\InMemoryOpenAiKeyRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * Per-customer BYOK on one deployment: two unrelated tenants each resolve their own key, never each other's, never the instance's
 * or the platform's; the stored ciphertext is AES-GCM (and the first release's libsodium rows still read and rotate).
 *
 * Needs the patched tree (see host/README.md).
 */
final class TenantByokTest extends FunctionalTestCase
{
    private const ALPHA_KEY = 'sk-alpha-aaaaaaaaaaaaaaaaaaaaaaaa';
    private const BETA_KEY = 'sk-beta-bbbbbbbbbbbbbbbbbbbbbbbbb';
    private const PLATFORM = 'sk-platform-0000000000';
    private const INSTANCE = 'sk-instance-iiiiiiiiiiiiiiiiii';
    private const BASE = 'https://api.example-llm.test/v1';

    private Tenant $alpha;
    private Tenant $beta;
    private Tenant $gamma;
    private OpenAiKeyCrypto $crypto;
    private TenantApiKeyStore $store;
    private InMemoryOpenAiKeyRepository $instance;

    /** @var list<array{method: string, url: string, headers: array<string, mixed>}> */
    private array $validations = [];

    protected function setUp(): void
    {
        parent::setUp();
        TenantContext::clear();
        $provisioner = $this->service(TenantProvisioner::class);
        $this->alpha = $provisioner->provision('user_alpha', 'a@alpha.test', 'Alpha')->tenant ?? throw new \LogicException();
        $this->beta = $provisioner->provision('user_beta', 'b@beta.test', 'Beta')->tenant ?? throw new \LogicException();
        $this->gamma = $provisioner->provision('user_gamma', 'g@gamma.test', 'Gamma')->tenant ?? throw new \LogicException();

        $this->crypto = new OpenAiKeyCrypto(base64_encode(str_repeat("\x01", 32)));
        $http = new MockHttpClient(function (string $method, string $url, array $options): ResponseInterface {
            $this->validations[] = ['method' => $method, 'url' => $url, 'headers' => $options['normalized_headers'] ?? []];

            return new MockResponse('{}', ['http_code' => str_contains(json_encode($options['normalized_headers'] ?? []) ?: '', 'sk-rejected') ? 401 : 200]);
        });
        $this->store = new TenantApiKeyStore($this->service(EntityManagerInterface::class), $http, $this->crypto, self::BASE);
        $this->instance = new InMemoryOpenAiKeyRepository();
    }

    protected function tearDown(): void
    {
        TenantContext::clear();
        parent::tearDown();
    }

    private function resolver(string $mode = 'byok', ?OpenAiKeyCrypto $crypto = null): OpenAiKeyResolver
    {
        return new OpenAiKeyResolver($this->instance, $crypto ?? $this->crypto, $mode, self::PLATFORM, new NullLogger(), [$this->store]);
    }

    public function testTwoUnrelatedTenantsResolveDifferentKeysAndNeverTheInstancesOrThePlatforms(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        $this->store->store($this->beta, self::BETA_KEY);
        $this->instance->saveEncrypted($this->crypto->encrypt(self::INSTANCE));
        $resolver = $this->resolver();

        self::assertSame(self::ALPHA_KEY, TenantContext::runAs($this->alpha, fn () => $resolver->effective()));
        self::assertSame(self::BETA_KEY, TenantContext::runAs($this->beta, fn () => $resolver->effective()));
        self::assertNull(TenantContext::runAs($this->gamma, fn () => $resolver->effective()), 'No key of its own, so nothing: not alpha\'s, not the instance\'s, not the platform\'s.');
        self::assertNull(TenantContext::runAs($this->gamma, fn () => $this->resolver('byok')->effective()));
        self::assertSame(self::INSTANCE, $resolver->effective(), 'Outside any tenant the standalone path uses the instance key.');
    }

    public function testThroughTheDecoratedClientEachTenantSendsItsOwnKeyAndAKeylessOneSendsNothing(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        $this->store->store($this->beta, self::BETA_KEY);
        $sent = [];
        $inner = new MockHttpClient(function (string $method, string $url, array $options) use (&$sent): MockResponse {
            $sent[] = $options['normalized_headers']['authorization'][0] ?? null;

            return new MockResponse('{}');
        });
        $client = new OpenAiKeyAuthClient($inner, $this->resolver(), self::BASE);

        TenantContext::runAs($this->alpha, fn () => $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]));
        TenantContext::runAs($this->beta, fn () => $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]));
        self::assertSame(['Authorization: Bearer '.self::ALPHA_KEY, 'Authorization: Bearer '.self::BETA_KEY], $sent);

        try {
            TenantContext::runAs($this->gamma, fn () => $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]));
            self::fail('A tenant with no key must not borrow the platform key.');
        } catch (ModelException) {
            self::assertCount(2, $sent, 'Nothing was sent for the keyless tenant.');
        }
    }

    public function testPlatformModeFallsBackToThePlatformKeyOnlyForAKeylessTenant(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        $resolver = $this->resolver('platform');

        self::assertSame(self::ALPHA_KEY, TenantContext::runAs($this->alpha, fn () => $resolver->effective()));
        self::assertSame(self::PLATFORM, TenantContext::runAs($this->gamma, fn () => $resolver->effective()));
        self::assertNull(TenantContext::runAs($this->alpha, fn () => $this->resolver('disabled')->effective()));
    }

    public function testATenantWhoseKeyBecameUnreadableGetsNothingInByok(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        // The server's encryption key changed and the old one is gone.
        $otherStore = new TenantApiKeyStore($this->service(EntityManagerInterface::class), new MockHttpClient(), new OpenAiKeyCrypto(base64_encode(str_repeat("\x02", 32))), self::BASE);
        $resolver = new OpenAiKeyResolver($this->instance, new OpenAiKeyCrypto(base64_encode(str_repeat("\x02", 32))), 'byok', self::PLATFORM, new NullLogger(), [$otherStore]);

        self::assertNull(TenantContext::runAs($this->alpha, fn () => $resolver->effective()));
        self::assertNull(TenantContext::runAs($this->alpha, fn () => $otherStore->key()));
        self::assertTrue(TenantContext::runAs($this->alpha, fn () => $resolver->hasStored()), 'The page can still say a key exists, so it can be replaced.');
    }

    public function testTheStoredCiphertextIsAesGcmAndTamperingIsRejected(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        $row = $this->service(EntityManagerInterface::class)->getRepository(TenantApiKey::class)->findOneBy(['tenant' => $this->alpha]);

        self::assertNotNull($row);
        self::assertStringNotContainsString(self::ALPHA_KEY, $row->ciphertext);
        self::assertSame(self::ALPHA_KEY, $this->crypto->decrypt($row->ciphertext));
        self::assertSame('••••aaaa', $row->mask, 'A mask shows the last four characters only.');

        $raw = (string) base64_decode($row->ciphertext, true);
        $raw[20] = \chr(\ord($raw[20]) ^ 1);
        $row->ciphertext = base64_encode($raw);
        $this->service(EntityManagerInterface::class)->flush();

        self::assertNull($this->store->reveal($this->alpha), 'A tampered row is rejected, not decrypted to garbage.');
    }

    public function testAFirstReleaseSecretboxRowStillReadsAndIsRotatedToAesGcm(): void
    {
        $em = $this->service(EntityManagerInterface::class);
        $rawKey = base64_decode(base64_encode(str_repeat("\x01", 32)));
        $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $legacy = base64_encode($nonce.sodium_crypto_secretbox(self::ALPHA_KEY, $nonce, $rawKey));
        $em->persist(new TenantApiKey($this->alpha, $legacy, 'sk-a…aaaa'));
        $em->flush();

        self::assertSame(self::ALPHA_KEY, $this->store->reveal($this->alpha), 'Upgrading does not lose the stored credential.');
        $before = $this->crypto->isCurrent($legacy);
        self::assertFalse($before);

        $dry = $this->store->reencryptAll($this->crypto, true);
        self::assertSame(['rotated' => 1, 'current' => 0, 'failed' => 0], $dry);
        self::assertSame($legacy, $em->getRepository(TenantApiKey::class)->findOneBy(['tenant' => $this->alpha])->ciphertext, 'A dry run writes nothing.');

        self::assertSame(['rotated' => 1, 'current' => 0, 'failed' => 0], $this->store->reencryptAll($this->crypto));
        $em->clear();
        $row = $em->getRepository(TenantApiKey::class)->findOneBy(['tenant' => $this->alpha]);
        self::assertTrue($this->crypto->isCurrent($row->ciphertext));
        self::assertSame(self::ALPHA_KEY, $this->store->reveal($this->alpha));
        self::assertSame(['rotated' => 0, 'current' => 1, 'failed' => 0], $this->store->reencryptAll($this->crypto));
    }

    public function testRotationToANewEncryptionKeyKeepsEveryTenantsKey(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        $this->store->store($this->beta, self::BETA_KEY);

        $new = new OpenAiKeyCrypto(base64_encode(str_repeat("\x07", 32)), null, base64_encode(str_repeat("\x01", 32)));
        $rotated = new TenantApiKeyStore($this->service(EntityManagerInterface::class), new MockHttpClient(), $new, self::BASE);

        // Before rotating, the old key (kept as PREVIOUS) already reads everything.
        self::assertSame(self::ALPHA_KEY, $rotated->reveal($this->alpha));
        self::assertSame(['rotated' => 2, 'current' => 0, 'failed' => 0], $rotated->reencryptAll($new));

        // Drop the old key: still readable.
        $final = new TenantApiKeyStore($this->service(EntityManagerInterface::class), new MockHttpClient(), new OpenAiKeyCrypto(base64_encode(str_repeat("\x07", 32))), self::BASE);
        self::assertSame(self::ALPHA_KEY, $final->reveal($this->alpha));
        self::assertSame(self::BETA_KEY, $final->reveal($this->beta));
    }

    public function testStoringValidatesAgainstTheProviderAndRefusesARejectedOrMalformedKey(): void
    {
        $status = $this->store->store($this->alpha, self::ALPHA_KEY);

        self::assertSame('ok', $status['status']);
        self::assertSame('••••aaaa', $status['mask']);
        self::assertSame('GET', $this->validations[0]['method']);
        self::assertSame(self::BASE.'/models', $this->validations[0]['url']);
        self::assertStringNotContainsString(self::ALPHA_KEY, json_encode($status) ?: '');

        foreach (['sk-rejected-xxxxxxxxxxxxxxxxxxxx' => 'key_rejected', 'short' => 'key_malformed', "sk-with space-xxxxxxxxxxxxxxx" => 'key_malformed', str_repeat('k', 401) => 'key_malformed'] as $bad => $reason) {
            try {
                $this->store->store($this->beta, (string) $bad);
                self::fail('Refused: '.$reason);
            } catch (HostSsoException $e) {
                self::assertSame($reason, $e->reason);
                self::assertStringNotContainsString((string) $bad, $e->getMessage());
            }
        }
        self::assertNull($this->store->reveal($this->beta), 'A refused key is never stored.');
    }

    public function testWithoutAnEncryptionKeyNothingIsStoredOrRevealed(): void
    {
        $unconfigured = new TenantApiKeyStore($this->service(EntityManagerInterface::class), new MockHttpClient(), new OpenAiKeyCrypto(''), self::BASE);

        self::assertFalse($unconfigured->supported());
        try {
            $unconfigured->store($this->alpha, self::ALPHA_KEY);
            self::fail('byok_not_configured');
        } catch (HostSsoException $e) {
            self::assertSame('byok_not_configured', $e->reason);
        }
        self::assertNull($unconfigured->reveal($this->alpha));
    }

    public function testATenantSavesThroughTheResolverIntoItsOwnStoreAndTheInstanceRowIsUntouched(): void
    {
        $resolver = $this->resolver();
        $this->instance->saveEncrypted($this->crypto->encrypt(self::INSTANCE));

        TenantContext::runAs($this->alpha, function () use ($resolver): void {
            $resolver->save(self::ALPHA_KEY);
            self::assertTrue($resolver->hasStored());
            self::assertSame('••••aaaa', $resolver->masked());
        });
        self::assertSame(self::ALPHA_KEY, $this->store->reveal($this->alpha));
        self::assertNull($this->store->reveal($this->beta));
        self::assertSame(self::INSTANCE, $this->crypto->decrypt((string) $this->instance->findEncrypted()));

        TenantContext::runAs($this->alpha, fn () => $resolver->clear());
        self::assertNull($this->store->reveal($this->alpha));
        self::assertSame(self::INSTANCE, $this->crypto->decrypt((string) $this->instance->findEncrypted()), 'Clearing a tenant key never clears the instance key.');

        try {
            TenantContext::runAs($this->alpha, fn () => $resolver->save('x'));
        } catch (OpenAiKeyException) {
            self::addToAssertionCount(1);
        }
    }

    public function testTheTenantKeyEndpointNeverReturnsOrCachesTheKey(): void
    {
        $this->store->store($this->alpha, self::ALPHA_KEY);
        $status = $this->store->status($this->alpha);

        self::assertArrayNotHasKey('key', $status);
        self::assertArrayNotHasKey('ciphertext', $status);
        self::assertStringNotContainsString('alpha-aaaa', json_encode($status) ?: '');
    }
}
