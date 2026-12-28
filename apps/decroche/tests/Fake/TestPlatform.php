<?php

declare(strict_types=1);

namespace App\Tests\Fake;

use Symfony\AI\Platform\Bridge\Generic\FallbackModelCatalog;
use Symfony\AI\Platform\Bridge\Generic\Factory;
use Symfony\AI\Platform\Platform;
use Symfony\Contracts\EventDispatcher\EventDispatcherInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * The model platform of the test environment: the scripted one (no network) by default. With PROVIDER_TEST_REAL=1 it is the
 * REAL generic platform of config/packages/ai.yaml, built the way the Symfony AI bundle builds it (same factory, same
 * `ai.http_client` with its credential decorator, same completions path) so that the real agents' requests reach a controlled
 * provider (tests/Support/ProviderServer.php) over TLS.
 */
final class TestPlatform
{
    public static function platform(EventDispatcherInterface $dispatcher, HttpClientInterface $client): Platform
    {
        if ('1' !== (string) ($_SERVER['PROVIDER_TEST_REAL'] ?? getenv('PROVIDER_TEST_REAL'))) {
            return ScriptedModel::platform($dispatcher);
        }

        return Factory::createPlatform(
            baseUrl: (string) ($_SERVER['AI_BASE_URL'] ?? getenv('AI_BASE_URL')),
            apiKey: (string) ($_SERVER['AI_API_KEY'] ?? getenv('AI_API_KEY')),
            httpClient: $client,
            modelCatalog: new FallbackModelCatalog(),
            eventDispatcher: $dispatcher,
            supportsCompletions: true,
            supportsEmbeddings: false,
            completionsPath: (string) ($_SERVER['AI_COMPLETIONS_PATH'] ?? getenv('AI_COMPLETIONS_PATH')),
        );
    }
}
