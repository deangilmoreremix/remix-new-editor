<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\Tenant;
use App\Host\TenantApiKey;
use App\Tests\Functional\FunctionalTestCase;
use App\Tests\Support\CallDriver;
use App\Tests\Support\ProviderScripts;
use App\Tests\Support\ProviderServer;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Two SmartVideo customers on one hosted deployment, one controlled OpenAI-compatible provider: each customer's requests carry
 * their own key and nobody else's, the instance's and the platform's keys are never used, a provider's refusal of one key (401,
 * 429) never touches the other customer, and the key-push endpoint validates against the provider over the real client.
 * Needs the patched tree (see host/README.md). Proves nothing about api.openai.com itself.
 */
final class TenantProviderPathTest extends FunctionalTestCase
{
    use CallDriver;
    use HostFixtures;

    private const ALPHA = 'sk-alpha-AAAAAAAAAAAAAAAAAAAAAAAA';
    private const BETA = 'sk-beta-BBBBBBBBBBBBBBBBBBBBBBBBB';
    private const PLATFORM = 'sk-platform-OWNER-000000000000000000';

    private ProviderServer $provider;

    protected function setUp(): void
    {
        try {
            $this->provider = ProviderServer::start();
        } catch (\RuntimeException $e) {
            self::markTestSkipped($e->getMessage());
        }
        $this->provider->reset();
        $this->provider->activate($this->hostedEnv() + ['AI_PROVIDER_MODE' => 'byok', 'AI_API_KEY' => self::PLATFORM]);
        parent::setUp();
        // A rate-limited key rests in cache.app (by design, across requests): every test starts with nothing resting.
        $this->service('cache.app')->clear();
    }

    protected function tearDown(): void
    {
        $this->provider->deactivate();
        parent::tearDown();
    }

    /** Signs in through SSO, onboards, and saves the customer's key through the real endpoint (validated against the provider). */
    private function customer(string $sub, ?string $key): void
    {
        $this->client->restart();
        $this->signInThroughSso($sub);
        $this->onboard($sub);
        if (null !== $key) {
            $this->jsonRequest('PUT', '/api/host/key', ['key' => $key]);
            self::assertResponseIsSuccessful();
        }
    }

    /** @return list<string> fingerprints of the keys the provider saw on model calls */
    private function modelCallKeys(): array
    {
        return array_values(array_unique(array_map(static fn (array $r): string => $r['key']['fingerprint'] ?? 'none', $this->provider->completions())));
    }

    public function testEachCustomersCallsCarryOnlyTheirOwnKey(): void
    {
        $this->customer('user_alpha', self::ALPHA);
        $this->provider->reset();
        $this->provider->script(ProviderScripts::wholeCall('Alpha persona answer.'));
        $alphaCall = $this->pickUp();
        $this->talk($alphaCall, 'Hello from alpha.');
        $this->hangUp($alphaCall);
        self::assertSame([ProviderServer::fingerprint(self::ALPHA)], $this->modelCallKeys());
        self::assertCount(5, $this->provider->completions(), 'writer x2, persona x1, coach x2');

        $this->customer('user_beta', self::BETA);
        $this->provider->reset();
        $this->provider->script(ProviderScripts::wholeCall('Beta persona answer.'));
        $betaCall = $this->pickUp();
        $this->talk($betaCall, 'Hello from beta.');
        $this->hangUp($betaCall);
        self::assertSame([ProviderServer::fingerprint(self::BETA)], $this->modelCallKeys());

        foreach ($this->provider->requests() as $r) {
            self::assertNotSame(ProviderServer::fingerprint(self::PLATFORM), $r['key']['fingerprint'], 'the platform/owner key is never used');
            self::assertFalse($r['bodyContainsCredential'] || $r['urlContainsCredential']);
        }

        // Each call and its debrief are stored in their own workspace: the other customer's pages cannot see them.
        $this->client->restart();
        $this->signInThroughSso('user_alpha');
        $this->client->request('GET', '/calls/'.$alphaCall->id);
        self::assertResponseIsSuccessful();
        $this->client->request('GET', '/calls/'.$betaCall->id);
        self::assertResponseStatusCodeSame(403);
    }

    public function testACustomerWithoutAKeyNeverUsesAnotherCustomersTheInstancesOrThePlatformsKey(): void
    {
        $this->customer('user_alpha', self::ALPHA);
        $this->customer('user_gamma', null);
        $this->provider->reset();
        $this->provider->script(ProviderScripts::wholeCall('never said'));

        self::assertNull($this->draw(), 'no key: the call cannot be drawn');
        self::assertSame([], $this->provider->requests(), 'zero outbound requests (platform key was set in the environment, alpha holds a key)');
    }

    public function testARefusedKeyIsMarkedInvalidForThatCustomerOnly(): void
    {
        $this->customer('user_alpha', self::ALPHA);
        $this->customer('user_beta', self::BETA);
        $this->provider->reset();
        $this->provider->script([
            ['times' => 0, 'match' => ['key' => self::ALPHA], 'respond' => ['kind' => 'status', 'status' => 401, 'body' => ['error' => ['message' => 'Incorrect API key provided', 'code' => 'invalid_api_key']]]],
            ...ProviderScripts::wholeCall('Beta is fine.'),
        ]);

        $this->customer('user_alpha', null);
        self::assertNull($this->draw());
        $this->client->followRedirect();
        self::assertStringContainsString('OpenAI refused your API key', $this->client->getCrawler()->filter('.flash.error')->text());
        self::assertCount(1, $this->provider->completions(), 'one refused request, no cascade');

        $status = $this->jsonRequest('GET', '/api/host/key');
        self::assertSame('invalid', $status['status'], 'the studio shows the key as invalid');
        self::assertSame('••••AAAA', $status['mask']);
        $this->client->request('GET', '/settings/ai-key');
        self::assertStringContainsString('OpenAI refused the saved key', (string) $this->client->getResponse()->getContent());

        // Beta, on the same deployment, is untouched: valid status, and calls go through.
        $this->customer('user_beta', null);
        self::assertSame('ok', $this->jsonRequest('GET', '/api/host/key')['status']);
        self::assertNotNull($this->draw());

        // Alpha replaces the key: valid again (the old key's 401 never condemns the new one).
        $this->customer('user_alpha', null);
        $saved = $this->jsonRequest('PUT', '/api/host/key', ['key' => 'sk-alpha-NEW-AAAAAAAAAAAAAAAAAAAAAA']);
        self::assertSame('ok', $saved['status']);
    }

    public function testARateLimitOnOneCustomersKeyDoesNotAffectAnother(): void
    {
        $this->customer('user_alpha', self::ALPHA);
        $this->customer('user_beta', self::BETA);
        $this->provider->reset();
        $this->provider->script([
            ['times' => 0, 'match' => ['key' => self::ALPHA], 'respond' => ['kind' => 'status', 'status' => 429, 'headers' => ['Retry-After' => '30'], 'body' => ['error' => ['message' => 'Rate limit reached']]]],
            ...ProviderScripts::wholeCall('Beta is fine.'),
        ]);

        $this->customer('user_alpha', null);
        self::assertNull($this->draw());
        $this->client->followRedirect();
        self::assertStringContainsString('OpenAI is limiting requests', $this->client->getCrawler()->filter('.flash.error')->text());
        self::assertNull($this->draw());
        self::assertCount(1, $this->provider->completions(), 'no retry storm: the second click never reached the provider');
        self::assertSame('ok', $this->jsonRequest('GET', '/api/host/key')['status'], 'a rate limit is not a verdict on the key');

        $this->customer('user_beta', null);
        self::assertNotNull($this->draw(), 'beta is not affected by alpha\'s rate limit');
        self::assertSame([ProviderServer::fingerprint(self::ALPHA), ProviderServer::fingerprint(self::BETA)], array_values(array_unique(array_map(static fn (array $r): string => $r['key']['fingerprint'], $this->provider->completions()))));
    }

    public function testKeyPushValidatesAgainstTheProviderWithTheScopedTokenAndNeverLeaksTheKey(): void
    {
        $this->client->restart();
        $this->signInThroughSso('user_alpha');
        // The studio's server uses a key token, not the cookie.
        $this->client->restart();
        $bearer = ['Authorization' => 'Bearer '.$this->ssoToken('user_alpha', 'smartsales-key', exp: 300)];

        $status = $this->jsonRequest('GET', '/api/host/key', headers: $bearer);
        self::assertFalse($status['configured']);

        $saved = $this->jsonRequest('PUT', '/api/host/key', ['key' => self::ALPHA], $bearer);
        self::assertResponseIsSuccessful();
        self::assertSame(['configured' => true, 'supported' => true, 'mask' => '••••AAAA', 'status' => 'ok', 'provider' => 'localhost'], array_diff_key($saved, ['checkedAt' => 1]));
        self::assertStringNotContainsString(self::ALPHA, (string) $this->client->getResponse()->getContent());

        // Exactly one request went to the provider: GET /v1/models with the key in the Authorization header only.
        $requests = $this->provider->requests();
        self::assertCount(1, $requests);
        self::assertSame(['GET', '/v1/models', ProviderServer::fingerprint(self::ALPHA)], [$requests[0]['method'], $requests[0]['path'], $requests[0]['key']['fingerprint']]);
        self::assertFalse($requests[0]['urlContainsCredential']);

        // Replace; a key the provider refuses is rejected with 422 and the stored key is left as it was.
        $this->jsonRequest('PUT', '/api/host/key', ['key' => 'sk-INVALID-0000000000000000000'], $bearer);
        self::assertResponseStatusCodeSame(422);
        self::assertSame('••••AAAA', $this->jsonRequest('GET', '/api/host/key', headers: $bearer)['mask']);

        // A provider that errors, answers garbage, redirects, or is slow cannot validate: the key is stored "unverified" and no redirect is followed.
        foreach ([['kind' => 'status', 'status' => 500], ['kind' => 'malformed'], ['kind' => 'redirect', 'location' => 'https://127.0.0.1:'.$this->provider->port.'/captured']] as $respond) {
            $this->provider->reset();
            $this->provider->script([['times' => 1, 'match' => ['path' => '/models'], 'respond' => $respond]]);
            $saved = $this->jsonRequest('PUT', '/api/host/key', ['key' => self::BETA], $bearer);
            self::assertSame('unverified', $saved['status'], $respond['kind']);
            self::assertNotContains('/captured', array_column($this->provider->requests(), 'path'), $respond['kind'].': the key was not forwarded');
        }

        // Another customer's token never reaches Alpha's key; an expired or wrong-audience token reaches nothing.
        $this->jsonRequest('GET', '/api/host/key', headers: ['Authorization' => 'Bearer '.$this->ssoToken('user_beta', 'smartsales-key', exp: 300)]);
        self::assertSame(401, $this->client->getResponse()->getStatusCode(), 'beta has no workspace yet: not signed in');
        foreach ([$this->ssoToken('user_alpha', 'smartsales-key', exp: -120), $this->ssoToken('user_alpha', 'smartsalesai'), $this->ssoToken('user_alpha', 'smartsales-key', secret: str_repeat('x', 40)), 'garbage'] as $bad) {
            $this->jsonRequest('GET', '/api/host/key', headers: ['Authorization' => 'Bearer '.$bad]);
            self::assertResponseStatusCodeSame(401);
        }

        $deleted = $this->jsonRequest('DELETE', '/api/host/key', [], $bearer);
        self::assertFalse($deleted['configured']);
        $rows = $this->service(EntityManagerInterface::class)->getRepository(TenantApiKey::class)->count([]);
        self::assertSame(0, $rows);
    }

    public function testTheKeyIsNeverInAnyResponseOrStoredInPlainText(): void
    {
        $this->customer('user_alpha', self::ALPHA);
        $this->provider->script(ProviderScripts::wholeCall('ok'));
        $call = $this->pickUp();
        $this->talk($call, 'Hello.');
        $this->hangUp($call);

        $em = $this->service(EntityManagerInterface::class);
        $em->clear();
        $dump = (string) json_encode($em->getConnection()->fetchAllAssociative('SELECT * FROM tenant_api_key'));
        self::assertStringNotContainsString(self::ALPHA, $dump);
        foreach (['/settings/ai-key', '/api/host/key', '/'] as $path) {
            $this->client->request('GET', $path);
            self::assertStringNotContainsString(self::ALPHA, (string) $this->client->getResponse()->getContent(), $path);
        }
    }
}
