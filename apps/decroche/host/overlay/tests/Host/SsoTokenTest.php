<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\HostSsoException;
use App\Host\SsoToken;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;

/**
 * The sign-in token is the only thing between a SmartVideo customer and someone else's workspace. These tests pin the contract
 * netlify/functions/_shared/smartsalesToken.js signs: format, HMAC, audience, issuer, clock, and single use.
 *
 * (Requires the patched tree: run `node host/apply.mjs --apply` first, or run inside the Docker image.)
 */
final class SsoTokenTest extends TestCase
{
    private const SECRET = 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
    private const NOW = 1_800_000_000;

    private function token(array $over = [], string $secret = self::SECRET): string
    {
        $claims = array_merge([
            'v' => 1,
            'aud' => 'smartsalesai',
            'iss' => 'remix',
            'sub' => 'user_123',
            'email' => 'Dean@Example.com',
            'name' => 'Dean R',
            'iat' => self::NOW,
            'exp' => self::NOW + 60,
            'jti' => bin2hex(random_bytes(8)),
        ], $over);
        $body = rtrim(strtr(base64_encode(json_encode($claims)), '+/', '-_'), '=');

        return $body.'.'.rtrim(strtr(base64_encode(hash_hmac('sha256', $body, $secret, true)), '+/', '-_'), '=');
    }

    private function verifier(?ArrayAdapter $cache = null): SsoToken
    {
        return new SsoToken(self::SECRET, $cache ?? new ArrayAdapter());
    }

    public function testAcceptsTheTokenTheSessionFunctionMints(): void
    {
        $claims = $this->verifier()->verify($this->token(), self::NOW);

        self::assertSame('user_123', $claims['externalId']);
        self::assertSame('dean@example.com', $claims['email']);
        self::assertSame('Dean R', $claims['name']);
    }

    public function testRefusesATamperedBody(): void
    {
        [$body, $sig] = explode('.', $this->token());
        $claims = json_decode(base64_decode(strtr($body, '-_', '+/')), true);
        $claims['sub'] = 'user_evil';
        $evil = rtrim(strtr(base64_encode(json_encode($claims)), '+/', '-_'), '=');

        $this->expectException(HostSsoException::class);
        $this->verifier()->verify($evil.'.'.$sig, self::NOW);
    }

    public function testRefusesAnotherSecretWrongAudienceAndExpiry(): void
    {
        foreach ([
            fn () => $this->verifier()->verify($this->token([], 'y'.str_repeat('y', 47)), self::NOW),
            fn () => $this->verifier()->verify($this->token(['aud' => 'otherapp']), self::NOW),
            fn () => $this->verifier()->verify($this->token(['iss' => 'elsewhere']), self::NOW),
            // 31 s past expiry: outside the 30 s clock-skew tolerance the PHP verifier allows.
            fn () => $this->verifier()->verify($this->token(['exp' => self::NOW - 31]), self::NOW),
            fn () => $this->verifier()->verify($this->token(['iat' => self::NOW + 600]), self::NOW),
            fn () => $this->verifier()->verify($this->token(['v' => 2]), self::NOW),
        ] as $i => $attempt) {
            try {
                $attempt();
                self::fail('attempt '.$i.' should have been refused');
            } catch (HostSsoException) {
                self::addToAssertionCount(1);
            }
        }
    }

    public function testAcceptsATokenThatExpiredWithinTheClockTolerance(): void
    {
        // A pod clock a few seconds behind must not reject every sign-in; the JS reference verifier stays strict on purpose.
        $claims = $this->verifier()->verify($this->token(['exp' => self::NOW - 10]), self::NOW);

        self::assertSame('user_123', $claims['externalId']);
    }

    public function testRefusesReplayOfTheSameJti(): void
    {
        $cache = new ArrayAdapter();
        $token = $this->token(['jti' => 'fixed-jti']);

        $this->verifier($cache)->verify($token, self::NOW);

        $this->expectException(HostSsoException::class);
        $this->verifier($cache)->verify($token, self::NOW);
    }

    public function testRefusesWhenTheSecretIsTooShort(): void
    {
        $verifier = new SsoToken('short', new ArrayAdapter());

        $this->expectException(HostSsoException::class);
        $verifier->verify($this->token(), self::NOW);
    }

    private function reason(callable $attempt): string
    {
        try {
            $attempt();
        } catch (HostSsoException $e) {
            return $e->reason;
        }

        return 'accepted';
    }

    public function testEachRefusalNamesItsReason(): void
    {
        self::assertSame('signature', $this->reason(fn () => $this->verifier()->verify($this->token([], str_repeat('y', 48)), self::NOW)));
        self::assertSame('audience', $this->reason(fn () => $this->verifier()->verify($this->token(['aud' => 'otherapp']), self::NOW)));
        self::assertSame('audience', $this->reason(fn () => $this->verifier()->verify($this->token(['iss' => 'elsewhere']), self::NOW)));
        self::assertSame('expired', $this->reason(fn () => $this->verifier()->verify($this->token(['exp' => self::NOW - 31]), self::NOW)));
        self::assertSame('issued_at', $this->reason(fn () => $this->verifier()->verify($this->token(['iat' => self::NOW + 121]), self::NOW)));
        self::assertSame('version', $this->reason(fn () => $this->verifier()->verify($this->token(['v' => 2]), self::NOW)));
        self::assertSame('claims', $this->reason(fn () => $this->verifier()->verify($this->token(['jti' => '']), self::NOW)));
        self::assertSame('claims', $this->reason(fn () => $this->verifier()->verify($this->token(['sub' => '']), self::NOW)));
        self::assertSame('claims', $this->reason(fn () => $this->verifier()->verify($this->token(['exp' => '1800000060']), self::NOW)));
        self::assertSame('not_configured', $this->reason(fn () => (new SsoToken('short', new ArrayAdapter()))->verify($this->token(), self::NOW)));
    }

    public function testTheThirtySecondSkewBoundaryIsInclusive(): void
    {
        self::assertSame('accepted', $this->reason(fn () => $this->verifier()->verify($this->token(['exp' => self::NOW - 30]), self::NOW)));
        self::assertSame('expired', $this->reason(fn () => $this->verifier()->verify($this->token(['exp' => self::NOW - 31]), self::NOW)));
        // An issue time up to 120 s ahead is a slow clock, not an attack.
        self::assertSame('accepted', $this->reason(fn () => $this->verifier()->verify($this->token(['iat' => self::NOW + 120]), self::NOW)));
    }

    public function testAReplayDuringTheGraceWindowIsStillRefused(): void
    {
        $cache = new ArrayAdapter();
        $token = $this->token(['jti' => 'grace', 'exp' => self::NOW - 20]);

        self::assertSame('accepted', $this->reason(fn () => $this->verifier($cache)->verify($token, self::NOW)));
        self::assertSame('replayed', $this->reason(fn () => $this->verifier($cache)->verify($token, self::NOW + 5)));
    }

    public function testMalformedTokensAreRefused(): void
    {
        foreach (['', 'nodot', '.sig', 'body.', 'a.b.c', str_repeat('A', 40).'.'.str_repeat('B', 43)] as $bad) {
            self::assertNotSame('accepted', $this->reason(fn () => $this->verifier()->verify($bad, self::NOW)), json_encode($bad));
        }
        // A signed body that is not JSON.
        $body = rtrim(strtr(base64_encode('not json'), '+/', '-_'), '=');
        $signed = $body.'.'.rtrim(strtr(base64_encode(hash_hmac('sha256', $body, self::SECRET, true)), '+/', '-_'), '=');
        self::assertSame('malformed', $this->reason(fn () => $this->verifier()->verify($signed, self::NOW)));
    }

    public function testTheTwoAudiencesCannotBeSwapped(): void
    {
        $handshake = $this->token();
        $key = $this->token(['aud' => SsoToken::AUDIENCE_KEY]);

        self::assertSame('audience', $this->reason(fn () => $this->verifier()->verify($key, self::NOW)), 'A key token does not sign anyone in.');
        self::assertSame('audience', $this->reason(fn () => $this->verifier()->verify($handshake, self::NOW, SsoToken::AUDIENCE_KEY)), 'A handshake token cannot manage a key.');
    }

    public function testTheKeyTokenIsReusableUntilItExpires(): void
    {
        $cache = new ArrayAdapter();
        $key = $this->token(['aud' => SsoToken::AUDIENCE_KEY, 'jti' => 'k1']);

        self::assertSame('accepted', $this->reason(fn () => $this->verifier($cache)->verify($key, self::NOW, SsoToken::AUDIENCE_KEY)));
        self::assertSame('accepted', $this->reason(fn () => $this->verifier($cache)->verify($key, self::NOW + 5, SsoToken::AUDIENCE_KEY)));
        self::assertSame('expired', $this->reason(fn () => $this->verifier($cache)->verify($key, self::NOW + 200, SsoToken::AUDIENCE_KEY)));
    }
}
