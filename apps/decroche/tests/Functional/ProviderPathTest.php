<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Ai\LanguageModel;
use App\Ai\ModelException;
use App\Ai\OpenAiKeyResolver;
use App\Ai\Output\CallScenario;
use App\Enum\CallStatus;
use App\Tests\Support\CallDriver;
use App\Tests\Support\ProviderScripts;
use App\Tests\Support\ProviderServer;

/**
 * The real Décroche AI request path against a controlled OpenAI-compatible provider over TLS: the real HTTP client with its credential
 * decorator, the real Symfony AI platform, the real persona / coach / writer agents with the original prompts. Only the provider
 * is a test double; nothing here proves anything about api.openai.com itself.
 *
 * Standalone installs resolve the instance key (the hosted per-tenant variants are in tests/Host/TenantProviderPathTest.php).
 */
final class ProviderPathTest extends FunctionalTestCase
{
    use CallDriver;

    private const KEY = 'sk-test-instance-key-0123456789abcdef';

    private ProviderServer $provider;

    protected function setUp(): void
    {
        try {
            $this->provider = ProviderServer::start();
        } catch (\RuntimeException $e) {
            self::markTestSkipped($e->getMessage());
        }
        $this->provider->reset();
        $this->provider->activate(['AI_PROVIDER_MODE' => 'byok']);
        parent::setUp();
        $this->onboardedCompany();
        $this->signIn($this->member());
        $this->service(OpenAiKeyResolver::class)->save(self::KEY);
        // A rate-limited key rests in cache.app (by design, across requests): every test starts with nothing resting.
        $this->service('cache.app')->clear();
    }

    protected function tearDown(): void
    {
        $this->provider->deactivate();
        parent::tearDown();
    }

    public function testAWholeCallRunsThroughTheRealProviderPath(): void
    {
        $this->provider->script(ProviderScripts::wholeCall('Ana Diaz here. Yes, we set aside thirty thousand euros.', 'The CFO decides with me.'));

        $call = $this->pickUp();
        $first = $this->talk($call, 'What budget have you set aside?');
        $second = $this->talk($call, 'And who decides?');
        $this->hangUp($call);

        // Every request went to the configured provider, over TLS, with the saved key and nothing else.
        $requests = $this->provider->requests();
        self::assertNotEmpty($requests);
        foreach ($requests as $r) {
            self::assertSame('POST', $r['method']);
            self::assertSame('/v1/chat/completions', $r['path']);
            self::assertSame(ProviderServer::fingerprint(self::KEY), $r['key']['fingerprint']);
            self::assertFalse($r['bodyContainsCredential']);
            self::assertFalse($r['urlContainsCredential']);
            self::assertSame('', $r['query']);
            self::assertSame('Bearer sk-…cdef', $r['headers']['authorization'], 'redacted in the log');
            self::assertSame('gpt-5.4-mini', $r['body']['model']);
        }

        // Writer (2 requests: investigation with tools, then the strict structured answer); gpt-5 gets no temperature, and 'none' effort while it has tools.
        [$w1, $w2] = $requests;
        self::assertSame('none', $w1['body']['reasoning_effort'], 'gpt-5 on Chat Completions refuses a reasoning effort next to function tools');
        self::assertSame('auto', $w1['body']['tool_choice']);
        self::assertSame(['recent_calls', 'read_offer'], array_map(static fn (array $t): string => $t['function']['name'], $w1['body']['tools']));
        self::assertArrayNotHasKey('response_format', $w1['body']);
        self::assertSame('json_schema', $w2['body']['response_format']['type']);
        self::assertTrue($w2['body']['response_format']['json_schema']['strict'] ?? false);
        self::assertSame('high', $w2['body']['reasoning_effort']);

        // Persona: streamed, usage requested, tools so 'none' effort; the conversation carries over from one turn to the next.
        [$p1, $p2] = \array_slice($requests, 2, 2);
        foreach ([$p1, $p2] as $p) {
            self::assertTrue($p['body']['stream']);
            self::assertSame(['include_usage' => true], $p['body']['stream_options']);
            self::assertSame('none', $p['body']['reasoning_effort'], 'the persona has tools');
            self::assertArrayNotHasKey('temperature', $p['body'], 'gpt-5 accepts only the default temperature');
        }
        self::assertSame(
            [['system', null], ['user', '[The meeting starts: the seller has just arrived. Open the conversation.]'], ['assistant', 'Ana Diaz speaking, hello?'], ['user', 'What budget have you set aside?']],
            array_map(static fn (array $m): array => [$m['role'], 'system' === $m['role'] ? null : $m['content']], $p1['body']['messages']),
        );
        self::assertSame(
            [['assistant', 'Ana Diaz here. Yes, we set aside thirty thousand euros.'], ['user', 'And who decides?']],
            array_map(static fn (array $m): array => [$m['role'], $m['content']], \array_slice($p2['body']['messages'], 4)),
        );
        self::assertSame($p1['body']['messages'][0]['content'], $p2['body']['messages'][0]['content'], 'the persona prompt is the same all along the call');

        // Coach: investigation, then the structured debrief (no temperature for gpt-5).
        [$c1, $c2] = \array_slice($requests, 4, 2);
        self::assertSame('none', $c1['body']['reasoning_effort']);
        self::assertArrayNotHasKey('temperature', $c2['body']);
        self::assertSame('json_schema', $c2['body']['response_format']['type']);
        self::assertStringContainsString('Notes: the seller asked about the budget', $c2['body']['messages'][1]['content'], 'the investigation notes feed the structured answer');
        self::assertCount(6, $requests);

        // The seller's browser got the persona's words, and everything is stored.
        $said = static fn (array $events): string => implode(' ', array_column(array_filter($events, static fn (array $e): bool => 'say' === $e['t']), 'text'));
        self::assertSame('Ana Diaz here. Yes, we set aside thirty thousand euros.', $said($first));
        self::assertSame('The CFO decides with me.', $said($second));
        $stored = $this->reloadCall($call->id);
        self::assertSame(CallStatus::Done, $stored->status);
        self::assertSame(
            ['Ana Diaz speaking, hello?', 'What budget have you set aside?', 'Ana Diaz here. Yes, we set aside thirty thousand euros.', 'And who decides?', 'The CFO decides with me.'],
            array_map(static fn ($l): string => $l->text, $stored->lines()),
        );
        self::assertNotNull($stored->score);
        self::assertNotNull($stored->debrief);
        self::assertSame('Budget found, no next step', $stored->debrief['result'] ?? null);
    }

    public function testTheAgentsUseTheOriginalPrompts(): void
    {
        $this->provider->script(ProviderScripts::wholeCall('Fine.'));
        $call = $this->pickUp();
        $this->talk($call, 'Hello Ana.');
        $this->hangUp($call);

        $system = static fn (array $r): string => $r['body']['messages'][0]['content'];
        [$writer, , $persona, $coach] = $this->provider->requests();
        // The prompts are Décroche's own, word for word where it matters (the whole files are pinned in PromptIntegrityTest).
        self::assertStringStartsWith('You write phone call situations to train the sellers of ', $system($writer));
        self::assertStringContainsString('With your tools, look at recent_calls, to write something new', $system($writer));
        self::assertStringContainsString('First, investigate with your tools. Then answer with your findings only', $system($writer));
        self::assertStringStartsWith('You are playing a part in a sales training. You are Ana Diaz', $system($persona));
        self::assertStringStartsWith('You are an experienced sales coach, demanding but kind', $system($coach));
    }

    public function testAProviderToolCallRoundTripKeepsTheConversation(): void
    {
        $this->provider->script([
            ['times' => 1, 'match' => ['bodyContains' => ProviderScripts::PERSONA, 'stream' => true, 'lastRole' => 'user'], 'respond' => ['kind' => 'chat', 'toolCalls' => [['name' => 'look_up', 'arguments' => ['source' => 'tickets', 'query' => 'order lost']]]]],
            ['times' => 1, 'match' => ['bodyContains' => ProviderScripts::PERSONA, 'stream' => true, 'lastRole' => 'tool'], 'respond' => ['kind' => 'chat', 'content' => 'Yes, thirty-seven orders were lost.']],
            ...ProviderScripts::wholeCall(),
        ]);
        $call = $this->pickUp();
        $events = $this->talk($call, 'Do you have a ticket about lost orders?');

        $turns = array_values(array_filter($this->provider->requests(), static fn (array $r): bool => true === ($r['body']['stream'] ?? false)));
        self::assertCount(2, $turns, 'one round to ask for the tool, one to answer with its result');
        $messages = $turns[1]['body']['messages'];
        self::assertSame(['system', 'user', 'assistant', 'user', 'assistant', 'tool'], array_column($messages, 'role'));
        self::assertSame('look_up', $messages[4]['tool_calls'][0]['function']['name']);
        self::assertSame($messages[4]['tool_calls'][0]['id'], $messages[5]['tool_call_id']);
        self::assertStringContainsString('T-1042', (string) $messages[5]['content'] ?: json_encode($messages[5]), 'the app ran its own tool and sent the result back');
        self::assertStringContainsString('thirty-seven orders were lost', implode(' ', array_column(array_filter($events, static fn (array $e): bool => 'say' === $e['t']), 'text')));
    }

    public function testWithoutAKeyNothingIsSentAndTheFailureIsClosed(): void
    {
        $this->service(OpenAiKeyResolver::class)->clear();
        $this->provider->script(ProviderScripts::wholeCall('never said'));

        self::assertNull($this->draw(), 'the call cannot be drawn');
        self::assertSame([], $this->provider->requests(), 'zero outbound requests: BYOK fails closed before the network');

        $this->expectException(ModelException::class);
        try {
            $this->service(LanguageModel::class)->structured('You are a test.', 'Say hi.', CallScenario::class);
        } finally {
            self::assertSame([], $this->provider->requests());
        }
    }

    public function testThePlatformKeyIsNeverUsedInByok(): void
    {
        $this->service(OpenAiKeyResolver::class)->clear();
        $this->provider->deactivate();
        $this->provider->activate(['AI_PROVIDER_MODE' => 'byok', 'AI_API_KEY' => 'sk-platform-OWNER-0000000000000000']);
        $this->client->getKernel()->shutdown();
        $this->provider->script(ProviderScripts::wholeCall('never said'));

        self::assertNull($this->draw());
        self::assertSame([], $this->provider->requests(), 'the owner/platform key is never a fallback');
    }

    public function testDisabledModeSendsNothingEvenWithAKey(): void
    {
        $this->provider->deactivate();
        $this->provider->activate(['AI_PROVIDER_MODE' => 'disabled']);
        $this->client->getKernel()->shutdown();
        $this->provider->script(ProviderScripts::wholeCall('never said'));

        self::assertNull($this->draw());
        self::assertSame([], $this->provider->requests());
    }

    /** The error flash the seller reads after a failed draw. */
    private function failureMessage(): string
    {
        self::assertNull($this->draw());
        self::assertResponseRedirects('/');
        $this->client->followRedirect();

        return trim($this->client->getCrawler()->filter('.flash.error')->text());
    }

    public function testARefusedKeyIsReportedClearlyAndNotSentAgainInTheSameRequest(): void
    {
        $this->provider->script([['times' => 0, 'match' => [], 'respond' => ['kind' => 'status', 'status' => 401, 'body' => ['error' => ['message' => 'Incorrect API key provided.', 'code' => 'invalid_api_key']]]]]);

        self::assertStringContainsString('OpenAI refused your API key', $this->failureMessage());
        self::assertCount(1, $this->provider->requests(), 'one refused request, then the draw stops: no investigation/structured/retry cascade');
    }

    public function testARateLimitRestsTheKeyForRetryAfterAndThenRecovers(): void
    {
        $this->provider->script([
            ['times' => 1, 'match' => [], 'respond' => ['kind' => 'status', 'status' => 429, 'headers' => ['Retry-After' => '2'], 'body' => ['error' => ['message' => 'Rate limit reached', 'type' => 'requests']]]],
            ...ProviderScripts::wholeCall('never said'),
        ]);

        self::assertStringContainsString('OpenAI is limiting requests', $this->failureMessage());
        self::assertCount(1, $this->provider->requests());

        // The seller clicks again at once: nothing reaches the provider while its Retry-After runs.
        self::assertStringContainsString('OpenAI is limiting requests', $this->failureMessage());
        self::assertCount(1, $this->provider->requests(), 'no retry storm: the second click was refused locally');

        sleep(3);
        self::assertNotNull($this->draw(), 'after Retry-After the key is used again');
        self::assertGreaterThan(1, \count($this->provider->requests()));
    }

    public function testAProviderErrorIsBoundedAndSaysTheModelFailed(): void
    {
        $this->provider->script([['times' => 0, 'match' => [], 'respond' => ['kind' => 'status', 'status' => 500, 'body' => ['error' => ['message' => 'The server had an error']]]]]);

        self::assertStringContainsString('could not be prepared', $this->failureMessage());
        // investigation + structured answer, once more for the draw's single retry: never more.
        self::assertLessThanOrEqual(4, \count($this->provider->requests()));

        // A 500 is not a verdict on the key: it is not condemned and not made to rest.
        $this->provider->reset();
        $this->provider->script(ProviderScripts::wholeCall('ok'));
        self::assertNotNull($this->draw());
    }

    public function testAMalformedAnswerIsRefusedAndStoresNothing(): void
    {
        $this->provider->script([['times' => 0, 'match' => ['hasResponseFormat' => true], 'respond' => ['kind' => 'malformed']], ...ProviderScripts::investigation(ProviderScripts::WRITER)]);

        self::assertStringContainsString('could not be prepared', $this->failureMessage());
        self::assertLessThanOrEqual(4, \count($this->provider->requests()));
        self::assertSame([], $this->service(\App\Repository\ScenarioRepository::class)->recentSurpriseCalls($this->service(\App\Repository\MemberRepository::class)->findOneBy(['email' => 'seller@decroche.test'])));
    }

    public function testASlowProviderTimesOutInsteadOfHangingTheRequest(): void
    {
        $this->provider->deactivate();
        $this->provider->activate(['AI_PROVIDER_MODE' => 'byok', 'PROVIDER_TEST_TIMEOUT' => '0.4']);
        $this->client->getKernel()->shutdown();
        $this->provider->script([['times' => 0, 'match' => [], 'respond' => ['kind' => 'slow', 'delayMs' => 2500, 'then' => ['kind' => 'chat', 'content' => 'too late']]]]);

        $started = microtime(true);
        self::assertStringContainsString('could not be prepared', $this->failureMessage());
        self::assertLessThan(6.0, microtime(true) - $started, 'the client gave up after its idle timeout');
        self::assertLessThanOrEqual(4, \count($this->provider->requests()));
    }

    public function testARedirectIsNeverFollowedAndTheKeyGoesNowhereElse(): void
    {
        $other = 'https://127.0.0.1:'.$this->provider->port.'/captured';
        $this->provider->script([['times' => 0, 'match' => [], 'respond' => ['kind' => 'redirect', 'location' => $other]]]);

        self::assertStringContainsString('could not be prepared', $this->failureMessage());
        $paths = array_column($this->provider->requests(), 'path');
        self::assertNotContains('/captured', $paths, 'the redirect target never received a request (nor the key)');
        self::assertSame(['/v1/chat/completions'], array_values(array_unique($paths)));
    }

    public function testACutStreamIsAnErrorNotAFinishedAnswerAndIsNotReplayed(): void
    {
        $this->provider->script([['times' => 1, 'match' => ['stream' => true], 'respond' => ['kind' => 'sse-cut', 'content' => 'We set aside about thirty thousand euros. And then it stops in the middle of a sentence. ']], ...ProviderScripts::wholeCall()]);
        $call = $this->pickUp();
        $started = microtime(true);
        $events = $this->talk($call, 'What budget?');

        self::assertSame('error', end($events)['t'], 'a dropped connection is not a finished answer');
        self::assertLessThan(5.0, microtime(true) - $started, 'no 10 s server-sent-events reconnection pause');
        $streams = array_values(array_filter($this->provider->requests(), static fn (array $r): bool => true === ($r['body']['stream'] ?? false)));
        self::assertCount(1, $streams, 'the cut request was not silently re-sent (it would be billed twice)');
        self::assertSame(CallStatus::Live, $this->reloadCall($call->id)->status, 'the call is still live and the seller can speak again');
    }
}
