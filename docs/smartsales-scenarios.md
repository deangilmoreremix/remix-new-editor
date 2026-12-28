# SmartSales AI: the 56 sales scenarios (eight stages of selling and the SmartVideo Sales Playbook)

Scenario registry for the SmartSales AI studio, in OpenHiggsBolt and remix-new-editor. It sits on top of the 25 industries and the 12 standard objections (it does
not replace them) and is simulated training material: every customer, budget and price in it is made up for practice. They are not real prices, real
businesses or guaranteed results.

- Data: `src/data/smartsales/salesScenarios.js` (pure data, one entry per scenario, no conversations).
- Typed view and builder: `src/lib/smartsales/scenarios/registry.ts`, `buildPlaybookScenario()` in `generate.ts`.
- Gate dialogue and recognisers: `src/lib/smartsales/scenarios/playbooks.ts`.
- Picker: `src/components/SmartSales/ScenarioPicker.tsx` (Free Practice and Local AI). Library view: `SalesScenarioLibrary.tsx`.
- Hosted pod: `apps/decroche/host/overlay/src/Host/SmartSalesLibrary.php` mirrors the registry (names, role, objective, situation, one hidden concern); a drift test in `host/apply.test.mjs` fails if it differs.
- Tests: `src/lib/smartsales/__tests__/salesScenarios.test.ts`, the component tests, `SmartSalesLibraryTest.php`, and (OpenHiggsBolt) `e2e/smartsales-playbooks.spec.ts`.

## How a scenario runs

- **Stage scenarios** reuse the existing dialogue engine (price reactions, probes, objections, hidden budget) with a recipe: a stage, an objection, three goals of their own,
  and optional overrides (an opening line, the customer's authority, a deal size or a monthly retainer).
- **Gate scenarios** are for the call shapes the engine did not have (a gatekeeper, a video follow-up, a demo, a renewal and so on). Each has three gates the seller must earn,
  in order. The customer's reply depends on what the seller just did: earned a gate (the next concern appears), jumped ahead (the customer pulls back), said nothing useful (the
  customer asks again), pushed or over-promised (a warning, and the call can end). Nothing is a script of the whole call, and the customer never agrees just because the seller asks.
- **Coaching:** the scenario's own evaluation criteria are added to the coaching engine (Free Practice, Local AI). The debrief shows the three goals as achieved or not, with the reply
  that earned each gate, and a scorecard for that kind of call. A gate scenario is won as "Objective achieved", not "Appointment booked".
- **Local AI:** the chosen scenario puts the customer's role and situation into the on-device model's prompt. The private concern is only included once a gate has been earned.
- **Advanced AI (hosted):** the Library hands the scenario id and deal size to the pod; the rehearsal writer is told the scenario, role, objective, situation and one private concern, and
  that the buyer never agrees just because the seller asks. The meeting type follows the category. Nothing is sent until the customer opens Advanced AI.

## Coverage matrix

Before the build, from an audit of the data and configuration (nothing executed): **21 existed** (14 in the browser engine, 7 only in the hosted app), **13 were partial** and **6 were missing**.
After the build all 40 are selectable in Free Practice, Local AI and the Library, and each is judged on its own goals. Two more objection scenarios (#41, #42) and the 14-offer SmartVideo Sales Playbook (#43 to #56) were added later, see below.

| # | Scenario | Stage of selling | Before | How it runs | Hosted situation | Training deal size |
|---|---|---|---|---|---|---|
| 1 | Cold calling a business | Prospecting | Existed (hosted app only) | Existing engine, opening stage, objection "no-time", own three goals | `signal_cold_call` |  |
| 2 | Calling a warm lead | Prospecting | Existed (hosted app only) | Existing engine, discovery stage, objection "need-to-think-about-it", own three goals | `referral` |  |
| 3 | Getting past a gatekeeper | Prospecting | Partial | Gate dialogue: three things the seller must earn, judged on what was said | `signal_cold_call` |  |
| 4 | Reaching a business owner or decision-maker | Prospecting | Partial | Gate dialogue: three things the seller must earn, judged on what was said | `new_decision_maker` |  |
| 5 | Following up on personalized video outreach | Prospecting | Missing | Gate dialogue: three things the seller must earn, judged on what was said | `quote_follow_up` |  |
| 6 | Conducting an initial discovery call | Discovery | Existed (browser) | Existing engine, discovery stage, own three goals | `inbound_prospect` |  |
| 7 | Identifying business pain points | Discovery | Existed (browser) | Existing engine, discovery stage, objection "dont-understand-the-value", own three goals | `new_needs` |  |
| 8 | Qualifying a prospect | Discovery | Existed (hosted app only) | Existing engine, discovery stage, objection "no-budget", own three goals | `inbound_prospect` |  |
| 9 | Identifying budget and decision-making authority | Discovery | Existed (browser) | Existing engine, pricing stage, objection "need-to-speak-to-my-partner", shared authority, own three goals | `inbound_prospect` |  |
| 10 | Uncovering hidden business needs | Discovery | Partial | Gate dialogue: three things the seller must earn, judged on what was said | `new_needs` |  |
| 11 | Presenting and selling a product or service | Sales presentations | Existed (browser) | Existing engine, presentation stage, own three goals |  |  |
| 12 | Presenting a personalized marketing video | Sales presentations | Missing | Gate dialogue: three things the seller must earn, judged on what was said |  |  |
| 13 | Demonstrating software | Sales presentations | Missing | Gate dialogue: three things the seller must earn, judged on what was said |  |  |
| 14 | Presenting a marketing strategy | Sales presentations | Missing | Gate dialogue: three things the seller must earn, judged on what was said |  |  |
| 15 | Presenting a business proposal | Sales presentations | Missing | Gate dialogue: three things the seller must earn, judged on what was said | `quote_follow_up` | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 16 | Your price is too high | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "too-expensive", own three goals |  |  |
| 17 | We already have an agency | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "already-using-another-provider", own three goals |  |  |
| 18 | I need to think about it | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "need-to-think-about-it", own three goals |  |  |
| 19 | We don't have the budget | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "no-budget", own three goals |  |  |
| 20 | Send me some information | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "send-me-information", own three goals |  |  |
| 21 | I need to speak with my partner | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "need-to-speak-to-my-partner", own three goals |  |  |
| 22 | We've tried this before | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "bad-previous-experience", own three goals |  |  |
| 23 | I don't see the value | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "dont-understand-the-value", own three goals |  |  |
| 24 | Your competitor is cheaper | Objection handling | Existed (hosted app only) | Gate dialogue: three things the seller must earn, judged on what was said | `cheaper_competitor` | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 25 | I don't trust the results | Objection handling | Existed (browser) | Existing engine, objection-handling stage, objection "concerned-about-results", own three goals |  |  |
| 26 | Negotiating pricing | Negotiation | Existed (browser) | Existing engine, pricing stage, objection "too-expensive", own three goals | `cheaper_competitor` | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 27 | Negotiating monthly retainers | Negotiation | Partial | Existing engine, pricing stage, objection "no-budget", monthly retainer, own three goals | `renewal_discount` | per month: $1,000 / $2,000 / $3,000 / $4,000 (default $2,000) |
| 28 | Handling discount requests | Negotiation | Existed (hosted app only) | Existing engine, pricing stage, objection "too-expensive", own three goals | `renewal_discount` | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 29 | Negotiating contract terms | Negotiation | Partial | Existing engine, closing stage, objection "bad-previous-experience", own three goals |  | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 30 | Negotiating with multiple decision-makers | Negotiation | Partial | Existing engine, closing stage, objection "need-to-speak-to-my-partner", committee authority, own three goals | `new_decision_maker` | $5,000 / $10,000 / $25,000 (default $10,000) |
| 31 | Closing a $1,000 sale | Closing | Partial | Existing engine, closing stage, objection "need-to-think-about-it", own three goals |  | $1,000 / $5,000 / $10,000 / $25,000 (default $1,000) |
| 32 | Closing a $5,000 sale | Closing | Partial | Existing engine, closing stage, objection "need-to-think-about-it", own three goals |  | $1,000 / $5,000 / $10,000 / $25,000 (default $5,000) |
| 33 | Closing a $10,000 sale | Closing | Partial | Existing engine, closing stage, objection "need-to-think-about-it", own three goals |  | $1,000 / $5,000 / $10,000 / $25,000 (default $10,000) |
| 34 | Closing a $25,000 or higher contract | Closing | Partial | Existing engine, closing stage, objection "need-to-think-about-it", own three goals |  | $1,000 / $5,000 / $10,000 / $25,000 (default $25,000) |
| 35 | Closing a recurring monthly retainer | Closing | Partial | Existing engine, closing stage, objection "concerned-about-results", monthly retainer, own three goals |  | per month: $1,000 / $2,000 / $3,000 / $4,000 (default $2,000) |
| 36 | Following up on an unanswered proposal | Follow-up | Existed (hosted app only) | Gate dialogue: three things the seller must earn, judged on what was said | `quote_follow_up` | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 37 | Re-engaging a lost prospect | Follow-up | Missing | Gate dialogue: three things the seller must earn, judged on what was said | `check_in` |  |
| 38 | Recovering a stalled deal | Follow-up | Partial | Gate dialogue: three things the seller must earn, judged on what was said | `quote_follow_up` | $1,000 / $2,500 / $5,000 / $10,000 (default $5,000) |
| 39 | Upselling and cross-selling existing customers | Account growth | Existed (hosted app only) | Gate dialogue: three things the seller must earn, judged on what was said | `new_needs` | $1,000 / $2,500 / $5,000 (default $2,500) |
| 40 | Renewing contracts and securing referrals | Account growth | Partial | Gate dialogue: three things the seller must earn, judged on what was said | `renewal_discount` | per month: $1,000 / $2,000 / $4,000 (default $2,000) |

| 41 | We're interested, but not ready yet | Objection handling | Missing | Existing engine, objection-handling stage, objection "interested-but-not-ready", own three goals |  |  |
| 42 | Couldn't I just do this myself? | Objection handling | Missing | Existing engine, objection-handling stage, objection "can-i-do-this-myself", own three goals |  |  |

## SmartVideo Sales Playbook (the ninth category, 14 offers)

A clearly labelled category inside the same registry (not a separate app). Each scenario is a priced offer played against any of the 25 industries. Everything is a simulated training
figure: no price, budget or customer is real and no result is guaranteed. Every offer carries its service deliverables, ideal customer, business problem, customer persona (`customerRole`), pricing and
negotiation notes, an ROI line that discusses expected outcomes without guaranteeing them, hidden objections, hidden budget, decision authority, three distinct measurable objectives, its own coaching
criteria and a **recommended closing strategy** (a new field, shown in the debrief). When an offer is chosen, the briefing text and prices come from the offer and the chosen deal size, not from the
industry's own offer string, so the $5,000 package can be sold to a dentist or to a hotel. Quoting a guarantee costs trust in the call, costs points and lowers the "Honest about results" scorecard item.

`dealValue` was extended minimally: `unit` is `one-time`, `monthly` or `annual`, and a range has `min`, `max` and `options` (the steps between them).

| # | Offer (id) | Simulated price | Unit |
|---|---|---|---|
| 43 | Single personalized promotional video (`sv-single-video`) | $500 | one-time |
| 44 | Five-video marketing package (`sv-five-video-package`) | $2,500 | one-time |
| 45 | Complete business video marketing package (`sv-complete-package`) | $5,000 | one-time |
| 46 | Monthly video marketing retainer (`sv-monthly-retainer`) | $2,000-$4,000 | monthly |
| 47 | Personalized video outreach campaigns (`sv-outreach-campaigns`) | $2,500-$5,000 | one-time |
| 48 | Video landing pages and lead capture (`sv-landing-pages`) | $1,500-$3,000 | one-time |
| 49 | Social media video content packages (`sv-social-packages`) | $1,500-$3,000 | monthly |
| 50 | Personalized product advertisements (`sv-product-ads`) | $2,500-$5,000 | one-time |
| 51 | AI spokesperson and influencer videos (`sv-ai-spokesperson`) | $2,000-$5,000 | one-time |
| 52 | Customer reactivation campaigns (`sv-reactivation`) | $2,500-$5,000 | one-time |
| 53 | White-label video production for agencies (`sv-white-label`) | $3,000-$10,000 | one-time |
| 54 | Enterprise video marketing campaigns (`sv-enterprise`) | $10,000-$25,000 | one-time |
| 55 | Annual video marketing contracts (`sv-annual-contract`) | $24,000-$48,000 | annual |
| 56 | Upselling existing video marketing clients (`sv-upsell-video-clients`) | $1,000-$5,000 | one-time |

## Objection depth

All 12 standard objections (`OBJECTIONS` in `src/data/smartsales/industries.js`) now have a scenario, 2-3 stated-line variants (chosen from the scenario seed, so tests stay stable), 2-3 discovery
questions, the themes of those questions (`questionThemes`), the key ideas of the recommended rebuttal (`keyIdeas`) and customer follow-up lines of their own (`followUps`). The engine uses the follow-ups,
selected by the objection, when the seller acknowledges it, keeps asking or shows value; the intent-based branching is unchanged. The live hint shows why, the question(s) and the recommended
rebuttal, which stays collapsed until opened. The scorecard's "Objection handling" item is 60 points for acknowledging the objection and finding the reason, plus up to 20 for asking the objection's own
question themes and up to 20 for using the key idea of its rebuttal.

## Verification

See `SMARTSALES_IMPLEMENTATION_TRACKER.md` (row T02) for the test results and what each kind of test does and does not prove. In short: the engine, registry and component tests are real
(jsdom); the Chromium specs drive the production build with the scripted engine (no AI request is made); the Local AI test uses a stub model, so it proves what the model is told, not
inference; nothing here has been run against real OpenAI.
