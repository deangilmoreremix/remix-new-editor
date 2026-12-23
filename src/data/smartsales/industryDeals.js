// src/data/smartsales/industryDeals.js — the structured deal behind each of the 25 industry practice scenarios.
//
// SIMULATED PRACTICE MATERIAL. Every price, budget, floor and customer behaviour here is invented for role-play. None of it is a
// quote, a market rate, a verified fact about any business, or a promise of what a real customer will pay or earn.
//
// This file EXTENDS src/data/smartsales/industries.js (it never replaces it): the library keeps the description, buyer, pain points,
// offer text, opening line, hidden budget, decision maker, real objection and "what gets a yes". Only what the library did not
// carry as structure lives here, keyed by the same industry id:
//
//   pricing   project   one-time project price the seller opens with, in dollars (null: this vertical is sold as a retainer only)
//             retainer  monthly retainer price, in dollars (null: sold per project only)
//             minimum   the seller's training floor: going below it gives margin away. Trade scope (a pilot, fewer clips), not price
//             flexibility  how far past the hidden budget this customer can stretch: low +5%, medium +15%, high +30%
//             payment / contract  how the customer prefers to pay and to commit
//   customer  problem   the primary business problem          outcome   the business result they want
//             motivation  why they would buy at all           urgency   'low' | 'medium' | 'high' (+ urgencySay, in their voice)
//             authority 'sole' | 'shared' | 'committee' (+ authoritySay, in their voice; the library's decisionMaker stays the source)
//             history   a previous marketing experience, in their voice (said only when the seller asks about it)
//             trust     what they need to feel safe, in their voice (said only when the seller earns it)
//             conditions  what must be true for a yes; the customer will not agree to a commitment while one is missing
//
// host/apply.test.mjs and src/lib/smartsales/__tests__/industryDeals.test.ts check that every price here matches the offer text in
// industries.js, so the structure and the prose can never contradict each other.

export const FLEXIBILITY = { low: 0.05, medium: 0.15, high: 0.3 };

export const DEALS = {
  dentists: {
    pricing: { project: 1600, retainer: 2900, minimum: 1200, flexibility: 'medium', payment: 'Invoice after the sample clips are approved; card on file for the monthly pack.', contract: 'A 90-day pilot with a clear exit, then month to month.' },
    customer: {
      problem: 'She cannot tell which treatment ads bring booked patients.',
      outcome: 'More booked implant and Invisalign consultations from the ad spend she already has.',
      motivation: 'Prove one channel works before adding more spend.',
      urgency: 'medium', urgencySay: 'Our new-patient numbers have to improve before the next ad quarter starts.',
      authority: 'shared', authoritySay: 'I decide, but my practice manager shortlists anyone before I see them.',
      history: 'An agency charged us for "content" and sent monthly stock graphics. Nobody could show me a booked patient.',
      trust: 'I need to see it tied to booked consultations, with a way out after ninety days.',
      conditions: ['one measured pilot tied to booked implant consultations', 'a clear exit after 90 days', 'a sample made from the practice\'s own photos'],
    },
  },
  restaurants: {
    pricing: { project: 900, retainer: 1200, minimum: 700, flexibility: 'low', payment: 'Small upfront payment for the launch pack, then monthly after the first clips work.', contract: 'Month to month; no long contract while cash is tight.' },
    customer: {
      problem: 'Weekday lunch is quiet and delivery apps take a third of every order.',
      outcome: 'More direct weekday-lunch orders without hiring anyone.',
      motivation: 'A cheap way to fill the slow shifts.',
      urgency: 'high', urgencySay: 'Lunch is dead for us right now, so anything that helps has to start this month.',
      authority: 'sole', authoritySay: 'It is my restaurant. I decide, usually between lunch and dinner service.',
      history: 'A cousin posted for us for a while and then it just stopped. We never saw it bring anyone in.',
      trust: 'I need to see it work on my own dishes before I pay for more than a first pack.',
      conditions: ['a four-week weekday-lunch test', 'a first pack priced under what a slow week costs', 'no long contract'],
    },
  },
  'real-estate-agents': {
    pricing: { project: 350, retainer: 1800, minimum: 280, flexibility: 'high', payment: 'Pay per listing film, charged when the listing goes live.', contract: 'Per listing first; a monthly plan only once three listings have used it.' },
    customer: {
      problem: 'Every competing agent posts the same slow walkthrough.',
      outcome: 'More seller listing appointments won on presentation.',
      motivation: 'Look more premium than other agents at the listing pitch.',
      urgency: 'medium', urgencySay: 'I have two listings going live in the next fortnight.',
      authority: 'sole', authoritySay: 'I am the agent and the business. It is my call, and my broker only sees the invoice.',
      history: 'I paid a videographer a lot for a film that took three weeks and was out of date by the time it was edited.',
      trust: 'I need turnaround in days, and to see it help me win a listing, not only look nice.',
      conditions: ['delivery in a few days per listing', 'per-listing pricing before any retainer', 'a sample that helps in a listing presentation'],
    },
  },
  chiropractors: {
    pricing: { project: 1100, retainer: 1500, minimum: 850, flexibility: 'medium', payment: 'Pay for one explainer upfront; the monthly refresh by card.', contract: 'One explainer first, then a rolling monthly refresh.' },
    customer: {
      problem: 'Patients stop after the first adjustment because nobody explains the treatment plan.',
      outcome: 'More patients finishing their plan and more referrals.',
      motivation: 'Keep patients longer without adding front-desk work.',
      urgency: 'medium', urgencySay: 'We lose people after visit one every week, so sooner is better, but I will not rush a decision.',
      authority: 'shared', authoritySay: 'I own the clinic, though my office manager handles anything that touches the website.',
      history: 'We tried a newsletter and a few Facebook posts. They felt generic and I never saw a patient mention them.',
      trust: 'I need claims worded so a patient is never promised a cure.',
      conditions: ['one explainer reviewed before any further spend', 'compliant, careful wording', 'a way to see whether patients finish their plan'],
    },
  },
  attorneys: {
    pricing: { project: 2400, retainer: 3600, minimum: 1900, flexibility: 'low', payment: 'Paid by invoice on a purchase order, monthly in arrears.', contract: 'A scoped three-clip pilot, then a written monthly agreement.' },
    customer: {
      problem: 'Partners dislike being on camera and clients arrive with unrealistic expectations.',
      outcome: 'Better-informed enquiries, with less of the first call spent correcting expectations.',
      motivation: 'Look credible and approachable without putting a partner on camera.',
      urgency: 'low', urgencySay: 'There is no deadline. If it is right we will do it when the partners agree.',
      authority: 'committee', authoritySay: 'Our managing partner signs off, and our marketing partner and compliance both review it first.',
      history: 'We once paid for a promo video that read like an advert. The partners hated it and it never ran.',
      trust: 'I need ethics and advertising rules respected and every script approved before it is used.',
      conditions: ['compliance review of every script', 'a small controlled pilot', 'no partner required on camera'],
    },
  },
  accountants: {
    pricing: { project: 1400, retainer: 900, minimum: 1000, flexibility: 'low', payment: 'Paid after tax season ends, by invoice.', contract: 'A project before the next filing season; a retainer only if it is used.' },
    customer: {
      problem: 'The website lists services but explains none of them.',
      outcome: 'More of the right clients enquiring before the next filing season.',
      motivation: 'Reduce repeated explaining and attract clients who value advice.',
      urgency: 'low', urgencySay: 'Nothing happens before the April deadline passes. After that I can look at it properly.',
      authority: 'shared', authoritySay: 'I am a partner, and the other partner has to agree to anything over a few hundred dollars.',
      history: 'We bought a directory listing once. It brought price shoppers, not clients.',
      trust: 'I need it to bring the right kind of client, and nothing that sounds like a gimmick.',
      conditions: ['timing after the filing deadline', 'both partners see a sample', 'a focus on advisory, not price'],
    },
  },
  'roofing-companies': {
    pricing: { project: 1800, retainer: 2200, minimum: 1400, flexibility: 'medium', payment: 'Half upfront, half on delivery; the storm-season retainer monthly.', contract: 'One storm season, with a review before any renewal.' },
    customer: {
      problem: 'Homeowners distrust door-knockers and want proof before a callback.',
      outcome: 'More booked inspections from homeowners who trusted them first.',
      motivation: 'Stand out from storm chasers and earn trust before the visit.',
      urgency: 'high', urgencySay: 'If a storm hits, everything is won or lost in the first two weeks, so I want it ready before it does.',
      authority: 'sole', authoritySay: 'I own the company. I decide, and I decide fast when I see something that works.',
      history: 'A marketing company sold us leads that were mostly tyre-kickers. I do not trust lead promises any more.',
      trust: 'I need proof from jobs we have really done, shown on real homes.',
      conditions: ['a test through one storm season', 'real project photos used in the clips', 'no promised lead counts'],
    },
  },
  'hvac-companies': {
    pricing: { project: 1700, retainer: 1900, minimum: 1300, flexibility: 'medium', payment: 'Invoice on delivery; the seasonal pushes monthly.', contract: 'One renewal-season clip, then review before a retainer.' },
    customer: {
      problem: 'Maintenance-plan renewals lapse silently because nobody follows up.',
      outcome: 'More maintenance-plan renewals without extra office staff.',
      motivation: 'Protect steady recurring revenue ahead of the busy season.',
      urgency: 'medium', urgencySay: 'Renewals drop every spring, so I want something in place before then.',
      authority: 'shared', authoritySay: 'I decide, but my office manager runs the renewal list, so she has to like it.',
      history: 'We sent a printed postcard once. A few people called, but I could not tell it was worth the cost.',
      trust: 'I need to see how it reaches existing customers, not new ones, and what it costs per renewal.',
      conditions: ['one renewal clip reviewed first', 'a way to count renewals that followed', 'my office manager\'s agreement'],
    },
  },
  plumbers: {
    pricing: { project: 1200, retainer: 1400, minimum: 950, flexibility: 'medium', payment: 'Pay on delivery of the sample-approved clip.', contract: 'One clip first, a seasonal refresh only if it works.' },
    customer: {
      problem: 'Emergency callers choose the first plumber who answers, and nobody remembers the rest.',
      outcome: 'More calls from customers who already know the name.',
      motivation: 'Be the name people recall when a pipe bursts.',
      urgency: 'medium', urgencySay: 'Winter is the busy time, so if I do it I want it ready by then.',
      authority: 'sole', authoritySay: 'It is my business and my decision, as long as the numbers are small.',
      history: 'I paid for a lead website once. It sent me jobs nobody else wanted.',
      trust: 'I need to see a real sample first and decide quickly, with no big commitment.',
      conditions: ['a free or cheap sample first', 'a quick decision, no long process', 'a single small starting price'],
    },
  },
  electricians: {
    pricing: { project: 1500, retainer: 1700, minimum: 1150, flexibility: 'medium', payment: 'Pay on delivery; the managed set monthly after that.', contract: 'A test from the business account, no long contract.' },
    customer: {
      problem: 'Homeowners do not understand EV charger and panel-upgrade work, and safety messaging sounds like scare tactics.',
      outcome: 'More booked panel-upgrade and EV-charger jobs from informed customers.',
      motivation: 'Explain complex work without sounding like a hard sell.',
      urgency: 'medium', urgencySay: 'EV chargers are taking off locally, so earlier is better, but I do not want to rush the wording.',
      authority: 'shared', authoritySay: 'I run it, though my wife keeps the books and wants to see anything over a thousand dollars.',
      history: 'We wrote a safety flyer ourselves and it read like a warning. Nobody called because of it.',
      trust: 'I need the messaging accurate, reassuring and never alarming.',
      conditions: ['accurate safety wording I can approve', 'a small test from the business account', 'a clear price with no extras'],
    },
  },
  'auto-dealerships': {
    pricing: { project: 1500, retainer: 2600, minimum: 1200, flexibility: 'medium', payment: 'Paid monthly from the service-marketing budget by purchase order.', contract: 'A launch set first, then a monthly agreement with a review at 90 days.' },
    customer: {
      problem: 'Every dealer advertises the same models at the same price, and compliance review slows every ad.',
      outcome: 'More service-department bookings and a clearer reason to choose this dealership.',
      motivation: 'Stand out in service marketing, where margin is best.',
      urgency: 'medium', urgencySay: 'Service lanes are quiet midweek, so I want it running next month.',
      authority: 'committee', authoritySay: 'I propose it, the general manager approves it, and compliance has to clear every ad.',
      history: 'We had a vendor that made ads fast but compliance rejected half of them, so we paid for waste.',
      trust: 'I need every ad built to clear compliance the first time.',
      conditions: ['a compliance-ready process', 'a launch set before a monthly commitment', 'general manager approval'],
    },
  },
  'auto-repair-businesses': {
    pricing: { project: 900, retainer: 1100, minimum: 700, flexibility: 'low', payment: 'Paid from the shop account on delivery.', contract: 'A single project first, no retainer until it has paid for itself.' },
    customer: {
      problem: 'Explaining a repair over the phone fails every time.',
      outcome: 'More customers saying yes to recommended repairs and more repeat visits.',
      motivation: 'Build trust that the shop is not upselling.',
      urgency: 'low', urgencySay: 'I am busy but not desperate. I would look at it when I have a quiet week.',
      authority: 'sole', authoritySay: 'The shop is mine. I decide, and I pay from the shop account.',
      history: 'A "marketing guy" promised me top Google placement and the phone never rang any more than before.',
      trust: 'I need plain talk, real shop footage, and no promises about rankings.',
      conditions: ['a small first project', 'no ranking promises', 'a sample with our own bays and our own team'],
    },
  },
  'beauty-salons': {
    pricing: { project: 700, retainer: 800, minimum: 550, flexibility: 'medium', payment: 'Pay for the trial upfront by card; weekly reels monthly after.', contract: 'A four-week trial, then month to month.' },
    customer: {
      problem: 'Instagram is the only channel and depends on stylists remembering to post.',
      outcome: 'Fuller chairs midweek from clients who found the salon through consistent posts.',
      motivation: 'Keep the feed active without taking stylists off the floor.',
      urgency: 'medium', urgencySay: 'Midweek chairs are empty now, so a four-week test starting soon would suit me.',
      authority: 'sole', authoritySay: 'I own the salon. I decide, though I like to ask my best stylist what she thinks.',
      history: 'We paid a freelancer for a month of posts. They looked nice, but it did not fill a single chair.',
      trust: 'I need it to feel like my salon, not stock footage.',
      conditions: ['a four-week trial', 'footage of our own chairs and stylists', 'monthly cancellation any time'],
    },
  },
  barbershops: {
    pricing: { project: 450, retainer: 550, minimum: 350, flexibility: 'low', payment: 'Pay in full on the spot if the sample is good.', contract: 'No contract; one small project.' },
    customer: {
      problem: 'Regulars come, but new customers walk past without knowing the shop\'s style.',
      outcome: 'More new walk-ins and bookings from people who saw the shop first.',
      motivation: 'Show the cuts and the vibe to people who have not been in yet.',
      urgency: 'medium', urgencySay: 'If the sample is good I will say yes now. If it is not, I will not think about it again.',
      authority: 'sole', authoritySay: 'It is my shop. I decide on the spot, when I see something I like.',
      history: 'I once boosted a post and got likes from people who live nowhere near the shop.',
      trust: 'I need to see it look like my shop and not a template.',
      conditions: ['a sample I like before paying', 'a very small price', 'no contract'],
    },
  },
  'fitness-centers': {
    pricing: { project: 1600, retainer: 1800, minimum: 1250, flexibility: 'medium', payment: 'Invoice on delivery; the monthly clips by direct debit.', contract: 'An onboarding test before January, then a quarterly review.' },
    customer: {
      problem: 'Budget chains undercut the club on price every January, and new members drop off in the first month.',
      outcome: 'Better January sign-ups and fewer members leaving in their first month.',
      motivation: 'Show what the club offers beyond price, to new and existing members.',
      urgency: 'high', urgencySay: 'January is our whole year. I need it ready before then or there is no point.',
      authority: 'shared', authoritySay: 'I manage it, but the owner approves anything above a small monthly amount.',
      history: 'We ran a heavy discount promo last January. It filled the gym and then half of them quit by March.',
      trust: 'I need to see it improve who stays, not only who signs up.',
      conditions: ['an onboarding test before January', 'a way to track first-month retention', 'owner approval'],
    },
  },
  'personal-trainers': {
    pricing: { project: 600, retainer: 700, minimum: 480, flexibility: 'low', payment: 'Paid personally by card; no invoicing.', contract: 'A small pilot for the online programme page, then month to month.' },
    customer: {
      problem: 'A waitlist for in-person sessions but no online offer, and transformation photos raise privacy questions.',
      outcome: 'A first online coaching sale without sounding pushy.',
      motivation: 'Earn from more than the hours she can physically train.',
      urgency: 'low', urgencySay: 'I am fully booked, so there is no rush. I want it to be right.',
      authority: 'sole', authoritySay: 'It is just me. I decide, and I pay personally.',
      history: 'I tried filming on my phone and gave up after two weeks. It never looked right.',
      trust: 'I need it honest, with consent handled for any client photos.',
      conditions: ['an honest short explainer for the booking page', 'consent for any client photos', 'a price I can pay personally'],
    },
  },
  'medical-spas': {
    pricing: { project: 2900, retainer: 3400, minimum: 2300, flexibility: 'medium', payment: 'Invoice on approval of compliance-checked clips.', contract: 'A compliance-reviewed pilot, then a quarterly agreement.' },
    customer: {
      problem: 'Price shoppers compare single treatments across three clinics.',
      outcome: 'More consultations for higher-value treatment plans.',
      motivation: 'Compete on trust and results, not on a single treatment price.',
      urgency: 'medium', urgencySay: 'Spring is when treatment-plan enquiries pick up, so I would like to begin before then.',
      authority: 'shared', authoritySay: 'The medical director and I decide together, and compliance reviews anything with a claim.',
      history: 'A vendor made before-and-after content that our medical director rejected as non-compliant. We lost the fee.',
      trust: 'I need every claim reviewed for compliance before it goes anywhere.',
      conditions: ['compliance review of every clip', 'a pilot, not a long contract', 'the medical director\'s approval'],
    },
  },
  'landscaping-companies': {
    pricing: { project: 1900, retainer: 2000, minimum: 1500, flexibility: 'medium', payment: 'Half upfront in early spring, half on delivery.', contract: 'A showcase pilot, with a review before the maintenance season.' },
    customer: {
      problem: 'Seasonal cash flow swings hard, and maintenance contracts renew quietly or not at all.',
      outcome: 'More design projects and more maintenance contracts renewed.',
      motivation: 'Smooth out the year and showcase finished gardens.',
      urgency: 'high', urgencySay: 'Spring bookings happen in the next six weeks. After that I am too busy to think about it.',
      authority: 'sole', authoritySay: 'I own the company and make the call, but cash is tight until the season picks up.',
      history: 'A web designer built us a site with stock photos of other people\'s gardens. It never felt like us.',
      trust: 'I need it to use my own projects, not stock footage.',
      conditions: ['real photos of our finished gardens', 'a pilot before the busy season', 'payment split across the season'],
    },
  },
  'cleaning-companies': {
    pricing: { project: 800, retainer: 900, minimum: 640, flexibility: 'low', payment: 'Pay on delivery from the business account.', contract: 'One explainer first, then month to month.' },
    customer: {
      problem: 'Recurring clients churn quietly without anyone noticing.',
      outcome: 'More recurring bookings and fewer clients quietly leaving.',
      motivation: 'Build trust with new households and keep the existing ones.',
      urgency: 'medium', urgencySay: 'We lose a few clients a month, so I would like it soon, but only if the price is small.',
      authority: 'sole', authoritySay: 'I run it with one office person. I decide, as long as the cost is small.',
      history: 'We paid for leaflets that went straight in the bin. I cannot say what they did.',
      trust: 'I need to see real people from our team, so customers trust who is coming in.',
      conditions: ['a single small explainer first', 'our own team in the video', 'no big commitment'],
    },
  },
  'e-commerce-businesses': {
    pricing: { project: 2500, retainer: 1400, minimum: 1100, flexibility: 'high', payment: 'Paid by card monthly; the product-page set upfront.', contract: 'A one-month creative test, with ad variants judged on cost per purchase.' },
    customer: {
      problem: 'Static product images are not converting, and new ad creative is slow and expensive.',
      outcome: 'Lower cost per purchase from video ad variants and product pages.',
      motivation: 'Test more creative faster than a studio could deliver.',
      urgency: 'high', urgencySay: 'We test creative every week, so a month is a long time to wait for good variants.',
      authority: 'shared', authoritySay: 'I run growth and decide on creative spend, though the founder signs off anything recurring.',
      history: 'We hired a studio for a hero video. It looked beautiful and did not move our cost per purchase.',
      trust: 'I need results judged on cost per purchase, not on how pretty the videos are.',
      conditions: ['a one-month test judged on cost per purchase', 'a number of ad variants, not a single hero video', 'founder sign-off for anything recurring'],
    },
  },
  hotels: {
    pricing: { project: 3200, retainer: 2600, minimum: 2500, flexibility: 'medium', payment: 'Invoice per phase, paid after each seasonal delivery.', contract: 'A seasonal pilot, with a review before any annual agreement.' },
    customer: {
      problem: 'OTA commissions eat margin on every booking, and the direct site has little to show.',
      outcome: 'More direct bookings, so less margin leaves through commissions.',
      motivation: 'Shift bookings from commission channels to the hotel\'s own site.',
      urgency: 'medium', urgencySay: 'Our peak season bookings open in a couple of months, so the timing matters to me.',
      authority: 'committee', authoritySay: 'I recommend, the general manager and the owner approve, and the budget is set per season.',
      history: 'An agency made us a lovely brand film once, and I could never connect it to a single direct booking.',
      trust: 'I need it tied to direct bookings I can count against OTA bookings.',
      conditions: ['a seasonal pilot', 'a way to count direct bookings', 'approval from the general manager and owner'],
    },
  },
  'insurance-agencies': {
    pricing: { project: 1800, retainer: 2000, minimum: 1400, flexibility: 'low', payment: 'Invoice on delivery; the retainer monthly by direct debit.', contract: 'A renewal-season pilot, with compliance review of every script.' },
    customer: {
      problem: 'Price comparison sites commoditise every policy sale.',
      outcome: 'More renewals kept and more policies bought through the agency, not a comparison site.',
      motivation: 'Show the value of an advisor to people who only compare price.',
      urgency: 'medium', urgencySay: 'Renewals cluster at a few times a year, so I would want it ready before the next one.',
      authority: 'shared', authoritySay: 'I own the agency, though anything customer-facing goes through our compliance reviewer.',
      history: 'We ran a campaign about "great rates". It brought price hunters who left at the next renewal.',
      trust: 'I need every script compliant and a focus on advice, not rates.',
      conditions: ['compliance review of every script', 'a renewal-season pilot', 'a message about advice, not price'],
    },
  },
  'marketing-agencies': {
    pricing: { project: null, retainer: 2400, minimum: 1900, flexibility: 'high', payment: 'Billed monthly, built into the agency\'s own client retainer.', contract: 'One client account first, with white-label terms and a month-to-month review.' },
    customer: {
      problem: 'Margins leak on endless revisions, and clients keep asking for video the agency cannot produce profitably.',
      outcome: 'A video service the agency can resell at a margin without hiring editors.',
      motivation: 'Add a profitable service line without payroll.',
      urgency: 'medium', urgencySay: 'I have a client asking for video right now, so a test this month would be perfect.',
      authority: 'shared', authoritySay: 'I decide for the agency, but I want my account lead to run the test.',
      history: 'We tried a freelance editor. Quality was inconsistent and every revision ate our margin.',
      trust: 'I need predictable quality, white-label terms and a price that leaves us a margin.',
      conditions: ['a test on one client account', 'white-label terms', 'a wholesale price that leaves a margin'],
    },
  },
  coaches: {
    pricing: { project: 800, retainer: 900, minimum: 640, flexibility: 'medium', payment: 'Pay for the explainer by card; the monthly clips after launch.', contract: 'A single programme explainer first, then month to month.' },
    customer: {
      problem: 'Hard to explain a coaching programme in one clear minute, so enquiries stay vague.',
      outcome: 'More enquiry calls from people who understand the programme.',
      motivation: 'Sell a programme without a long explanation on every call.',
      urgency: 'medium', urgencySay: 'I am launching a cohort next month, so I would like the explainer for the launch.',
      authority: 'sole', authoritySay: 'It is my business. I decide, though I like to see a script before I commit.',
      history: 'I recorded my own intro video. It was long and nobody watched past the first minute.',
      trust: 'I need it to sound like me, with my words and not a template.',
      conditions: ['a script in my own voice that I approve', 'one programme explainer first', 'delivery before the cohort launch'],
    },
  },
  consultants: {
    pricing: { project: 2600, retainer: 2400, minimum: 2000, flexibility: 'medium', payment: 'Invoice on approval of the pilot, from business-development budget.', contract: 'A pilot, then a quarterly agreement if the enquiries justify it.' },
    customer: {
      problem: 'Expertise is hard to show before a first meeting, and referrals alone make revenue uneven.',
      outcome: 'More qualified first meetings from people who already understand the expertise.',
      motivation: 'Reduce reliance on referrals with something that shows authority.',
      urgency: 'low', urgencySay: 'No hard deadline. If it makes sense for the pipeline I will do it this quarter.',
      authority: 'sole', authoritySay: 'I am the firm. I decide, and I like to see how it supports a business case.',
      history: 'I paid for a brand film years ago. It sat on the website and I could not link it to one client.',
      trust: 'I need it to show real expertise, not generic marketing talk.',
      conditions: ['a pilot tied to qualified first meetings', 'content based on my real expertise', 'a clear business case'],
    },
  },
};

export const DEAL_IDS = Object.keys(DEALS);
