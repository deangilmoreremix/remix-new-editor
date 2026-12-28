<?php

declare(strict_types=1);

namespace App\Tests\Host;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * apply.mjs words the key problems for the hosted case: the customer manages the OpenAI key in SmartVideo (Settings, API keys),
 * so the three messages (no key, refused key, rate limit) never send them to a pod-native settings page.
 */
final class KeyProblemWordingTest extends TestCase
{
    public function testHostedWordingInEveryShippedLanguage(): void
    {
        $en = Yaml::parseFile(\dirname(__DIR__, 2).'/translations/messages.en.yaml')['ai']['problem'];
        $fr = Yaml::parseFile(\dirname(__DIR__, 2).'/translations/messages.fr.yaml')['ai']['problem'];

        self::assertSame('Add your OpenAI key in SmartVideo Settings (API keys) to use Advanced AI. Free Practice, Local AI and the Academy never need a key.', $en['key_missing']);
        self::assertSame('OpenAI refused your API key. Check it in SmartVideo Settings (API keys), then try again.', $en['key_rejected']);
        self::assertStringContainsString('Réglages de SmartVideo (Clés API)', $fr['key_missing']);
        self::assertStringContainsString('Réglages de SmartVideo (Clés API)', $fr['key_rejected']);
    }
}
