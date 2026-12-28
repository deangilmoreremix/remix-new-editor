<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Entity\Invitation;
use App\Entity\Member;
use App\Enum\MemberRole;
use App\Host\Tenant;
use App\Host\TenantContext;
use App\Host\TenantProvisioner;
use App\Repository\InvitationRepository;
use App\Repository\MemberRepository;
use App\Team\TeamManager;
use App\Tests\Functional\FunctionalTestCase;

/**
 * An invitation belongs to the workspace that sent it. Accepting one cannot create an account in another workspace, and a
 * hosted instance refuses an invitation that carries no workspace at all (it would create an unscoped account, which the
 * legacy "first company in the table" branch would then serve). A local install keeps the upstream behaviour.
 *
 * (Requires the patched tree: run `node host/apply.mjs --apply` first, or run inside the Docker image.)
 */
final class InvitationTenantTest extends FunctionalTestCase
{
    private Tenant $alpha;
    private Tenant $beta;
    private Member $alphaManager;

    protected function setUp(): void
    {
        parent::setUp();
        TenantContext::clear();

        $provisioner = $this->service(TenantProvisioner::class);
        $this->alphaManager = $provisioner->provision('user_alpha', 'manager@alpha.test', 'Alpha Manager');
        $betaManager = $provisioner->provision('user_beta', 'manager@beta.test', 'Beta Manager');
        $this->alpha = $this->alphaManager->tenant ?? throw new \LogicException('The provisioner must attach the manager to their tenant.');
        $this->beta = $betaManager->tenant ?? throw new \LogicException('The provisioner must attach the manager to their tenant.');
    }

    protected function tearDown(): void
    {
        TenantContext::clear();
        parent::tearDown();
    }

    public function testAnInvitationCarriesTheInvitingManagersTenant(): void
    {
        $invitation = TenantContext::runAs($this->alpha, fn (): Invitation => $this->service(TeamManager::class)->invite('guest@alpha.test', MemberRole::Seller, $this->alphaManager));

        self::assertSame($this->alpha->id, $invitation->tenant?->id);
        self::assertSame('guest@alpha.test', $invitation->email);
        self::assertCount(1, TenantContext::runAs($this->alpha, fn (): array => $this->service(InvitationRepository::class)->pending()));
        self::assertSame([], TenantContext::runAs($this->beta, fn (): array => $this->service(InvitationRepository::class)->pending()));
    }

    public function testAcceptingAnotherWorkspacesInvitationIsRefused(): void
    {
        $team = $this->service(TeamManager::class);
        $invitation = TenantContext::runAs($this->alpha, fn (): Invitation => $team->invite('guest@alpha.test', MemberRole::Seller, $this->alphaManager));

        try {
            TenantContext::runAs($this->beta, fn (): Member => $team->accept($invitation, 'Intruder', 'password-123'));
            self::fail('An invitation must not create an account in another workspace.');
        } catch (\DomainException $e) {
            self::assertSame('team.error.invitation_used', $e->getMessage());
        }

        self::assertTrue($invitation->isPending(), 'A refused acceptance must leave the invitation usable by its own workspace.');
        self::assertNull($this->service(MemberRepository::class)->findOneBy(['email' => 'guest@alpha.test', 'tenant' => $this->beta]));
        self::assertNull($this->service(MemberRepository::class)->findOneBy(['email' => 'guest@alpha.test']));
    }

    public function testANullTenantInvitationIsRefusedOnAHostedInstance(): void
    {
        $team = $this->service(TeamManager::class);
        TenantContext::clear();
        $invitation = $team->invite('legacy@local.test', MemberRole::Seller, null);
        self::assertNull($invitation->tenant);

        $previous = getenv('SMARTSALES_HOSTED');
        putenv('SMARTSALES_HOSTED=1');
        try {
            $team->accept($invitation, 'Hosted Guest', 'password-123');
            self::fail('A hosted instance must refuse an invitation with no workspace.');
        } catch (\DomainException $e) {
            self::assertSame('team.error.invitation_used', $e->getMessage());
        } finally {
            false === $previous ? putenv('SMARTSALES_HOSTED') : putenv('SMARTSALES_HOSTED='.$previous);
        }

        self::assertTrue($invitation->isPending());
        self::assertNull($this->service(MemberRepository::class)->findOneBy(['email' => 'legacy@local.test']));
    }

    public function testANullTenantInvitationJoinsTheLegacyWorkspaceOnALocalInstall(): void
    {
        $previous = getenv('SMARTSALES_HOSTED');
        putenv('SMARTSALES_HOSTED');
        try {
            $team = $this->service(TeamManager::class);
            TenantContext::clear();
            $invitation = $team->invite('legacy@local.test', MemberRole::Seller, null);
            $member = $team->accept($invitation, 'Local Guest', 'password-123');

            self::assertNull($member->tenant, 'Without a host layer, an invitation still creates the upstream unscoped account.');
            self::assertFalse($invitation->isPending());
            self::assertSame('legacy@local.test', $member->email);
            self::assertNotNull($this->service(MemberRepository::class)->findOneBy(['email' => 'legacy@local.test']));
        } finally {
            false === $previous ? putenv('SMARTSALES_HOSTED') : putenv('SMARTSALES_HOSTED='.$previous);
        }
    }
}
