<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Entity\Call;
use App\Entity\Company;
use App\Entity\Invitation;
use App\Entity\Member;
use App\Entity\Mission;
use App\Entity\Scenario;
use App\Enum\Difficulty;
use App\Enum\MeetingType;
use App\Enum\MemberRole;
use App\Host\HostSsoException;
use App\Host\Tenant;
use App\Host\TenantContext;
use App\Host\TenantProvisioner;
use App\Host\TenantRepository;
use App\Model\Persona;
use App\Repository\CompanyRepository;
use App\Repository\InvitationRepository;
use App\Repository\MemberRepository;
use App\Repository\MissionRepository;
use App\Repository\ScenarioRepository;
use App\Security\Voter\CallVoter;
use App\Security\Voter\ScenarioVoter;
use App\Team\MissionManager;
use App\Team\TeamManager;
use App\Tests\Functional\FunctionalTestCase;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;
use Symfony\Component\Security\Core\Authorization\Voter\VoterInterface;

/**
 * Two unrelated SmartVideo customers on one deployment: each workspace only sees, changes and deletes its own company,
 * team, library, missions, invitations, calls and scenarios. This is the assignment's two-account isolation requirement,
 * written against the patched tree (run `node host/apply.mjs --apply` first, or run inside the Docker image): the tenant
 * comes from TenantContext, exactly as TenantProvisioner and HostRequestListener set it.
 */
class TenantIsolationTest extends FunctionalTestCase
{
    private Tenant $alpha;
    private Tenant $beta;
    private Member $alphaManager;
    private Member $betaManager;
    private Member $alphaSeller;
    private Member $betaSeller;
    private Scenario $alphaScenario;
    private Scenario $betaScenario;
    private Call $alphaCall;
    private Call $betaCall;
    private Mission $betaMission;
    private Invitation $betaInvitation;

    protected function setUp(): void
    {
        parent::setUp();
        TenantContext::clear();

        // Two workspaces, built by the provisioner itself: one tenant, one company and one manager each.
        $provisioner = $this->service(TenantProvisioner::class);
        $this->alphaManager = $provisioner->provision('user_alpha', 'manager@alpha.test', 'Alpha Manager');
        $this->betaManager = $provisioner->provision('user_beta', 'manager@beta.test', 'Beta Manager');
        $this->alpha = $this->alphaManager->tenant ?? throw new \LogicException('The provisioner must attach the manager to their tenant.');
        $this->beta = $this->betaManager->tenant ?? throw new \LogicException('The provisioner must attach the manager to their tenant.');

        $team = $this->service(TeamManager::class);
        $this->alphaSeller = TenantContext::runAs($this->alpha, fn (): Member => $team->create('Alice Seller', 'seller@alpha.test', 'password-123', MemberRole::Seller, 'Alpha seller.'));
        $this->betaSeller = TenantContext::runAs($this->beta, fn (): Member => $team->create('Bruno Seller', 'seller@beta.test', 'password-123', MemberRole::Seller, 'Beta seller.'));

        $this->alphaScenario = $this->scenario('Alpha discovery', $this->alphaManager, $this->alpha);
        $this->betaScenario = $this->scenario('Beta discovery', $this->betaSeller, $this->beta);
        $this->alphaCall = $this->call($this->alphaSeller, $this->alphaScenario, $this->alpha);
        $this->betaCall = $this->call($this->betaSeller, $this->betaScenario, $this->beta);

        $missions = $this->service(MissionManager::class);
        $this->betaMission = TenantContext::runAs($this->beta, fn (): Mission => $missions->give($this->betaSeller, null, 3, 70, null, 'Beta mission', $this->betaManager));
        TenantContext::runAs($this->beta, fn (): Mission => $missions->give(null, null, 2, 80, null, 'Beta team mission', $this->betaManager));
        $this->betaInvitation = TenantContext::runAs($this->beta, fn (): Invitation => $team->invite('invitee@beta.test', MemberRole::Seller, $this->betaManager));

        // Both workspaces are onboarded, and their managers have introduced themselves: pages then render instead of
        // redirecting to the onboarding or the profile form.
        $companies = $this->service(CompanyRepository::class);
        $clock = $this->service(ClockInterface::class);
        $em = $this->service(EntityManagerInterface::class);
        foreach ([[$this->alpha, $this->alphaManager, 'Runs the Alpha workspace.'], [$this->beta, $this->betaManager, 'Runs the Beta workspace.']] as [$tenant, $manager, $profile]) {
            TenantContext::runAs($tenant, function () use ($companies, $clock, $em, $manager, $profile): void {
                $manager->profile = $profile;
                $companies->get()->completeOnboarding($clock->now());
                $em->flush();
            });
        }
    }

    protected function tearDown(): void
    {
        TenantContext::clear();
        parent::tearDown();
    }

    public function testEachWorkspaceGetsItsOwnCompany(): void
    {
        $companies = $this->service(CompanyRepository::class);

        $alpha = TenantContext::runAs($this->alpha, fn (): Company => $companies->get());
        $beta = TenantContext::runAs($this->beta, fn (): Company => $companies->get());

        self::assertSame($this->alpha->id, $alpha->tenant?->id);
        self::assertSame($this->beta->id, $beta->tenant?->id);
        self::assertNotSame($alpha->id, $beta->id, 'Two tenants must not share one company.');
        self::assertSame('Alpha Manager', $alpha->name);
        self::assertSame('Beta Manager', $beta->name);

        // The repository caches the id of the previous tenant's company: asking again in the same workspace must still
        // answer that workspace's own company, not the cached one.
        self::assertSame($alpha->id, TenantContext::runAs($this->alpha, fn (): ?int => $companies->get()->id));
        self::assertSame($beta->id, TenantContext::runAs($this->beta, fn (): ?int => $companies->get()->id));
    }

    public function testTheTeamListingShowsOnlyTheWorkspacesMembers(): void
    {
        $members = $this->service(MemberRepository::class);
        $team = TenantContext::runAs($this->alpha, fn (): array => $members->team());

        self::assertEqualsCanonicalizing(
            ['manager@alpha.test', 'seller@alpha.test'],
            array_map(static fn (Member $member): string => $member->email, $team),
        );

        $this->signIn($this->alphaManager);
        $html = $this->page('/team');
        self::assertStringContainsString('Alpha Manager', $html);
        self::assertStringContainsString('Alice Seller', $html);
        self::assertStringNotContainsString('Beta Manager', $html);
        self::assertStringNotContainsString('Bruno Seller', $html);
        // The recent-calls log on the same board would show this title if CallRepository::all() leaked another tenant.
        self::assertStringNotContainsString('Beta discovery', $html);
        // The invitations section would show this address if InvitationRepository::pending() leaked another tenant.
        self::assertStringNotContainsString('invitee@beta.test', $html);
    }

    public function testMissionsAndInvitationsAreScopedToTheWorkspace(): void
    {
        $missions = $this->service(MissionRepository::class);
        self::assertSame([], TenantContext::runAs($this->alpha, fn (): array => $missions->all()));
        self::assertSame([], TenantContext::runAs($this->alpha, fn (): array => $missions->forMember($this->alphaSeller)));
        self::assertCount(2, TenantContext::runAs($this->beta, fn (): array => $missions->all()));
        // The assigned mission and the team-wide one the Beta manager gave, but not the Alpha workspace's.
        self::assertCount(2, TenantContext::runAs($this->beta, fn (): array => $missions->forMember($this->betaSeller)));

        $invitations = $this->service(InvitationRepository::class);
        self::assertSame([], TenantContext::runAs($this->alpha, fn (): array => $invitations->pending()));
        self::assertNull(TenantContext::runAs($this->alpha, fn (): ?Invitation => $invitations->findPendingByEmail('invitee@beta.test')));
        self::assertNotNull(TenantContext::runAs($this->beta, fn (): ?Invitation => $invitations->findPendingByEmail('invitee@beta.test')));
    }

    public function testTheLibraryContainsOnlyTheWorkspacesScenarios(): void
    {
        $scenarios = $this->service(ScenarioRepository::class);
        $titles = TenantContext::runAs($this->alpha, fn (): array => array_map(static fn (Scenario $scenario): string => $scenario->title, $scenarios->allLibrary()));

        self::assertContains('Alpha discovery', $titles);
        self::assertNotContains('Beta discovery', $titles);

        $this->signIn($this->alphaManager);
        $html = $this->page('/library');
        self::assertStringContainsString('Alpha discovery', $html);
        self::assertStringNotContainsString('Beta discovery', $html);
    }

    public function testAManagerCannotActOnAnotherWorkspacesMembers(): void
    {
        $this->signIn($this->alphaManager);
        $this->client->request('GET', '/team');
        self::assertResponseIsSuccessful();

        // Valid tokens in the Alpha manager's own session: only the tenant check can refuse these actions.
        $role = $this->csrfToken('role-'.$this->betaSeller->id);
        $password = $this->csrfToken('password-'.$this->betaSeller->id);
        $withdraw = $this->csrfToken('withdraw-'.$this->betaInvitation->id);
        $remove = $this->csrfToken('mission-'.$this->betaMission->id);

        $sellerId = (int) $this->betaSeller->id;
        $hash = $this->betaSeller->getPassword();

        // The route itself works for the Alpha manager's own workspace.
        $this->client->request('GET', '/team/'.$this->alphaSeller->id);
        self::assertResponseIsSuccessful();
        $this->client->request('GET', '/team/'.$sellerId);
        self::assertResponseStatusCodeSame(404, 'Another customer\'s member page must not be disclosed.');

        $this->client->request('POST', '/team/'.$sellerId.'/role', ['_token' => $role]);
        self::assertResponseStatusCodeSame(404);
        $this->client->request('POST', '/team/'.$sellerId.'/password', ['_token' => $password]);
        self::assertResponseStatusCodeSame(404);
        $this->client->request('POST', '/team/missions/'.$this->betaMission->id.'/remove', ['_token' => $remove]);
        self::assertResponseStatusCodeSame(404);
        $this->client->request('POST', '/team/invitations/'.$this->betaInvitation->id.'/withdraw', ['_token' => $withdraw]);
        self::assertResponseStatusCodeSame(404);

        // Nothing of Beta's was changed by the four refused requests.
        $em = $this->service(EntityManagerInterface::class);
        $em->clear();
        $seller = $em->find(Member::class, $sellerId);
        self::assertInstanceOf(Member::class, $seller);
        self::assertSame(MemberRole::Seller, $seller->role);
        self::assertSame($hash, $seller->getPassword(), 'Another customer must not get a new password for this member.');
        self::assertSame($this->beta->id, $seller->tenant?->id);
        self::assertInstanceOf(Mission::class, $this->asSystem(fn () => $em->find(Mission::class, $this->betaMission->id)));
        self::assertInstanceOf(Invitation::class, $this->asSystem(fn () => $em->find(Invitation::class, $this->betaInvitation->id)));
    }

    public function testAManagerCannotViewAnotherWorkspacesCallOrEditTheirScenario(): void
    {
        $token = new UsernamePasswordToken($this->alphaManager, 'main', $this->alphaManager->getRoles());

        // The voters are the policy layer: a manager of Alpha follows the calls and scenarios of Alpha only.
        self::assertSame(VoterInterface::ACCESS_GRANTED, (new CallVoter())->vote($token, $this->alphaCall, [CallVoter::VIEW]));
        self::assertSame(VoterInterface::ACCESS_DENIED, (new CallVoter())->vote($token, $this->betaCall, [CallVoter::VIEW]));
        self::assertSame(VoterInterface::ACCESS_GRANTED, (new ScenarioVoter())->vote($token, $this->alphaScenario, [ScenarioVoter::EDIT]));
        self::assertSame(VoterInterface::ACCESS_DENIED, (new ScenarioVoter())->vote($token, $this->betaScenario, [ScenarioVoter::EDIT]));
        self::assertSame(VoterInterface::ACCESS_DENIED, (new ScenarioVoter())->vote($token, $this->betaScenario, [ScenarioVoter::VIEW]));

        $this->signIn($this->alphaManager);
        $this->client->request('GET', '/calls/'.$this->betaCall->id);
        self::assertResponseStatusCodeSame(403);

        $html = $this->page('/library/'.$this->alphaScenario->id);
        self::assertStringContainsString('Alpha discovery', $html);

        $this->client->request('GET', '/library/'.$this->betaScenario->id);
        $this->assertRefused();
        $this->client->request('GET', '/library/'.$this->betaScenario->id.'/edit');
        $this->assertRefused();

        $archive = $this->csrfToken('archive-'.$this->betaScenario->id);
        $this->client->request('POST', '/library/'.$this->betaScenario->id.'/archive', ['_token' => $archive]);
        $this->assertRefused();

        $em = $this->service(EntityManagerInterface::class);
        $em->clear();
        self::assertTrue($this->asSystem(fn () => $em->find(Scenario::class, $this->betaScenario->id))?->active, 'Another customer must not archive this scenario.');
    }

    /** Reads that the test makes as the operator, outside any workspace (a no-op here; PostgresRlsIsolationTest makes it a system scope). */
    protected function asSystem(callable $read): mixed
    {
        return $read();
    }

    /** A request that has to be refused: 403 from the application's policy, or 404 when the row level security already hides the row. */
    protected function assertRefused(): void
    {
        self::assertResponseStatusCodeSame(403);
    }

    public function testProvisioningIsIdempotent(): void
    {
        $provisioner = $this->service(TenantProvisioner::class);
        $member = $provisioner->provision('user_alpha', 'manager@alpha.test', 'Alpha Manager');

        self::assertSame($this->alphaManager->id, $member->id);
        self::assertSame($this->alpha->id, $member->tenant?->id);
        self::assertCount(2, $this->service(TenantRepository::class)->findAll(), 'Signing in again must not create another tenant.');
        self::assertCount(4, $this->service(MemberRepository::class)->findAll(), 'Signing in again must not create another member.');
        self::assertCount(2, $this->asSystem(fn () => $this->service(CompanyRepository::class)->findAll()), 'Signing in again must not create another company.');
    }

    public function testProvisioningRefusesAnEmailThatBelongsToAnotherWorkspace(): void
    {
        $members = $this->service(MemberRepository::class);
        $before = $members->count([]);

        try {
            $this->service(TenantProvisioner::class)->provision('user_gamma', 'manager@beta.test', 'Gamma Manager');
            self::fail('An existing account must never be moved to another workspace.');
        } catch (HostSsoException $e) {
            self::assertSame('email_taken', $e->reason);
        }

        self::assertSame($before, $members->count([]), 'The refused sign-in must not create an account.');
        $betaManager = $members->findOneBy(['email' => 'manager@beta.test']);
        self::assertInstanceOf(Member::class, $betaManager);
        self::assertSame($this->beta->id, $betaManager->tenant?->id, 'The account stays in the workspace that already owned it.');
    }

    private function scenario(string $title, Member $author, Tenant $tenant): Scenario
    {
        return TenantContext::runAs($tenant, function () use ($title, $author): Scenario {
            $scenario = new Scenario(
                title: $title,
                type: MeetingType::Discovery,
                difficulty: Difficulty::Demanding,
                minutes: 10,
                context: 'A prospect filled in the contact form.',
                goal: 'Get a second meeting.',
                persona: new Persona('Claire Dubois', 'CTO', 'Acme', 'Pragmatic and busy.', 'f'),
                opening: 'Hello, Claire speaking.',
                brief: ['pain' => 'Their lead developer is leaving.'],
                author: $author,
                now: $this->service(ClockInterface::class)->now(),
            );
            $this->service(ScenarioRepository::class)->save($scenario);

            return $scenario;
        });
    }

    private function call(Member $member, Scenario $scenario, Tenant $tenant): Call
    {
        return TenantContext::runAs($tenant, function () use ($member, $scenario): Call {
            $call = new Call($member, $scenario, $this->service(ClockInterface::class)->now());
            $em = $this->service(EntityManagerInterface::class);
            $em->persist($call);
            $em->flush();

            return $call;
        });
    }

    private function page(string $path): string
    {
        $this->client->request('GET', $path);
        self::assertResponseIsSuccessful($path);

        return (string) $this->client->getResponse()->getContent();
    }
}
