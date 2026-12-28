<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Lets the session cookie work inside SmartVideo's iframe.
 *
 * On a hosted instance (SMARTSALES_HOSTED=1) the app runs on its own origin and is framed by smartvid.app and go.smartvid.app,
 * which are a different site. A `SameSite=Lax` cookie (Symfony's default) is not sent on a cross-site iframe navigation, so the
 * sign-in the SSO handshake just made was lost on the very next request: the visitor looked signed out and was sent to a login
 * redirect that the embedding page then blocked. Measured against the live deployment: the handshake set
 * `DECROCHE_SESSION; httponly; samesite=lax` and the next request carried no Cookie header.
 *
 * The session cookie is therefore sent as `SameSite=None; Secure; Partitioned` (the standard shape for a third-party session;
 * Partitioned keeps it working where a browser blocks plain third-party cookies, and keys it to the embedding site). `Secure` is
 * set explicitly because behind the Beam proxy the app sees plain HTTP and would otherwise leave it off.
 *
 * Only the session cookie, and only when hosted: a standalone instance and every other cookie are unchanged. A browser that
 * blocks all third-party cookies, Safari for one, still cannot keep a session in a cross-site frame: the fix for that is to serve
 * the app from a subdomain of the embedding site.
 *
 * Runs after Symfony's own session listener (priority -1000), which is the one that writes the cookie.
 */
final class HostSessionCookieListener implements EventSubscriberInterface
{
    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::RESPONSE => ['onResponse', -1100]];
    }

    public function onResponse(ResponseEvent $event): void
    {
        if (!$event->isMainRequest() || !self::hosted()) {
            return;
        }
        $request = $event->getRequest();
        if (!$request->hasSession()) {
            return;
        }
        $name = $request->getSession()->getName();
        $headers = $event->getResponse()->headers;
        foreach ($headers->getCookies() as $cookie) {
            // Includes the cookie that deletes the session on logout: a browser only clears a partitioned cookie when it
            // is told to with the same attributes.
            if ($cookie->getName() === $name) {
                $headers->setCookie($cookie->withSecure(true)->withSameSite(Cookie::SAMESITE_NONE)->withPartitioned(true));
            }
        }
    }

    private static function hosted(): bool
    {
        return '1' === (false === ($v = getenv('SMARTSALES_HOSTED')) ? ($_SERVER['SMARTSALES_HOSTED'] ?? '') : $v);
    }
}
