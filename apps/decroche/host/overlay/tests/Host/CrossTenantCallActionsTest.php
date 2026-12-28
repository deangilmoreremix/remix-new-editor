<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Entity\Call;
use App\Entity\Member;
use App\Entity\Scenario;
use App\Enum\Difficulty;
use App\Enum\MeetingType;
use App\Host\Tenant;
use App\Host\TenantContext;
use App\Host\TenantProvisioner;
use App\Model\Persona;
use App\Repository\CompanyRepository;
use App\Repository\ScenarioRepository;
use App\Tests\Functional\FunctionalTestCase;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/**
 * Tenant A's signed-in manager against tenant B's call and scenario, by id, through the kernel with real CSRF tokens (the
 * tokens an attacker could mint for their own session). Every call action and the scenario's call-start must be refused
 * and leave B's rows untouched. TenantIsolationTest covers the team, library, missions and invitations; this covers the
 * call actions it does not reach.
 */
class CrossTenantCallActionsTest extends FunctionalTestCase
{
    private Member $alpha;
    private Tenant $beta;
    private Call $betaCall;
    private Scenario $betaScenario;

    protected function setUp(): void
    {
        parent::setUp();
        TenantContext::clear();
        $provisioner = $this->service(TenantProvisioner::class);
        $this->alpha = $provisioner->provision('user_a_calls', 'a@calls.test', 'Alpha');
        $betaManager = $provisioner->provision('user_b_calls', 'b@calls.test', 'Beta');
        $this->beta = $betaManager->tenant ?? throw new \LogicException('tenant');
        $clock = $this->service(ClockInterface::class);
        $em = $this->service(EntityManagerInterface::class);
        [$this->betaScenario, $this->betaCall] = TenantContext::runAs($this->beta, function () use ($betaManager, $clock, $em): array {
            $scenario = new Scenario(
                title: 'Beta discovery',
                type: MeetingType::Discovery,
                difficulty: Difficulty::Demanding,
                minutes: 10,
                context: 'A prospect filled in the contact form.',
                goal: 'Get a second meeting.',
                persona: new Persona('Claire Dubois', 'CTO', 'Acme', 'Pragmatic and busy.', 'f'),
                opening: 'Hello, Claire speaking.',
                brief: ['pain' => 'Their lead developer is leaving.'],
                author: $betaManager,
                now: $clock->now(),
            );
            $this->service(ScenarioRepository::class)->save($scenario);
            $call = new Call($betaManager, $scenario, $clock->now());
            $em->persist($call);
            $em->flush();

            return [$scenario, $call];
        });
        foreach ([$this->alpha->tenant, $this->beta] as $tenant) {
            TenantContext::runAs($tenant, function () use ($em, $clock): void {
                $this->service(CompanyRepository::class)->get()->completeOnboarding($clock->now());
                $em->flush();
            });
        }
        foreach ([$this->alpha] as $manager) {
            TenantContext::runAs($manager->tenant, function () use ($manager, $em): void {
                $manager->profile = 'Runs the Alpha workspace.';
                $em->flush();
            });
        }
    }

    public function testEveryCallActionOnAnotherWorkspacesCallIsRefused(): void
    {
        $this->signIn($this->alpha);
        $this->client->request('GET', '/library');
        $id = $this->betaCall->id;
        $linesBefore = \count($this->betaCall->lines());

        $this->client->request('GET', '/calls/'.$id);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('GET', '/calls/'.$id.'/voice/1');
        self::assertResponseStatusCodeSame(403);
        $this->client->request('POST', '/calls/'.$id.'/talk', server: ['HTTP_X_CSRF_TOKEN' => $this->csrfToken('call-'.$id), 'CONTENT_TYPE' => 'application/json'], content: '{"message":"hello"}');
        self::assertResponseStatusCodeSame(403);
        $this->client->request('POST', '/calls/'.$id.'/finish', ['_token' => $this->csrfToken('call-'.$id)]);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('POST', '/calls/'.$id.'/abandon', ['_token' => $this->csrfToken('call-'.$id)]);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('POST', '/calls/'.$id.'/replay/1', ['_token' => $this->csrfToken('call-'.$id)]);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('POST', '/calls/start/'.$this->betaScenario->id, ['_token' => $this->csrfToken('call-start-'.$this->betaScenario->id)]);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('GET', '/call/'.$this->betaScenario->id);
        self::assertTrue(\in_array($this->client->getResponse()->getStatusCode(), [403, 404], true), 'The briefing of another workspace must not render.');

        $em = $this->service(EntityManagerInterface::class);
        $em->clear();
        $call = TenantContext::runAs($this->beta, fn () => $em->find(Call::class, $id));
        self::assertInstanceOf(Call::class, $call);
        self::assertTrue($call->isLive(), 'Another customer must not hang up, abandon or talk in this call.');
        self::assertCount($linesBefore, $call->lines(), 'No line may be added to another workspace\'s call.');
    }
}
