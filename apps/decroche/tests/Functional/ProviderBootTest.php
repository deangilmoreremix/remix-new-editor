<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Ai\ModelException;
use App\Ai\OpenAiKeyAuthClient;
use App\Ai\OpenAiKeyResolver;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

/**
 * The instance starts, serves and says what it needs in every provider mode, with no model key at all, and the model client is
 * decorated exactly once.
 */
final class ProviderBootTest extends FunctionalTestCase
{
    /** @var array<string, mixed> */
    private array $server = [];

    protected function setUp(): void
    {
        foreach (['AI_API_KEY', 'AI_PROVIDER_MODE', 'OPENAI_ENCRYPTION_KEY', 'SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY'] as $name) {
            $this->server[$name] = $_SERVER[$name] ?? null;
        }
        parent::setUp();
    }

    protected function tearDown(): void
    {
        foreach ($this->server as $name => $value) {
            null === $value ? $_SERVER[$name] = $_ENV[$name] = '' : $_SERVER[$name] = $_ENV[$name] = $value;
            putenv($name.(null === $value ? '' : '='.$value));
        }
        parent::tearDown();
    }

    #[DataProvider('modes')]
    public function testItBootsAndServesWithAnEmptyAiApiKey(string $mode): void
    {
        $_SERVER['AI_API_KEY'] = $_ENV['AI_API_KEY'] = '';
        $_SERVER['AI_PROVIDER_MODE'] = $_ENV['AI_PROVIDER_MODE'] = $mode;
        $this->client->getKernel()->shutdown();

        $this->client->request('GET', '/login');
        $this->client->followRedirects();
        $this->client->request('GET', '/login');

        self::assertResponseIsSuccessful();
        self::assertSelectorExists('form');
        // Nothing to send, whatever the mode: platform with no platform key is "off", never a crash.
        self::assertNull($this->service(OpenAiKeyResolver::class)->effective());
    }

    /** @return iterable<string, array{string}> */
    public static function modes(): iterable
    {
        yield 'byok' => ['byok'];
        yield 'platform' => ['platform'];
        yield 'disabled' => ['disabled'];
        yield 'unset' => [''];
    }

    public function testItBootsWithNoEncryptionKeyEither(): void
    {
        foreach (['OPENAI_ENCRYPTION_KEY', 'SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY', 'AI_API_KEY'] as $name) {
            $_SERVER[$name] = $_ENV[$name] = '';
        }
        $this->client->getKernel()->shutdown();

        $this->client->followRedirects();
        $this->client->request('GET', '/login');
        self::assertResponseIsSuccessful();

        $resolver = $this->service(OpenAiKeyResolver::class);
        self::assertNotNull($resolver->encryptionError(), 'The page says why a key cannot be saved.');
        self::assertFalse($resolver->hasStored());
    }

    public function testTheModelClientIsDecoratedOnceAndByTheKeyAuthClient(): void
    {
        $client = $this->service('test.ai.http_client');

        self::assertInstanceOf(OpenAiKeyAuthClient::class, $client);
        $inner = (new \ReflectionProperty(OpenAiKeyAuthClient::class, 'inner'))->getValue($client);
        self::assertNotInstanceOf(OpenAiKeyAuthClient::class, $inner, 'No double decoration.');
        self::assertContains(parse_url($_SERVER['AI_BASE_URL'] ?? 'https://router.huggingface.co/v1', \PHP_URL_HOST), $client->approvedHosts());

        // No platform key must reach a model without a customer key: the decorated client refuses before the network.
        $this->expectException(ModelException::class);
        $client->request('POST', ($_SERVER['AI_BASE_URL'] ?? 'https://router.huggingface.co/v1').'/chat/completions', ['auth_bearer' => 'sk-platform-0000000000']);
    }

    public function testTheContainerAndTheRotateCommandAreWired(): void
    {
        $application = new Application($this->client->getKernel());
        $tester = new CommandTester($application->find('app:openai-key:rotate'));

        $tester->execute(['--dry-run' => true]);

        self::assertStringContainsString('Dry run: 0 re-encrypted', $tester->getDisplay());
        self::assertSame(0, $tester->getStatusCode());
    }
}
