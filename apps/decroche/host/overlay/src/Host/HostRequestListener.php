<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\Event\TerminateEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Per-request wiring for the host layer:
 *   1. the tenant of the signed-in member becomes the current tenant, so every repository call (CompanyRepository::get() and
 *      everything that hangs off the company) is scoped to that customer;
 *   2. responses carry a Content-Security-Policy that lets only the approved SmartVideo origins frame the app, and no
 *      X-Frame-Options that would block them;
 *   3. the tenant is cleared at the end of the request, so a long-lived worker (FrankenPHP) never serves the next request
 *      with the previous customer's tenant.
 */
final class HostRequestListener implements EventSubscriberInterface
{
    public function __construct(
        private readonly Security $security,
        #[\Symfony\Contracts\Service\Attribute\Autowire('%env(default:smartsales_frame_ancestors:SMARTSALES_FRAME_ANCESTORS)%')]
        private readonly string $frameAncestors,
    ) {
    }

    public static function getSubscribedEvents(): array
    {
        return [
            // After the firewall (priority 8) has resolved the session.
            KernelEvents::REQUEST => ['onRequest', 7],
            KernelEvents::RESPONSE => ['onResponse', -10],
            KernelEvents::TERMINATE => ['onTerminate', -10],
        ];
    }

    public function onRequest(RequestEvent $event): void
    {
        if (!$event->isMainRequest()) {
            return;
        }
        $user = $this->security->getUser();
        TenantContext::set($user instanceof Member ? $user->tenant : null);
    }

    public function onResponse(ResponseEvent $event): void
    {
        if (!$event->isMainRequest()) {
            return;
        }
        $ancestors = trim(preg_replace('/\s+/', ' ', $this->frameAncestors) ?? '');
        $policy = "frame-ancestors 'self'".('' !== $ancestors ? ' '.$ancestors : '');

        $response = $event->getResponse();
        $existing = $response->headers->get('Content-Security-Policy');
        $response->headers->set('Content-Security-Policy', $existing ? $existing.'; '.$policy : $policy);
        // CSP replaces it; the older header would still block a legitimate frame in some browsers.
        $response->headers->remove('X-Frame-Options');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
    }

    public function onTerminate(TerminateEvent $event): void
    {
        TenantContext::clear();
    }
}
