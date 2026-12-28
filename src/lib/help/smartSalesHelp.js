// Hover-help copy for SmartSales AI, in the same shape the studio tooltip layer reads (data-help-name / data-help-text).
// The studio's panels are React and plain-JS views that render their own buttons, so instead of editing every one,
// annotateSmartSalesHelp() tags each control inside the studio root by its visible label or aria-label.
// Keys are lower-case, trimmed, without a trailing ellipsis.

const h = (name, text) => ({ name, text });

export const SMARTSALES_HELP = {
  // sidebar sections
  'free practice': h('Free practice', 'Talk to a simulated customer that runs entirely on this device. No AI credits, nothing is sent anywhere.'),
  'local ai': h('Local AI', 'Practice against a small AI model that runs inside your browser. You choose when to download it.'),
  'advanced ai': h('Advanced AI', 'The full hosted version: it reads a real website, builds the buyer and scores you. It starts only when you open it, and it uses your own AI provider key.'),
  'academy': h('Academy', 'Short lessons with exercises and knowledge checks. Your progress is saved on this device.'),
  'library': h('Library', 'Industries, objections and ready-made scenarios to pick from before a call.'),
  'progress': h('Progress', 'Your past calls, scores, trends and personal best, with reports you can download.'),
  'settings': h('Settings', 'Voice, microphone, difficulty and how the customer speaks, plus your Advanced AI workspace and key.'),
  'check connection': h('Check connection', 'See whether Advanced AI holds your OpenAI key. This contacts the Advanced AI server and may start it.'),
  'remove from advanced ai': h('Remove from Advanced AI', 'Delete your key from your Advanced AI workspace. Your SmartVideo Settings are not changed.'),
  'smartvideo api settings': h('SmartVideo API settings', 'Open the place where your OpenAI key is saved.'),
  'open api settings': h('Open API settings', 'Open the place where your OpenAI key is saved.'),
  'business profile': h('Business profile', 'Open the business profile the AI customers know, in your Advanced AI workspace.'),
  'team and missions': h('Team and missions', 'Open your team, training missions and invitations, in your Advanced AI workspace.'),
  'company settings': h('Company settings', 'Open the company settings in your Advanced AI workspace.'),
  'account': h('Account', 'Open your account in your Advanced AI workspace.'),
  // starting a call
  'start call': h('Start call', 'Begin the practice call with the situation you picked.'),
  'customer speaks aloud': h('Customer speaks aloud', 'The customer answers out loud with a voice from your browser. Turn it off for text only.'),
  'industry': h('Industry', 'The kind of business you are selling to. It changes what the customer cares about.'),
  'objection': h('Objection', 'The main push-back this customer will raise during the call.'),
  'difficulty': h('Difficulty', 'Easy customers are open, hard ones are guarded and hold back their real budget.'),
  'easy': h('Easy', 'A friendly customer who gives you room.'),
  'medium': h('Medium', 'A realistic customer who needs convincing.'),
  'hard': h('Hard', 'A guarded customer who pushes back and hides what they really need.'),
  'their business name': h('Business name', 'Optional. Leave it blank and a made-up business is used.'),
  // the 56 sales scenarios
  'sales scenario': h('Sales scenario', 'Pick one of 56 sales situations, from a cold call to a renewal, or one of the 14 SmartVideo Sales Playbook offers. The customer reacts to what you actually say. Leave it on industry practice for the original objection drills.'),
  'industries (25)': h('Industries', 'Browse the 25 industries and practise a call with one of them.'),
  'sales scenarios (56)': h('Sales scenarios', 'Fifty-six sales situations: eight stages (prospecting, discovery, presenting, objections, negotiating, closing, follow-up and growing an account) plus the SmartVideo Sales Playbook with 14 priced offers.'),
  'search scenarios': h('Search scenarios', 'Find a scenario by its name or what it covers.'),
  'stage of selling': h('Stage of selling', 'Show only the scenarios from one stage of selling, or the SmartVideo Sales Playbook.'),
  "the customer's business": h('The customer\'s business', 'The kind of business you will be calling. It changes what the customer cares about.'),
  'practise this': h('Practise this', 'Open this scenario in Free practice with the business, level and deal size you chose.'),
  // in a call
  'send': h('Send', 'Send your reply to the customer.'),
  'send reply': h('Send reply', 'Send your reply to the customer.'),
  'send answer': h('Send answer', 'Submit your answer to this exercise.'),
  'your reply': h('Your reply', 'Type what you would say. The customer reacts to your actual words.'),
  'type your answer': h('Your answer', 'Type your answer, then send it.'),
  'end call': h('End call', 'Finish the call and see your scorecard.'),
  'end and score': h('End and score', 'Finish the call and see your scorecard.'),
  'try this scenario again': h('Try again', 'Run the same scenario once more to beat your last score.'),
  'choose another scenario': h('Choose another scenario', 'Go back and pick a different situation.'),
  'use scripted practice instead': h('Scripted practice', 'Switch to Free practice, which works on every device without a download.'),
  // recording and voice
  'microphone': h('Microphone', 'Choose and test the microphone. Your browser asks permission first and the audio stays on this device.'),
  'microphone device': h('Microphone device', 'Pick which microphone to use.'),
  'input volume': h('Input volume', 'Shows how loud you are. If it does not move, the microphone is not picking you up.'),
  'test speaker': h('Test speaker', 'Play a short sample so you can check the customer voice.'),
  'record': h('Record', 'Record your side of the call. It is saved on this device only.'),
  'pause': h('Pause', 'Pause the recording. Resume to keep going.'),
  'resume': h('Resume', 'Continue the paused recording.'),
  'stop': h('Stop', 'Stop and save the recording.'),
  'play': h('Play', 'Listen to this recording.'),
  'download': h('Download', 'Save this to your device.'),
  'delete': h('Delete', 'Remove this recording from this device.'),
  'delete session': h('Delete session', 'Remove this call and its recording from this device.'),
  'voice settings': h('Voice settings', 'Choose the customer voice and preview it.'),
  // local model
  'load': h('Download model', 'Download the model to this browser once. You will be asked to confirm first, and it is saved for next time.'),
  'try again': h('Try again', 'Retry the download or the last step.'),
  'remove download': h('Remove download', 'Delete the downloaded model from this device to free space.'),
  'confirm download': h('Confirm download', 'Yes, download the model now. It runs on this device and costs no credits.'),
  'confirm model download': h('Confirm download', 'Yes, download the model now. It runs on this device and costs no credits.'),
  'cancel download': h('Cancel download', 'Stop downloading. Nothing is kept.'),
  'not now': h('Not now', 'Skip the download. Free practice still works.'),
  'device compatibility': h('Device compatibility', 'Whether this browser can run a model on its graphics chip or on the processor.'),
  // practice and reports
  'practise this call': h('Practise this call', 'Start a call from this scenario.'),
  'practise this scenario': h('Practise this scenario', 'Start a call from this scenario.'),
  'copy pitch': h('Copy pitch', 'Copy the pitch text to the clipboard.'),
  'make a thumbnail': h('Make a thumbnail', 'Send this pitch to the thumbnail maker as the text.'),
  'transfer script to teleprompter': h('Send to teleprompter', 'Open the script in the teleprompter so you can read it while you record.'),
  'see all': h('See all', 'Open the full list.'),
  'export everything (.json)': h('Export everything', 'Download all of your SmartSales data from this device as one file.'),
  'delete everything': h('Delete everything', 'Remove every call, recording and setting saved on this device. This cannot be undone.'),
  'reset progress': h('Reset progress', 'Clear your Academy progress on this device. This cannot be undone.'),
  'dismiss': h('Dismiss', 'Close this message.'),
  'cancel': h('Cancel', 'Close without changing anything.'),
  // UI_HELP_EXTRA: every other control in the studio
  'the library': h('The library', 'Browse industries, objections and scenarios, then rehearse one.'),
  'leave blank for a made-up one': h('Business name', 'Optional. Type the name of the business you are calling. Leave it blank and a made-up business is used.'),
  'customer voice': h('Customer voice', 'Choose the voice the customer speaks with. Preview it before a call.'),
  'default voice': h('Default voice', 'The customer voice used in new calls. Preview it with Test speaker.'),
  'animations': h('Animations', 'Follow your device setting, reduce motion, or allow motion in this studio.'),
  'reset filters': h('Reset filters', 'Clear every filter and show all scenarios again.'),
  'all screens': h('All screens', 'Open any screen of the hosted workspace, such as Team, Company or Account.'),
  'show studio menu': h('Show studio menu', 'Bring back the SmartSales AI sidebar next to the workspace.'),
  'hide studio menu': h('Hide studio menu', 'Give the hosted workspace the whole page. Show the menu again at any time.'),
  'fullscreen': h('Fullscreen', 'Fill the screen with the hosted workspace for longer calls.'),
  'exit fullscreen': h('Exit fullscreen', 'Leave fullscreen and return to the page.'),
  'reset preferences': h('Reset preferences', 'Put voice, microphone, difficulty and motion back to their defaults. Your calls are not touched.'),
  'read the customer': h('Read the customer', 'The customer reply appears as text only.'),
  'test microphone': h('Test microphone', 'Say something to check that your microphone is picked up before you start.'),
  'leave call': h('Leave call', 'Leave this call without scoring it. Nothing is saved.'),
  'your brief': h('Your brief', 'What you know about this customer before you speak: the situation and what to find out.'),
  'speak your reply': h('Speak your reply', 'Press and talk instead of typing. Your browser asks for microphone permission, and the audio stays on this device.'),
  'stop microphone': h('Stop microphone', 'Stop listening. What you said is added to your reply.'),
  'show hint': h('Show hint', 'See what is behind the objection and a good question to ask. It lowers nothing but your pride.'),
  'hide hint': h('Hide hint', 'Close the hint and carry on.'),
  'end call and score': h('End call and score', 'Finish the call and get your coaching report with a score and what to practise next.'),
  'transcript': h('Transcript', 'Read the full conversation, line by line.'),
  'download and load model': h('Download and load model', 'Download the model to this browser once. You are asked to confirm first, and it is kept for next time.'),
  'main objection': h('Main objection', 'The push-back the customer will lead with.'),
  'speak customer replies': h('Speak customer replies', 'Read the customer replies out loud with a voice from your browser.'),
  'back to free practice': h('Back to Free Practice', 'Leave the hosted workspace and return to scripted practice.'),
  'ai customers': h('AI customers', 'Home of the hosted workspace: start a new call and see where you stand.'),
  'prepare a call': h('Prepare a call', 'Write a rehearsal for a real meeting from an email, notes or a prospect sheet.'),
  'scenario library': h('Scenario library', 'The call scenarios saved in your workspace.'),
  'new scenario': h('New scenario', 'Write a new scenario for your business.'),
  'call history': h('Call history', 'Your past hosted calls and their debriefs.'),
  'hosted dashboard': h('Hosted dashboard', 'Scores, criteria and results by situation from your hosted calls.'),
  'call situations': h('Call situations', 'The catalogue of situations calls are drawn from.'),
  'scorecard': h('Scorecard', 'The criteria the coach grades your calls against.'),
  'my profile': h('My profile', 'Your profile in the hosted workspace.'),
  'start advanced ai': h('Start Advanced AI', 'Open the hosted workspace. It starts only now, and the first start can take a little while.'),
  'use my smartvideo openai key (settings)': h('Use my OpenAI key', 'Go to Settings to connect the OpenAI key you saved in SmartVideo API settings.'),
  'use my smartvideo openai key for advanced ai': h('Use my OpenAI key', 'Send your saved OpenAI key to your private workspace so Advanced AI can use it. You are asked to consent first.'),
  'copy script': h('Copy script', 'Copy the example script to the clipboard.'),
  'save my answer': h('Save my answer', 'Save your exercise answer on this device.'),
  'mark lesson complete': h('Mark lesson complete', 'Tick this lesson off. It counts towards your track.'),
  'next lesson': h('Next lesson', 'Open the next lesson in this track.'),
  'write your answer here. it saves when you leave the box': h('Exercise answer', 'Write your answer to the exercise. It saves when you leave the box.'),
  'name, buyer or pain point': h('Search scenarios', 'Type a name, a kind of buyer or a pain point to narrow the list.'),
  'view scenario': h('View scenario', 'Open this scenario to read it, then practise it.'),
  'all stages': h('Stage', 'Show scenarios for one stage of the call only.'),
  'download all as csv': h('Download all as CSV', 'Save every call as a spreadsheet file.'),
  'practise': h('Practise', 'Start a call that trains this skill.'),
  'choose a call': h('Choose a call', 'Pick a call to look at or compare.'),
  'load advanced ai results': h('Load Advanced AI results', 'Fetch your hosted call history. This starts the hosted workspace.'),
  'open hosted dashboard': h('Open hosted dashboard', 'Open your hosted scores and history. This starts the hosted workspace.'),
  'hosted call history': h('Hosted call history', 'Open the list of your hosted calls.'),
  'download transcript (.txt)': h('Download transcript', 'Save the conversation as a text file.'),
  'download pdf report': h('Download PDF report', 'Save a printable report of this call.'),
  'download csv': h('Download CSV', 'Save this call\'s figures as a spreadsheet file.'),
  'noise suppression': h('Noise suppression', 'Let your browser filter steady background noise out of your microphone.'),
  'echo cancellation': h('Echo cancellation', 'Stops the customer voice coming back into your microphone. Keep it on unless you use headphones.'),
  'auto gain': h('Auto gain', 'Let your browser level your volume automatically.'),
  'import export file': h('Import file', 'Restore SmartSales data from a file you exported before.'),
};

// Labels that carry a number or a date, matched by shape.
const PATTERNS = [
  [/^module \d+/i, h('Open lesson', 'Open this lesson to read it and do its exercise.')],
  [/^open module \d+/i, h('Open lesson', 'Open the Academy lesson that trains this skill.')],
  [/^(beginner|intermediate|advanced) ?[·:]/i, h('Track', 'Show the lessons in this track. The count is lessons you have completed.')],
  [/^evidence \(\d+\)/i, h('Evidence', 'The lines from your call behind this score.')],
  [/^(smollm2|qwen)/i, h('Model', 'Choose which model to download. Bigger models answer better and need more memory.')],
  [/^i allow smartvideo to send my saved openai key/i, h('Consent', 'Tick this to let SmartVideo pass your saved OpenAI key to your private workspace.')],
  [/^\d{1,2}\/\d{1,2}\/\d{4}/i, h('Choose a call', 'Pick one of your saved calls to read its evidence and transcript.')],
  [/^[a-z]{3} \d{1,2}, \d{4} ·/i, h('Choose a call', 'Pick a call to compare.')],
  [/^\$\d[\d,]*$/, h('Training deal size', 'A made-up deal size for practice. It becomes the customer\'s hidden budget. It is not a real price or a promised result.')],
  [/^training deal size/i, h('Training deal size', 'A made-up deal size for practice. It becomes the customer\'s hidden budget. It is not a real price or a promised result.')],
  [/^the offer:/i, h('The offer', 'What you are selling in this playbook scenario: the simulated price, what is included and what to say about results. Open it to read the details.')],
  [/^show the recommended rebuttal/i, h('Recommended rebuttal', 'One good answer to this objection. Try your own answer first: it is closed so it does not give the answer away.')],
  [/^(easy|medium|hard)\b/i, h('Difficulty', 'How guarded the customer is. Harder customers hold back their real budget.')],
];

// Controls with no useful label of their own, found by where they sit.
const STRUCTURE = [
  ['[data-section="knowledge-check"] button', h('Choose this answer', 'Pick the answer you think is right. You see at once whether it is.')],
  ['[data-practice-filter="objection"]', h('Filter by objection', 'Show only scenarios that start with this objection. Press it again to clear.')],
  ['[data-practice-filter="stage"]', h('Filter by stage', 'Show only scenarios for this stage of the call. Press it again to clear.')],
  ['[data-practice-filter="difficulty"]', h('Filter by level', 'Show only scenarios at this level. Press it again to clear.')],
  ['input[name="llm-model"]', h('Choose a model', 'Pick which model to download. Bigger models answer better and need more memory and a faster device.')],
];

const key = (label) => String(label || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[….]+$/, '').trim();

export function smartSalesHelp(label) {
  const k = key(label);
  if (!k) return null;
  if (k.length <= 80 && SMARTSALES_HELP[k]) return SMARTSALES_HELP[k];
  const hit = PATTERNS.find(([rx]) => rx.test(k));
  return hit ? hit[1] : null;
}

const CONTROLS = 'button, a[role="button"], select, input, textarea, [role="tab"], summary';

function labelsOf(node) {
  const own = (n) => (n?.textContent || '').trim();
  const wrap = node.closest('label');
  const span = wrap?.querySelector(':scope > span, :scope > div');
  return [node.getAttribute('aria-label'), node.tagName === 'BUTTON' || node.tagName === 'SUMMARY' || node.getAttribute('role') ? own(node) : '',
    node.getAttribute('placeholder'), own(span), own(wrap),
    node.tagName === 'SELECT' ? own(node.options && node.options[0]) : '',
    // a field is named by the label just before it; a button is named only by its own text
    node.matches('select, input, textarea') ? own(node.previousElementSibling) : ''];
}

/** Tag every control under `root` that has copy; leaves controls that already carry data-help-text alone. Returns how many were tagged. */
export function annotateSmartSalesHelp(root) {
  let tagged = 0;
  for (const node of root.querySelectorAll(CONTROLS)) {
    if (node.dataset.helpText) continue;
    const byPlace = STRUCTURE.find(([sel]) => node.matches(sel));
    if (byPlace) { node.dataset.helpName = byPlace[1].name; node.dataset.helpText = byPlace[1].text; tagged += 1; continue; }
    for (const label of labelsOf(node)) {
      const entry = smartSalesHelp(label);
      if (!entry) continue;
      node.dataset.helpName = entry.name;
      node.dataset.helpText = entry.text;
      tagged += 1;
      break;
    }
  }
  return tagged;
}

/** Keep a mounted studio annotated as React and the plain views add controls. Returns a stop function. */
export function watchSmartSalesHelp(root) {
  annotateSmartSalesHelp(root);
  if (typeof MutationObserver === 'undefined') return () => {};
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    (globalThis.requestAnimationFrame || ((f) => setTimeout(f, 50)))(() => { queued = false; annotateSmartSalesHelp(root); });
  });
  observer.observe(root, { childList: true, subtree: true });
  return () => observer.disconnect();
}
