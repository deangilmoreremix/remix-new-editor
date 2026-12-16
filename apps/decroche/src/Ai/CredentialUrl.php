<?php

declare(strict_types=1);

namespace App\Ai;

use Symfony\Component\HttpClient\HttpClientTrait;

/**
 * The final URL of a request as the HTTP client will resolve it (relative to base_uri), reduced to what decides whether a
 * credential may be attached: scheme and host. Uses the client's own URL parser so that what is checked is what is sent.
 */
final class CredentialUrl
{
    use HttpClientTrait {
        parseUrl as private parse;
        resolveUrl as private resolve;
    }

    /** @return array{scheme: string, host: string}|null null when the URL cannot be resolved to an absolute one */
    public static function resolveTarget(string $url, ?string $baseUri): ?array
    {
        try {
            $parts = self::resolve(self::parse($url), null !== $baseUri && '' !== $baseUri ? self::parse($baseUri) : null);
        } catch (\Throwable) {
            return null;
        }

        $authority = (string) ($parts['authority'] ?? '');
        // A URL with credentials in it ("https://approved.example@evil.example") is never a place to send ours.
        if ('' === $authority || str_contains($authority, '@') || null === ($parts['scheme'] ?? null)) {
            return null;
        }

        $host = parse_url('https:'.$authority, PHP_URL_HOST);
        if (!\is_string($host) || '' === $host) {
            return null;
        }

        return ['scheme' => strtolower(rtrim($parts['scheme'], ':')), 'host' => strtolower(rtrim($host, '.'))];
    }
}
