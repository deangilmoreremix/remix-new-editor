<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use App\Repository\CallRepository;
use App\Repository\CompanyRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * GET /api/host/training-summary — the coaching dashboard's data, for the signed-in customer only.
 *
 * `^/api/host` is PUBLIC_ACCESS at the firewall so an expired session gets this controller's JSON 401 rather than a redirect to
 * the HTML login page (the dashboard's fetch cannot follow that); this method checks the session itself. The tenant comes from
 * the request context and CompanyRepository::get(), the single tenancy chokepoint. The member's own finished calls are
 * summarized, never the team's.
 *
 * The studio is framed by SmartVideo and the dashboard fetches this from the parent origin, so the response carries CORS
 * headers for the same origins already allowed to frame the app (SMARTSALES_FRAME_ANCESTORS). Credentials are allowed only
 * for those origins, never for an arbitrary Origin. Nothing here is cached: a debrief changes the figures.
 */
final class TrainingSummaryController
{
    public function __construct(
        private readonly Security $security,
        private readonly CompanyRepository $companies,
        private readonly CallRepository $calls,
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire('%env(default:smartsales_frame_ancestors:SMARTSALES_FRAME_ANCESTORS)%')]
        private readonly string $frameAncestors,
    ) {
    }

    #[Route('/api/host/training-summary', name: 'host_training_summary', methods: ['GET'])]
    public function __invoke(Request $request): JsonResponse
    {
        $member = $this->security->getUser();
        if (!$member instanceof Member) {
            return $this->json(['error' => 'not_signed_in'], $request, JsonResponse::HTTP_UNAUTHORIZED);
        }

        // Tenant-scoped: with a signed-in customer, get() returns that customer's company, creating it only when missing.
        $company = $this->companies->get();
        $summary = TrainingSummary::of($this->calls->history($member), $company->scorecard(), new \DateTimeImmutable());

        return $this->json($summary, $request, JsonResponse::HTTP_OK);
    }

    /**
     * @param array<string, mixed> $body
     */
    private function json(array $body, Request $request, int $status): JsonResponse
    {
        $response = new JsonResponse($body, $status, ['Cache-Control' => 'no-store']);

        $origin = $request->headers->get('Origin');
        if (null !== $origin && '' !== $origin && $this->allows($origin, $request)) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Access-Control-Allow-Credentials', 'true');
            // The answer depends on the caller's origin: no shared cache may replay one origin's headers to another.
            $response->headers->set('Vary', 'Origin');
        }

        return $response;
    }

    private function allows(string $origin, Request $request): bool
    {
        $origin = rtrim($origin, '/');
        if ($origin === rtrim($request->getSchemeAndHttpHost(), '/')) {
            return true;
        }

        foreach (preg_split('/\s+/', trim($this->frameAncestors)) ?: [] as $allowed) {
            if ('' !== $allowed && $origin === rtrim($allowed, '/')) {
                return true;
            }
        }

        return false;
    }
}
