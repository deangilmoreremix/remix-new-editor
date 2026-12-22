<?php

declare(strict_types=1);

namespace App\Host;

/**
 * The names of the studio's practice library (src/data/smartsales/industries.js) that the hosted pod needs to speak about it:
 * the 25 industries and the 12 objections, by the ids the studio sends with a practice request (HostPracticeContext).
 *
 * This is NOT a second library: it carries no scenario, budget or content, only id => name so the rehearsal writer is told
 * "Dentists" and "It's too expensive for us." instead of a slug. host/apply.test.mjs fails if it drifts from industries.js.
 */
final class SmartSalesLibrary
{
    /** @var array<string, string> */
    public const array INDUSTRIES = [
        'dentists' => 'Dentists',
        'restaurants' => 'Restaurants',
        'real-estate-agents' => 'Real estate agents',
        'chiropractors' => 'Chiropractors',
        'attorneys' => 'Attorneys',
        'accountants' => 'Accountants',
        'roofing-companies' => 'Roofing companies',
        'hvac-companies' => 'HVAC companies',
        'plumbers' => 'Plumbers',
        'electricians' => 'Electricians',
        'auto-dealerships' => 'Auto dealerships',
        'auto-repair-businesses' => 'Auto repair businesses',
        'beauty-salons' => 'Beauty salons',
        'barbershops' => 'Barbershops',
        'fitness-centers' => 'Fitness centers',
        'personal-trainers' => 'Personal trainers',
        'medical-spas' => 'Medical spas',
        'landscaping-companies' => 'Landscaping companies',
        'cleaning-companies' => 'Cleaning companies',
        'e-commerce-businesses' => 'E-commerce businesses',
        'hotels' => 'Hotels',
        'insurance-agencies' => 'Insurance agencies',
        'marketing-agencies' => 'Marketing agencies',
        'coaches' => 'Coaches',
        'consultants' => 'Consultants',
    ];

    /** @var array<string, string> the words a prospect says, as in the studio library */
    public const array OBJECTIONS = [
        'too-expensive' => 'It\'s too expensive for us.',
        'no-budget' => 'We don\'t have the budget for that this year.',
        'already-using-another-provider' => 'We\'re already using another video company.',
        'send-me-information' => 'Just send me some information and I\'ll look at it.',
        'need-to-think-about-it' => 'I need to think about it.',
        'need-to-speak-to-my-partner' => 'I\'d have to run this past my partner.',
        'no-time' => 'I don\'t have time for this right now.',
        'bad-previous-experience' => 'We tried something like this before and it didn\'t work.',
        'concerned-about-results' => 'How do I know this will actually bring in business?',
        'interested-but-not-ready' => 'I\'m interested, but we\'re not ready yet.',
        'dont-understand-the-value' => 'I don\'t really see the value in video for us.',
        'can-i-do-this-myself' => 'Couldn\'t I just do this myself with my phone?',
    ];

    public static function industry(string $id): ?string
    {
        return self::INDUSTRIES[$id] ?? null;
    }

    public static function objection(string $id): ?string
    {
        return self::OBJECTIONS[$id] ?? null;
    }

    /** @return list<string> the sectors a hosted workspace's scenarios are dressed in until the customer's own offer sheet names some */
    public static function sectors(): array
    {
        return array_values(self::INDUSTRIES);
    }
}
