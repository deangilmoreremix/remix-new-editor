<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Ai\OpenAiKeyAuthClient;
use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyResolver;
use App\Tests\Fake\InMemoryOpenAiKeyRepository;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Yaml\Yaml;

/**
 * SmartSales AI runs its three hosted agents (persona, coach, scenario writer) on the customer's OpenAI key and nothing else:
 *  - when the operator names no provider, the Beam entrypoint pins api.openai.com and the same OpenAI model for all three;
 *  - the three agents share one platform and take their model from the environment (no provider is hard-coded in the config);
 *  - the customer's key goes only to api.openai.com over https, never to another provider, a look-alike host, plain http or a redirect.
 *
 * Proves the configuration and the credential routing. It proves nothing about api.openai.com itself: no request leaves this test.
 */
final class OpenAiOnlyTest extends TestCase
{
    private const KEY = 'sk-customer-CCCCCCCCCCCCCCCCCCCCCCCC';
    private const PLATFORM = 'sk-platform-OWNER-000000000000000000';
    private const OPENAI = 'https://api.openai.com/v1';

    private static function project(): string
    {
        return \dirname(__DIR__, 2);
    }

    /**
     * Runs the entrypoint's provider-defaulting block on its own, in a clean environment, and returns the variables it exported.
     *
     * @param array<string, string> $env
     *
     * @return array<string, string>
     */
    private function entrypointDefaults(array $env): array
    {
        $file = self::project().'/docker/beam-entrypoint.sh';
        if (!is_file($file)) {
            self::markTestSkipped('docker/beam-entrypoint.sh is not in this tree.');
        }
        $source = (string) file_get_contents($file);
        self::assertSame(1, preg_match('/^if \[ -z "\$\{AI_BASE_URL:-\}" \]; then\n.*?^fi$/ms', $source, $block), 'The provider-defaulting block moved: update this test.');
        $script = $block[0]."\nenv\n";
        $handle = proc_open(['/bin/sh', '-c', $script], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, null, $env + ['PATH' => '/usr/bin:/bin']);
        self::assertIsResource($handle);
        $out = (string) stream_get_contents($pipes[1]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        self::assertSame(0, proc_close($handle));
        $vars = [];
        foreach (explode("\n", $out) as $line) {
            if (str_contains($line, '=')) {
                [$k, $v] = explode('=', $line, 2);
                $vars[$k] = $v;
            }
        }

        return $vars;
    }

    public function testWithNoProviderChosenAllThreeAgentsRunOnOpenAi(): void
    {
        $vars = $this->entrypointDefaults([]);

        self::assertSame(self::OPENAI, $vars['AI_BASE_URL']);
        foreach (['AI_PERSONA_MODEL', 'AI_COACH_MODEL', 'AI_WRITER_MODEL'] as $model) {
            self::assertSame('gpt-5.4-mini', $vars[$model], $model);
        }
        foreach (['AI_PERSONA_REASONING', 'AI_COACH_REASONING', 'AI_WRITER_REASONING'] as $effort) {
            self::assertSame('low', $vars[$effort], $effort);
        }
        foreach ($vars as $name => $value) {
            if (str_starts_with($name, 'AI_')) {
                self::assertDoesNotMatchRegularExpression('/huggingface|deepseek|gpt-oss/i', $value, $name.' must not point at another provider.');
            }
        }
    }

    public function testAProviderTheOperatorChoseIsNeverOverwritten(): void
    {
        $vars = $this->entrypointDefaults(['AI_BASE_URL' => 'https://llm.operator.test/v1', 'AI_PERSONA_MODEL' => 'their-model']);

        self::assertSame('https://llm.operator.test/v1', $vars['AI_BASE_URL']);
        self::assertSame('their-model', $vars['AI_PERSONA_MODEL']);
        self::assertArrayNotHasKey('AI_COACH_MODEL', $vars, 'The block only fills in defaults when no provider was chosen.');
    }

    public function testTheThreeAgentsShareOneProviderAndTakeTheirModelFromTheEnvironment(): void
    {
        $config = Yaml::parseFile(self::project().'/config/packages/ai.yaml')['ai'];

        $platforms = array_keys($config['platform']['generic']);
        self::assertSame(['decroche'], $platforms, 'One generic platform serves every agent.');
        self::assertSame('%env(AI_BASE_URL)%', $config['platform']['generic']['decroche']['base_url']);

        $expected = ['persona' => 'AI_PERSONA_MODEL', 'coach' => 'AI_COACH_MODEL', 'writer' => 'AI_WRITER_MODEL'];
        self::assertSame(array_keys($expected), array_keys($config['agent']));
        foreach ($expected as $agent => $variable) {
            self::assertSame('ai.platform.generic.decroche', $config['agent'][$agent]['platform'], $agent);
            self::assertSame('%env('.$variable.')%', $config['agent'][$agent]['model'], $agent.' reads its model from the environment, not from the config.');
        }
    }

    /** @return array{0: OpenAiKeyAuthClient, 1: \ArrayObject<int, array{url: string, auth: ?string, redirects: mixed}>} */
    private function client(): array
    {
        $crypto = new OpenAiKeyCrypto(base64_encode(str_repeat("\x02", 32)));
        $repository = new InMemoryOpenAiKeyRepository();
        $repository->saveEncrypted($crypto->encrypt(self::KEY));
        $resolver = new OpenAiKeyResolver($repository, $crypto, 'byok', self::PLATFORM, new NullLogger(), []);

        $sent = new \ArrayObject();
        $inner = new MockHttpClient(static function (string $method, string $url, array $options) use ($sent): MockResponse {
            $sent[] = ['url' => $url, 'auth' => $options['normalized_headers']['authorization'][0] ?? null, 'redirects' => $options['max_redirects'] ?? null];

            return new MockResponse('{}');
        });

        return [new OpenAiKeyAuthClient($inner, $resolver, self::OPENAI), $sent];
    }

    public function testTheOnlyApprovedHostIsApiOpenAiCom(): void
    {
        [$client] = $this->client();

        self::assertSame(['api.openai.com'], $client->approvedHosts());
    }

    public function testTheCustomerKeyIsSentToOpenAiAndNeverFollowsARedirect(): void
    {
        [$client, $sent] = $this->client();

        $client->request('POST', self::OPENAI.'/chat/completions', ['auth_bearer' => self::PLATFORM, 'json' => ['model' => 'gpt-5.4-mini']]);

        self::assertSame('Authorization: Bearer '.self::KEY, $sent[0]['auth'], 'The customer\'s key, not the platform\'s, goes to OpenAI.');
        self::assertSame(0, $sent[0]['redirects'], 'A redirect cannot carry the key to another host.');
    }

    /** @return iterable<string, array{string}> */
    public static function otherDestinations(): iterable
    {
        yield 'Hugging Face router' => ['https://router.huggingface.co/v1/chat/completions'];
        yield 'DeepSeek' => ['https://api.deepseek.com/v1/chat/completions'];
        yield 'look-alike host' => ['https://api.openai.com.evil.test/v1/chat/completions'];
        yield 'sub-domain of OpenAI' => ['https://eu.api.openai.com/v1/chat/completions'];
        yield 'plain http' => ['http://api.openai.com/v1/chat/completions'];
        yield 'user-info trick' => ['https://api.openai.com@evil.test/v1/chat/completions'];
    }

    #[DataProvider('otherDestinations')]
    public function testNoOtherDestinationEverSeesTheCustomerOrThePlatformKey(string $url): void
    {
        [$client, $sent] = $this->client();

        $client->request('POST', $url, ['auth_bearer' => self::PLATFORM, 'json' => []]);

        self::assertCount(1, $sent);
        $auth = (string) ($sent[0]['auth'] ?? '');
        self::assertStringNotContainsString(self::KEY, $auth, $url);
        self::assertStringNotContainsString(self::PLATFORM, $auth, $url);
    }
}
