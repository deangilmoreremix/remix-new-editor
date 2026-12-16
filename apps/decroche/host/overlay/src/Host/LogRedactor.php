<?php

declare(strict_types=1);

namespace App\Host;

use Monolog\Attribute\AsMonologProcessor;
use Monolog\LogRecord;

/**
 * Keeps the sign-in token out of the logs. The studio opens the pod at /api/host/sso/exchange?token=…, and the framework's
 * own debug lines ("Matched route", with the request URI) carry the whole query. In production Monolog's fingers-crossed
 * handler flushes that debug buffer whenever the same request later errors, which would write a live (60 s, single-use)
 * credential to stderr. Every string in a record's message and context that holds a `token=` query value is masked.
 */
#[AsMonologProcessor]
final class LogRedactor
{
    public function __invoke(LogRecord $record): LogRecord
    {
        return $record->with(message: self::scrub($record->message), context: self::scrubAll($record->context));
    }

    /** @param array<array-key, mixed> $values @return array<array-key, mixed> */
    private static function scrubAll(array $values): array
    {
        foreach ($values as $key => $value) {
            $values[$key] = \is_array($value) ? self::scrubAll($value) : (\is_string($value) ? self::scrub($value) : $value);
        }

        return $values;
    }

    private static function scrub(string $text): string
    {
        return preg_replace('/([?&](?:token|key|apiKey|api_key|access_token)=)[^&#\s"\']+/i', '$1[redacted]', $text) ?? $text;
    }
}
