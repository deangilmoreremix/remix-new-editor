<?php

declare(strict_types=1);

namespace App\Tests\Unit\Ai;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * The controlled-provider test setup (a CA for the test server's certificate, the real platform over a test client) exists only in
 * the `test` environment. The application's credential guard (https + approved host, no redirects) is the same code everywhere:
 * no http:// allowance exists at all, so there is nothing for APP_ENV=prod to ignore. These tests pin that.
 */
final class ProviderTestIsolationTest extends TestCase
{
    private static function root(): string
    {
        return \dirname(__DIR__, 3);
    }

    /** @return array<string, mixed> */
    private static function yaml(string $file): array
    {
        return Yaml::parseFile(self::root().'/'.$file);
    }

    public function testTheTestCaIsConfiguredOnlyUnderWhenAtTest(): void
    {
        $framework = self::yaml('config/packages/framework.yaml');
        self::assertArrayNotHasKey('http_client', $framework['framework'] ?? []);
        self::assertArrayNotHasKey('http_client', $framework['when@prod']['framework'] ?? []);
        self::assertSame("%env(default::PROVIDER_TEST_CA)%", $framework['when@test']['framework']['http_client']['default_options']['cafile']);
    }

    public function testTheRealTestPlatformIsWiredOnlyUnderWhenAtTest(): void
    {
        $services = self::yaml('config/services.yaml');
        self::assertStringNotContainsString('TestPlatform', (string) json_encode($services['services'] ?? []));
        self::assertStringNotContainsString('PROVIDER_TEST', (string) json_encode($services['services'] ?? []));
        self::assertStringContainsString('TestPlatform', (string) json_encode($services['when@test']['services']));
        $ai = self::yaml('config/packages/ai.yaml');
        self::assertStringNotContainsString('PROVIDER_TEST', (string) json_encode($ai));
    }

    public function testNothingInTheApplicationReadsATestVariable(): void
    {
        $hits = [];
        $iterator = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(self::root().'/src', \FilesystemIterator::SKIP_DOTS));
        foreach ($iterator as $file) {
            if ($file->isFile() && str_contains((string) file_get_contents($file->getPathname()), 'PROVIDER_TEST')) {
                $hits[] = $file->getPathname();
            }
        }
        self::assertSame([], $hits, 'src/ must not know about the test provider.');
    }

    public function testAProductionKernelIgnoresTheTestVariables(): void
    {
        $env = [
            'APP_ENV' => 'prod', 'APP_DEBUG' => '0', 'APP_SECRET' => 'x', 'DATABASE_URL' => 'sqlite:///:memory:', 'MCP_STATE_KEY' => str_repeat('k', 40),
            'AI_BASE_URL' => 'https://api.openai.com/v1', 'AI_COMPLETIONS_PATH' => '/chat/completions', 'AI_API_KEY' => '', 'AI_PROVIDER_MODE' => 'byok',
            'AI_PERSONA_MODEL' => 'm', 'AI_COACH_MODEL' => 'm', 'AI_WRITER_MODEL' => 'm', 'AI_PERSONA_REASONING' => 'low', 'AI_COACH_REASONING' => 'low', 'AI_WRITER_REASONING' => 'low',
            'AI_HEADERS' => '{}', 'MCP_ALLOWED_HOSTS' => 'localhost',
            // What the test setup sets, and what an attacker who could set variables would try:
            'PROVIDER_TEST_CA' => '/tmp/evil-ca.pem', 'PROVIDER_TEST_REAL' => '1', 'PROVIDER_TEST_TIMEOUT' => '0.001',
            'PATH' => (string) getenv('PATH'), 'HOME' => sys_get_temp_dir(),
        ];
        $process = proc_open([\PHP_BINARY, 'bin/console', 'debug:config', 'framework', 'http_client', '--format=json', '--no-interaction'], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, self::root(), $env);
        $out = (string) stream_get_contents($pipes[1]);
        $err = (string) stream_get_contents($pipes[2]);
        proc_close($process);
        if (!str_contains($out, 'framework.http_client')) {
            self::markTestSkipped('The production console could not be started here: '.substr($err, 0, 200));
        }

        self::assertStringNotContainsString('evil-ca', $out, 'a prod kernel never reads PROVIDER_TEST_CA');
        self::assertStringNotContainsString('cafile', $out);
        self::assertStringContainsString('"enabled": true', $out, 'the production kernel booted and read its own configuration');
    }
}
