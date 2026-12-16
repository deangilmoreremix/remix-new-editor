<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * A hosted customer has one sign-in: their SmartVideo (Clerk) account. The studio hands them over with a signed, single-use
 * link (HostSsoController), so this app must never offer a second one. On a hosted instance (SMARTSALES_HOSTED=1):
 *
 *  - /login (the form, its POST, and the emailed login link) and /join (an invitation) are closed to everyone. They are the
 *    only ways upstream signs a person in other than the handover; the firewall would otherwise authenticate them first, so
 *    this runs before it.
 *  - /welcome (the first-run onboarding) is closed to a visitor who has no session. After the handover it is the customer's
 *    own onboarding and stays open.
 *
 * A closed page says where to sign in instead of redirecting: inside the studio's frame a redirect would load the studio
 * inside itself. A standalone instance (SMARTSALES_HOSTED unset) is unchanged.
 */
final class HostSignInGuard implements EventSubscriberInterface
{
    public function __construct(
        private readonly Security $security,
        #[Autowire('%env(default:smartsales_frame_ancestors:SMARTSALES_FRAME_ANCESTORS)%')]
        private readonly string $frameAncestors,
    ) {
    }

    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::REQUEST => [['closeSignIn', 9], ['closeAnonymousOnboarding', 7]]];
    }

    public function closeSignIn(RequestEvent $event): void
    {
        if ($this->applies($event) && 1 === preg_match('#^/(login|join)(/|$)#', $event->getRequest()->getPathInfo())) {
            $event->setResponse($this->page());
        }
    }

    public function closeAnonymousOnboarding(RequestEvent $event): void
    {
        if ($this->applies($event) && 1 === preg_match('#^/welcome(/|$)#', $event->getRequest()->getPathInfo()) && null === $this->security->getUser()) {
            $event->setResponse($this->page());
        }
    }

    private function applies(RequestEvent $event): bool
    {
        return $event->isMainRequest() && '1' === (false === ($v = getenv('SMARTSALES_HOSTED')) ? ($_SERVER['SMARTSALES_HOSTED'] ?? '') : $v);
    }

    private function page(): Response
    {
        $url = $this->signInUrl();
        $link = '' === $url ? '' : '<p><a href="'.htmlspecialchars($url, ENT_QUOTES).'" target="_top" rel="noopener">Open SmartSales AI in SmartVideo</a></p>';
        $html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            .'<meta name="robots" content="noindex"><title>Sign in with SmartVideo · SmartSales AI</title>'
            .'<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#fbfaf7;color:#1c1b19}'
            .'main{max-width:30rem;padding:2rem}h1{font-size:1.4rem;margin:0 0 .5rem}a{color:inherit}</style></head><body><main>'
            .'<h1>Sign in with your SmartVideo account</h1>'
            .'<p>SmartSales AI opens from inside SmartVideo, with the account you already use there. There is no separate sign-in here.</p>'
            .$link.'</main></body></html>';

        return new Response($html, Response::HTTP_FORBIDDEN, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store']);
    }

    /** SMARTSALES_PARENT_URL, else the first origin allowed to frame this app (the studio), else no link. */
    private function signInUrl(): string
    {
        $explicit = false === ($v = getenv('SMARTSALES_PARENT_URL')) ? ($_SERVER['SMARTSALES_PARENT_URL'] ?? '') : $v;
        $candidates = [(string) $explicit, ...preg_split('/\s+/', trim($this->frameAncestors)) ?: []];
        foreach ($candidates as $candidate) {
            if (1 === preg_match('#^https?://[^\s"<>]+$#', $candidate)) {
                return $candidate;
            }
        }

        return '';
    }
}
