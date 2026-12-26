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

    /** @var array<string, string> the eight sales categories of the scenario registry (src/data/smartsales/salesScenarios.js) */
    public const array SCENARIO_CATEGORIES = [
        'prospecting' => 'Prospecting',
        'discovery' => 'Discovery',
        'presentations' => 'Sales presentations',
        'objections' => 'Objection handling',
        'negotiation' => 'Negotiation',
        'closing' => 'Closing',
        'follow-up' => 'Follow-up',
        'account-growth' => 'Account growth',
    ];

    /**
     * @var array<string, array{name: string, category: string, role: string, objective: string, situation: string, hidden: string, pod: ?string}>
     *     The 40 sales scenarios of the studio's registry (src/data/smartsales/salesScenarios.js), by id. Names, the customer's role, the
     *     objective, the situation and ONE hidden concern: enough for the rehearsal writer to play the same scenario. `pod` names the
     *     hosted situation (config/decroche/en/situations.yaml) that already covers it. host/apply.test.mjs fails if this drifts.
     */
    public const array SCENARIOS = [
        'cold-call' => ['name' => 'Cold calling a business', 'category' => 'prospecting', 'role' => 'Owner or manager who did not expect the call', 'objective' => 'Earn permission to talk, find one real need, and leave with a booked next step.', 'situation' => 'The customer is mid-task and has had many sales calls this month. They will give you a minute if you sound relevant.', 'hidden' => 'They are open to help with a problem the business has but will not say so to a stranger', 'pod' => 'signal_cold_call'],
        'warm-lead' => ['name' => 'Calling a warm lead', 'category' => 'prospecting', 'role' => 'Owner who showed interest and expects a useful call', 'objective' => 'Use the interest they showed to learn what they want and move to a concrete meeting.', 'situation' => 'They asked for information last week and remember it vaguely. They are curious, not committed.', 'hidden' => 'They only looked because a competitor was mentioned to them', 'pod' => 'referral'],
        'gatekeeper' => ['name' => 'Getting past a gatekeeper', 'category' => 'prospecting', 'role' => 'Receptionist or assistant protecting the owner\'s time', 'objective' => 'Gain access to the decision-maker (a transfer, a callback or a booked time) without lying or pushing.', 'situation' => 'They screen every call. They help people who are clear, polite and specific, and they stonewall vague or pushy callers.', 'hidden' => 'The owner has asked the team to look for help with a problem the business has', 'pod' => 'signal_cold_call'],
        'reach-decision-maker' => ['name' => 'Reaching a business owner or decision-maker', 'category' => 'prospecting', 'role' => 'Employee who influences the decision but cannot make it', 'objective' => 'Find out who decides, earn an introduction, and agree how the decision-maker will join the conversation.', 'situation' => 'They like the idea but have no authority to buy. If you ignore them or go around them, the deal dies.', 'hidden' => 'The owner only agrees to things a trusted employee has already vetted', 'pod' => 'new_decision_maker'],
        'video-outreach-follow-up' => ['name' => 'Following up on personalized video outreach', 'category' => 'prospecting', 'role' => 'Owner who received a personalized video message', 'objective' => 'Find out whether they watched, learn their reaction, and convert the video into a conversation.', 'situation' => 'They remember getting a video with their business in it. They found it odd or interesting, and have not replied.', 'hidden' => 'They showed the video to a colleague who liked one part of it', 'pod' => 'quote_follow_up'],
        'discovery-call' => ['name' => 'Conducting an initial discovery call', 'category' => 'discovery', 'role' => 'Business owner willing to talk if the questions are good', 'objective' => 'Learn the real situation, the real problem and what matters to them, then agree a next step.', 'situation' => 'They will answer questions that show you care about their business and clam up if you pitch too early.', 'hidden' => 'The problem they mention first is not the one that costs them most', 'pod' => 'inbound_prospect'],
        'business-pain-points' => ['name' => 'Identifying business pain points', 'category' => 'discovery', 'role' => 'Owner who describes problems in general terms', 'objective' => 'Surface the specific pains, understand their effect on the business, and link one of them to your offer.', 'situation' => 'They say things like "business is fine" while quietly losing time or customers.', 'hidden' => 'The pain costs them real money each month, but they have never added it up', 'pod' => 'new_needs'],
        'qualify-prospect' => ['name' => 'Qualifying a prospect', 'category' => 'discovery', 'role' => 'Business owner who is curious but vague about money and timing', 'objective' => 'Decide whether this prospect is a fit by learning need, budget range, who decides and when.', 'situation' => 'They will answer direct, respectful questions. They avoid committing to numbers early.', 'hidden' => 'The budget exists but depends on the owner\'s approval', 'pod' => 'inbound_prospect'],
        'budget-and-authority' => ['name' => 'Identifying budget and decision-making authority', 'category' => 'discovery', 'role' => 'Owner who shares authority with someone else', 'objective' => 'Learn who decides, how decisions are made, and the range they can approve.', 'situation' => 'They are happy to continue but another person has the final say, and they are unsure about talking numbers.', 'hidden' => 'Their partner controls the budget and is cautious', 'pod' => 'inbound_prospect'],
        'hidden-needs' => ['name' => 'Uncovering hidden business needs', 'category' => 'discovery', 'role' => 'Owner who answers briefly and does not volunteer problems', 'objective' => 'Go beyond the first answer to find the underlying need and its impact.', 'situation' => 'They say they want one thing but are actually worried about something deeper, such as a problem the business has.', 'hidden' => 'The deeper worry is a problem the business has, and it is costing them customers', 'pod' => 'new_needs'],
        'present-and-sell' => ['name' => 'Presenting and selling a product or service', 'category' => 'presentations', 'role' => 'Decision-maker listening for how this helps them', 'objective' => 'Link the offer to their problem, offer proof they can check, and secure a next step.', 'situation' => 'They will agree if you speak about their problem and not about your features.', 'hidden' => 'They need to see an example from a similar business', 'pod' => null],
        'present-video' => ['name' => 'Presenting a personalized marketing video', 'category' => 'presentations', 'role' => 'Owner watching a video made about their own business', 'objective' => 'Frame the video, draw out their reaction, and connect it to the result they want.', 'situation' => 'They are flattered and curious, but still need to know what it does for them and what it costs.', 'hidden' => 'They worry that it will look like every other ad', 'pod' => null],
        'demo-software' => ['name' => 'Demonstrating software', 'category' => 'presentations', 'role' => 'Manager evaluating software for their team', 'objective' => 'Run a demo built around their problem, confirm it fits, and agree the next step.', 'situation' => 'They will lose interest in a generic tour. They sit up when they see their own task done faster.', 'hidden' => 'Their team has abandoned two tools before', 'pod' => null],
        'present-strategy' => ['name' => 'Presenting a marketing strategy', 'category' => 'presentations', 'role' => 'Owner who wants a plan they can trust', 'objective' => 'Present a plan tied to their goal, explain the order of work, and set honest expectations.', 'situation' => 'They want to see a clear strategy and honest expectations. Big promises make them suspicious.', 'hidden' => 'A previous agency made promises that did not come true', 'pod' => null],
        'present-proposal' => ['name' => 'Presenting a business proposal', 'category' => 'presentations', 'role' => 'Owner reviewing a proposal with a decision to make', 'objective' => 'Walk through scope and value before price, handle questions, and get a decision date.', 'situation' => 'They have read the price first. They need to see the value and the scope before they react.', 'hidden' => 'They compare it with a cheaper offer', 'pod' => 'quote_follow_up'],
        'objection-price-too-high' => ['name' => 'Your price is too high', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Hold your value and understand what the price is being compared with.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-already-have-agency' => ['name' => 'We already have an agency', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Respect the current provider and find the gap they have not filled.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-need-to-think' => ['name' => 'I need to think about it', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Find out what they need to think about and agree a date to decide.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-no-budget' => ['name' => 'We don\'t have the budget', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Find out whether it is a real budget limit or a value gap, and offer a smaller start.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-send-information' => ['name' => 'Send me some information', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Turn a brush-off into a conversation and agree what they will look at.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-speak-to-partner' => ['name' => 'I need to speak with my partner', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Help them make the case to the partner and get the partner involved.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-tried-before' => ['name' => 'We\'ve tried this before', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Find what went wrong last time and show how this would differ.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-no-value' => ['name' => 'I don\'t see the value', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Tie the offer to a result that matters to them, with an example.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'objection-competitor-cheaper' => ['name' => 'Your competitor is cheaper', 'category' => 'objections', 'role' => 'Owner holding a cheaper competing quote', 'objective' => 'Understand what the lower price hides, defend your value without dropping your price, and keep the deal alive.', 'situation' => 'They like your offer but have a lower quote. They are testing whether you will cave.', 'hidden' => 'The cheaper quote leaves out parts they will need, and they know it', 'pod' => 'cheaper_competitor'],
        'objection-trust-results' => ['name' => 'I don\'t trust the results', 'category' => 'objections', 'role' => 'Decision-maker raising a genuine concern', 'objective' => 'Offer proof they can check and be honest about what you cannot promise.', 'situation' => 'They are interested enough to talk but have a concern that is stopping them. The stated objection is not always the whole reason.', 'hidden' => 'The stated objection hides a different concern that only comes out if you ask', 'pod' => null],
        'negotiate-pricing' => ['name' => 'Negotiating pricing', 'category' => 'negotiation', 'role' => 'Buyer who wants a better price', 'objective' => 'Show value, quote a price they can approve, and trade any concession for something in return.', 'situation' => 'They have a hidden budget and some flexibility. A price far above it ends the call, a quick discount teaches them to haggle.', 'hidden' => 'They can stretch a little if the value is clear', 'pod' => 'cheaper_competitor'],
        'negotiate-retainer' => ['name' => 'Negotiating monthly retainers', 'category' => 'negotiation', 'role' => 'Owner wary of an open-ended monthly commitment', 'objective' => 'Agree a monthly figure and the terms (length, exit, what is included) without over-promising.', 'situation' => 'They can afford the monthly fee but fear being locked in if the results do not come.', 'hidden' => 'A three-month trial would settle it', 'pod' => 'renewal_discount'],
        'handle-discount-request' => ['name' => 'Handling discount requests', 'category' => 'negotiation', 'role' => 'Buyer who asks for a discount to see what happens', 'objective' => 'Protect your price, find out why they ask, and exchange any concession for something of value.', 'situation' => 'They would pay your price if you do not fold, and will keep pushing if you do.', 'hidden' => 'They would accept a smaller scope or a longer commitment instead of a lower price', 'pod' => 'renewal_discount'],
        'negotiate-contract-terms' => ['name' => 'Negotiating contract terms', 'category' => 'negotiation', 'role' => 'Owner who accepts the price but worries about the contract', 'objective' => 'Agree terms that protect both sides and confirm what must be true before signing.', 'situation' => 'They want protection if results fall short, and flexibility on payments.', 'hidden' => 'A pilot period would remove their worry', 'pod' => null],
        'negotiate-multiple-decision-makers' => ['name' => 'Negotiating with multiple decision-makers', 'category' => 'negotiation', 'role' => 'Owner who needs a partner and a manager to agree', 'objective' => 'Identify each person\'s priority, find who signs, and agree a path to a joint decision.', 'situation' => 'The call includes people with different concerns: cost, risk and results. They will not agree unless each is heard.', 'hidden' => 'One of the group quietly has the final say', 'pod' => 'new_decision_maker'],
        'close-1000' => ['name' => 'Closing a $1,000 sale', 'category' => 'closing', 'role' => 'Owner ready to decide if the last concerns are answered', 'objective' => 'Confirm what must be true, agree payment and terms, and secure a clear purchasing commitment or an appropriate next step.', 'situation' => 'The customer likes the offer. They will not say yes just because you ask: they need their conditions met and the terms made clear.', 'hidden' => 'One unmet condition is still holding the decision', 'pod' => null],
        'close-5000' => ['name' => 'Closing a $5,000 sale', 'category' => 'closing', 'role' => 'Owner ready to decide if the last concerns are answered', 'objective' => 'Confirm what must be true, agree payment and terms, and secure a clear purchasing commitment or an appropriate next step.', 'situation' => 'The customer likes the offer. They will not say yes just because you ask: they need their conditions met and the terms made clear.', 'hidden' => 'One unmet condition is still holding the decision', 'pod' => null],
        'close-10000' => ['name' => 'Closing a $10,000 sale', 'category' => 'closing', 'role' => 'Senior decision-maker who must justify the spend', 'objective' => 'Confirm what must be true, agree payment and terms, and secure a clear purchasing commitment or an appropriate next step.', 'situation' => 'The customer likes the offer. They will not say yes just because you ask: they need their conditions met and the terms made clear.', 'hidden' => 'One unmet condition is still holding the decision', 'pod' => null],
        'close-25000' => ['name' => 'Closing a $25,000 or higher contract', 'category' => 'closing', 'role' => 'Senior decision-maker who must justify the spend', 'objective' => 'Confirm what must be true, agree payment and terms, and secure a clear purchasing commitment or an appropriate next step.', 'situation' => 'The customer likes the offer. They will not say yes just because you ask: they need their conditions met and the terms made clear.', 'hidden' => 'One unmet condition is still holding the decision', 'pod' => null],
        'close-retainer' => ['name' => 'Closing a recurring monthly retainer', 'category' => 'closing', 'role' => 'Owner deciding on an ongoing monthly service', 'objective' => 'Confirm what must be true, agree the monthly figure and terms, and secure the start.', 'situation' => 'They want ongoing help but dislike open-ended fees. Terms and a start date settle it.', 'hidden' => 'A trial month would be enough for them', 'pod' => null],
        'follow-up-proposal' => ['name' => 'Following up on an unanswered proposal', 'category' => 'follow-up', 'role' => 'Owner who has gone quiet after receiving a proposal', 'objective' => 'Find the reason for the silence, deal with the real objection and get a decision date.', 'situation' => 'They have been busy and unsure. They may be comparing offers or waiting for an internal answer.', 'hidden' => 'They are comparing it with another offer and a partner has doubts', 'pod' => 'quote_follow_up'],
        'reengage-lost-prospect' => ['name' => 'Re-engaging a lost prospect', 'category' => 'follow-up', 'role' => 'Owner who said no before and remembers it', 'objective' => 'Reopen the conversation with something relevant, learn what changed, and agree a low-pressure step.', 'situation' => 'They are not hostile but they are not waiting for you either. They respond to something new that matters to them.', 'hidden' => 'Their situation changed and they are open to talking', 'pod' => 'check_in'],
        'recover-stalled-deal' => ['name' => 'Recovering a stalled deal', 'category' => 'follow-up', 'role' => 'Owner who was keen and has gone slow', 'objective' => 'Find what stopped the deal, address it, and restart with a firm next step.', 'situation' => 'Something changed: budget, priorities, a colleague or a doubt. They will not volunteer it.', 'hidden' => 'A recent budget cut and a doubt from a colleague', 'pod' => 'quote_follow_up'],
        'upsell-cross-sell' => ['name' => 'Upselling and cross-selling existing customers', 'category' => 'account-growth', 'role' => 'Existing customer who is happy but not looking for more', 'objective' => 'Check satisfaction, uncover a new need, and propose a fitting extension.', 'situation' => 'They like what they bought. They will add something only if it solves a problem they have, not because you offer it.', 'hidden' => 'A new need has appeared that they have not mentioned', 'pod' => 'new_needs'],
        'renewal-and-referrals' => ['name' => 'Renewing contracts and securing referrals', 'category' => 'account-growth', 'role' => 'Existing customer whose contract is ending', 'objective' => 'Review the results delivered, secure the renewal, and ask for a referral.', 'situation' => 'They are reasonably satisfied. They will renew if the value is clear, and recommend you if asked well.', 'hidden' => 'They would happily refer a friend if asked', 'pod' => 'renewal_discount'],
    ];

    public static function industry(string $id): ?string
    {
        return self::INDUSTRIES[$id] ?? null;
    }

    public static function objection(string $id): ?string
    {
        return self::OBJECTIONS[$id] ?? null;
    }

    /** @return array{name: string, category: string, role: string, objective: string, situation: string, hidden: string, pod: ?string}|null */
    public static function scenario(string $id): ?array
    {
        return self::SCENARIOS[$id] ?? null;
    }

    public static function scenarioCategory(string $id): ?string
    {
        return self::SCENARIO_CATEGORIES[$id] ?? null;
    }

    /** @return list<string> the sectors a hosted workspace's scenarios are dressed in until the customer's own offer sheet names some */
    public static function sectors(): array
    {
        return array_values(self::INDUSTRIES);
    }
}
