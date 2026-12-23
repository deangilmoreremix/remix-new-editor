<?php

declare(strict_types=1);

namespace App\EventListener;

use App\Ai\ProviderProblem;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * When a model request failed for a reason the customer can act on (no key, a key the provider refused, a key being rate-limited),
 * the page says so. Upstream's pages answer every model failure with "the model is unreachable: try again", which is wrong and
 * unhelpful here: retrying with a refused key only repeats the refusal.
 *
 *  - a page that redirects with an error flash gets the specific message instead of the generic one;
 *  - a JSON answer {"error": "…"} (the call's AJAX) carries the specific message.
 *
 * Streamed answers (the call's live exchange) are left alone: their error events are the page's own.
 */
#[AsEventListener(event: KernelEvents::RESPONSE, priority: -20)]
final readonly class AiProblemListener
{
    public function __construct(
        private ProviderProblem $problem,
        private TranslatorInterface $translator,
    ) {
    }

    public function __invoke(ResponseEvent $event): void
    {
        $kind = $this->problem->kind();
        if (!$event->isMainRequest() || null === $kind) {
            return;
        }
        $key = 'ai.problem.'.$kind;
        $response = $event->getResponse();

        if ($response instanceof JsonResponse) {
            $data = json_decode((string) $response->getContent(), true);
            if (\is_array($data) && \is_string($data['error'] ?? null) && $response->getStatusCode() >= 400) {
                $data['error'] = $this->translator->trans($key, ['%seconds%' => $this->problem->retryAfter() ?? 20]);
                $response->setData($data);
            }

            return;
        }

        $request = $event->getRequest();
        if ($response->isRedirect() && $request->hasSession(true) && $request->getSession()->isStarted()) {
            $flashes = $request->getSession()->getFlashBag();
            if ([] !== $flashes->peek('error')) {
                $flashes->set('error', [$key]);
            }
        }
    }
}
