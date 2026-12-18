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
};

const key = (label) => String(label || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[….]+$/, '').trim();

export function smartSalesHelp(label) {
  const k = key(label);
  return k && k.length <= 80 ? SMARTSALES_HELP[k] || null : null;
}

const CONTROLS = 'button, a[role="button"], select, input, textarea, [role="tab"], summary';

function labelsOf(node) {
  const own = (n) => (n?.textContent || '').trim();
  const wrap = node.closest('label');
  const span = wrap?.querySelector(':scope > span, :scope > div');
  return [node.getAttribute('aria-label'), node.tagName === 'BUTTON' || node.getAttribute('role') ? own(node) : '',
    node.getAttribute('placeholder'), own(span),
    // a field is named by the label just before it; a button is named only by its own text
    node.matches('select, input, textarea') ? own(node.previousElementSibling) : ''];
}

/** Tag every control under `root` that has copy; leaves controls that already carry data-help-text alone. Returns how many were tagged. */
export function annotateSmartSalesHelp(root) {
  let tagged = 0;
  for (const node of root.querySelectorAll(CONTROLS)) {
    if (node.dataset.helpText) continue;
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
