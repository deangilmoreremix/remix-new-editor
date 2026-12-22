<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Demo\DemoCompany;
use App\Entity\Company;
use App\Host\HostPracticeContext;
use App\Host\SmartSalesLibrary;
use App\Scenario\SituationDrawer;
use App\Tests\Functional\FunctionalTestCase;

/**
 * Advanced AI and the studio's practice library: the 25 industries and 12 objections reach the hosted scenario writer by name,
 * and a workspace with no sectors of its own is dressed in those industries. Needs the patched tree (see host/README.md).
 */
final class SmartSalesLibraryTest extends FunctionalTestCase
{
    private string|false $hosted = false;

    protected function setUp(): void
    {
        $this->hosted = getenv('SMARTSALES_HOSTED');
        putenv('SMARTSALES_HOSTED=1');
        parent::setUp();
    }

    protected function tearDown(): void
    {
        false === $this->hosted ? putenv('SMARTSALES_HOSTED') : putenv('SMARTSALES_HOSTED='.$this->hosted);
        parent::tearDown();
    }

    public function testTheLibraryHasTheTwentyFiveIndustriesAndTwelveObjections(): void
    {
        self::assertCount(25, SmartSalesLibrary::INDUSTRIES);
        self::assertCount(12, SmartSalesLibrary::OBJECTIONS);
        self::assertSame('Real estate agents', SmartSalesLibrary::industry('real-estate-agents'));
        self::assertSame("It's too expensive for us.", SmartSalesLibrary::objection('too-expensive'));
        self::assertNull(SmartSalesLibrary::industry('martians'));
    }

    public function testEveryIndustryAndObjectionReachesTheScenarioWriterByItsOwnName(): void
    {
        foreach (SmartSalesLibrary::INDUSTRIES as $id => $name) {
            $context = HostPracticeContext::fromQuery(['source' => 'library', 'industryId' => $id, 'difficulty' => 'intermediate']);
            self::assertNotNull($context, $id);
            self::assertTrue($context->isSpecific(), $id);
            self::assertStringContainsString('Industry (training vertical): '.$name.'.', $context->brief(), $id);
            self::assertStringContainsString('simulated training scenario', $context->brief());
        }
        foreach (SmartSalesLibrary::OBJECTIONS as $id => $label) {
            $context = HostPracticeContext::fromQuery(['source' => 'library', 'industryId' => 'dentists', 'objectionId' => $id]);
            self::assertNotNull($context, $id);
            self::assertStringContainsString("The buyer's main objection: ".$label, $context->brief(), $id);
        }
    }

    public function testAnIdTheLibraryDoesNotKnowKeepsItsPlainLabel(): void
    {
        $context = HostPracticeContext::fromQuery(['source' => 'library', 'industryId' => 'space-miners', 'objectionId' => 'no-oxygen']);
        self::assertNotNull($context);
        self::assertStringContainsString('Industry (training vertical): space miners.', $context->brief());
        self::assertStringContainsString("The buyer's main objection: no oxygen.", $context->brief());
    }

    public function testAHostedWorkspaceWithoutSectorsIsDressedInTheLibraryIndustries(): void
    {
        $company = new Company();
        $this->service(DemoCompany::class)->apply($company);
        $company->setSectors([]);
        self::assertSame([], $company->sectors);

        $drawer = $this->service(SituationDrawer::class);
        $seen = [];
        for ($i = 0; $i < 60; ++$i) {
            $seen[$drawer->draw($company)->sector] = true;
        }
        self::assertNotContains('business services', array_keys($seen));
        foreach (array_keys($seen) as $sector) {
            self::assertContains($sector, SmartSalesLibrary::sectors());
        }
        self::assertGreaterThan(5, \count($seen), 'the draw spreads over the library industries');

        // the customer's own sectors still win over the library
        $company->setSectors(['Boat builders']);
        self::assertSame('Boat builders', $drawer->draw($company)->sector);
    }
}
