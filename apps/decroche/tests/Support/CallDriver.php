<?php

declare(strict_types=1);

namespace App\Tests\Support;

use App\Entity\Call;
use App\Repository\CallRepository;

/**
 * Drives a call through the website the way a seller does (draw, briefing, pick up, talk, hang up), for a test case that
 * extends FunctionalTestCase. Every step is a real HTTP request to the application.
 */
trait CallDriver
{
    /** Draws a price-request call and returns the briefing path, or null when the draw failed (and sent the seller home). */
    private function draw(): ?string
    {
        $crawler = $this->client->request('GET', '/');
        $this->client->request('POST', '/call/new', ['token' => $crawler->filter('form[action="/call/new"] input[name=token]')->attr('value'), 'situation' => 'price_request']);
        $location = (string) $this->client->getResponse()->headers->get('Location');

        return str_starts_with($location, '/call/') ? $location : null;
    }

    private function pickUp(): Call
    {
        $briefing = $this->draw() ?? throw new \LogicException('The call could not be drawn.');
        $this->client->request('GET', $briefing);
        $this->client->submit($this->client->getCrawler()->filter('form[action^="/calls/start/"]')->form());
        $this->client->followRedirect();

        return $this->service(CallRepository::class)->all()[0];
    }

    /** @return list<array<string, mixed>> the JSON lines the seller's browser receives */
    private function talk(Call $call, string $message): array
    {
        $crawler = $this->client->request('GET', '/calls/'.$call->id);
        $token = (string) $crawler->filter('[data-controller=call]')->attr('data-call-token-value');
        $this->client->request('POST', '/calls/'.$call->id.'/talk', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/x-ndjson', 'HTTP_X_CSRF_TOKEN' => $token], content: json_encode(['message' => $message]));

        return $this->lines();
    }

    private function hangUp(Call $call): void
    {
        $crawler = $this->client->request('GET', '/calls/'.$call->id);
        $this->client->submit($crawler->filter('form[action$="/finish"]')->form());
    }

    private function reloadCall(int $id): Call
    {
        $em = $this->service('doctrine.orm.entity_manager');
        $em->clear();

        return $em->find(Call::class, $id);
    }
}
