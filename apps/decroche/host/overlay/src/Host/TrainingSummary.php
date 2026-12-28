<?php

declare(strict_types=1);

namespace App\Host;

use App\Call\Coach\Debrief;
use App\Entity\Call;
use App\Enum\ObjectiveStatus;
use App\Model\Criterion;

/**
 * The coaching dashboard's JSON, computed from the signed-in member's finished practice calls.
 *
 * Only debriefed calls with a score count, and replays of a moment do not: they are a second attempt at one exchange, not
 * another training call. Categories come from the debriefs themselves (the coach grades the company's scorecard there), so
 * a scorecard change never rewrites history; the company's scorecard is only a fallback label when a stored grade has none.
 *
 * When there is no data the answer is zeros and empty lists — the dashboard shows an empty state, never invented numbers.
 */
final class TrainingSummary
{
    public const int RECENT_LIMIT = 20;

    /**
     * @param list<Call>               $history   the member's calls, newest first (see CallRepository::history())
     * @param array<string, Criterion> $scorecard the company's scorecard, for labels a debrief did not store
     *
     * @return array<string, mixed>
     */
    public static function of(array $history, array $scorecard, \DateTimeImmutable $now): array
    {
        $done = array_values(array_filter(
            $history,
            static fn (Call $call): bool => $call->isDone() && null !== $call->score && !$call->isReplay(),
        ));
        $debriefs = array_map(static fn (Call $call): Debrief => Debrief::fromArray($call->debrief ?? []), $done);
        $scores = array_map(static fn (Call $call): int => (int) $call->score, $done);

        $minutes = 0;
        foreach ($done as $call) {
            if (null === $call->endedAt) {
                continue;
            }
            $seconds = $call->endedAt->getTimestamp() - $call->startedAt->getTimestamp();
            $minutes += (int) ceil(max(0, $seconds) / 60);
        }

        $recent = [];
        foreach (\array_slice($done, 0, self::RECENT_LIMIT) as $index => $call) {
            $debrief = $debriefs[$index];
            $met = \count(array_filter($debrief->objectives, static fn (array $objective): bool => ObjectiveStatus::Reached === $objective['status']));
            $total = \count($debrief->objectives);
            if (0 === $total) {
                // Older debriefs predate the per-objective list: the scenario still knows what the call aimed at.
                $total = \count($call->scenario->objectives());
            }

            $recent[] = [
                'id' => $call->id,
                'scenarioId' => $call->scenario->id,
                'at' => $call->startedAt->format(\DATE_ATOM),
                'scenarioTitle' => $call->scenario->title,
                // A scenario carries no industry: the studio's industry ids are not part of the app's model. Null, never a guess.
                'industry' => null,
                'score' => (int) $call->score,
                'objectivesMet' => $met,
                'objectivesTotal' => $total,
            ];
        }

        $trend = [];
        // The history is newest first; a trend reads left to right. Every scored call, so "first" is really the first.
        foreach (array_reverse($done) as $call) {
            $trend[] = ['at' => $call->startedAt->format(\DATE_ATOM), 'score' => (int) $call->score];
        }

        return [
            'totals' => [
                'calls' => \count($done),
                'minutes' => $minutes,
                'averageScore' => [] === $scores ? 0 : (int) round(array_sum($scores) / \count($scores)),
            ],
            'trend' => $trend,
            'categories' => self::categories($debriefs, $scorecard),
            'recent' => $recent,
            // Lessons live in the browser (the studio's academy store), not in the app: the dashboard fills this in itself.
            'lessons' => null,
            'generatedAt' => $now->format(\DATE_ATOM),
        ];
    }

    /**
     * @param list<Debrief>            $debriefs
     * @param array<string, Criterion> $scorecard
     *
     * @return list<array{id: string, label: string, score: float|null}>
     */
    private static function categories(array $debriefs, array $scorecard): array
    {
        $labels = [];
        $grades = [];
        foreach ($debriefs as $debrief) {
            foreach ($debrief->criteria as $key => $criterion) {
                $labels[$key] ??= $criterion['label'];
                $grades[$key][] = $criterion['score'];
            }
        }

        $categories = [];
        foreach ($labels as $key => $label) {
            if ('' === $label) {
                $label = $scorecard[$key]->label ?? $key;
            }
            $values = $grades[$key] ?? [];
            $categories[] = [
                'id' => (string) $key,
                'label' => $label,
                'score' => [] === $values ? null : round(array_sum($values) / \count($values), 1),
            ];
        }

        return $categories;
    }
}
