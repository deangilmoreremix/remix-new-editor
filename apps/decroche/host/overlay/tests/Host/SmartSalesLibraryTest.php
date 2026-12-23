<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Demo\DemoCompany;
use App\Enum\MeetingType;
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

    public function testTheStudioSalesScenariosReachTheScenarioWriterAsTheirOwnKindOfCall(): void
    {
        self::assertCount(40, SmartSalesLibrary::SCENARIOS);
        self::assertCount(8, SmartSalesLibrary::SCENARIO_CATEGORIES);
        foreach (SmartSalesLibrary::SCENARIOS as $id => $scenario) {
            self::assertArrayHasKey($scenario['category'], SmartSalesLibrary::SCENARIO_CATEGORIES, $id);
            $context = HostPracticeContext::fromQuery(['source' => 'library', 'playbookId' => $id, 'industryId' => 'dentists', 'difficulty' => 'hard']);
            self::assertNotNull($context, $id);
            self::assertTrue($context->isSpecific(), $id.' names something a scenario can start from');
            $brief = $context->brief();
            self::assertStringContainsString($scenario['name'], $brief, $id);
            self::assertStringContainsString('The buyer is: '.$scenario['role'], $brief, $id);
            self::assertStringContainsString('What the seller is trying to achieve: '.$scenario['objective'], $brief, $id);
            self::assertStringContainsString('must not volunteer', $brief, $id);
            self::assertStringContainsString('never agrees just because the seller asks for the sale', $brief, $id);
            self::assertStringContainsString('a simulated training scenario', $brief, $id);
        }
    }

    public function testAScenarioNamesTheMeetingTypeOfItsCategory(): void
    {
        $type = static fn (string $id): ?MeetingType => HostPracticeContext::fromQuery(['source' => 'library', 'playbookId' => $id, 'industryId' => 'dentists'])?->meetingType();
        self::assertSame(MeetingType::Discovery, $type('discovery-call'));
        self::assertSame(MeetingType::Objection, $type('objection-price-too-high'));
        self::assertSame(MeetingType::Negotiation, $type('negotiate-retainer'));
        self::assertSame(MeetingType::Closing, $type('close-25000'));
        self::assertNull($type('gatekeeper'), 'prospecting lets the writer choose');
        self::assertNull($type('renewal-and-referrals'), 'account growth lets the writer choose');
    }

    public function testAnUnknownScenarioOrAnOddDealSizeIsDroppedNeverTrusted(): void
    {
        $context = HostPracticeContext::fromQuery(['source' => 'library', 'industryId' => 'dentists', 'playbookId' => 'sell-me-a-pen', 'dealValue' => '5000; DROP TABLE']);
        self::assertNotNull($context);
        self::assertStringNotContainsString('Sales scenario from the studio', $context->brief());
        self::assertStringNotContainsString('Training deal size', $context->brief());
        // only a scenario of the registry, never a path or markup
        self::assertNull(HostPracticeContext::fromQuery(['source' => 'library', 'playbookId' => '<script>'])?->isSpecific() ? 1 : null);
        foreach (['0', '12', '99999999', 'abc', '-500', '5e3'] as $bad) {
            $brief = HostPracticeContext::fromQuery(['source' => 'library', 'playbookId' => 'close-5000', 'dealValue' => $bad])->brief();
            self::assertStringNotContainsString('Training deal size', $brief, $bad);
        }
    }

    public function testADealSizeIsLabelledAsSimulatedTrainingMaterial(): void
    {
        $brief = HostPracticeContext::fromQuery(['source' => 'library', 'playbookId' => 'close-25000', 'dealValue' => '25000', 'industryId' => 'law-firms'])->brief();
        self::assertStringContainsString('Training deal size: about $25,000 (a simulated figure for practice, not a real price or a guaranteed result).', $brief);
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
