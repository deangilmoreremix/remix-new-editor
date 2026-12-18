<?php

declare(strict_types=1);

namespace App\Host;

use Twig\Attribute\AsTwigFunction;

/**
 * Lets a template know it runs as a hosted SmartSales AI instance (SMARTSALES_HOSTED=1), by the same test HostSignInGuard
 * uses. The team board needs it: a hosted customer has one workspace per SmartVideo account and no /join page, so an
 * invitation link would lead nowhere.
 */
final class HostTwig
{
    #[AsTwigFunction('smartsales_hosted')]
    public function hosted(): bool
    {
        return '1' === (false === ($v = getenv('SMARTSALES_HOSTED')) ? ($_SERVER['SMARTSALES_HOSTED'] ?? '') : $v);
    }
}
