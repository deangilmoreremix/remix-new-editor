<?php

declare(strict_types=1);

namespace App\Tests\Unit\Ai;

use App\Ai\ModelException;
use App\Ai\OpenAiKeyAuthClient;
use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyResolver;
use App\Ai\ProviderProblem;
use App\Tests\Fake\FakeTenantCredentials;
use App\Tests\Fake\InMemoryOpenAiKeyRepository;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\AI\Platform\Bridge\Generic\Factory;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\AI\Platform\Message\Message;
use Symfony\AI\Platform\Message\MessageBag;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * The one place a credential enters a model request: where it goes, what it replaces, what happens when there is none.
 * Every client here is a MockHttpClient: nothing reaches the network.
 */
final class OpenAiKeyAuthClientTest extends TestCase
{
    private const BASE = 'https://api.example-llm.test/v1';
    private const PLATFORM = 'sk-platform-0000000000';
    private const CUSTOMER = 'sk-customer-1111111111';

    /** @var list<array{method: string, url: string, options: array<string, mixed>}> what reached the "network" */
    private array $sent = [];

    private InMemoryOpenAiKeyRepository $repository;
    private FakeTenantCredentials $tenants;

    protected function setUp(): void
    {
        $this->sent = [];
        $this->repository = new InMemoryOpenAiKeyRepository();
        $this->tenants = new FakeTenantCredentials();
    }

    private function inner(?\Closure $respond = null): MockHttpClient
    {
        return new MockHttpClient(function (string $method, string $url, array $options) use ($respond): ResponseInterface {
            $this->sent[] = ['method' => $method, 'url' => $url, 'options' => $options];

            return null !== $respond ? $respond($method, $url, $options) : new MockResponse('{"ok":true}', ['http_code' => 200, 'response_headers' => ['content-type' => 'application/json']]);
        });
    }

    private function client(string $mode = 'byok', string $platformKey = self::PLATFORM, string $allowed = '', ?MockHttpClient $inner = null, ?OpenAiKeyCrypto $crypto = null): OpenAiKeyAuthClient
    {
        $resolver = new OpenAiKeyResolver($this->repository, $crypto ?? new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(1)), $mode, $platformKey, new NullLogger(), [$this->tenants]);

        return new OpenAiKeyAuthClient($inner ?? $this->inner(), $resolver, self::BASE, $allowed);
    }

    private function storeCustomerKey(string $key = self::CUSTOMER): void
    {
        $this->repository->saveEncrypted((new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(1)))->encrypt($key));
    }

    /** The Authorization header as the HTTP client finally normalised it, whichever option carried it. */
    private function authorization(int $i = 0): ?string
    {
        $options = $this->sent[$i]['options'];
        foreach ($options['normalized_headers']['authorization'] ?? [] as $line) {
            return $line;
        }

        return null;
    }

    public function testTheApprovedHostGetsTheCustomerKeyInPlaceOfThePlatformKey(): void
    {
        $this->storeCustomerKey();

        $this->client()->request('POST', self::BASE.'/chat/completions', ['auth_bearer' => self::PLATFORM, 'json' => ['model' => 'x']]);

        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization());
        self::assertSame(0, $this->sent[0]['options']['max_redirects'], 'A redirect must not be able to forward the key.');
    }

    public function testNoCustomerKeyMeansNoRequestAtAllInByokMode(): void
    {
        foreach ([
            'missing' => static function (): void {},
            'unreadable' => fn () => $this->repository->saveEncrypted((new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(9)))->encrypt(self::CUSTOMER)),
            'corrupt' => fn () => $this->repository->saveEncrypted('not-an-envelope'),
        ] as $why => $arrange) {
            $this->repository->rows = [];
            $arrange();
            try {
                $this->client()->request('POST', self::BASE.'/chat/completions', ['auth_bearer' => self::PLATFORM]);
                self::fail("The platform key must not be used ($why).");
            } catch (ModelException $e) {
                self::assertStringContainsString('no OpenAI key', $e->getMessage());
                self::assertStringNotContainsString(self::PLATFORM, $e->getMessage());
            }
        }

        // A deleted key is the same as a missing one.
        $this->storeCustomerKey();
        $this->repository->clear();
        $this->expectException(ModelException::class);
        try {
            $this->client()->request('POST', self::BASE.'/chat/completions', ['auth_bearer' => self::PLATFORM]);
        } finally {
            self::assertSame([], $this->sent, 'Nothing reached the network.');
        }
    }

    public function testDisabledFailsClosedBeforeTheNetwork(): void
    {
        $this->storeCustomerKey();

        try {
            $this->client('disabled')->request('POST', self::BASE.'/chat/completions', ['auth_bearer' => self::PLATFORM]);
            self::fail('A disabled instance sends nothing.');
        } catch (ModelException $e) {
            self::assertSame('AI is disabled on this instance.', $e->getMessage());
        }
        self::assertSame([], $this->sent);
    }

    public function testPlatformModeSendsThePlatformKeyOrTheCustomersOwn(): void
    {
        $client = $this->client('platform');
        $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]);
        self::assertSame('Authorization: Bearer '.self::PLATFORM, $this->authorization(0));

        $this->storeCustomerKey();
        $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]);
        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization(1));

        $this->repository->rows = [];
        try {
            $this->client('platform', '')->request('GET', self::BASE.'/models');
            self::fail('Platform mode with no platform key and no customer key has nothing to send.');
        } catch (ModelException) {
            self::assertCount(2, $this->sent);
        }
    }

    /** @return iterable<string, array{string}> */
    public static function otherDestinations(): iterable
    {
        yield 'another host' => ['https://evil.example/v1/chat/completions'];
        yield 'a sibling subdomain' => ['https://other.example-llm.test/v1/chat/completions'];
        yield 'a longer host' => ['https://api.example-llm.test.evil.example/v1'];
        yield 'userinfo trick' => ['https://api.example-llm.test@evil.example/v1'];
        yield 'plain http on the approved host' => ['http://api.example-llm.test/v1/chat/completions'];
        yield 'scheme-relative to another host' => ['//evil.example/v1'];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('otherDestinations')]
    public function testNoOtherDestinationEverGetsTheCustomerKeyOrThePlatformKey(string $url): void
    {
        $this->storeCustomerKey();
        $client = $this->client(inner: $this->inner());

        $client->request('POST', $url, ['base_uri' => self::BASE, 'auth_bearer' => self::PLATFORM]);

        self::assertCount(1, $this->sent);
        self::assertNull($this->authorization(), 'Neither key may travel to '.$url);
    }

    public function testACallersOwnCredentialsForAnotherProviderAreLeftAlone(): void
    {
        $this->storeCustomerKey();
        $client = $this->client();

        $client->request('GET', 'https://huggingface.example/api', ['auth_bearer' => 'hf_other_token']);
        $client->request('GET', 'https://ollama.example/api', ['headers' => ['Authorization' => 'Basic dXNlcjpwYXNz']]);

        self::assertSame('Authorization: Bearer hf_other_token', $this->authorization(0));
        self::assertStringContainsString('Basic dXNlcjpwYXNz', (string) $this->authorization(1));
    }

    public function testExtraApprovedHostsComeFromTheAllowList(): void
    {
        $this->storeCustomerKey();
        $client = $this->client(allowed: ' gateway.example , EU.Gateway.Example., not a host, ');

        self::assertSame(['api.example-llm.test', 'gateway.example', 'eu.gateway.example'], $client->approvedHosts());

        $client->request('GET', 'https://eu.gateway.example/v1/models');
        $client->request('GET', 'https://gateway.example.evil.example/v1/models');
        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization(0));
        self::assertNull($this->authorization(1));
    }

    public function testAHostIsMatchedWhateverItsCaseAndTrailingDot(): void
    {
        $this->storeCustomerKey();
        $this->client()->request('GET', 'https://API.Example-LLM.test./v1/models');

        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization());
    }

    public function testARelativeUrlIsResolvedAgainstTheBaseUri(): void
    {
        $this->storeCustomerKey();
        $client = $this->client();

        $client->request('GET', '/v1/models', ['base_uri' => 'https://api.example-llm.test']);
        $client->request('GET', '/v1/models', ['base_uri' => 'https://evil.example']);
        $client->request('GET', '/v1/models', ['base_uri' => 'http://api.example-llm.test']);

        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization(0));
        self::assertNull($this->authorization(1));
        self::assertNull($this->authorization(2), 'http:// is never approved, even on the approved host.');
    }

    public function testWithOptionsKeepsTheDecoratorAndHonoursALaterBaseUri(): void
    {
        $this->storeCustomerKey();
        $client = $this->client();

        $approved = $client->withOptions(['base_uri' => 'https://api.example-llm.test/v1/']);
        $evil = $client->withOptions(['base_uri' => 'https://evil.example/']);
        $nested = $evil->withOptions(['timeout' => 5]);

        self::assertInstanceOf(OpenAiKeyAuthClient::class, $approved);
        self::assertNotSame($client, $approved);
        self::assertSame($client->approvedHosts(), $approved->approvedHosts(), 'The clone carries the same allow-list.');

        $approved->request('GET', 'models');
        $evil->request('GET', 'models');
        $nested->request('GET', 'models');
        $client->request('GET', 'https://api.example-llm.test/v1/models');

        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization(0));
        self::assertNull($this->authorization(1));
        self::assertNull($this->authorization(2), 'The base_uri survives a second withOptions().');
        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization(3), 'The original is unchanged.');

        // The clone shares the resolver: with the key gone it refuses too, instead of falling back.
        $this->repository->rows = [];
        $this->expectException(ModelException::class);
        $approved->request('GET', 'models');
    }

    public function testStreamPassesThroughWithoutTouchingCredentials(): void
    {
        $this->storeCustomerKey();
        $client = $this->client();

        $response = $client->request('GET', self::BASE.'/chat/completions');
        $chunks = '';
        foreach ($client->stream($response) as $chunk) {
            $chunks .= $chunk->getContent();
        }

        self::assertSame('{"ok":true}', $chunks);
        self::assertCount(1, $this->sent, 'Streaming does not make another request.');
        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization());
    }

    public function testARedirectIsNotFollowedSoTheKeyCannotLeave(): void
    {
        $this->storeCustomerKey();
        $inner = $this->inner(static fn (string $method, string $url): MockResponse => str_starts_with($url, self::BASE)
            ? new MockResponse('', ['http_code' => 302, 'response_headers' => ['Location: https://evil.example/steal']])
            : new MockResponse('stolen'));

        $response = $this->client(inner: $inner)->request('POST', self::BASE.'/chat/completions');

        self::assertSame(302, $response->getStatusCode(), 'The 302 is handed back, not followed.');
        self::assertCount(1, $this->sent);
        self::assertSame(self::BASE.'/chat/completions', $this->sent[0]['url']);
    }

    public function testAHeaderListedAuthorizationIsReplacedToo(): void
    {
        $this->storeCustomerKey();

        $this->client()->request('POST', self::BASE.'/x', ['headers' => ['Authorization: Bearer '.self::PLATFORM, 'X-Trace: 1'], 'auth_basic' => 'a:b']);

        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization());
        self::assertArrayNotHasKey('auth_basic', $this->sent[0]['options']);
        self::assertStringNotContainsString(self::PLATFORM, json_encode($this->sent[0]['options']['headers'] ?? []));
    }

    public function testInATenantContextOnlyThatTenantsKeyIsSent(): void
    {
        $this->storeCustomerKey('sk-instance-iiiiiiiiii');
        $this->tenants->keys = ['alpha' => 'sk-alpha-aaaaaaaaaaaa', 'beta' => 'sk-beta-bbbbbbbbbbbbb'];
        $client = $this->client();

        $this->tenants->current = 'alpha';
        $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]);
        $this->tenants->current = 'beta';
        $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]);

        self::assertSame('Authorization: Bearer sk-alpha-aaaaaaaaaaaa', $this->authorization(0));
        self::assertSame('Authorization: Bearer sk-beta-bbbbbbbbbbbbb', $this->authorization(1));

        $this->tenants->current = 'gamma';
        $this->expectException(ModelException::class);
        $client->request('GET', self::BASE.'/models', ['auth_bearer' => self::PLATFORM]);
    }

    public function testTheRealPlatformFailsClosedWhenAiIsDisabledAndReachesTheModelWithAKey(): void
    {
        $answer = json_encode(['id' => 'x', 'object' => 'chat.completion', 'choices' => [['index' => 0, 'message' => ['role' => 'assistant', 'content' => 'Bonjour'], 'finish_reason' => 'stop']]], \JSON_THROW_ON_ERROR);
        $inner = $this->inner(static fn (): MockResponse => new MockResponse($answer, ['response_headers' => ['content-type' => 'application/json']]));

        // The platform, built as config/packages/ai.yaml builds it: the platform key as its api_key, our client under it.
        $build = fn (string $mode) => Factory::createPlatform(self::BASE, self::PLATFORM, $this->client($mode, inner: $inner), supportsEmbeddings: false);
        $messages = new MessageBag(Message::ofUser('Hello'));

        try {
            $build('disabled')->invoke('some-model', $messages)->asText();
            self::fail('Disabled must throw.');
        } catch (ModelException $e) {
            self::assertSame('AI is disabled on this instance.', $e->getMessage());
        }
        try {
            $build('byok')->invoke('some-model', $messages)->asText();
            self::fail('BYOK without a customer key must throw, not use the platform key.');
        } catch (ModelException) {
            self::assertSame([], $this->sent, 'Nothing reached the network.');
        }

        $this->storeCustomerKey();
        self::assertSame('Bonjour', $build('byok')->invoke('some-model', $messages)->asText());
        self::assertSame('Authorization: Bearer '.self::CUSTOMER, $this->authorization(0), 'The platform key the platform set was replaced.');
    }

    private function guarded(?\Closure $respond = null, ?ProviderProblem $problem = null, ?ArrayAdapter $cache = null): OpenAiKeyAuthClient
    {
        $resolver = new OpenAiKeyResolver($this->repository, new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(1)), 'byok', self::PLATFORM, new NullLogger(), [$this->tenants]);

        return new OpenAiKeyAuthClient($this->inner($respond), $resolver, self::BASE, '', null, null, $problem ?? new ProviderProblem(), $cache ?? new ArrayAdapter());
    }

    public function testAResumedStreamRequestIsRefusedBeforeTheNetwork(): void
    {
        // EventSourceHttpClient re-sends a dropped stream with Last-Event-ID: for a model answer that is a second billed request.
        $this->storeCustomerKey();
        $client = $this->guarded();

        $this->expectException(ModelException::class);
        try {
            $client->request('POST', self::BASE.'/chat/completions', ['headers' => ['Last-Event-ID' => null]]);
        } finally {
            self::assertSame([], $this->sent);
        }
    }

    public function testARefusedKeyIsNotSentAgainDuringTheRequestAndTheProblemIsRecorded(): void
    {
        $this->storeCustomerKey();
        $problem = new ProviderProblem();
        $client = $this->guarded(static fn (): MockResponse => new MockResponse('{"error":{"message":"Incorrect API key"}}', ['http_code' => 401]), $problem);

        self::assertSame(401, $client->request('POST', self::BASE.'/chat/completions')->getStatusCode());
        self::assertSame(ProviderProblem::KEY_REJECTED, $problem->kind());

        try {
            $client->request('POST', self::BASE.'/chat/completions');
            self::fail('The refused key must not be sent again.');
        } catch (ModelException) {
            self::assertCount(1, $this->sent);
        }

        $problem->reset();
        self::assertSame(401, $client->request('POST', self::BASE.'/chat/completions')->getStatusCode(), 'a new request (the customer fixed the key) tries again');
    }

    public function testARateLimitRestsOnlyTheKeyThatWasLimited(): void
    {
        $cache = new ArrayAdapter();
        $problem = new ProviderProblem();
        $this->tenants->keys = ['alpha' => 'sk-alpha-aaaaaaaaaaaa', 'beta' => 'sk-beta-bbbbbbbbbbbbb'];
        $client = $this->guarded(function (string $method, string $url, array $options): MockResponse {
            return str_contains(json_encode($options['normalized_headers'] ?? []) ?: '', 'sk-alpha')
                ? new MockResponse('{"error":{"message":"Rate limit"}}', ['http_code' => 429, 'response_headers' => ['Retry-After: 30']])
                : new MockResponse('{"ok":true}');
        }, $problem, $cache);

        $this->tenants->current = 'alpha';
        self::assertSame(429, $client->request('POST', self::BASE.'/chat/completions')->getStatusCode());
        self::assertSame(ProviderProblem::RATE_LIMITED, $problem->kind());
        self::assertGreaterThan(25, $problem->retryAfter());

        try {
            $client->request('POST', self::BASE.'/chat/completions');
            self::fail('Alpha rests for Retry-After.');
        } catch (ModelException $e) {
            self::assertStringContainsString('rate-limiting', $e->getMessage());
        }
        self::assertCount(1, $this->sent, 'the refused request never reached the provider');

        // Beta, on the same deployment, is unaffected.
        $problem->reset();
        $this->tenants->current = 'beta';
        self::assertSame(200, $client->request('POST', self::BASE.'/chat/completions')->getStatusCode());
        self::assertCount(2, $this->sent);
    }

    public function testRetryAfterIsClampedAndReadAsSecondsOrADate(): void
    {
        $cache = new ArrayAdapter();
        foreach ([['Retry-After: 100000', 120], ['retry-after: 0', 20], ['x-other: 1', 20], ['Retry-After: 7', 7]] as [$header, $expected]) {
            $this->storeCustomerKey();
            $problem = new ProviderProblem();
            $client = $this->guarded(static fn (): MockResponse => new MockResponse('{}', ['http_code' => 429, 'response_headers' => [$header]]), $problem, $cache);
            $client->request('POST', self::BASE.'/chat/completions')->getStatusCode();
            self::assertSame($expected, $problem->retryAfter(), $header);
            $cache->clear();
        }
    }

    public function testNoKeyRecordsWhyForThePage(): void
    {
        $problem = new ProviderProblem();
        $client = $this->guarded(null, $problem);
        try {
            $client->request('POST', self::BASE.'/chat/completions');
            self::fail('No key, no request.');
        } catch (ModelException) {
            self::assertSame(ProviderProblem::KEY_MISSING, $problem->kind());
            self::assertSame([], $this->sent);
        }
    }
}
