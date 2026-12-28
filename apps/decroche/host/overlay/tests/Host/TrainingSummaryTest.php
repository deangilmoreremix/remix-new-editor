<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Enum\CallEnd;
use App\Host\TrainingSummary;
use App\Tests\Unit\Fixtures;
use PHPUnit\Framework\TestCase;

/**
 * The coaching dashboard's figures, computed without HTTP or a database: finished calls only, replays and abandoned calls
 * out, categories from the debriefs, objectives from the debrief (the scenario as a fallback), and zeros when there is
 * nothing to show.
 *
 * The controller's HTTP surface (session, tenancy through CompanyRepository::get(), CORS) needs the patched app and a
 * database, neither of which exists in this workspace; this test pins the aggregation, which is the part that can silently
 * produce a wrong dashboard.
 */
final class TrainingSummaryTest extends TestCase
{
    use Fixtures;

    /**
     * @return array<string, mixed>
     */
    private static function debrief(int $discovery, int $closing): array
    {
        return [
            'criteria' => [
                'discovery' => ['label' => 'Discovery', 'score' => $discovery, 'comment' => ''],
                'closing' => ['label' => 'Closing', 'score' => $closing, 'comment' => ''],
            ],
            'objectives' => [
                ['objective' => 'Get a meeting', 'status' => 'reached', 'evidence' => 'They proposed Tuesday.'],
                ['objective' => 'Find the budget', 'status' => 'missed', 'evidence' => ''],
            ],
            'goal' => 'partial',
        ];
    }

    /** The time a call stores: the app keeps times in its own default time zone (Call::local()). */
    private static function displayedAt(string $time): string
    {
        return self::at($time)->setTimezone(new \DateTimeZone(date_default_timezone_get()))->format(\DATE_ATOM);
    }

    public function testNoCallsIsZerosAndEmptyLists(): void
    {
        $now = self::at();

        $summary = TrainingSummary::of([], self::company()->scorecard(), $now);

        self::assertSame(['calls' => 0, 'minutes' => 0, 'averageScore' => 0], $summary['totals']);
        self::assertSame([], $summary['trend']);
        self::assertSame([], $summary['categories']);
        self::assertSame([], $summary['recent']);
        self::assertNull($summary['lessons']);
        self::assertSame($now->format(\DATE_ATOM), $summary['generatedAt']);
    }

    public function testSummarizesFinishedScoredCallsOnly(): void
    {
        $old = self::doneCall(70, self::debrief(5, 7), null, '2026-11-10 09:00:00');
        $new = self::doneCall(90, self::debrief(7, 9), null, '2026-11-12 09:00:00');
        $abandoned = self::call(null, null, '2026-11-11 09:00:00');
        $abandoned->stop(CallEnd::Seller, self::at('2026-11-11 09:04:00'), true);
        $live = self::call(null, null, '2026-11-13 09:00:00');

        $summary = TrainingSummary::of([$new, $abandoned, $live, $old], self::company()->scorecard(), self::at());

        self::assertSame(['calls' => 2, 'minutes' => 10, 'averageScore' => 80], $summary['totals']);

        // Oldest first, so the dashboard can compare the first score with the latest.
        self::assertSame([70, 90], array_column($summary['trend'], 'score'));
        self::assertSame(self::displayedAt('2026-11-10 09:00:00'), $summary['trend'][0]['at']);
        self::assertSame(self::displayedAt('2026-11-12 09:00:00'), $summary['trend'][1]['at']);

        self::assertSame([
            ['id' => 'discovery', 'label' => 'Discovery', 'score' => 6.0],
            ['id' => 'closing', 'label' => 'Closing', 'score' => 8.0],
        ], $summary['categories']);

        // Newest first, as the list shows them.
        self::assertSame([90, 70], array_column($summary['recent'], 'score'));
        self::assertSame('Discovery with Acme', $summary['recent'][0]['scenarioTitle']);
        self::assertNull($summary['recent'][0]['industry']);
        self::assertSame(1, $summary['recent'][0]['objectivesMet']);
        self::assertSame(2, $summary['recent'][0]['objectivesTotal']);
        self::assertSame(self::displayedAt('2026-11-12 09:00:00'), $summary['recent'][0]['at']);
    }

    public function testObjectivesFallBackToTheScenarioWhenTheDebriefJudgedNone(): void
    {
        $scenario = self::scenario();
        $scenario->setObjectives(['Get a meeting', 'Find the budget']);
        $call = self::doneCall(
            55,
            ['criteria' => ['discovery' => ['label' => 'Discovery', 'score' => 5, 'comment' => '']]],
            $scenario,
            '2026-11-12 09:00:00',
        );

        $summary = TrainingSummary::of([$call], self::company()->scorecard(), self::at());

        self::assertSame(0, $summary['recent'][0]['objectivesMet']);
        self::assertSame(2, $summary['recent'][0]['objectivesTotal']);
        self::assertSame([['id' => 'discovery', 'label' => 'Discovery', 'score' => 5.0]], $summary['categories']);
    }

    public function testACriterionWithoutALabelInTheDebriefUsesTheCompanyScorecard(): void
    {
        $company = self::company();
        $call = self::doneCall(
            60,
            ['criteria' => ['discovery' => ['label' => '', 'score' => 6, 'comment' => '']]],
            null,
            '2026-11-12 09:00:00',
        );

        $summary = TrainingSummary::of([$call], $company->scorecard(), self::at());

        self::assertSame('Needs discovery', $summary['categories'][0]['label']);
        self::assertSame(6.0, $summary['categories'][0]['score']);
    }
}
