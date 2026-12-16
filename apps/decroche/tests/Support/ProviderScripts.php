<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Tests\Fake\ScriptedModel;

/**
 * Rules for tests/Support/provider-server.mjs that make the controlled provider behave like a model for each of Décroche's jobs.
 * The structured answers are the scripted model's (valid for the app's schemas); what differs from the scripted tests is that
 * they now travel over TLS through the real HTTP client, platform and agents.
 */
final class ProviderScripts
{
    public const WRITER = 'You write phone call situations';
    public const COACH = 'experienced sales coach';
    public const PERSONA = 'You are playing a part in a sales training';

    /**
     * The investigation step of an agent that has tools (coach, writer): it answers with notes, no tool call.
     *
     * @return list<array<string, mixed>>
     */
    public static function investigation(string $phrase, string $notes = 'Notes: nothing special.'): array
    {
        return [['times' => 0, 'match' => ['bodyContains' => $phrase, 'hasTools' => true, 'hasResponseFormat' => false, 'stream' => false], 'respond' => ['kind' => 'chat', 'content' => $notes]]];
    }

    /** The strict structured answer (response_format) of a job. @return list<array<string, mixed>> */
    public static function structured(string $phrase): array
    {
        return [['times' => 0, 'match' => ['bodyContains' => $phrase, 'hasResponseFormat' => true], 'respond' => ['kind' => 'chat', 'content' => ScriptedModel::answer($phrase)]]];
    }

    /** One persona turn (streamed when the app asks for a stream). @return array<string, mixed> */
    public static function personaLine(string $line, array $match = []): array
    {
        return ['times' => 1, 'match' => ['bodyContains' => self::PERSONA, 'stream' => true] + $match, 'respond' => ['kind' => 'chat', 'content' => $line]];
    }

    /** Everything a draw, a call and its debrief need, with a persona that answers the given lines in order. @return list<array<string, mixed>> */
    public static function wholeCall(string ...$personaLines): array
    {
        $rules = [];
        foreach ($personaLines as $line) {
            $rules[] = self::personaLine($line);
        }

        return [
            ...$rules,
            ...self::investigation(self::WRITER),
            ...self::investigation(self::COACH, 'Notes: the seller asked about the budget; no meeting booked.'),
            ...self::structured(self::WRITER),
            ...self::structured('You write role-play scenarios'),
            ...self::structured('You prepare a role-play to train the sellers'),
            ...self::structured(self::COACH),
        ];
    }
}
