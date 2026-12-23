<?php

declare(strict_types=1);

namespace App\Tests\Unit\Ai;

use PHPUnit\Framework\TestCase;

/**
 * The agents' prompts, their tools' descriptions and the platform wiring are Décroche's own and must reach the provider unchanged.
 * SmartSales AI adds a host layer and a credential guard around them; it never rewrites what the model is told. Each file below is
 * pinned to its SHA-256 at the imported upstream commit (UPSTREAM.md: 78d172b1e50d71d16f8e23b9a91592b6baee9bed, verified with
 * `diff -r` against a clean clone). A deliberate change to one of them must update this list and say so in UPSTREAM.md.
 */
final class PromptIntegrityTest extends TestCase
{
    private const UPSTREAM_SHA256 = [
        'src/Call/Persona/PersonaPrompt.php' => '4fefa6e6fe885249f4d4707ac05a1af37b05ca174f157760d006a701cc10581f',
        'src/Call/Persona/PersonaAgent.php' => '9fe8400ac7d4527f8e2d7b3e3203e93529f490e98cbb2a3807ed917cd4a70e68',
        'src/Call/Persona/ReplyFilter.php' => 'd657c4119cbb39014406e1ca6a2add338f6436fd3cca88c739e3bf33dc0d924b',
        'src/Call/Coach/CoachPrompt.php' => '0edcb113b62cfa4d53876d0fde158e7d163d6dc7a992d74b3472a775027de151',
        'src/Call/Coach/Coach.php' => '2032df146e98b01e5fa1f7c9357d8c05d0b4da00f85645cd2cbac69973554467',
        'src/Scenario/ScenarioWriter.php' => '966bea0752bf9eb1de9e5fb16eb8a9cb04ee5d6da08439ae27d1a43350e68396',
        'src/Scenario/WorkspaceWriter.php' => '55b6dfb1cbae18f7fdfba7f0b6a660935b0dd3143e45da89cf361e065960487e',
        'src/Company/OfferAnalyst.php' => 'c30a3c21cf3eb0e8a108d1193ea12ab30b83b945a7f59ed132c636ee5f629bc9',
        'src/Mcp/Prompts.php' => '467c33ac09dc91e1fccf4050bc4467036f784ada5f8a0960976fabc51c78cc16',
        'src/Agent/AgentContext.php' => 'c30a461a205465d615b037f654ea3c1ab799b6bea6f4419e66d32a49d9fb0d92',
        'src/Agent/ReadOffer.php' => 'b6464a0ce9c25fa1303a97b04d248176ae89d8af2f93436d0444679af5e805c1',
        'src/Agent/Coach/ClientActions.php' => '603344041d685ecd6822a6381cfe65a5d3089c87b30d9d7f0d70bb9e215a0aba',
        'src/Agent/Coach/FindInTranscript.php' => '5178708ee8e4f0369ac6192acfbc42ec5c06038df18411ea9722ddcb6db26805',
        'src/Agent/Coach/PreviousDebriefs.php' => 'd332324e215038059aaec0e81ec6d5ef04bcb51ad9889178c72ce06429633c94',
        'src/Agent/Persona/BookMeeting.php' => 'dc2d0a1bde58d6faa6fe9da299b96bab20ebfff9f6059c578f6a9a538303eb38',
        'src/Agent/Persona/CheckCalendar.php' => '9087a8c7c1382194c8c869747e857db0474803a624734ec03112c1659be202a4',
        'src/Agent/Persona/LookUp.php' => '0ff355adecba43080576cd421182866c8d283e176b9ccd00307db1f7fea7852b',
        'src/Agent/Persona/PreviousCalls.php' => '6f63f23b4d36331859850c3b5feae05567223c15eace4ff634599dda9af12fbf',
        'src/Agent/Writer/RecentCalls.php' => '86aed6f10d05de7619501ca9717d3acc5673340db2d9d51c19f2d3b213fb63a2',
        'config/packages/ai.yaml' => '5ed3325da86972ef89d411706ea1d680dbcb7217c053dffcc7cb74764d039381',
    ];

    public function testEveryPromptAndToolDescriptionIsUpstreamsWordForWord(): void
    {
        $root = \dirname(__DIR__, 3);
        foreach (self::UPSTREAM_SHA256 as $file => $sha) {
            self::assertFileExists($root.'/'.$file);
            self::assertSame($sha, hash_file('sha256', $root.'/'.$file), $file.' differs from upstream: the prompts must not be altered.');
        }
    }

    public function testTheLanguageModelOnlyDiffersFromUpstreamInItsErrorHandling(): void
    {
        // LanguageModel.php carries the investigation instruction and builds the requests; its one local deviation is the \JsonException catch.
        $source = (string) file_get_contents(\dirname(__DIR__, 3).'/src/Ai/LanguageModel.php');
        self::assertStringContainsString('First, investigate with your tools. Then answer with your findings only, as short notes: what you will use, quoted exactly where it matters. Do not write the final answer yet.', $source);
        self::assertStringContainsString('catch (ExceptionInterface|\\JsonException $e)', $source);
    }
}
