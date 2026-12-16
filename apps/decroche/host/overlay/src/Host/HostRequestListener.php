<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\Event\TerminateEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Per-request wiring for the host layer:
 *   1. the tenant of the signed-in member becomes the current tenant, so every repository call (CompanyRepository::get() and
 *      everything that hangs off the company) is scoped to that customer. The member is reloaded by id: the session never
 *      carries the tenant (see Member::__serialize());
 *   2. responses carry a Content-Security-Policy that lets only the approved SmartVideo origins frame the app, and no
 *      X-Frame-Options that would block them;
 *   3. the tenant is cleared at the end of the request, so a long-lived worker (FrankenPHP) never serves the next request
 *      with the previous customer's tenant.
 */
final class HostRequestListener implements EventSubscriberInterface
{
    public function __construct(
        private readonly Security $security,
        private readonly EntityManagerInterface $em,
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire('%env(default:smartsales_frame_ancestors:SMARTSALES_FRAME_ANCESTORS)%')]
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
        TenantContext::set($user instanceof Member ? $this->tenantOf($user) : null);
    }

    /**
     * The tenant of the signed-in member, read from the database rather than from the session's copy.
     *
     * Member::__serialize() deliberately leaves the tenant out of the session (Doctrine's native lazy objects can hold a
     * half-initialised association, which must not be unserialized). The firewall's provider has already refreshed the
     * member from the database in this request, so this find() is normally an identity-map hit, not another query.
     */
    private function tenantOf(Member $member): ?Tenant
    {
        if (null === $member->id) {
            return null;
        }
        $fresh = $this->em->find(Member::class, $member->id);

        return $fresh instanceof Member ? $fresh->tenant : null;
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
        if (null !== $existing && '' !== $existing) {
            // The upstream listener already writes "frame-ancestors 'none'" on every response and a browser keeps the FIRST
            // frame-ancestors directive of a policy: appending ours would leave the app unframeable. Replace the directive.
            $existing = preg_replace('/(?:^|;)\s*frame-ancestors\b[^;]*/', '', $existing) ?? $existing;
            $existing = trim($existing, " \t;");
        }
        $response->headers->set('Content-Security-Policy', $existing ? $existing.'; '.$policy : $policy);
        // CSP replaces it; the older header would still block a legitimate frame in some browsers.
        $response->headers->remove('X-Frame-Options');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');

        // Anything that carries or edits a customer's key (or the session) is never stored by a browser or a proxy.
        $path = $event->getRequest()->getPathInfo();
        if (str_starts_with($path, '/api/host/key') || str_starts_with($path, '/settings/ai-key') || str_starts_with($path, '/api/host/logout')) {
            $response->headers->set('Cache-Control', 'no-store, private');
        }
    }

    public function onTerminate(TerminateEvent $event): void
    {
        TenantContext::clear();
    }
}
