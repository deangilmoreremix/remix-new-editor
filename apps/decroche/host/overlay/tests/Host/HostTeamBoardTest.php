<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Host\TenantContext;
use App\Tests\Functional\FunctionalTestCase;

/**
 * The team board on a hosted instance. A hosted customer has one SmartVideo sign-in and one workspace per account, and /join
 * is closed, so the board must not offer invitation links that lead nowhere; a standalone instance keeps upstream's form.
 * Either way the tables that scroll sideways on a phone can take the keyboard focus.
 *
 * (Requires the patched tree: run `node host/apply.mjs --apply` first, or run inside the Docker image.)
 */
final class HostTeamBoardTest extends FunctionalTestCase
{
    private string|false $hosted = false;

    protected function setUp(): void
    {
        $this->hosted = false === ($v = getenv('SMARTSALES_HOSTED')) ? ($_SERVER['SMARTSALES_HOSTED'] ?? false) : $v;
        parent::setUp();
        TenantContext::clear();
    }

    protected function tearDown(): void
    {
        $this->setHosted(false === $this->hosted ? null : (string) $this->hosted);
        TenantContext::clear();
        parent::tearDown();
    }

    private function setHosted(?string $value): void
    {
        if (null === $value) {
            putenv('SMARTSALES_HOSTED');
            unset($_SERVER['SMARTSALES_HOSTED'], $_ENV['SMARTSALES_HOSTED']);

            return;
        }
        putenv('SMARTSALES_HOSTED='.$value);
        $_SERVER['SMARTSALES_HOSTED'] = $_ENV['SMARTSALES_HOSTED'] = $value;
    }

    private function board(): string
    {
        $this->onboardedCompany();
        $this->signIn($this->manager());
        $this->client->request('GET', '/team');
        self::assertResponseIsSuccessful();

        return (string) $this->client->getResponse()->getContent();
    }

    public function testAStandaloneInstanceKeepsTheInvitationForm(): void
    {
        $this->setHosted(null);
        $page = $this->board();

        self::assertStringContainsString('href="#invitations"', $page);
        self::assertStringContainsString('Create the links', $page);
        self::assertStringNotContainsString('There are no invitation links here', $page);
    }

    public function testAHostedInstanceExplainsInsteadOfOfferingInvitationLinks(): void
    {
        $this->setHosted('1');
        $page = $this->board();

        self::assertStringNotContainsString('href="#invitations"', $page, 'The Invite shortcut would lead to a form that makes dead links.');
        self::assertStringNotContainsString('Create the links', $page);
        self::assertStringContainsString('There are no invitation links here', $page);
        self::assertStringContainsString('its own SmartSales AI workspace', $page);
    }

    public function testTheScrollingTablesCanTakeTheKeyboardFocus(): void
    {
        $this->setHosted(null);
        $page = $this->board();

        self::assertGreaterThanOrEqual(1, preg_match_all('/class="table-wrap" role="region" aria-labelledby="[a-z-]+" tabindex="0"/', $page));
        self::assertStringNotContainsString('<div class="table-wrap"><table>', $page, 'A scrolling table wrapper without tabindex cannot be scrolled by keyboard.');
    }
}
