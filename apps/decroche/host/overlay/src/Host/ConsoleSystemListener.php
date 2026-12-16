<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Component\Console\ConsoleEvents;
use Symfony\Component\Console\Event\ConsoleCommandEvent;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;

/**
 * `bin/console` is the operator, not a customer: install, key rotation, tenant erasure and housekeeping legitimately span tenants,
 * so a command runs in the privileged scope PostgreSQL Row-Level Security recognises (see TenantContext::runAsSystem()). A web
 * request never gets here.
 */
final class ConsoleSystemListener implements EventSubscriberInterface
{
    public static function getSubscribedEvents(): array
    {
        return [ConsoleEvents::COMMAND => ['onCommand', 1024]];
    }

    public function onCommand(ConsoleCommandEvent $event): void
    {
        TenantContext::enterSystem();
    }
}
