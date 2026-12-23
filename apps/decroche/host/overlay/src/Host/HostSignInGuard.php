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
        // There is no sign-in page here: the customer is already signed in to SmartVideo. Inside the studio frame this page asks
        // the studio for a fresh handover (the same smartsales:reauth message the reauth bridge sends) and the frame reloads
        // on its own. Opened on its own (not in a frame) it only points back to SmartVideo. The status stays 403, so nothing
        // can authenticate through these paths.
        $url = $this->signInUrl();
        $link = '' === $url ? '' : '<p id="back" hidden><a href="'.htmlspecialchars($url, ENT_QUOTES).'" target="_top" rel="noopener">Open SmartSales AI in SmartVideo</a></p>';
        $html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            .'<meta name="robots" content="noindex"><title>SmartSales AI</title>'
            .'<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#050505;color:#f5f5f4}'
            .'main{max-width:30rem;padding:2rem;text-align:center}p{margin:0 0 .75rem;color:#a8a29e}a{color:inherit}</style></head><body><main>'
            .'<p id="msg">Reconnecting to your SmartVideo account…</p>'.$link
            .'<script>try{if(window.parent!==window){window.parent.postMessage({type:"smartsales:reauth"},"*")}else{var b=document.getElementById("back");if(b){b.hidden=false;document.getElementById("msg").textContent="SmartSales AI opens from inside SmartVideo."}}}catch(e){}</script>'
            .'</main></body></html>';

        return new Response($html, Response::HTTP_FORBIDDEN, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store']);
    }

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
