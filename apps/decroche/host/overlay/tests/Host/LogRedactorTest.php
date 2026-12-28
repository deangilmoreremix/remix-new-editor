<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\LogRedactor;
use Monolog\Level;
use Monolog\LogRecord;
use PHPUnit\Framework\TestCase;

class LogRedactorTest extends TestCase
{
    public function testTheSignInTokenNeverReachesALogLine(): void
    {
        $uri = 'http://pod.test/api/host/sso/exchange?token=eyJ2IjoxfQ.signature_part-1&practice=1';
        $record = new LogRecord(new \DateTimeImmutable(), 'request', Level::Debug, 'Matched route '.$uri, ['request_uri' => $uri, 'nested' => ['url' => $uri], 'n' => 3]);
        $out = (new LogRedactor())($record);

        $json = json_encode([$out->message, $out->context], \JSON_THROW_ON_ERROR);
        self::assertStringNotContainsString('eyJ2IjoxfQ', $json);
        self::assertStringNotContainsString('signature_part', $json);
        self::assertStringContainsString('token=[redacted]&practice=1', $out->context['request_uri'], 'The rest of the URL stays readable.');
        self::assertSame(3, $out->context['n']);
    }
}
