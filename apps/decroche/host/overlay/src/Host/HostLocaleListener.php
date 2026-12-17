<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Contracts\Translation\LocaleAwareInterface;

/**
 * Hands the request's locale to the translator, after the tenant-aware LocaleListener has set it.
 *
 * Upstream's LocaleListener runs before the framework's own LocaleAwareListener (priority 15), which copies the request locale
 * to the translator. The host layer moves it after the firewall (priority 6, see apply.mjs 'locale-after-firewall') because
 * the company, and so the language, is the signed-in customer's: but then the translator has already been set, and every page
 * would speak the default language whatever the company chose. This listener runs right after it and syncs the translator.
 */
#[AsEventListener(event: KernelEvents::REQUEST, priority: 5)]
final class HostLocaleListener
{
    public function __construct(
        #[Autowire(service: 'translator')]
        private readonly LocaleAwareInterface $translator,
    ) {
    }

    public function __invoke(RequestEvent $event): void
    {
        if ($event->isMainRequest()) {
            $this->translator->setLocale($event->getRequest()->getLocale());
        }
    }
}
