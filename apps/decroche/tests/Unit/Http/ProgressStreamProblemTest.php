<?php

declare(strict_types=1);

namespace App\Tests\Unit\Http;

use App\Ai\ProviderProblem;
use App\Http\ProgressStream;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * A long piece of work that fails because of the customer's key says so (no key, key refused, rate limit), and only a genuine
 * provider failure says "unreachable". Nothing from the provider (key, headers, body) reaches the message.
 */
final class ProgressStreamProblemTest extends TestCase
{
    /** @return iterable<string, array{?string, string}> */
    public static function cases(): iterable
    {
        yield 'no key saved' => [ProviderProblem::KEY_MISSING, 'T:ai.problem.key_missing'];
        yield 'key refused (401)' => [ProviderProblem::KEY_REJECTED, 'T:ai.problem.key_rejected'];
        yield 'rate limited' => [ProviderProblem::RATE_LIMITED, 'T:ai.problem.rate_limited'];
        yield 'provider unreachable' => [null, 'T:onboarding.analysis.failed'];
    }

    #[DataProvider('cases')]
    public function testFailureMessage(?string $kind, string $expected): void
    {
        $problem = new ProviderProblem();
        if (null !== $kind) {
            $problem->record($kind);
        }
        $translator = new class implements TranslatorInterface {
            public function trans(string $id, array $parameters = [], ?string $domain = null, ?string $locale = null): string
            {
                return 'T:'.$id;
            }

            public function getLocale(): string
            {
                return 'en';
            }
        };
        $stream = new ProgressStream($translator, new NullLogger(), $problem);
        $response = $stream->response(
            Request::create('/'),
            static fn (): string => throw new \RuntimeException('Bearer sk-secret-KEY raw {"error":"payload"}'),
            static fn (): array => ['error' => 'T:onboarding.analysis.failed'],
        );
        ob_start();
        $response->sendContent();
        $out = (string) ob_get_clean();

        self::assertStringContainsString($expected, $out);
        self::assertStringNotContainsString('sk-secret', $out);
        self::assertStringNotContainsString('payload', $out);
    }
}
