// The words a person uses to sell the proposal: questions for a first call, a short pitch, a script for presenting the audit, answers to common objections, two emails
// and a video script. All of it is made from this one audit and the proposal, and says only what they show: the business's own name, what the audit measured and
// what it recommends. There are no invented statistics, no promised results, no customer names and no claims about the business that the audit did not make.
// Where a fact is not available the sentence is left out, never filled with something plausible.
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const lower = (s) => { const t = cut(s, 160); return t ? t.charAt(0).toLowerCase() + t.slice(1) : t; };
const strip = (s) => cut(s, 160).replace(/[.\s]+$/, '');
const ok = (n) => n !== null && n !== undefined && Number.isFinite(Number(n));

function facts(report, proposal) {
  const pr = report.profile || {};
  const nameField = pr.identity && pr.identity.name && pr.identity.name.availability === 'found' ? pr.identity.name.value : null;
  const business = cut(nameField || (report.business && report.business.name) || report.host || 'the business', 80);
  const host = cut(report.host || '', 80);
  const fixes = (Array.isArray(report.priorityFixes) ? report.priorityFixes : []).filter((f) => f && f.text).slice(0, 3);
  const strengths = ((report.summary && report.summary.strengths) || []).filter((s) => s && s.title).slice(0, 2);
  const rec = report.recommendations || {};
  const chosen = proposal ? proposal.services.filter((s) => s.included) : [];
  const services = (proposal ? chosen.map((s) => ({ name: s.name, why: s.description, custom: Boolean(s.custom) })) : (rec.services || []).slice(0, 4).map((s) => ({ name: s.service, why: s.pitch || '' }))).slice(0, 4);
  const cmp = report.comparison && report.comparison.status === 'compared' ? report.comparison : null;
  const behind = cmp ? (cmp.indicators || []).filter((i) => i.position === 'behind').slice(0, 2).map((i) => lower(i.label)) : [];
  const ahead = cmp ? (cmp.indicators || []).filter((i) => i.position === 'ahead').slice(0, 2).map((i) => lower(i.label)) : [];
  const when = Date.parse(report.startedAt || ''); const date = Number.isFinite(when) ? new Date(when).toISOString().slice(0, 10) : '';
  // The package names the person saved (they can rename Good, Better and Best); the sales words must use those.
  const packageNames = (proposal && Array.isArray(proposal.packages) ? proposal.packages : []).map((x) => cut(x && x.name, 30)).filter(Boolean).slice(0, 3);
  return { packageNames, business, host, score: ok(report.overall) ? Math.round(report.overall) : null, grade: cut(report.grade || '', 3), fixes, strengths, services, behind, ahead, date, partial: Boolean(report.partial) };
}
const orText = (arr) => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} or ${arr[arr.length - 1]}`);
const itemsText = (arr) => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`);

export function salesContent(report, opts = {}) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.categories)) return null;
  const f = facts(report, opts.proposal || null);
  const agency = opts.agency || {};
  const seller = cut(agency.name || '', 80) || '[Your name]';
  const sign = cut(agency.contact || '', 160) ? `${seller}\n${cut(agency.contact, 160)}` : seller;
  const first = f.fixes[0];
  const svcNames = f.services.map((s) => s.name);
  // A service the person added themselves is not something the check measured, so the pitch must not say it is.
  const fromCheck = f.services.filter((x) => !x.custom).map((x) => x.name); const addedBy = f.services.filter((x) => x.custom).map((x) => x.name);
  const traceNote = !addedBy.length ? 'Each one traces back to something the check measured.' : fromCheck.length ? `${itemsText(fromCheck)} ${fromCheck.length > 1 ? 'trace' : 'traces'} back to something the check measured; ${itemsText(addedBy)} ${addedBy.length > 1 ? 'are extras' : 'is an extra'} that ${addedBy.length > 1 ? 'were' : 'was'} added to the proposal.` : 'These are services chosen for the proposal, not findings from the check.';
  const defaultNames = !f.packageNames.length || f.packageNames.join('|') === 'Good|Better|Best';
  const checked = f.date ? `on ${f.date}` : 'recently';
  const scoreLine = f.score === null ? '' : ` It scored ${f.score} out of 100${f.grade ? `, grade ${f.grade}` : ''}${f.partial ? ', and that score is provisional because some checks could not be measured' : ''}.`;

  const discoveryQuestions = [
    { q: 'Where do most of your new customers come from today?', why: 'Shows how much of the business already depends on the website.' },
    { q: 'What would a good next year look like for the business?', why: 'Ties the work to a goal the owner states, not one we assume.' },
    { q: 'How do people usually contact you or book, and which of those do you want more of?', why: 'The audit checked the contact and booking routes on the site.' },
    { q: 'Who looks after the website and how often does it change?', why: 'Decides who approves and carries out the fixes.' },
    { q: 'What have you already tried to bring in more customers, and what happened?', why: 'Avoids selling something that has already failed here.' },
    { q: 'When an enquiry arrives, who answers it and how quickly?', why: 'Better visibility only helps if enquiries are handled.' },
    { q: 'Which products or services would you most like to sell more of?', why: 'Points the proposal at the services that matter to the owner.' },
    ...(first ? [{ q: `Our check found that ${lower(first.text)}. Were you aware of that, and has it caused any trouble?`, why: 'Opens the strongest verified finding as a conversation, not an accusation.' }] : []),
    ...(f.behind.length ? [{ q: `Nearby businesses we could read looked stronger on ${itemsText(f.behind)}. How do customers choose between you and them?`, why: 'Uses only the comparison measures that were actually available.' }] : []),
    { q: 'What budget and timing would feel comfortable for this?', why: `Lets you pick the right package: ${orText(f.packageNames.length ? f.packageNames : ['Good', 'Better', 'Best'])}.` },
  ];

  const problemLine = f.fixes.length ? `The check found ${f.fixes.length === 1 ? 'a problem' : 'problems'} worth fixing first: ${itemsText(f.fixes.map((x) => strip(x.text)))}.` : 'The check did not find problems that need urgent attention.';
  const pitch = {
    opening: `I looked at ${f.business}${f.host ? ` (${f.host})` : ''} ${checked}, the way a new customer would, and I wanted to share what I found.${scoreLine}`,
    problem: problemLine,
    solution: svcNames.length ? `The services that cover this are ${itemsText(svcNames)}. ${traceNote} You can start with the part that matters most.` : 'I would start with the first items in the report and re-check afterwards.',
    close: 'Would it help if I walked you through the report and the three package options, so you can decide what fits?',
  };

  const presentationScript = [
    { step: 'Open', say: `Thank you for your time. I checked ${f.business} ${checked} using only what is publicly visible, and I would like to show you what I found and what I would do about it.` },
    ...(f.score !== null ? [{ step: 'The overall picture', say: `Overall the website and marketing check came out at ${f.score} out of 100${f.grade ? `, grade ${f.grade}` : ''}. ${f.partial ? 'That is provisional, because some checks could not be measured, and the report says which. ' : ''}It is a summary of many separate checks, not a verdict.` }] : []),
    ...(f.strengths.length ? [{ step: 'What is working', say: `Starting with the good news: ${itemsText(f.strengths.map((s) => lower(s.title)))} ${f.strengths.length === 1 ? 'is' : 'are'} in good shape, and I would leave ${f.strengths.length === 1 ? 'it' : 'them'} as they are.` }] : []),
    { step: 'What to fix first', say: f.fixes.length ? `${itemsText(f.fixes.map((x) => strip(x.text)))}. Each of these is listed in the report with the page where it was seen.` : 'Nothing urgent turned up, so the report focuses on opportunities.' },
    ...((f.behind.length || f.ahead.length) ? [{ step: 'Against nearby businesses', say: `${f.ahead.length ? `Compared with nearby businesses that have a website, this one looked ahead on ${itemsText(f.ahead)}. ` : ''}${f.behind.length ? `It looked behind on ${itemsText(f.behind)}. ` : ''}That comparison only covers what could be read on both sides.` }] : []),
    { step: 'What I recommend', say: svcNames.length ? `I recommend ${itemsText(svcNames)}. They are suggestions based on the findings, and we can change them.` : 'The report lists the recommended actions in priority order.' },
    { step: 'How we would work', say: 'The proposal sets out three stages over the first ninety days, so the quick fixes come first and you can see progress as we go.' },
    { step: 'Choose a package', say: defaultNames ? 'There are three options, Good, Better and Best. Good covers the most important fixes, Better adds the next ones, and Best covers everything. We can start with whichever fits.' : `There ${f.packageNames.length === 1 ? 'is one option' : `are ${f.packageNames.length} options`}: ${itemsText(f.packageNames)}. The first covers the most important fixes and each one after it adds more. We can start with whichever fits.` },
    { step: 'Next step', say: 'If this makes sense, let us agree on a package and a start date today. If you would like to think it over, tell me what you would need to decide and I will send it.' },
  ];

  const objections = [
    { objection: 'It is too expensive.', response: `That is fair. The proposal has three options so you can start with the part that matters most, and ${addedBy.length ? 'the items taken from the check trace back to a problem it actually found' : 'everything in it traces back to a problem the check actually found'}. You pay for fixes you can see the reason for.` },
    { objection: 'I need to think about it.', response: 'Of course. The report and the plan are yours to keep. Which part would you like to talk through, so I can send what helps you decide?' },
    { objection: 'We already have someone who looks after the website.', response: 'That is good news, and the report can go straight to them as a checklist, because each finding says where it was seen. If they already have it covered, great. If not, we can take on what is left.' },
    { objection: 'We get most of our customers by word of mouth.', response: `That is a strong base. The check looks at what a new customer sees when they look the business up before calling${first ? `, and it found that ${lower(first.text)}` : ''}. Word of mouth often ends with someone checking the website.` },
    { objection: 'Will this definitely bring in more customers?', response: 'I cannot promise that, and nobody honestly can. What the report shows are problems that were measured on the site. The return calculator is an illustration from numbers we agree together, not a forecast.' },
    { objection: 'I do not have time for this.', response: 'That is common. We do the work. What we need from you is one person who can approve the changes.' },
    { objection: 'Why should I act now?', response: 'Nothing here expires, but each problem on the list stays until it is fixed. We can start with the top item and look again afterwards.' },
  ];

  const hello = '[Their first name]';
  const outreachEmail = {
    subject: `A quick look at ${f.host || f.business}`,
    body: [
      `Hi ${hello},`, '',
      `I took a look at ${f.business}${f.host ? ` (${f.host})` : ''} ${checked}, using only what is public, and noticed ${first ? `that ${lower(first.text)}` : 'a few things that could be tidied up'}.${f.strengths.length ? ` On the plus side, ${itemsText(f.strengths.map((s) => lower(s.title)))} looked good.` : ''}`, '',
      'I put what I found, and what I would do about it, into a short report. I can send it over or walk you through it in a few minutes.', '',
      'Would you like me to send it?', '', 'Best,', sign,
    ].join('\n'),
  };
  const followUpEmail = {
    subject: `Following up: ${f.business} report`,
    body: [
      `Hi ${hello},`, '',
      `Thank you for your time. As promised, here is the report on ${f.business}${f.host ? ` (${f.host})` : ''}, with the proposal and the three package options.`, '',
      problemLine, '',
      `You can start with ${defaultNames || !f.packageNames.length ? 'the Good package' : f.packageNames[0]} and add more later, or choose the one that fits. If you have questions, reply here and I will answer them.`, '',
      'When would be a good time to decide on a package and a start date?', '', 'Best,', sign,
    ].join('\n'),
  };
  const videoScript = [
    { scene: 'Greeting', say: `Hi, I took a quick look at ${f.business} and I want to show you what I found.`, show: 'The first screen of the website, as a visitor sees it.' },
    ...(f.score !== null ? [{ scene: 'The score', say: `Overall the check came out at ${f.score} out of 100${f.grade ? `, grade ${f.grade}` : ''}.${f.partial ? ' Some checks could not be measured, so treat that as provisional.' : ''}`, show: 'The score ring from the report.' }] : []),
    ...(f.strengths.length ? [{ scene: 'What is working', say: `First, the good news: ${itemsText(f.strengths.map((s) => lower(s.title)))} ${f.strengths.length === 1 ? 'is' : 'are'} in good shape.`, show: 'The strongest areas in the report.' }] : []),
    ...(first ? [{ scene: 'The main problem', say: `The first thing I would fix: ${lower(first.text)}.`, show: 'The matching finding and, if there is one, its screenshot.' }] : []),
    { scene: 'What could be done', say: svcNames.length ? `I would start with ${itemsText(svcNames.slice(0, 2))}.` : 'I would start with the first items in the report.', show: 'The recommended services.' },
    { scene: 'Call to action', say: 'If you would like the full report, reply to this message and I will send it over.', show: 'Your name and contact details.' },
  ];

  return { business: f.business, host: f.host, discoveryQuestions, pitch, presentationScript, objections, outreachEmail, followUpEmail, videoScript };
}

/** The same content as one plain text file, for copying into an email or notes. */
export function salesText(c) {
  if (!c) return '';
  const out = [`SALES CONTENT: ${c.business}`, 'Made from this audit only. Replace the bracketed parts, and check every statement is still true before you send it.', ''];
  out.push('DISCOVERY CALL QUESTIONS'); c.discoveryQuestions.forEach((q, i) => out.push(`${i + 1}. ${q.q}`, `   Why ask: ${q.why}`)); out.push('');
  out.push('PERSONALIZED SALES PITCH', c.pitch.opening, c.pitch.problem, c.pitch.solution, c.pitch.close, '');
  out.push('AUDIT PRESENTATION SCRIPT'); c.presentationScript.forEach((s, i) => out.push(`${i + 1}. ${s.step}: ${s.say}`)); out.push('');
  out.push('OBJECTION HANDLING'); c.objections.forEach((o) => out.push(`"${o.objection}"`, `   ${o.response}`)); out.push('');
  out.push('OUTREACH EMAIL', `Subject: ${c.outreachEmail.subject}`, '', c.outreachEmail.body, '');
  out.push('FOLLOW-UP EMAIL', `Subject: ${c.followUpEmail.subject}`, '', c.followUpEmail.body, '');
  out.push('PERSONALIZED VIDEO SCRIPT'); c.videoScript.forEach((s, i) => out.push(`${i + 1}. ${s.scene}`, `   Say: ${s.say}`, `   Show: ${s.show}`));
  return `${out.join('\n')}\n`;
}
