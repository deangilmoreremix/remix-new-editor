/**
 * Test-only model answers: what a good salesperson says on each gate of the gate scenarios. They go through the same recognisers a
 * real reply would; nothing here is shipped. Shared by the unit test and the Chromium spec so both play the same calls.
 */
export const MODEL: Record<string, string[]> = {
  gatekeeper: [
    "Hello, my name is Sam and I'm calling from SmartVideo about a short video I made for your business.",
    'Could you help me? Who handles marketing there, and what is the best way to reach them?',
    'Could you put me through, or tell me what time is best to call back?',
  ],
  'reach-decision-maker': [
    'Who makes the final decision on something like this, and what do they care about most?',
    'What would make it easy for you to recommend this? I can write a short summary you can show them.',
    'Could we set up a short call together with you and your boss on Thursday?',
  ],
  'video-outreach-follow-up': [
    'Did you get a chance to watch the video I sent? What stood out to you?',
    'Which means that part is a real priority for you. How big a problem is that for the business today?',
    'Could we have a quick fifteen minute call on Thursday to walk through it?',
  ],
  'hidden-needs': [
    "Why is that the one you want to fix first? What's behind it?",
    'What happens if nothing changes? What does that cost you each month?',
    "So what I'm hearing is that the real issue is the lost customers. Is that right?",
  ],
  'present-video': [
    "Before I play it, I'd like you to notice how it speaks about your customers. This video was made for your business.",
    'What did you think? Which part stood out to you?',
    'The goal is more customers, and a small pilot first video would be the next step. Could we book that on Thursday?',
  ],
  'demo-software': [
    'Before I show anything, which task matters most to you? What are you hoping it will do?',
    "Let me show you how it handles your task, step by step, the way you described it.",
    'Does this fit what you need? I suggest a trial with a couple of your team, next week.',
  ],
  'present-strategy': [
    'You said your goal is more customers, so this plan is built around that goal.',
    'We start with the first phase, the foundation, then after that we add the follow-up work.',
    "Realistically, expect early results within a few weeks; I can't guarantee numbers. Shall we start the first phase?",
  ],
  'present-proposal': [
    'Let me walk you through the scope first: what is included and the outcome you get, before the price.',
    'What questions or concerns do you have so far?',
    'When can you decide? Could we agree on Friday?',
  ],
  'objection-competitor-cheaper': [
    'What does their quote include? Could we compare it side by side, like for like?',
    'What you get with us includes the setup and revisions, and that matters because of the results for your customers.',
    'Let me send a comparison so we can talk on Thursday.',
  ],
  'follow-up-proposal': [
    'What has happened since I sent the proposal? Where do things stand?',
    'What is your main worry? Let me explain with an example and offer a smaller option if that helps.',
    'Could you decide by Friday? We can talk then.',
  ],
  'reengage-lost-prospect': [
    "Since we last spoke we launched a new service for your type of business, and I noticed something relevant for you.",
    "What has changed on your side since then? How are things now?",
    'No pressure at all, only if you like: a short call, or I can send a sample.',
  ],
  'recover-stalled-deal': [
    'What changed? Did something shift on your side since we were moving?',
    'A smaller start or a phase one pilot could fit, and I can show the sample to your colleague.',
    'Could we go through it on Thursday morning?',
  ],
  'upsell-cross-sell': [
    "How is it going with the current service? What has changed in your business?",
    "What challenges are you struggling with now that you've grown? What would help most?",
    'I could add an extra service to cover that. Shall we schedule a call to scope it on Thursday?',
  ],
  'renewal-and-referrals': [
    'Looking back over the past months, here is what we delivered and the results so far.',
    'I would like to renew for another year on the same terms at the same monthly price. Shall we?',
    'Do you know anyone else who could benefit? I would appreciate an introduction.',
  ],
};

