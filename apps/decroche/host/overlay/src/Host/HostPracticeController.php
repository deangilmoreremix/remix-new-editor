<?php

declare(strict_types=1);

namespace App\Host;

use App\Entity\Member;
use App\Entity\Scenario;
use App\Repository\CompanyRepository;
use App\Repository\ScenarioRepository;
use App\Scenario\ScenarioWriter;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

/**
 * GET /api/host/practice/start — where the sign-in exchange sends a customer who arrived with a practice context.
 *
 * The sign-in token is single-use and carries no context: the exchange validated it and left it in the session, and this
 * route consumes it once. When the context names an existing scenario (the dashboard's "practise again"), the member is
 * sent to its briefing with no model call. Otherwise, when it names a business, a video, an industry, an objection or an
 * academy module, the upstream writer — the same one POST /prepare uses — writes a rehearsal of the meeting and the member
 * lands on its briefing. A context too thin to write from only prefills /prepare. Any failure lands home, as before.
 */
final class HostPracticeController
{
    public function __construct(
        private readonly Security $security,
        private readonly CompanyRepository $companies,
        private readonly ScenarioRepository $scenarios,
        private readonly ScenarioWriter $writer,
        private readonly UrlGeneratorInterface $urls,
        private readonly LoggerInterface $logger,
    ) {
    }

    #[Route('/api/host/practice/start', name: 'host_practice_start', methods: ['GET'])]
    public function start(Request $request): Response
    {
        try {
            return $this->prepare($request);
        } catch (\Throwable $e) {
            // The model, the quota, the database or a broken session: today's behaviour is the home page, never a 500 in
            // the framed app. Only the exception class is logged: the context is the customer's data.
            $this->logger->warning('A practice link could not be prepared: {class}', ['class' => $e::class]);

            return $this->home();
        }
    }

    private function prepare(Request $request): Response
    {
        $member = $this->security->getUser();
        if (!$member instanceof Member) {
            return $this->home();
        }
        $practice = HostPracticeContext::take($request);
        if (null === $practice) {
            return $this->home();
        }

        // The dashboard's "practise again" hands the id of the scenario whose call it replays: an existing scenario, no model
        // call. visibleTo() refuses another workspace's scenario (the host patch compares tenants).
        if (null !== ($id = $practice->scenarioId())) {
            $scenario = $this->scenarios->find($id);
            if ($scenario instanceof Scenario && $scenario->visibleTo($member)) {
                return $this->redirectTo('call_briefing', ['id' => $scenario->id]);
            }
        }

        // The app asks a member to introduce themself before playing, and to finish onboarding before any workspace page:
        // writing a scenario they cannot open yet would spend a model call for nothing. Home is what they would get anyway.
        if (!$member->hasProfile() || !$this->companies->get()->isOnboarded()) {
            return $this->home();
        }

        if (!$practice->isSpecific()) {
            $practice->storePrefill($request);

            return $this->redirectTo('prepare');
        }

        set_time_limit(300);
        // The upstream rehearsal writer: tenant-scoped through CompanyRepository::get(), quota-limited through UsageLimits,
        // and it honours the difficulty mapped from the studio's label.
        $scenario = $this->writer->prepare(
            $practice->brief(),
            $member,
            $practice->meetingType(),
            $practice->difficulty(),
            $practice->difficulty()->minutes(),
        );
        $this->scenarios->save($scenario);

        return $this->redirectTo('call_briefing', ['id' => $scenario->id]);
    }

    /** @param array<string, mixed> $parameters */
    private function redirectTo(string $route, array $parameters = []): RedirectResponse
    {
        return new RedirectResponse($this->urls->generate($route, $parameters), Response::HTTP_FOUND, ['Cache-Control' => 'no-store']);
    }

    private function home(): RedirectResponse
    {
        return new RedirectResponse('/', Response::HTTP_FOUND, ['Cache-Control' => 'no-store']);
    }
}
