// src/data/smartsales/lessons.js — the SmartSales AI sales training academy, 22 modules.
//
// One entry per module. Every field is required; the academy UI and its test both reject an incomplete module
// (no empty lessons, no placeholder text, no "coming soon"):
//
//   id            stable slug, `l01`..`l22`
//   number        1..22
//   title         module title
//   track         'beginner' | 'intermediate' | 'advanced'
//   objective     what the learner can do after the module (one sentence)
//   lesson        the complete written lesson (several paragraphs)
//   example       a concrete, realistic example
//   script        a recommended script the learner can say out loud
//   mistakes      list of common mistakes
//   exercise      an interactive exercise the learner does in the UI
//   practice      { industry, objection, difficulty } — the AI practice scenario to run after the lesson
//   evaluation    criteria the AI coach grades the practice call on
//   knowledgeCheck { question, options: [3..5], answer: <one of options>, explanation }
//   next          id of the suggested next lesson (or null for the last of a track)
//
// (Practice ids were reconciled to the ids exported by industries.js so every launch resolves.)
// `practice.industry` is a kebab-case id for one of the 25 verticals in src/data/smartsales/industries.js, and
// `practice.objection` is one of the twelve standard objection ids used by the practice library.
export const LESSONS = [
  {
    id: 'l01',
    number: 1,
    title: 'Sales fundamentals: diagnosis before persuasion',
    track: 'beginner',
    objective:
      'Explain what a sales conversation is really for, and open a call in a way that earns you the right to ask questions.',
    lesson: `Most people picture sales as talking someone into something they do not want. In practice a sale happens when a buyer with a real problem meets a solution they believe will work and can defend to whoever else has a vote. Your job is to find out whether that match exists, quickly and honestly. That reframing changes your behaviour: you stop performing and start diagnosing, and the buyer stops defending and starts explaining.

Every deal is paid for in three currencies: money, time, and risk. The last one is the most expensive. A buyer who has never worked with you is not weighing your fee against nothing; they are weighing it against the embarrassment of a wasted quarter and a team that has to redo the work. Specificity is what lowers that risk. Vague claims raise it. Saying "this is probably not a fit if you do not have someone who can approve a decision this quarter" lowers it, because it shows you are not desperate.

Treat sales as a process with five observable stages: a target list, research, a conversation, a proposal, and a decision. Measure the conversion between each stage, not just the close. Twenty-five percent close on twelve conversations is worse than eighteen percent on forty, and activity counts that never become conversations are not progress. If a stage leaks, fix that stage. Do not try to close harder to cover for a broken top of funnel.`,
    example: `A two-person accounting firm tracked forty outbound calls in a month. The calls produced six real conversations, two proposals, and one client at four thousand eight hundred dollars per month. The owner thought the seventeen percent close rate was the problem. The real problems were volume and follow-up: two of the four proposals that did not close replied positively to a second touch two months later, after the firm had stopped calling. Forty calls at twenty minutes each was about thirteen hours of work for fifty-seven thousand six hundred dollars of annual recurring revenue, which told them where to spend next month.`,
    script: `Hi Dana, this is Sam from Northline Studio. I am not calling to pitch you today. I work with accounting firms on the video they need for client onboarding, and I have one question before I take any more of your time: when a new client signs, how are you currently explaining what the first ninety days will look like?`,
    mistakes: [
      'Pitching in the first thirty seconds, before the buyer has told you anything.',
      'Treating a "no" as a judgement about you rather than information about timing or fit.',
      'Counting dials and emails as progress instead of conversations and decisions.',
      'Stopping after one attempt and calling a quiet prospect a dead one.',
      'Selling to whoever answered the phone instead of the person who owns the problem.',
      'Continuing to talk after the buyer has already told you the next step.',
    ],
    exercise: `Write your one-sentence answer to "what do you sell and who is it for?" as: I help [specific buyer] get [specific outcome] without [specific pain]. Then take your most recent lost deal and rewrite it as one sentence: the buyer needed X, we offered Y, the gap was Z. Put both sentences somewhere you will see them before your next call.`,
    practice: { industry: 'accountants', objection: 'interested-but-not-ready', difficulty: 'easy' },
    evaluation: [
      'Opens without pitching in the first twenty seconds.',
      'Asks at least two questions about the buyer\u2019s current situation before offering anything.',
      'States who they help and the outcome in one clear sentence.',
      'Ends with a concrete next step or an honest agreement that it is not a fit.',
    ],
    knowledgeCheck: {
      question:
        'A buyer says "we are not interested" on the first call, before you have asked a single question. What is the best next move?',
      options: [
        'Launch into your pitch and hope the offer changes their mind.',
        'Ask one short diagnostic question to find out what they are reacting to.',
        'Mark the lead dead and remove them from the list.',
        'Offer a discount so the decision becomes easier.',
      ],
      answer: 'Ask one short diagnostic question to find out what they are reacting to.',
      explanation:
        'A no that arrives before any diagnosis is usually about the interruption, not your offer. One respectful question ("fair enough, can I ask what made you say that?") turns a reflex into information, and then you can either qualify out honestly or find a real problem to discuss.',
    },
    next: 'l02',
  },
  {
    id: 'l02',
    number: 2,
    title: 'Identifying your ideal customers',
    track: 'beginner',
    objective:
      'Define an ideal customer profile you can defend with evidence, and use it to stop chasing deals that were never going to renew.',
    lesson: `An ideal customer profile is not a description of everyone who could buy. It is a short list of characteristics that predict two things at once: that the buyer has a painful problem you solve, and that they can actually buy, pay, and stay. Those are different tests. Plenty of companies have the pain and no budget. Plenty have budget and no urgency. Your ICP is the overlap, written down so you can say no out loud.

Build it from evidence, not taste. Take your ten best clients, where best means renewed at least once, paid on time, referred someone, or expanded. Score each on pain urgency, budget, speed of decision, retention, and referral potential. The pattern in the top three is your profile. Then write the exclusions too, because exclusions are what save you the most time: no single-location businesses under a certain revenue, no buyers who need a committee for a five-thousand-dollar decision, no industries where you have no proof.

A narrow profile still produces enough volume because relevance beats reach. A list of two hundred well-matched prospects will beat two thousand random ones, and it will make your research and messaging sharper. Test the profile by talking to twenty prospects inside it and twenty outside it. If the outside group converts just as well, your profile is wrong, not the market. Review it every quarter; businesses change and so does the market.`,
    example: `A video agency had sixty-one clients across fourteen industries and a twenty-two percent annual churn rate. When they scored their ten best clients, all three top performers had more than one location, an in-house marketer, and an owner who could approve a mid-sized monthly fee alone. They narrowed to dentists and medical spas. The total addressable list was about one thousand two hundred businesses, one hundred forty scored above their threshold, and thirty-one booked calls in six weeks. Churn on the narrowed cohort dropped below eight percent, because the profile was predicting fit rather than just interest.`,
    script: `When we look back at the clients who stayed with us more than a year, three things were true: they had more than one location or more than three people selling, they already spent money on marketing every month, and the owner could approve a five-thousand-dollar decision without a committee. Does that match how decisions work in your practice?`,
    mistakes: [
      'Confusing a large market with a good profile and chasing total addressable market.',
      'Choosing industries because you find them interesting rather than because they retain.',
      'Ignoring ability to pay and decision speed when writing the profile.',
      'Writing only inclusions and never writing the exclusions.',
      'Setting the profile once and never revisiting it as the business changes.',
      'Asking customers what they want instead of studying which past clients actually worked.',
    ],
    exercise: `Score your last ten clients from one to five on pain urgency, budget, decision speed, retention, and referral potential. Sum each. Describe the pattern shared by your top three rather than the average of all ten. Then name two segments you will stop pursuing this quarter and one list you will build inside the profile.`,
    practice: { industry: 'dentists', objection: 'send-me-information', difficulty: 'easy' },
    evaluation: [
      'Names a specific segment and the evidence behind it rather than a broad market.',
      'Asks about decision rights and existing marketing spend.',
      'States an exclusion or disqualifier out loud.',
      'Avoids treating a request for information as a buying signal.',
    ],
    knowledgeCheck: {
      question: 'Which piece of evidence is strongest for putting a segment in your ideal customer profile?',
      options: [
        'The segment is large and growing quickly.',
        'You personally enjoy working with people in that segment.',
        'Three clients from the segment renewed twice and referred four others.',
        'A competitor has started targeting the segment.',
      ],
      answer: 'Three clients from the segment renewed twice and referred four others.',
      explanation:
        'An ICP predicts fit, not opportunity size. Renewals and referrals are the clearest evidence that the buyer had the pain, could buy, and was happy enough to send more business. Market size and competitor activity say nothing about whether you win or retain there.',
    },
    next: 'l03',
  },
  {
    id: 'l03',
    number: 3,
    title: 'Prospect research that produces an angle',
    track: 'beginner',
    objective:
      'Run a fifteen-minute research routine that yields one verifiable observation and one relevant opening line per prospect.',
    lesson: `Research exists to produce one thing: an observation specific enough that the prospect believes you looked. That observation is not a compliment and not a fact dump. It is evidence of a problem or an opportunity in their world, in a form you can say in one sentence. If your line could be sent to a different company without changing a word, it is not research, it is a template.

Aim at triggers rather than static facts. A trigger is something that changed recently: a new location, a hiring push, a funding round, a storm season, a bad review streak, a new service line, a competitor opening nearby. Triggers create urgency because they change the cost of the problem. Static facts like "you are a dental practice" make good background and bad openers. Spend at most fifteen minutes per prospect. If you cannot find a trigger in fifteen minutes, the prospect is not worth another fifteen; the list is the problem.

Use sources with different biases. Public reviews give you the language buyers use and the complaints they repeat. Job ads show where the company is investing and where it is struggling. The website shows what they already believe about themselves. Ad libraries show what they are paying to say. Local news and LinkedIn show changes. Write a five-line brief for every prospect: trigger, decision maker, evidence, hypothesis about what it costs them, and opener. The hypothesis is a guess, and you should label it as one on the call.`,
    example: `A roofing company had twelve crews, a storm season starting in five weeks, a 3.9-star Google rating from forty-one reviews, and a job ad for a marketing coordinator. Six of the reviews mentioned never being called back after an estimate. The agency's opening line quoted that pattern without being rude, and proposed a ninety-second "what happens after your estimate" video that would sit on the booking page. Reply rate on that segment was nineteen percent against a four percent baseline, because the observation was public, specific, and connected to a cost the owner already felt.`,
    script: `I looked at your Google profile this morning. Six of your last forty reviews mention not being called back after an estimate. I suspect that is a scheduling problem rather than a caring problem. We make a ninety-second video that sets expectations the moment someone books, so fewer people feel forgotten. Would it be worth ten minutes to see whether that matches what you are seeing?`,
    mistakes: [
      'Researching for an hour per prospect and calling it diligence when it is avoidance.',
      'Treating a fact about the company as an angle when it explains nothing about cost.',
      'Quoting private or stale information that makes the prospect uncomfortable.',
      'Guessing the decision maker and pitching the wrong person for a month.',
      'Leading with a compliment instead of an observation.',
      'Using the same "observation" for every prospect in a vertical.',
    ],
    exercise: `Pick three prospects. For each, write five lines: trigger, decision maker, one public piece of evidence, one hypothesis about what that costs them, and one opening sentence. Then cross out any sentence that could be sent unchanged to a different company. Rewrite those until they cannot.`,
    practice: { industry: 'roofing-companies', objection: 'no-time', difficulty: 'easy' },
    evaluation: [
      'Opens with a specific, verifiable observation rather than a generic compliment.',
      'Connects the observation to a cost the buyer recognises.',
      'Confirms the decision maker before pitching.',
      'Keeps the ask small enough to answer in ten minutes.',
    ],
    knowledgeCheck: {
      question: 'What makes a research observation useful in outreach?',
      options: [
        'It is flattering and makes the prospect feel important.',
        'It is long enough to prove you spent a lot of time researching.',
        'It is specific to that company and points to a problem with a cost.',
        'It comes from a paid database rather than a public website.',
      ],
      answer: 'It is specific to that company and points to a problem with a cost.',
      explanation:
        'Useful research produces evidence the buyer recognises and can attach a cost to. Length and flattery signal effort, not relevance, and the source matters far less than whether the observation is true and specific.',
    },
    next: 'l04',
  },
  {
    id: 'l04',
    number: 4,
    title: 'Cold calling without sounding like a cold call',
    track: 'beginner',
    objective:
      'Deliver a thirty-second opening that earns a real conversation, and handle a gatekeeper without tricks.',
    lesson: `Cold calling still works for one reason: it is the only channel where you learn immediately whether there is a problem worth discussing. Email can be ignored for a week. A call produces a human reaction in seconds. That speed is also the risk, because a badly delivered call burns a prospect you only get to approach a handful of times. Treat the first thirty seconds as the whole product.

Use a structure, not a script. Five anchors are enough: say who you are, be honest that it is a cold call, give a reason you chose them, ask one question, and stop talking. The honesty line matters. "This is a cold call" lowers defences because it is unexpected and true. The reason should come from your research. The question should be answerable in one sentence and about them, not about you. Then be quiet. Most calls fail because the caller fills the silence with a pitch.

Gatekeepers are not obstacles; they are people doing a job. Ask for help rather than trying to sneak past. "I am not sure who owns this, can you point me in the right direction?" gets further than a fake familiarity. Voicemail should be under twenty seconds: name, reason, one sentence of value, your number, and a promise about when you will try again. Log every call outcome, including the nos, because patterns in the nos tell you which list or opener to fix.`,
    example: `A plumber answered his own phone at 7:40 in the morning, which is when owners are in the van and not yet on site. The call lasted two minutes. The caller said it was a cold call, mentioned the plumber's new second van and the three-week wait on bathroom installs, and asked whether the bottleneck was leads or labour. It was labour, which meant the video offer changed from lead generation to recruitment. The caller booked a fifteen-minute call for the following Tuesday. Out of sixty dials that week, seventeen conversations produced five appointments and one twenty-two-hundred-dollar job.`,
    script: `Hi, this is Alex from Fieldline Media. I will be honest, this is a cold call. I rang because I saw you have just put a second van on the road, and I work with plumbing firms on the video they use to hire and to set expectations with customers. Quick question: is your bottleneck right now finding work, or finding people?`,
    mistakes: [
      'Reading a script word for word so the call sounds like a recording.',
      'Hiding that it is a cold call and getting caught, which costs trust instantly.',
      'Asking "how are you today?" as a fake opener.',
      'Pitching for two minutes after the buyer has already answered the question.',
      'Arguing with a gatekeeper or pretending to be someone you are not.',
      'Leaving voicemails with no reason to call back and no time you will try again.',
    ],
    exercise: `Record yourself answering these three questions in under twelve seconds each: who are you, why are you calling me, and what do you want. Listen back and cut every word that is not doing work. Then make ten real dials from a list of ten businesses within a mile of your office and log the outcome of each.`,
    practice: { industry: 'plumbers', objection: 'already-using-another-provider', difficulty: 'medium' },
    evaluation: [
      'Identifies themselves and admits it is a cold call within the first ten seconds.',
      'Gives a reason tied to the specific business.',
      'Asks one short question and then stops talking.',
      'Handles "we are happy as we are" by asking what happy looks like rather than arguing.',
    ],
    knowledgeCheck: {
      question: 'What is the most useful thing to do immediately after asking your opening question on a cold call?',
      options: [
        'Repeat the question in different words so it lands.',
        'Stay silent and let the buyer answer.',
        'Explain your service so they have context for the question.',
        'Ask a second question to keep the momentum going.',
      ],
      answer: 'Stay silent and let the buyer answer.',
      explanation:
        'Silence is the invitation. Repeating the question, pitching, or stacking another question all fill the space the buyer needs to answer, and they usually shorten their answer or defer you to email instead.',
    },
    next: 'l05',
  },
  {
    id: 'l05',
    number: 5,
    title: 'Cold email that gets replies',
    track: 'beginner',
    objective:
      'Write a four-line cold email built on evidence, send it from a healthy domain, and follow up with a sequence instead of a single shot.',
    lesson: `A cold email is not a brochure; it is a preview of a conversation. That means it should be short enough to read on a phone, specific enough to prove it was written for one company, and easy enough to answer that replying takes less effort than deleting. Four lines is the right shape: evidence, cost, what you do in one clause, and one question. Every adjective you add makes it longer and less believable.

The subject line and the first line have the same job: earn the second line. Use a concrete detail from research rather than a clever phrase. "Six reviews about callbacks" beats "Transform your customer experience". Do not attach a deck on the first touch and do not include three links; both hurt deliverability and reply rates. Plain text in the body, one link at most, and a question the buyer can answer with one word.

Sequences beat single sends. Plan four touches over about twelve days, and make each one add something new: a relevant example, a short video, a different angle, then a clean close. Send from a warmed domain, keep volume modest, and stop the sequence the moment someone replies. Track opens and replies by touch so you know which line is working. If replies are low but opens are high, your ask is weak. If opens are low, your subject or deliverability is the problem.`,
    example: `An agency sent four hundred and twelve emails to HVAC companies using a subject line about missed after-hours calls. Sixty-one percent opened and nine percent replied, which was far above their previous generic subject. The four-touch sequence produced six calls and one client at two thousand dollars per month. Touch three, a thirty-second video showing the owner's own website on a phone at 9pm with no way to book, did most of the work. They also found that sends after 4pm local time got half the reply rate, so they moved the sequence to mornings.`,
    script: `Hi Marcus, I noticed your site has no way to book after hours, and your reviews mention a lot of calls that go to voicemail. We make a short video that sits on the page and tells people exactly what happens if they call at night. Worth a look, or should I close the loop here?`,
    mistakes: [
      '"I hope this finds you well" and other lines that signal a template.',
      'Listing five features instead of naming one outcome.',
      'Attaching a deck or sharing three links on the first touch.',
      'Asking for a thirty-minute meeting before any reply.',
      'Sending from an unwarmed domain at high volume and landing in spam.',
      'Continuing the sequence after someone has replied.',
    ],
    exercise: `Write one email in this shape: line one is evidence from research, line two is what that costs them, line three is what you do in a single clause, line four is a yes-or-no question. Delete every adjective. Then send five of them to real prospects and log opens and replies.`,
    practice: { industry: 'hvac-companies', objection: 'send-me-information', difficulty: 'medium' },
    evaluation: [
      'Subject and first line reference something specific to the company.',
      'Keeps the body under roughly one hundred words.',
      'Makes one clear ask rather than several.',
      'Responds to "send me information" with a useful next step instead of a brochure dump.',
    ],
    knowledgeCheck: {
      question:
        'Your cold email sequence has a high open rate but very few replies. What should you change first?',
      options: [
        'The subject line, because opens are the only thing that matters.',
        'The ask, because people are reading but not being given an easy reply.',
        'The sending domain, because opens are always inflated.',
        'The number of links in the email.',
      ],
      answer: 'The ask, because people are reading but not being given an easy reply.',
      explanation:
        'Opens measure whether the subject earned attention. Once people are reading, a low reply rate points to the ask: it is too big, too vague, or buried. Fix the question before rewriting the subject.',
    },
    next: 'l06',
  },
  {
    id: 'l06',
    number: 6,
    title: 'Personalized video outreach with SmartVideo',
    track: 'beginner',
    objective:
      'Produce a sixty-second personalised video that earns a reply, then follow up on it within one day.',
    lesson: `Video works in outreach because it carries three things text cannot: a face, tone, and proof that you looked at their business. That advantage disappears the moment the video is generic. A personalised video is not a recorded pitch with someone's name dropped in; it is a short observation about their situation, delivered by a human, that makes a specific promise. If the same video could go to fifty companies, it should.

Sixty to ninety seconds is the ceiling. Use four beats: greet them by name and make the specific observation, explain in one sentence what that is costing them, describe the thing you would make for them, and end with a low-friction ask. Show the actual artifact when you can, such as a mock-up of the booking page they could have. If you use their logo or site in a mock-up, label it clearly as an example. The thumbnail matters as much as the video; a face plus three words of text gets opened, a grey play button does not.

Scale comes from process, not from pretending. Build a small set of reusable script frames per vertical, then personalise the observation and the mock-up for each prospect. With SmartVideo that is about six minutes per video once the frame exists. Track who watched what and for how long, then call within twenty-four hours and reference the video by name. The video opens the door; the call and the follow-up walk through it.`,
    example: `A studio sent twenty-five personalised videos to landscaping companies over two weeks. Fourteen watched more than half, five replied, two booked calls, and one bought a three-thousand-five-hundred-dollar spring pilot. Each video opened with the same observation: the company's site showed finished gardens but no way to request a quote on a phone. The studio recorded the prospect's own homepage on a phone, scrolled to the missing button, and then showed a mock-up with a quote form. The follow-up call the next morning referenced the specific moment in the video, which is why it did not sound like a mass campaign.`,
    script: `Hi Rachel, it is Priya from Greenline Studio. I recorded this rather than emailing because I wanted to show you something on your own site. I opened it on my phone this morning and there is no way to request a quote without calling during office hours. I mocked up a thirty-second version of your best project with a quote button underneath. If that is useful, I can send the mock-up; if not, no problem at all, and I will not keep chasing you.`,
    mistakes: [
      'Recording a four-minute video that is really a pitch deck with a face.',
      'Talking about your company, your awards, and your process before their problem.',
      'Using the same greeting-only personalisation for every prospect.',
      'Sending a video with no thumbnail and no follow-up call.',
      'Mocking up a prospect\u2019s brand and implying it is live without labelling it.',
      'Sending video to a list that never asked for video and calling it inbound.',
    ],
    exercise: `Record one sixty-second video for a real prospect using the four beats, then write the subject line and the first line of the call you will make twenty-four hours later. Watch it back once and cut anything that is about you rather than them.`,
    practice: { industry: 'landscaping-companies', objection: 'interested-but-not-ready', difficulty: 'medium' },
    evaluation: [
      'Video stays under ninety seconds and leads with a specific observation.',
      'Shows or describes an artifact relevant to that prospect.',
      'Uses a low-pressure ask with an easy way to say no.',
      'Follow-up references the video rather than restarting the pitch.',
    ],
    knowledgeCheck: {
      question: 'What most reliably makes a personalised outreach video effective?',
      options: [
        'High production value and animated branding.',
        'A specific observation about the prospect\u2019s business and what it costs them.',
        'A long, detailed explanation of your process and credentials.',
        'Sending it to as many prospects as possible in one day.',
      ],
      answer: 'A specific observation about the prospect\u2019s business and what it costs them.',
      explanation:
        'Personalisation is evidence, not polish. A specific observation proves the video was made for that company and gives the buyer a reason to keep watching. Production value and volume do not create relevance.',
    },
    next: 'l07',
  },
  {
    id: 'l07',
    number: 7,
    title: 'Discovery calls that end with a next step',
    track: 'beginner',
    objective:
      'Run a thirty-minute discovery call with an agenda, take usable notes, and leave with a next step the buyer agreed to.',
    lesson: `A discovery call is not a demo with questions bolted on. Its purpose is to make a better decision: for the buyer, whether this is worth changing something; for you, whether you can help and at what scope. That decision only gets made if you spend most of the call on their current situation rather than your solution. Set an agenda in the first minute and say how long each part will take. People relax when they know where the call is going.

Split the time roughly into five minutes of context, fifteen on current state and impact, five on the desired state, and five on the decision process and next step. Ask who else is on the call and why; if the economic buyer is absent, agree before the end how they will be involved. Write down the buyer's exact phrases, not your interpretation. Those phrases become the proposal and the follow-up email, and they are the difference between a proposal that sounds like them and one that sounds like a brochure.

Do not pitch during discovery. If a question about your product comes up, answer it in one sentence and park the detail for the proposal. Close by summarising what you heard in three bullets, confirming the cost they described, and proposing a specific next step with a date. Send a written recap within two hours. A recap that accurately reflects their words is itself a demonstration of listening, and it is the cheapest trust you will ever build.`,
    example: `A six-location fitness chain booked a discovery call about social clips. The first fifteen minutes revealed that the real problem was member retention in the first ninety days, not lead generation. The operator mentioned that new members who attended three classes in their first two weeks stayed twice as long. That changed the scope entirely: the proposal was an onboarding video series inside the member app rather than social content. The deal grew from an initial eight-thousand-dollar project to sixty thousand dollars a year, because the call was about their problem and not the original request.`,
    script: `Thanks for the time. I have forty-five minutes blocked. My plan is five minutes on where you are today, fifteen on what is happening with new members and what it costs, five on what a better version looks like, and then five on how decisions like this get made here. Does that work, and is there anything I should know before we start?`,
    mistakes: [
      'Turning the call into a forty-minute presentation.',
      'Skipping the agenda so the buyer does not know what is happening.',
      'Letting the call happen without the person who can approve the decision.',
      'Never asking how decisions get made or who else is involved.',
      'Taking notes that record your assumptions rather than their words.',
      'Ending with "I will send something over" instead of a dated next step.',
    ],
    exercise: `Write the four-part agenda you will paste at the top of your next discovery call. Then draft a recap email with placeholders for the three things you heard, the cost they named, and the next step with a date. Keep it under one hundred and fifty words.`,
    practice: { industry: 'fitness-centers', objection: 'need-to-think-about-it', difficulty: 'medium' },
    evaluation: [
      'Sets and confirms an agenda in the first minute.',
      'Spends the majority of the call on the buyer\u2019s current state.',
      'Asks about the decision process and who else is involved.',
      'Closes with a summarised next step and a date.',
    ],
    knowledgeCheck: {
      question: 'What is the strongest sign that a discovery call went well?',
      options: [
        'You showed every feature the buyer asked about.',
        'The buyer talked for most of the call and agreed to a dated next step.',
        'You stayed under the scheduled time.',
        'The buyer said your product looked impressive.',
      ],
      answer: 'The buyer talked for most of the call and agreed to a dated next step.',
      explanation:
        'Discovery is diagnosis. When the buyer does most of the talking, you have their real situation and language. A dated next step shows the call produced a decision rather than a pleasant conversation.',
    },
    next: 'l08',
  },
  {
    id: 'l08',
    number: 8,
    title: 'Asking better questions',
    track: 'beginner',
    objective:
      'Use a probe sequence that turns vague statements into specific, quantified problems the buyer states themselves.',
    lesson: `Questions control a sales conversation far more than statements do. A statement invites agreement or argument. A question invites the buyer to build the case with you. The skill is not collecting a long list of questions; it is knowing which kind of question you need at each moment. There are three useful families: context questions about how things work today, impact questions about what it costs, and commitment questions about what happens next.

A good probe sequence moves from open to narrow, then to implication. Start broad enough that the buyer chooses the topic: "walk me through what happens when a new patient calls." Narrow with clarifiers: "how many of those calls come after five?" Then ask about consequences: "when someone cannot get through, what happens to that patient?" Avoid stacked questions, which let the buyer answer the easy one, and leading questions, which put words in their mouth and teach them to agree with you rather than think.

Silence is part of the technique. After an answer, wait three seconds before speaking. People fill silence with the detail they were unsure about sharing. Use the buyer's own words when you summarise, and ask "what happens if nothing changes?" at least once in every discovery. It is the cleanest way to find out whether the problem is urgent or merely interesting, and it often produces the number you will use in the proposal.`,
    example: `A chiropractor said marketing never worked for them. A context question revealed that most new patients came from referrals. A clarifier showed the practice booked about forty new patients a month. An implication question about no-shows surfaced eleven missed appointments a week at roughly one hundred dollars each. The real problem was not lead generation at all; it was a reminder and expectation problem costing over a thousand dollars a week. The conversation changed from "why is marketing broken" to "how do we protect the appointments you already earn".`,
    script: `You mentioned marketing has not worked. Can I ask how a new patient typically finds you today? And of the patients who book, roughly how many turn up for the first appointment? What happens to the ones who do not show, and what does that cost you in a normal week?`,
    mistakes: [
      'Leading with "wouldn\u2019t you like more leads?" and getting a meaningless yes.',
      'Stacking three questions so the buyer answers the easiest one.',
      'Filling the silence after an answer instead of letting it sit.',
      'Interrogating with a checklist rather than following the thread.',
      'Not writing down exact phrases and losing the buyer\u2019s language.',
      'Never asking what happens if nothing changes.',
    ],
    exercise: `Take one objection you hear often. Write an open question, a clarifying question, and an implication question for it. Then say them out loud in a roleplay, and hold three seconds of silence after each answer before moving on.`,
    practice: { industry: 'chiropractors', objection: 'already-using-another-provider', difficulty: 'medium' },
    evaluation: [
      'Uses open questions before narrowing.',
      'Asks at least one implication question about cost.',
      'Avoids leading and stacked questions.',
      'Uses the buyer\u2019s own words when summarising.',
    ],
    knowledgeCheck: {
      question: 'Which question is most likely to reveal whether a problem is urgent?',
      options: [
        'Would you like to grow your business this year?',
        'What happens if nothing changes over the next six months?',
        'Do you have a budget for this?',
        'Have you heard of our service before?',
      ],
      answer: 'What happens if nothing changes over the next six months?',
      explanation:
        'The cost-of-inaction question makes the buyer describe the consequences in their own terms, which is exactly what tells you whether the problem is urgent. Asking about budget or desires too early produces polite answers with no information.',
    },
    next: null,
  },
  {
    id: 'l09',
    number: 9,
    title: 'Identifying the real business problem',
    track: 'intermediate',
    objective:
      'Separate a symptom from its root cause, quantify it, and get the buyer to agree to a written problem statement.',
    lesson: `Buyers describe symptoms. A symptom is the thing that annoys them: no-shows, slow replies, low engagement, a video that looked bad. The problem is the mechanism producing the symptom. If you sell against the symptom, you will be asked to fix the visible thing. If you sell against the mechanism, you can change the outcome. That is the difference between a one-off job and a relationship.

Use two tools in sequence. First, the five whys: ask why the symptom happens, then why that happens, until you reach something organisational rather than technical. Stop when the answer is a person, a process, or a priority, because those are the things a buyer can actually change. Second, run the value chain: where does the symptom enter, who touches it, and where does the cost land? A missed appointment costs the clinic the visit fee, but it also costs the receptionist an hour of rebooking and the patient a referral they will not make.

Then write a problem statement and read it back. The statement has three parts: what happens, what it costs, and what it prevents. It contains no mention of your solution. Ask the buyer "is that fair, or did I miss something?" If they correct you, you have just been handed a better brief. If they agree, you have a shared definition of the problem, which is the strongest foundation a proposal can have.`,
    example: `A car dealership's service department had an eighteen percent no-show rate on booked appointments. The first answer was "customers are unreliable". Five whys later, the real mechanism was a reminder text sent seventy-two hours before the appointment with no confirmation step and no way to reschedule. The cost was two hundred and twelve dollars of average daily revenue per missed slot, plus advisor time. The problem statement became: "One in five booked slots is lost because the reminder cannot be acted on, which costs roughly fourteen thousand dollars a month and hides the true demand for service capacity." The video solution then addressed the mechanism, not the symptom.`,
    script: `Let me read back what I think I heard. One in five service slots is lost because the reminder text does not let people confirm or move the appointment. That costs you around fourteen thousand dollars a month in lost revenue and makes it look like you have less demand than you do. Is that fair, or did I miss the part that matters most?`,
    mistakes: [
      'Solving the first complaint instead of finding the mechanism behind it.',
      'Accepting the brief at face value because the buyer is senior.',
      'Presenting a problem statement with no number attached.',
      'Over-diagnosing until the buyer feels analysed rather than understood.',
      'Sneaking your solution into the problem statement.',
      'Skipping buyer sign-off and building a proposal on your own assumptions.',
    ],
    exercise: `Pick a current opportunity. Write five "why" layers for the symptom the buyer described, then a three-part problem statement with one number attached. Send it to the buyer and ask whether it is fair. Note their correction, because the correction is the useful part.`,
    practice: { industry: 'auto-dealerships', objection: 'concerned-about-results', difficulty: 'medium' },
    evaluation: [
      'Moves past the stated symptom to a mechanism.',
      'Quantifies the cost in money, time, or risk.',
      'Reads the problem statement back and asks for correction.',
      'Keeps the solution out of the problem statement.',
    ],
    knowledgeCheck: {
      question: 'Which problem statement is strongest?',
      options: [
        'You need better video content to stand out from competitors.',
        'Your team is not using the tools you already pay for.',
        'One in five booked service slots is lost because reminders cannot be actioned, costing about fourteen thousand dollars a month.',
        'Customers do not trust dealerships anymore.',
      ],
      answer:
        'One in five booked service slots is lost because reminders cannot be actioned, costing about fourteen thousand dollars a month.',
      explanation:
        'It names a mechanism, attaches a measurable cost, and stays solution-free. The others are opinions or symptoms with no evidence of cost, which makes them impossible to prioritise or verify.',
    },
    next: 'l10',
  },
  {
    id: 'l10',
    number: 10,
    title: 'Presenting solutions people can decide on',
    track: 'intermediate',
    objective:
      'Present a proposal as a story tied to discovery, with three clear options and one recommendation.',
    lesson: `A solution presentation is not where you educate the buyer about your capabilities. It is where you confirm that you understood the problem and show the shortest credible path to fixing it. If the presentation introduces new information about their business, you did discovery badly. The buyer should recognise themselves in the first two minutes, which is why you open with their words rather than your credentials.

Use a simple story shape: situation, complication, resolution. The situation is what they told you about how things work today. The complication is the cost and the risk of leaving it. The resolution is your recommendation, tied point by point to what they said. Demo only the parts that answer a question they actually asked. A feature they did not ask about is a distraction at best and a doubt at worst, because it invites them to compare you on things that do not matter to their problem.

Give three options: a smaller scope that solves the core problem, your recommended scope, and a larger scope for a buyer who wants more. Price them clearly and mark one as recommended with a reason. Three options reduce the chance of a binary yes-no and let the buyer choose the shape of the solution rather than whether to buy at all. End with the recommendation, the next step, and what happens in the first week after they say yes. Rehearse to under ten minutes.`,
    example: `A medical spa asked for social media content. Discovery found that most new clients came from a single injector and that the clinic lost enquiries because the website had no pricing and no way to book a consultation. The presentation opened with those two facts, showed the cost of the missing booking path, and offered three options: a one-off booking explainer at eighteen hundred dollars, the recommended package with a consultation series and booking page at thirty-six hundred dollars, and a full content system at seventy-two hundred. The owner chose the middle option and said the recommendation made the decision feel safe.`,
    script: `When we spoke, you said most new clients ask for one injector by name and that people leave the site because they cannot see pricing or book a consultation. That gap is costing you enquiries you already paid to attract. My recommendation is the consultation series plus a booking page, because it fixes the path rather than adding more traffic to a broken one. I have put two alternatives on the same page so you can see the trade-offs. Shall we walk through it together?`,
    mistakes: [
      'Dumping every feature because you are proud of the product.',
      'Presenting one take-it-or-leave-it option and calling it simple.',
      'Demoing capabilities that were never asked about.',
      'Recapping discovery in your language rather than theirs.',
      'Leading with price before the value has been restated.',
      'Ending without asking for a decision or naming the next step.',
    ],
    exercise: `Build a one-page solution summary for your next proposal: their words in two bullets, the cost of the problem, your recommendation and why, two alternatives with prices, and the next step with a date. Present it out loud in under ten minutes.`,
    practice: { industry: 'medical-spas', objection: 'too-expensive', difficulty: 'medium' },
    evaluation: [
      'Opens by restating the problem in the buyer\u2019s language.',
      'Ties each part of the solution to a discovered need.',
      'Offers three options with one clear recommendation.',
      'Ends by asking for a decision or a dated next step.',
    ],
    knowledgeCheck: {
      question: 'Why present three options instead of one?',
      options: [
        'It makes the proposal look more thorough and expensive.',
        'It moves the decision from whether to buy to which scope fits.',
        'It guarantees the buyer will choose the middle option.',
        'It hides the real price among the alternatives.',
      ],
      answer: 'It moves the decision from whether to buy to which scope fits.',
      explanation:
        'Three options keep the conversation on fit rather than a yes-no vote, and they let a buyer with a smaller budget still say yes. The recommendation still guides the choice; the options are not there to obscure price.',
    },
    next: 'l11',
  },
  {
    id: 'l11',
    number: 11,
    title: 'Value-based selling',
    track: 'intermediate',
    objective:
      'Quantify your service in the buyer\u2019s own numbers and present price against the cost of doing nothing.',
    lesson: `Price is a ratio, not a number. The buyer is dividing the outcome they believe they will get by the money, time, and risk it takes to get it. If the top of that fraction is vague, any price feels expensive. Value-based selling is the work of making the top of the fraction concrete using the buyer's numbers, not yours. You cannot do it before discovery, because you need their baseline.

Build a conservative model with three lines: where they are now, the change you can credibly influence, and the annual value of that change. Use their numbers even when those numbers are less flattering than the ones you would pick. State your assumptions out loud, including the ones that could be wrong. A model that only works if everything goes perfectly is a sales tactic, and buyers can smell it. A model that works at half the expected lift is a business case.

Present the value before the price, and always compare the price to the cost of inaction rather than to a competitor's quote. Competitor comparisons invite a race to the bottom. Inaction comparisons invite a decision. Revisit the model at review time using real results; accounts that see their own numbers improve renew without a negotiation, and accounts that never see the numbers start asking about price.`,
    example: `A commercial cleaning company got about nine inbound leads a week, closed about twenty percent, and averaged two hundred and forty dollars per job. The agency proposed short proof videos on the quote page. At a conservative assumption of four additional jobs a week, the annual value was forty-nine thousand nine hundred and twenty dollars. The service cost six thousand dollars a year, about an eight-to-one return on the conservative case. The owner approved in one meeting because the model used his own lead and close numbers rather than industry averages.`,
    script: `You said nine leads a week and about one in five becomes a job at two hundred and forty dollars. If the videos move that to just one in four, that is four extra jobs a week, or about fifty thousand dollars a year. The service is six thousand. Even if the lift is half of that, it still pays for itself several times over. Does that maths hold up to you?`,
    mistakes: [
      'Building an ROI model on industry averages instead of the buyer\u2019s numbers.',
      'Inflating assumptions until the buyer stops believing the model.',
      'Presenting value once at the sale and never again.',
      'Comparing price to competitors instead of to the status quo.',
      'Ignoring the buyer\u2019s implementation cost and internal effort.',
      'Guaranteeing an outcome instead of showing a range of scenarios.',
    ],
    exercise: `Take one offer and build a three-line value model using a real buyer\u2019s numbers: their baseline, a conservative lift, and the annual value. Then write one sentence that states the price and the ratio together. Check whether the model still works at half the lift.`,
    practice: { industry: 'cleaning-companies', objection: 'too-expensive', difficulty: 'medium' },
    evaluation: [
      'Uses the buyer\u2019s own baseline numbers.',
      'States assumptions and uses a conservative case.',
      'Compares price with the cost of inaction, not a competitor.',
      'Asks the buyer to validate the model rather than asserting it.',
    ],
    knowledgeCheck: {
      question: 'What is the most credible way to answer "that is too expensive"?',
      options: [
        'Explain that competitors charge even more.',
        'Show the annual value of the outcome next to the price and the cost of inaction.',
        'Offer a discount before the buyer asks twice.',
        'Describe the quality of your work in more detail.',
      ],
      answer: 'Show the annual value of the outcome next to the price and the cost of inaction.',
      explanation:
        'Value framing changes the comparison from "price versus zero" to "price versus the cost of the problem continuing". Competitor comparisons and discounts both move the conversation back to price alone.',
    },
    next: 'l12',
  },
  {
    id: 'l12',
    number: 12,
    title: 'Pricing your services',
    track: 'intermediate',
    objective:
      'Set a defensible price with tiers and scope boundaries, and raise prices without losing the clients you want to keep.',
    lesson: `There are three common ways to price a service: cost plus a margin, whatever the market will bear, and a share of the value created. Cost-plus is safe and usually leaves money on the table. Matching the market is easy to justify and easy to undercut. Value pricing is harder to sell internally but produces the healthiest business, because the price is anchored to what the buyer gains rather than what your time costs. Use value first, then check it against the market so you are not embarrassed in either direction.

Structure matters as much as the number. Three tiers let buyers self-select and give your sales conversation a shape: a core tier for the specific problem, a recommended tier that includes the thing most buyers need, and a premium tier for buyers who want speed or breadth. Name the tiers by outcome, not by size. Write scope boundaries into the tier: number of deliverables, revisions, turnaround, and what is explicitly not included. Most margin leaks come from undefined scope, not from a low price.

Discounting is where pricing discipline dies. If a buyer asks for a lower price, trade for something: a longer term, a case study, a faster start, a larger scope, a referral. Never concede twice without a trade, and never discount in the same breath as the first objection. When you raise prices, give existing clients notice, grandfather the ones you want to keep, and apply the new price to new clients first. Test the increase on the next five proposals; the market will tell you quickly whether you were underpriced.`,
    example: `A small marketing agency had one price of twenty-five hundred dollars a month and a full calendar with thin margins. They rebuilt the offer into three tiers at three thousand, four thousand, and six thousand five hundred dollars, moved scope boundaries into writing, and stopped discounting without a trade. Eight of eleven existing clients chose a tier, one moved down, and two left because they were low-fit anyway. Revenue rose thirty-eight percent while delivery hours stayed flat, because the middle tier was designed around the work that actually produced results.`,
    script: `There are three ways to work with us. The core tier is three thousand a month and covers the booking videos we discussed. The recommended tier is four thousand and includes the monthly refresh and the reporting you asked about. The top tier is six thousand five hundred and adds a second location and a two-week turnaround. Most clients in your position choose the middle. Which of those matches the scope you have in mind?`,
    mistakes: [
      'Defaulting to hourly pricing and capping your own upside.',
      'Copying a competitor\u2019s price without knowing their scope or margin.',
      'Offering one price and calling it simplicity.',
      'Discounting to end an uncomfortable silence.',
      'Leaving revision counts and turnaround out of the agreement.',
      'Raising prices without notice or a clear effective date.',
    ],
    exercise: `Design three tiers for your main offer: what differs in scope, who each is for, and the price. Then write the two sentences you will say when a buyer asks for a discount, including the trade you will ask for in return.`,
    practice: { industry: 'marketing-agencies', objection: 'too-expensive', difficulty: 'hard' },
    evaluation: [
      'Presents tiers by outcome rather than by hours.',
      'States scope boundaries without being defensive.',
      'Trades a concession for something rather than discounting.',
      'Holds the price when the buyer pushes once.',
    ],
    knowledgeCheck: {
      question: 'A buyer asks for a discount. What is the strongest response?',
      options: [
        'Take ten percent off to keep the deal moving.',
        'Explain that your prices are fixed and change the subject.',
        'Ask what they would trade for a lower price, such as a longer term or a case study.',
        'Offer the discount but remove a deliverable without telling them.',
      ],
      answer: 'Ask what they would trade for a lower price, such as a longer term or a case study.',
      explanation:
        'A conditional concession keeps price connected to value and protects margin. Unconditional discounts teach the buyer that the first price was not real, and quiet scope cuts damage trust when they are discovered.',
    },
    next: 'l13',
  },
  {
    id: 'l13',
    number: 13,
    title: 'Handling objections without arguing',
    track: 'intermediate',
    objective:
      'Turn an objection into information with a repeatable loop, and know when an objection is really a no.',
    lesson: `An objection is not an attack. It is usually a missing belief, an unspoken risk, or a competing priority. "It is too expensive" can mean the value is unclear, the budget is committed elsewhere, or the buyer is not the decision maker. If you answer the words instead of the cause, you will spend the call defending a price against a concern that was never about money. The first job is to find out which objection you are actually handling.

Use a six-step loop. Pause, so you do not react. Label it: "it sounds like the timing is the issue." Validate it: "that makes sense, this quarter is tight for a lot of firms." Isolate it: "if timing were not a factor, is this something you would move forward with?" Reframe with evidence, using their words and a specific proof point. Then check: "does that answer the concern, or is there another part to it?" If they raise a new objection, you have found the real one.

Some objections are genuinely no. If the buyer cannot afford it, has no authority, or has just signed a twelve-month contract, pushing harder damages the relationship and your reputation. Say so and leave the door open with a specific date to reconnect. Handling objections well is not winning every argument; it is ending every conversation with the truth about where the deal stands.`,
    example: `A restaurant group said they already had a videographer. Instead of arguing, the rep asked what the videographer had produced in the last quarter: three videos, all of plated dishes, delivered twenty days after each shoot. The restaurant needed twelve pieces a quarter for delivery platforms and social, with a three-day turnaround. The objection was not "we have a vendor"; it was "we do not want to replace someone we like". The rep offered overflow support rather than replacement, starting with the delivery platform clips the current vendor did not want to shoot, and won a nine-hundred-dollar monthly add-on.`,
    script: `It sounds like the concern is that bringing us in would mean replacing a relationship that is working. That is a fair thing to protect. If we only handled the delivery platform clips your current videographer does not want to shoot, would that feel like a threat to them or like relief?`,
    mistakes: [
      'Rebutting the objection before you know what caused it.',
      'Discounting as a reflex whenever price is mentioned.',
      'Arguing with the buyer\u2019s stated reason and embarrassing them.',
      'Treating every objection as if it needs the same rebuttal.',
      'Answering an objection about risk with a list of features.',
      'Accepting "let me think about it" without finding out what is undecided.',
    ],
    exercise: `List the three objections you hear most. For each, write the label sentence, one piece of evidence you will use, and the check question that closes the loop. Then record yourself running the full loop on the hardest one.`,
    practice: { industry: 'restaurants', objection: 'already-using-another-provider', difficulty: 'medium' },
    evaluation: [
      'Labels and validates the objection before responding.',
      'Isolates whether the objection is the only thing in the way.',
      'Uses specific evidence rather than generic reassurance.',
      'Checks whether the concern is resolved instead of assuming it.',
    ],
    knowledgeCheck: {
      question: 'What does "it is too expensive" most often actually mean?',
      options: [
        'The buyer cannot afford anything right now.',
        'The buyer has not yet accepted that the value is greater than the price.',
        'The buyer wants you to match a competitor exactly.',
        'The buyer dislikes you personally.',
      ],
      answer: 'The buyer has not yet accepted that the value is greater than the price.',
      explanation:
        'Price objections are usually value or priority objections in disguise. That is why isolating the concern and restating value with evidence works better than discounting, which treats a belief problem as a pricing problem.',
    },
    next: 'l14',
  },
  {
    id: 'l14',
    number: 14,
    title: 'Negotiation that protects the deal',
    track: 'intermediate',
    objective:
      'Negotiate on interests and trade variables rather than conceding price, and know your walk-away before you start.',
    lesson: `Negotiation does not begin when someone asks for a discount. It begins when you decide what you will accept. Before any negotiation, write down three things: your best alternative if this deal does not happen, the lowest price you can accept without damaging the business, and the list of variables other than price that you can trade. Buyers negotiate on price because it is the easiest variable to name. Your job is to widen the table so price is one of several things in play.

Think in interests rather than positions. "We need thirty percent off" is a position. The interest behind it might be a budget cycle that ends in three weeks, a board that needs a win, or a cash flow problem. Each interest has a different trade available: start date, payment timing, term length, number of locations, case study rights, or a smaller first phase. Ask "what would make this work for you?" and then listen for the interest under the number.

Use a concession ladder. Concede small, conditionally, and in decreasing amounts, and always name what you get in return. "I can do fifteen percent if we sign for twelve months across the three properties and you are comfortable being a named case study." Then be quiet. Silence after a concession is uncomfortable, but it is the buyer's turn to respond. Write down anything agreed in the meeting and send it the same day, because verbal deals drift.`,
    example: `A hotel group asked for thirty percent off a video retainer. The rep did not counter on price. She asked what was driving the number and learned the group was launching a third property and needed cash for the opening. The trade became a twelve-month term with the third property added at full price after month three, a case study, and quarterly rather than monthly payments. The discount landed at fifteen percent, the total contract value went up, and the group got the cash timing it actually needed.`,
    script: `I understand the number you need. Before we go to price, can I ask what is driving it? If it is cash timing around the third property, I can work with that. I could move to fifteen percent off for a twelve-month term across all three properties, with quarterly payments for the first two quarters and the case study rights. Would that solve the real constraint?`,
    mistakes: [
      'Discounting before you know the interest behind the number.',
      'Negotiating against yourself by offering a better price unprompted.',
      'Conceding twice without asking for anything in return.',
      'Speaking to fill the silence right after making an offer.',
      'Having no walk-away and discovering it during the call.',
      'Leaving a verbal agreement undocumented for a week.',
    ],
    exercise: `Write your best alternative if the next deal does not close, your walk-away price, and three trade variables you can use. Then script one conditional concession sentence and practise saying it, followed by ten seconds of silence.`,
    practice: { industry: 'hotels', objection: 'no-budget', difficulty: 'hard' },
    evaluation: [
      'Asks about the interest behind the price request.',
      'Trades any concession for a specific term or scope.',
      'States a walk-away without becoming adversarial.',
      'Confirms the agreement in writing the same day.',
    ],
    knowledgeCheck: {
      question: 'What is the difference between a position and an interest in negotiation?',
      options: [
        'A position is what the buyer asks for; an interest is why they want it.',
        'A position is written down; an interest is spoken.',
        'A position is about price; an interest is about timing.',
        'There is no practical difference in a sales call.',
      ],
      answer: 'A position is what the buyer asks for; an interest is why they want it.',
      explanation:
        'The position is the stated demand, such as a discount. The interest is the underlying need, such as cash timing or a board deadline. Trades that satisfy the interest can protect price and still get the deal done.',
    },
    next: 'l15',
  },
  {
    id: 'l15',
    number: 15,
    title: 'Closing: asking for the decision',
    track: 'intermediate',
    objective:
      'Ask for the decision clearly at the right moment, handle last-minute doubt, and make saying yes operationally easy.',
    lesson: `Closing is not a trick performed at the end. It is a service you provide when the buyer has enough information to decide and the only thing left is the question. Most deals that stall were never actually asked for. A buyer who has agreed the problem is real, agreed the value is worth it, and agreed the scope is right is waiting for you to make the next step concrete. Ask once, clearly, without apology.

The right moment is when value has been restated and logistics are clear. Use a summary close: repeat the problem, the outcome, the scope, the price, and the start date in under a minute, then ask a direct question. If you sense hesitation, do not push harder; ask what is still uncertain. A trial close can help: "if we got the start date right, would you be ready to move ahead?" It surfaces the last objection while there is still time to handle it.

After a yes, your job changes immediately. Answer the three questions every buyer has: what happens first, what you need from them, and who signs. Send the agreement, the kickoff date, and the onboarding steps the same day. If the answer is not yet, get a specific date and the reason, and put the follow-up in the calendar. Pressure tactics and fake deadlines can produce a signature and destroy a referral, which is a terrible trade.`,
    example: `A three-partner law firm had been positive for five weeks without a decision. The rep stopped sending examples of work and instead asked for a fifteen-minute call with all three partners, restated the problem in the managing partner's own words, and proposed a two-week pilot at forty-five hundred dollars with a start date the following Monday. One partner asked about confidentiality of client footage, which was answered with the standard agreement. The pilot was approved on the call, and the firm moved to a full retainer after the pilot delivered three client explainer videos.`,
    script: `To summarise: you need client explainers that free up partner time, you liked the three examples, and the full programme is eighteen thousand a year or a two-week pilot at four thousand five hundred starting Monday. The agreement is in your inbox. Is there anything still unresolved, or are you ready to start Monday?`,
    mistakes: [
      'Never asking for the decision and hoping the buyer volunteers it.',
      'Asking before value and logistics have been confirmed.',
      'Sending "just checking in" instead of a direct question.',
      'Offering a discount at the moment of asking.',
      'Using fake scarcity or artificial deadlines.',
      'Leaving without a decision date when the answer is not yet.',
    ],
    exercise: `Write your closing ask in one sentence. Then write the three questions you will answer right after a yes: what happens first, what you need from them, and who signs. Practise saying the ask without adding a caveat or an apology.`,
    practice: { industry: 'attorneys', objection: 'need-to-think-about-it', difficulty: 'medium' },
    evaluation: [
      'Restates the problem, outcome, scope, and price briefly before asking.',
      'Asks for the decision directly and without apology.',
      'Surfaces remaining doubt rather than pushing through it.',
      'Defines what happens in the first week after a yes.',
    ],
    knowledgeCheck: {
      question: 'The buyer says "let me think about it". What is the best response?',
      options: [
        'Agree and wait for them to come back.',
        'Offer a discount so the decision is easier.',
        'Ask what specifically is still undecided, so you can resolve it now or set a dated next step.',
        'Tell them the price increases tomorrow.',
      ],
      answer:
        'Ask what specifically is still undecided, so you can resolve it now or set a dated next step.',
      explanation:
        '"I will think about it" is a deferral, not a decision. Naming the undecided part either resolves it in the conversation or produces a real next step with a date, which is far more useful than waiting or inventing pressure.',
    },
    next: null,
  },
  {
    id: 'l16',
    number: 16,
    title: 'Following up with something worth reading',
    track: 'advanced',
    objective:
      'Run an eight-touch follow-up cadence that adds value on every touch and recovers deals that went quiet.',
    lesson: `Most deals are lost to silence, not to competitors. A buyer who has gone quiet is usually busy, not hostile, and the salesperson who gives up after two attempts is competing against nobody. The reason follow-up feels like nagging is that most follow-up contains no new information. "Just checking in" asks the buyer to do work for you. A useful follow-up gives them something: a relevant example, a short answer to a question they asked, a comparison, or a deadline they care about.

Build a cadence, not a reflex. Eight touches over about three weeks is a reasonable default for a considered purchase: two emails, two calls, a short video, a relevant case study, a different stakeholder, and a clean close. Vary the channel, because people ignore the channel they are tired of. Every touch should stand alone, in case it is the first one they read. Log the next date in the CRM before you leave the conversation, not after, because "I will remember" is how deals die.

The final touch matters more than people think. A short, respectful close ("I will stop reaching out, but if the timing changes, here is the one thing worth watching") often produces the reply that seven softer touches did not. After a genuine no, stop. Then set a re-engagement date tied to a trigger, such as a new quarter, a funding event, or a product launch, and reach out with something specific to that trigger rather than restarting the old sequence.`,
    example: `A twenty-eight-thousand-dollar deal went quiet after the proposal. The rep had sent two emails and one voicemail and assumed it was dead. The manager put it into the cadence. Touch three was a call that went to voicemail, touch four was a forty-second video comparing the buyer's current process with the proposed one, and touch seven was a short case study from a similar firm. The buyer replied to the video within an hour, saying nobody had ever shown the comparison that clearly. The deal closed nine days later. Nothing about the offer had changed; the follow-up had finally given the buyer something new.`,
    script: `Hi Jordan, this is the third time I have reached out, so I will keep it short. I recorded a forty-second comparison of how your current process handles a new enquiry versus how the proposed one would. If it is useful, it is in the email. If the timing is wrong, tell me and I will set a reminder for the next quarter instead of bothering you.`,
    mistakes: [
      '"Just checking in" as the entire message.',
      'Using the same channel for every touch.',
      'Giving up after two attempts and calling it a lost deal.',
      'Sending many touches with no new information in any of them.',
      'Keeping the next follow-up date in your head instead of the CRM.',
      'Continuing to chase after a clear, respectful no.',
    ],
    exercise: `Design your eight-touch cadence and write what value each touch adds. Then draft the final "closing the loop" message, the one that gives the buyer permission to say no without losing the relationship.`,
    practice: { industry: 'accountants', objection: 'interested-but-not-ready', difficulty: 'medium' },
    evaluation: [
      'Adds new information on every touch.',
      'Varies channel across the cadence.',
      'References the buyer\u2019s specific situation rather than the template.',
      'Closes the loop respectfully instead of begging for a reply.',
    ],
    knowledgeCheck: {
      question: 'What makes a follow-up feel like value rather than nagging?',
      options: [
        'Sending it more frequently than the competitor.',
        'Including a new piece of information or evidence relevant to the buyer.',
        'Keeping it very short and vague so it is easy to skim.',
        'Always using the same subject line so it is recognisable.',
      ],
      answer: 'Including a new piece of information or evidence relevant to the buyer.',
      explanation:
        'Follow-up earns attention when it gives the buyer something they did not have: a comparison, an example, an answer. Frequency alone increases pressure without increasing value.',
    },
    next: 'l17',
  },
  {
    id: 'l17',
    number: 17,
    title: 'Upselling existing clients',
    track: 'advanced',
    objective:
      'Grow accounts through expansion that follows proven value, with a trigger, an outcome, and a price.',
    lesson: `Expansion is cheaper than acquisition because trust already exists. That is exactly why it is easy to abuse. The fastest way to damage a good account is to upsell before the first result has landed. The rule is simple: expansion follows evidence. If the client cannot point to a win from what you already do, adding scope adds risk rather than value, and they will read the offer as your revenue problem rather than their opportunity.

Look for triggers rather than waiting for a review. A new location, a new hire, a seasonal peak, a new product line, a capacity constraint, or a result that beat the target are all natural moments to talk about the next step. Raise expansion in a scheduled review, not in the middle of a delivery crisis, and bring a specific offer rather than an open question. "You are opening a second site in March; here is what the first three months of video for it would look like" is a conversation. "Is there anything else you need?" is not.

Keep a menu of adjacent outcomes, each with its own price and success measure. Start with a small paid pilot when the outcome is uncertain, and measure it with the same discipline as the original work. Track expansion rate as a metric, because it tells you whether clients see enough value to buy more. Never bundle an expansion into an existing invoice without agreement; surprise charges create the one thing that kills retainers, which is distrust of the bill.`,
    example: `An e-commerce client had been running three product videos a month for six months with a measurable lift in add-to-cart rate. In the quarterly review the agency showed that result, then noted the client had launched nineteen new SKUs since the last shoot. The expansion offer was four additional videos a month focused on the new range, at nineteen hundred dollars a month, with a ninety-day measure of conversion on those pages. The client approved it in the review because the trigger and the evidence were both on the table. Expansion rate across the book rose to thirty-eight percent that quarter.`,
    script: `You have added nineteen SKUs since our last shoot, and the videos we made in March are still your best-converting pages. I would like to add four videos a month focused on the new range at nineteen hundred a month, with the same conversion measure at ninety days. If it does not move, we stop it and I will say so. Does that sound useful?`,
    mistakes: [
      'Upselling before the original work has produced a result.',
      'Pitching during a delivery problem or a missed deadline.',
      'Asking "is there anything else you need?" instead of making a specific offer.',
      'Bundling new scope into an existing invoice without agreement.',
      'Discounting expansion as if it were a new-client acquisition.',
      'Never measuring whether the expansion worked.',
    ],
    exercise: `For your three biggest clients, write one expansion offer each: the trigger, the outcome, the price, and how you will measure it in ninety days. Then draft the opening sentence you will use in the next review.`,
    practice: { industry: 'e-commerce-businesses', objection: 'no-budget', difficulty: 'medium' },
    evaluation: [
      'Anchors the expansion in a proven result.',
      'Names a specific trigger from the client\u2019s business.',
      'Makes a concrete offer with a price and a measure.',
      'Gives the client an easy way to decline or stop.',
    ],
    knowledgeCheck: {
      question: 'When is the best time to propose an expansion?',
      options: [
        'As soon as the contract is signed, to maximise revenue.',
        'When the client has a trigger such as a new location and a proven result to build on.',
        'During a delivery problem, so the client sees you are proactive.',
        'At renewal, because that is the only time budgets exist.',
      ],
      answer:
        'When the client has a trigger such as a new location and a proven result to build on.',
      explanation:
        'Expansion lands when there is both a reason in the client\u2019s business and evidence that the existing work delivers. Proposed too early or during a problem, it reads as pressure rather than opportunity.',
    },
    next: 'l18',
  },
  {
    id: 'l18',
    number: 18,
    title: 'Building recurring revenue',
    track: 'advanced',
    objective:
      'Design a retainer that is profitable and clear, and explain the economics of recurring revenue to a buyer.',
    lesson: `Recurring revenue changes the shape of a business. It smooths cash flow, makes hiring and capacity planning possible, and shifts the focus from winning the next project to keeping the clients you have. It also changes what you have to be good at: retention, predictable delivery, and scope discipline. A retainer sold badly is a discount with extra obligations. A retainer sold well is a subscription to an outcome the client wants every month.

Design the retainer around a fixed, repeatable deliverable, not around availability. "Unlimited video" is not a product; it is a promise to lose money. Write down the monthly deliverable, the cadence, the minimum term, the revision allowance, the turnaround, and the overage rate. Then price it for the margin you need at the capacity you have. If a client needs more in a busy month, the overage rate protects both sides. Annual prepay can be attractive, but only offer it if the cash actually helps you, and never at a discount that erases the margin.

Know the maths. Monthly recurring revenue times average client lifetime gives you lifetime value. Churn is the leak in the bucket: at three percent monthly churn a client stays about thirty-three months, at eight percent it is about twelve. Bringing churn down from eight to three percent can nearly triple lifetime value without winning a single new client. Run a review with every retainer client on a fixed cadence, show what changed, and ask what should change next. Retention is a sales activity, not an account management afterthought.`,
    example: `A studio moved from project work to a retainer at seven hundred and fifty dollars a month and reached forty clients, or thirty thousand dollars of monthly recurring revenue. Their churn was three percent, which put average client lifetime at about thirty-three months and lifetime value near twenty-five thousand dollars. Two clients lost in a bad month was eighteen thousand dollars of annual revenue, more than most single projects. That number changed how they prioritised: the retention review became the most protected meeting in the calendar, and the first ninety days of every new retainer got a named owner.`,
    script: `The retainer is seven hundred and fifty a month for four videos, delivered weekly, with two revision rounds each and a three-day turnaround. It is a twelve-month term, and you can add extra videos at a hundred and fifty each. The reason clients stay is the monthly review, where we look at what the videos did and adjust the next month. Would a twelve-month term work for your planning?`,
    mistakes: [
      'Selling unlimited work and discovering the cost later.',
      'Leaving out the minimum term and losing the client after one month.',
      'Discounting the retainer to win the deal and then resenting the work.',
      'Skipping the review so the client never sees the value.',
      'Ignoring churn until revenue drops.',
      'Offering annual prepay without the cash discipline to deliver the year.',
    ],
    exercise: `Write your retainer offer in six lines: deliverable, cadence, term, price, what is included, and what costs extra. Then calculate your monthly recurring revenue at twenty, forty, and eighty clients and the lifetime value at three percent and eight percent churn.`,
    practice: { industry: 'insurance-agencies', objection: 'need-to-think-about-it', difficulty: 'medium' },
    evaluation: [
      'Defines a fixed deliverable rather than unlimited access.',
      'States term, revision allowance, and overage clearly.',
      'Prices for margin rather than matching a competitor.',
      'Explains the review cadence and why it protects the client.',
    ],
    knowledgeCheck: {
      question: 'Why does reducing churn from eight percent to three percent matter so much?',
      options: [
        'It makes the monthly invoice larger.',
        'It extends average client lifetime and can nearly triple lifetime value.',
        'It removes the need for new client acquisition.',
        'It lets you raise prices without notice.',
      ],
      answer: 'It extends average client lifetime and can nearly triple lifetime value.',
      explanation:
        'Lifetime value is recurring revenue multiplied by average lifetime. Lower churn lengthens that lifetime dramatically, so the same acquisition effort produces far more revenue. It reduces but never removes the need for new clients.',
    },
    next: 'l19',
  },
  {
    id: 'l19',
    number: 19,
    title: 'Selling to and through agencies',
    track: 'advanced',
    objective:
      'Position yourself as a production partner an agency can trust, and run a pilot that proves margin, speed, and reliability.',
    lesson: `Agencies do not buy creativity from you; they sell creativity to their clients. What they buy from a production partner is capacity, reliability, and margin. If you pitch an agency the way you pitch an end client, you will sound like a competitor. The frame that works is simple: you make their team look good, you do not touch their client relationship, and you make their margin better on work they would otherwise turn down or rush.

Speak to what an agency owner worries about: deadlines that slip, freelancers who disappear, revisions that balloon, and a client discovering that the work was outsourced in a way that feels risky. Bring evidence for each. A one-page partner brief with turnaround times, revision policy, sample work, pricing, and escalation contacts answers more than a portfolio. Be explicit about who owns the client and who communicates with them. Most partnership breakdowns are not about quality; they are about a client receiving an email from the wrong person.

Run a pilot on real work with a real deadline. Two clients, three deliverables, a fixed price, and a written success measure. Deliver early, over-communicate during the pilot, and then review with the agency owner: what worked, what almost slipped, and what volume would make this worth formalising. Partner economics usually work at forty to sixty percent margin for the agency, so price your wholesale rate with their margin in mind rather than squeezing it to your retail price.`,
    example: `A fourteen-client agency had four clients asking for video and no in-house producer. The production partner offered a pilot: two clients, three videos each, nine-day turnaround, twenty-four hundred dollars, with the agency owning all client communication. The partner delivered two days early, sent a status note every second day, and stayed invisible to the end clients. At the review the agency worked out that the pilot produced about forty-five percent margin and removed two freelance headaches. They formalised a monthly capacity agreement for four videos a month and referred the partner to two other agencies.`,
    script: `You have four clients asking for video and no producer on staff. We are not trying to take the client relationship; we want to be the production line behind your brand. Here is a pilot: two clients, three videos each, nine days, twenty-four hundred dollars, and you own every conversation with the client. If the margin and the turnaround work, we talk about monthly capacity.`,
    mistakes: [
      'Pitching the agency as if they were the end client.',
      'Trying to build a relationship with the agency\u2019s clients.',
      'Competing on creative awards instead of reliability and margin.',
      'Promising turnaround you cannot hold during a busy month.',
      'Leaving ownership of client communication ambiguous.',
      'Skipping the pilot review and jumping straight to a big contract.',
    ],
    exercise: `Write a one-page partner brief: what you do, turnaround, revision policy, margin the agency can expect, and the pilot you will offer. Then name three agencies you will send it to and the specific client work you would propose as the pilot.`,
    practice: { industry: 'marketing-agencies', objection: 'can-i-do-this-myself', difficulty: 'hard' },
    evaluation: [
      'Frames the offer as capacity and margin rather than competition.',
      'States turnaround, revision policy, and escalation clearly.',
      'Protects the agency\u2019s client relationship explicitly.',
      'Proposes a bounded pilot with a review.',
    ],
    knowledgeCheck: {
      question: 'What does an agency owner most want from a production partner?',
      options: [
        'Awards and a distinctive creative point of view.',
        'Reliable capacity, clear turnaround, and margin they can keep.',
        'Direct access to their clients so communication is faster.',
        'The lowest possible price regardless of reliability.',
      ],
      answer: 'Reliable capacity, clear turnaround, and margin they can keep.',
      explanation:
        'Agencies buy production capacity they can resell profitably and safely. Creative reputation helps, but reliability, turnaround, and margin are what make a partner worth keeping. Direct client contact is usually a threat, not a benefit.',
    },
    next: 'l20',
  },
  {
    id: 'l20',
    number: 20,
    title: 'Selling software to a committee',
    track: 'advanced',
    objective:
      'Run a discovery-led software sale through a pilot and a procurement process without losing the champion.',
    lesson: `Software is rarely bought by one person. Even in a small company there is usually a champion who feels the pain, an economic buyer who releases the money, someone in operations or IT who has to live with it, and sometimes a security or finance reviewer. If you only talk to the champion, you are one holiday, one reorganisation, or one security questionnaire away from a stalled deal. Multi-threading is not manipulation; it is making sure the decision has what it needs.

Discovery comes before demo. Ask how the work happens today, what it costs, what has been tried, and what a good outcome looks like in numbers. Then demo only the workflow that answers those answers, in the buyer's language. A generic feature tour invites the committee to compare checklists, and checklists favour incumbents. A demo that solves the exact problem the champion described gives the champion a story to repeat when you are not in the room.

A proof of concept needs written success criteria and an end date before it starts. "Try it for a month" is how pilots become free consulting. Agree the metric, the data, the people involved, and the decision the pilot will inform. Then treat procurement as part of the sale: security review, data processing terms, service levels, invoicing, and legal review all have owners and timelines. Build them into the plan and keep the champion informed, because the champion is the person who will chase signatures when your emails stop being interesting.`,
    example: `A software company was selling an eighteen-thousand-dollar annual contract into a professional services firm. The champion was an operations manager. Three weeks before signature the champion left, and the deal would have died except that the rep had already run a session with the finance director and the IT lead. The IT lead was the one who raised the security review, which added three weeks but also gave the deal a second internal sponsor. The pilot had written criteria: reduce onboarding admin by forty percent in thirty days. It hit thirty-two percent, and the finance director signed because the criteria had been agreed in advance rather than argued afterwards.`,
    script: `Before we show anything, can I ask how onboarding works today and where the time actually goes? Then I will show you only the part of the product that touches that. If it looks right, I would like to agree three success measures and a thirty-day pilot in writing, so the decision is based on evidence rather than a demo.`,
    mistakes: [
      'Demoing before understanding the workflow.',
      'Talking only to the champion and calling it a deal.',
      'Running an open-ended free pilot with no criteria or end date.',
      'Ignoring security, data terms, and procurement until the end.',
      'Letting a feature checklist replace a conversation about the problem.',
      'Pushing annual prepay before the pilot has proven anything.',
    ],
    exercise: `Map the four people in your next software deal and write one question for each. Then write the pilot success criteria you will agree in writing before it starts: the metric, the baseline, the target, the end date, and who decides.`,
    practice: { industry: 'consultants', objection: 'need-to-speak-to-my-partner', difficulty: 'hard' },
    evaluation: [
      'Runs discovery before showing product.',
      'Identifies champion, economic buyer, and technical reviewer.',
      'Sets written pilot criteria and an end date.',
      'Builds procurement steps into the timeline.',
    ],
    knowledgeCheck: {
      question: 'What is the most important thing to agree before a software pilot starts?',
      options: [
        'The discount available at the end of the pilot.',
        'Written success criteria, an end date, and who will decide.',
        'A list of every feature the committee might want.',
        'The date of the next trade show.',
      ],
      answer: 'Written success criteria, an end date, and who will decide.',
      explanation:
        'Without agreed criteria and a decision owner, a pilot becomes an indefinite free trial and the eventual decision becomes a matter of opinion. Writing the measures first turns the review into evidence.',
    },
    next: 'l21',
  },
  {
    id: 'l21',
    number: 21,
    title: 'Selling SmartVideo as a reseller',
    track: 'advanced',
    objective:
      'Recruit and enable resellers by selling them margin, demand, and support instead of product features.',
    lesson: `A reseller is not a customer who happens to buy more. They are a business buying a business: a product they can put their own brand on, a margin that makes the effort worthwhile, and enough demand that they do not have to create a market from scratch. If you sell them features, you are asking them to do the hard work of figuring out the business case. Do that work for them, with their numbers, in their market.

Start with the arithmetic. Wholesale price, suggested retail price, margin per client, and the number of clients they need to make the partnership worth their time. Then show demand: how many businesses in their niche already buy something adjacent, what the local competition looks like, and what a realistic first year looks like at a modest number of clients. A marketer who resells SmartVideo to twelve dental clinics at two hundred and ninety-nine dollars a month with a wholesale cost of one hundred and seventy-nine keeps ninety-six hundred dollars of margin a year before any upsell. That is a much better conversation than a feature list.

After the sale, the first thirty days decide whether the reseller ever sells anything. Give them an asset pack, quote templates, a co-branded landing page, and a named person to escalate to. Set a first-sale goal, usually within fourteen days, and review it. Watch for channel conflict: never approach their clients directly, and make the boundaries explicit in writing. Track reseller health by first sale, active clients, and support tickets, not by how enthusiastic they were on the call.`,
    example: `A local marketer signed as a SmartVideo reseller and targeted twelve dental clinics. Wholesale was one hundred and seventy-nine dollars a month, retail two hundred and ninety-nine, so each clinic produced one hundred and twenty dollars of monthly margin, or fourteen hundred and forty a year across twelve clinics. The reseller used the supplied quote template and a co-branded landing page, and made the first sale in eleven days. Because the first thirty days had a named onboarding contact, the reseller did not need to escalate a single support issue, and added a second niche in month four.`,
    script: `You already sell marketing to dental clinics. If you resell SmartVideo at two hundred and ninety-nine a month and your cost is a hundred and seventy-nine, twelve clinics is about fourteen thousand a year of margin on a product you do not have to build or support alone. I will give you the landing page, the quote template, and a named contact. The goal is your first sale inside fourteen days. What would you need to see to start with three clinics?`,
    mistakes: [
      'Selling resellers on features instead of margin and demand.',
      'Setting a minimum order so high that a good reseller cannot start.',
      'Signing a reseller and providing no enablement or first-sale plan.',
      'Approaching the reseller\u2019s clients directly and creating channel conflict.',
      'Leaving support boundaries vague so every ticket becomes an argument.',
      'Measuring reseller success by enthusiasm instead of first sale and active clients.',
    ],
    exercise: `Build a reseller one-pager: wholesale price, suggested retail, margin per client, minimum commitment, what you supply, and the fourteen-day first-sale plan. Then write the three qualifying questions you will ask a prospective reseller.`,
    practice: { industry: 'dentists', objection: 'too-expensive', difficulty: 'hard' },
    evaluation: [
      'Leads with margin arithmetic in the reseller\u2019s market.',
      'Shows evidence of demand rather than asserting it.',
      'Describes concrete enablement and a first-sale goal.',
      'States support boundaries and channel protection.',
    ],
    knowledgeCheck: {
      question: 'What is the strongest opening for a reseller conversation?',
      options: [
        'A full product demo of every feature.',
        'The margin per client and the number of clients typical in their niche.',
        'A comparison against a competitor\u2019s feature list.',
        'The size of your own company and your funding.',
      ],
      answer: 'The margin per client and the number of clients typical in their niche.',
      explanation:
        'Resellers are buying a business case. Margin and realistic client counts tell them whether the partnership is worth their sales effort, which is the decision they are actually making.',
    },
    next: 'l22',
  },
  {
    id: 'l22',
    number: 22,
    title: 'Selling white-label software',
    track: 'advanced',
    objective:
      'Sell white-label to agency owners by de-risking the launch, and prove reliability, ownership, and support in writing.',
    lesson: `A white-label buyer is not buying software. They are buying the ability to run a product business under their own name without building the platform. That means their questions are different from a normal software buyer's: will it stay up, will it say their brand, who owns the data, how fast can they launch, what happens when a client needs help at 9pm, and what stops this from becoming a liability. Answer those before you talk about features.

Bring proof rather than adjectives. Uptime and service levels, data ownership and export terms, onboarding time, training, support tiers, API limits, usage pricing, and the exit terms all belong in the conversation early. If you cannot put a number on onboarding, the buyer will assume months. If data ownership is vague, the buyer will assume the worst. White-label deals die in diligence, not in demos, so treat diligence as the sales process.

Price in three parts: a setup fee that covers branding, configuration, and training; a platform fee that covers the ongoing service; and a usage component that scales with the buyer's success. Then sell a launch plan with named milestones for the first thirty days and a named owner on both sides. The biggest churn risk in white-label is not competition; it is a product that launches quietly and never gets sold. Review the launch, not just the contract, and tie the first expansion conversation to the first client win.`,
    example: `An agency wanted to launch its own branded video product for its small-business clients. The white-label deal was twelve thousand dollars of setup, fifteen hundred a month for the platform, and usage billed monthly. The launch plan had four milestones in thirty days: brand and domain live, team trained, ten pilot clients onboarded, and the first case study recorded. Three brands were live inside ninety days. The agency stayed because the launch plan made the product real, not because the feature list was longer than a competitor's.`,
    script: `You are not buying a tool; you are launching a product under your name. Here is what that includes: your brand, a ten-day onboarding, a named success owner, a ninety-nine point nine percent uptime commitment, and full data export if you ever leave. The setup is twelve thousand, the platform is fifteen hundred a month, and usage scales with clients. I will also give you a thirty-day launch plan with four milestones. Which of those milestones worries you most?`,
    mistakes: [
      'Selling features instead of reliability, ownership, and launch speed.',
      'Being vague about data ownership, export, or exit terms.',
      'Promising unlimited usage at a flat fee and discovering the cost later.',
      'Launching without a named owner on the buyer\u2019s side.',
      'Treating onboarding as a support ticket rather than a milestone.',
      'Tying expansion to the contract date instead of the first client win.',
    ],
    exercise: `Write the first-thirty-days launch plan you would hand a white-label buyer: four milestones, who owns each, and what "done" looks like. Then write the one-sentence answer to "why not build it ourselves?"`,
    practice: { industry: 'coaches', objection: 'concerned-about-results', difficulty: 'hard' },
    evaluation: [
      'Addresses reliability, data ownership, and exit terms early.',
      'Prices setup, platform, and usage separately.',
      'Presents a launch plan with named milestones and owners.',
      'Asks which milestone is the buyer\u2019s biggest concern.',
    ],
    knowledgeCheck: {
      question: 'What is the biggest churn risk for a white-label customer?',
      options: [
        'The platform fee is too low.',
        'The product launches but never gets sold to end clients.',
        'The buyer has too many clients to support.',
        'The onboarding is too fast.',
      ],
      answer: 'The product launches but never gets sold to end clients.',
      explanation:
        'A white-label product only retains if the buyer builds a business around it. Quiet launches produce no revenue, no internal champion, and a cancellation at the first renewal. That is why the launch plan and the first client win matter more than the contract.',
    },
    next: null,
  },
];
