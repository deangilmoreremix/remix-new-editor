<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Ai\OpenAiKeyResolver;
use App\Repository\DoctrineOpenAiKeyRepository;

/**
 * The settings page: a manager saves an OpenAI key (stored encrypted), sees only a mask, replaces or clears it. The key is
 * write-only: no action or endpoint gives it back, and nothing about it is cacheable.
 */
final class OpenAiKeySettingsTest extends FunctionalTestCase
{
    private const KEY = 'sk-test-1234567890';

    protected function setUp(): void
    {
        parent::setUp();
        $this->onboardedCompany();
        $this->signIn($this->manager());
    }

    public function testAManagerCanSaveReplaceAndClearTheKeyWithoutEverSeeingIt(): void
    {
        $crawler = $this->client->request('GET', '/settings/ai-key');
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('main', 'No OpenAI key is saved');
        self::assertNoStore();

        $this->client->submit($crawler->selectButton('Save')->form(), ['key' => '  "'.self::KEY.'"  ']);
        self::assertResponseRedirects('/settings/ai-key');
        self::assertNoStore();
        $page = $this->client->followRedirect();
        self::assertSelectorTextContains('main', 'Saved. Model calls use this key.');
        // The page shows a mask, not the key, and offers no way to reveal it.
        $html = (string) $this->client->getResponse()->getContent();
        self::assertStringNotContainsString(self::KEY, $html);
        self::assertStringContainsString('••••••••7890', $html);
        self::assertStringNotContainsString('sk-test', $html);
        self::assertCount(0, $page->selectButton('Show'));
        self::assertNoStore();

        $encrypted = $this->service(DoctrineOpenAiKeyRepository::class)->findEncrypted();
        self::assertNotNull($encrypted);
        self::assertStringNotContainsString(self::KEY, $encrypted);
        self::assertSame(self::KEY, $this->service(OpenAiKeyResolver::class)->effective(), 'The model calls use it (BYOK mode).');

        // A new key replaces it.
        $this->client->submit($page->selectButton('Save')->form(), ['key' => 'sk-replacement-9999']);
        $this->client->followRedirect();
        self::assertSame('sk-replacement-9999', $this->service(OpenAiKeyResolver::class)->effective());

        // Clear deletes the row, and AI stays off (BYOK never falls back to the platform key).
        $crawler = $this->client->request('GET', '/settings/ai-key');
        $this->client->submit($crawler->selectButton('Clear saved key')->form());
        self::assertResponseRedirects('/settings/ai-key');
        $this->client->followRedirect();
        self::assertSelectorTextContains('main', 'No OpenAI key is saved');
        self::assertNull($this->service(DoctrineOpenAiKeyRepository::class)->findEncrypted());
        self::assertNull($this->service(OpenAiKeyResolver::class)->effective());
    }

    public function testThereIsNoShowActionAndNoUrlThatRevealsTheKey(): void
    {
        $crawler = $this->client->request('GET', '/settings/ai-key');
        $this->client->submit($crawler->selectButton('Save')->form(), ['key' => self::KEY]);
        $this->client->followRedirect();

        // The old "show" action is gone: posting it answers an error and leaks nothing.
        $this->client->request('POST', '/settings/ai-key', ['action' => 'show', '_token' => $this->csrfToken('settings-ai-key')]);
        $this->client->followRedirect();
        self::assertStringNotContainsString(self::KEY, (string) $this->client->getResponse()->getContent());
        self::assertSelectorTextContains('main', 'That action is not available');

        foreach (['/settings/ai-key/show', '/settings/ai-key.json', '/api/settings/ai-key', '/settings/ai-key/reveal'] as $url) {
            $this->client->request('GET', $url);
            self::assertStringNotContainsString(self::KEY, (string) $this->client->getResponse()->getContent(), $url);
            self::assertSame(404, $this->client->getResponse()->getStatusCode(), $url);
        }
    }

    public function testATooShortKeyIsRefused(): void
    {
        $crawler = $this->client->request('GET', '/settings/ai-key');
        $this->client->submit($crawler->selectButton('Save')->form(), ['key' => ' short ']);
        $this->client->followRedirect();

        self::assertSelectorTextContains('main', 'at least 8 characters');
        self::assertNull($this->service(DoctrineOpenAiKeyRepository::class)->findEncrypted());
    }

    public function testAPostWithoutTheCsrfTokenChangesNothing(): void
    {
        $this->client->request('POST', '/settings/ai-key', ['action' => 'save', 'key' => self::KEY]);

        self::assertResponseStatusCodeSame(400);
        self::assertNull($this->service(DoctrineOpenAiKeyRepository::class)->findEncrypted());
    }

    public function testASellerCannotOpenThePage(): void
    {
        $this->signIn($this->member());
        $this->client->request('GET', '/settings/ai-key');
        self::assertResponseStatusCodeSame(403);
    }

    public function testNoOneSignedOutCanOpenIt(): void
    {
        $this->client->restart();
        $this->client->request('GET', '/settings/ai-key');

        self::assertResponseRedirects('http://localhost/login');
    }

    private static function assertNoStore(): void
    {
        $cache = (string) self::getClient()?->getResponse()->headers->get('Cache-Control');
        self::assertStringContainsString('no-store', $cache);
        self::assertStringContainsString('private', $cache);
    }
}
