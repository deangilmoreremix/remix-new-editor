<?php

declare(strict_types=1);

namespace App\Host;

/**
 * The 60-second single sign-on token minted by netlify/functions/_shared/smartsalesToken.js:
 *
 *   base64url(JSON claims) . base64url(HMAC-SHA256(secret, body))
 *   { v:1, aud:'smartsalesai', iss:'remix', sub:<clerk user id>, email, name, iat, exp, jti }
 *
 * This class is the only verifier: signature (constant-time), version, audience, issuer, issue time, expiry, and single
 * use (the jti is kept in cache.app for the token's remaining life, so a replayed link is refused). Both sides are covered
 * by netlify/functions/__tests__/smartsales-session.test.js.
 */
final class SsoToken
{
    public const AUDIENCE = 'smartsalesai';
    /** The same signer, for the short-lived key push (the studio runs inside a cross-origin frame where cookie CORS is not usable). */
    public const AUDIENCE_KEY = 'smartsales-key';
    public const ISSUER = 'remix';
    private const MAX_CLOCK_SKEW_SECONDS = 120;

    /**
     * Grace on `exp`, in seconds. The token lives 60 seconds and the pod's clock can run slightly behind the minting host: with
     * a strict `exp < now` a pod 61 s behind would reject every sign-in. The JS reference verifier
     * (netlify/functions/_shared/smartsalesToken.js) deliberately stays strict: this tolerance is a deployment accommodation
     * for the PHP verifier only, not part of the token contract the two sides agree on.
     */
    private const EXPIRY_TOLERANCE_SECONDS = 30;

    public function __construct(
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire('%env(default:smartsales_sso_secret:SMARTSALES_SSO_SECRET)%')]
        private readonly string $secret,
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire(service: 'cache.app')]
        private readonly \Psr\Cache\CacheItemPoolInterface $cache,
        /** When given, the database decides who redeemed a token first (atomic, shared by every worker); the cache is the fallback. */
        private readonly ?SsoReplayStore $replay = null,
    ) {
    }

    /**
     * @return array{externalId:string,email:string,name:string,jti:string,exp:int}
     *
     * @throws HostSsoException
     */
    public function verify(string $token, ?int $now = null, string $audience = self::AUDIENCE): array
    {
        if (strlen($this->secret) < 32) {
            throw new HostSsoException('not_configured');
        }

        $now ??= time();
        $dot = strpos($token, '.');
        if (false === $dot || 0 === $dot || $dot === strlen($token) - 1) {
            throw new HostSsoException('malformed');
        }
        $body = substr($token, 0, $dot);
        $signature = substr($token, $dot + 1);

        $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', $body, $this->secret, true)), '+/', '-_'), '=');
        if (!hash_equals($expected, $signature)) {
            throw new HostSsoException('signature');
        }

        $json = base64_decode(strtr($body, '-_', '+/'), true);
        $claims = false === $json ? null : json_decode($json, true);
        if (!is_array($claims)) {
            throw new HostSsoException('malformed');
        }

        if (1 !== ($claims['v'] ?? null)) {
            throw new HostSsoException('version');
        }
        if ($audience !== ($claims['aud'] ?? null) || self::ISSUER !== ($claims['iss'] ?? null)) {
            throw new HostSsoException('audience');
        }
        $exp = $claims['exp'] ?? null;
        $iat = $claims['iat'] ?? null;
        if (!is_int($exp) || !is_int($iat)) {
            throw new HostSsoException('claims');
        }
        if ($exp < $now - self::EXPIRY_TOLERANCE_SECONDS) {
            throw new HostSsoException('expired');
        }
        if ($iat > $now + self::MAX_CLOCK_SKEW_SECONDS) {
            throw new HostSsoException('issued_at');
        }

        $sub = $claims['sub'] ?? null;
        $email = $claims['email'] ?? null;
        $jti = $claims['jti'] ?? null;
        if (!is_string($sub) || '' === $sub || !is_string($email) || '' === $email || !is_string($jti) || '' === $jti) {
            throw new HostSsoException('claims');
        }

        // The sign-in handshake is single use: the first redemption claims the id, any later one is a replay. The key token is
        // a scoped credential, not a handshake — the studio uses it for a status GET and then a PUT, and may re-sync within its
        // five minutes — so it is deliberately reusable until it expires.
        if (self::AUDIENCE === $audience) {
            // Kept as long as the token can still be accepted, tolerance included: otherwise a token replayed during the grace
            // window would find the id gone and pass again.
            $keep = max(1, $exp + self::EXPIRY_TOLERANCE_SECONDS - $now);
            $id = hash('sha256', $audience.'|'.$jti);
            if (null !== $this->replay) {
                if (!$this->replay->claim($id, $now + $keep, $now)) {
                    throw new HostSsoException('replayed');
                }
            } else {
                $item = $this->cache->getItem('smartsales.sso.jti.'.$id);
                if ($item->isHit()) {
                    throw new HostSsoException('replayed');
                }
                $item->set(true)->expiresAfter($keep);
                $this->cache->save($item);
            }
        }

        return [
            'externalId' => $sub,
            'email' => mb_strtolower(trim($email)),
            'name' => is_string($claims['name'] ?? null) ? trim($claims['name']) : '',
            'jti' => $jti,
            'exp' => $exp,
        ];
    }
}
