<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\HostSessionCookieListener;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Session\Session;
use Symfony\Component\HttpFoundation\Session\Storage\MockArraySessionStorage;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\HttpKernel\KernelInterface;

/**
 * The session cookie must survive a cross-site iframe navigation on a hosted instance (see HostSessionCookieListener).
 */
final class HostSessionCookieTest extends TestCase
{
    private const NAME = 'DECROCHE_SESSION';

    protected function tearDown(): void
    {
        putenv('SMARTSALES_HOSTED');
        unset($_SERVER['SMARTSALES_HOSTED']);
    }

    public function testTheHostedSessionCookieIsSameSiteNoneSecureAndPartitioned(): void
    {
        putenv('SMARTSALES_HOSTED=1');
        $cookie = $this->listen([Cookie::create(self::NAME, 'abc', 0, '/', null, false, true, false, Cookie::SAMESITE_LAX)])[0];

        self::assertSame(self::NAME, $cookie->getName());
        self::assertSame('abc', $cookie->getValue(), 'The value must not change.');
        self::assertSame('none', $cookie->getSameSite());
        self::assertTrue($cookie->isSecure(), 'SameSite=None is only honoured with Secure, even though the app sees plain HTTP behind the proxy.');
        self::assertTrue($cookie->isPartitioned());
        self::assertTrue($cookie->isHttpOnly(), 'The cookie stays HttpOnly.');
        self::assertSame('/', $cookie->getPath());
        $header = $cookie->__toString();
        self::assertStringContainsString('samesite=none', strtolower($header));
        self::assertStringContainsString('secure', strtolower($header));
        self::assertStringContainsString('partitioned', strtolower($header));
    }

    public function testTheCookieThatDeletesTheSessionOnLogoutGetsTheSameAttributes(): void
    {
        putenv('SMARTSALES_HOSTED=1');
        $cookie = $this->listen([Cookie::create(self::NAME, null, 1, '/', null, false, true, false, Cookie::SAMESITE_LAX)])[0];

        self::assertTrue($cookie->isCleared());
        self::assertSame('none', $cookie->getSameSite());
        self::assertTrue($cookie->isSecure());
        self::assertTrue($cookie->isPartitioned(), 'A partitioned cookie is only cleared by a deletion that carries the same attributes.');
    }

    public function testEveryOtherCookieIsLeftAlone(): void
    {
        putenv('SMARTSALES_HOSTED=1');
        $other = Cookie::create('analytics', 'x', 0, '/', null, false, false, false, Cookie::SAMESITE_LAX);
        $cookies = $this->listen([$other, Cookie::create(self::NAME, 'abc', 0, '/', null, false, true, false, Cookie::SAMESITE_LAX)]);

        $byName = [];
        foreach ($cookies as $c) {
            $byName[$c->getName()] = $c;
        }
        self::assertSame('lax', $byName['analytics']->getSameSite());
        self::assertFalse($byName['analytics']->isSecure());
        self::assertFalse($byName['analytics']->isPartitioned());
        self::assertSame('none', $byName[self::NAME]->getSameSite());
    }

    public function testAStandaloneInstanceIsUnchanged(): void
    {
        putenv('SMARTSALES_HOSTED');
        $cookie = $this->listen([Cookie::create(self::NAME, 'abc', 0, '/', null, false, true, false, Cookie::SAMESITE_LAX)])[0];

        self::assertSame('lax', $cookie->getSameSite());
        self::assertFalse($cookie->isSecure());
        self::assertFalse($cookie->isPartitioned());
    }

    public function testAnyValueOtherThanOneDoesNotCountAsHosted(): void
    {
        putenv('SMARTSALES_HOSTED=true');
        $cookie = $this->listen([Cookie::create(self::NAME, 'abc', 0, '/', null, false, true, false, Cookie::SAMESITE_LAX)])[0];

        self::assertSame('lax', $cookie->getSameSite());
    }

    public function testARequestWithoutASessionIsSkipped(): void
    {
        putenv('SMARTSALES_HOSTED=1');
        $cookie = $this->listen([Cookie::create(self::NAME, 'abc', 0, '/', null, false, true, false, Cookie::SAMESITE_LAX)], withSession: false)[0];

        self::assertSame('lax', $cookie->getSameSite());
    }

    public function testASubRequestIsSkipped(): void
    {
        putenv('SMARTSALES_HOSTED=1');
        $cookie = $this->listen([Cookie::create(self::NAME, 'abc', 0, '/', null, false, true, false, Cookie::SAMESITE_LAX)], main: false)[0];

        self::assertSame('lax', $cookie->getSameSite());
    }

    public function testItRunsAfterSymfonysOwnSessionListenerSoItSeesTheCookieItWrites(): void
    {
        $events = HostSessionCookieListener::getSubscribedEvents();

        self::assertArrayHasKey('kernel.response', $events);
        self::assertLessThan(-1000, $events['kernel.response'][1], 'Symfony\'s session listener writes the cookie at priority -1000.');
    }

    /**
     * @param list<Cookie> $cookies
     *
     * @return list<Cookie> the cookies on the response after the listener ran
     */
    private function listen(array $cookies, bool $withSession = true, bool $main = true): array
    {
        $request = Request::create('https://pod.example/');
        if ($withSession) {
            $request->setSession(new Session(new MockArraySessionStorage(), null, null, null));
            $request->getSession()->setName(self::NAME);
        }
        $response = new RedirectResponse('/');
        foreach ($cookies as $cookie) {
            $response->headers->setCookie($cookie);
        }
        $kernel = $this->createStub(KernelInterface::class);
        (new HostSessionCookieListener())->onResponse(new ResponseEvent($kernel, $request, $main ? HttpKernelInterface::MAIN_REQUEST : HttpKernelInterface::SUB_REQUEST, $response));

        return $response->headers->getCookies();
    }
}
