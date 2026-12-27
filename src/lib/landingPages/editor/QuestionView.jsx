/**
 * VP-064: one question over the video. Choice buttons (radio) or a short text box, an optional consent tick, Send and Skip.
 * The answer is turned into lead fields by buildAnswerLead (safe key, 500 characters, consent recorded) and sent through
 * `onSubmit`, which is the page's own lead path (handlers.onLead). Nothing the viewer types goes into an analytics event.
 */
import { useId, useState } from 'react';
import { buildAnswerLead } from '../enhance/interactive.js';

export function QuestionView({ cue, onSubmit, onClose, preview = false }) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const [value, setValue] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState({ status: 'idle', error: '' });
  const done = state.status === 'sent';
  const asCue = { ...cue, type: 'question' };
  const send = async (e) => {
    e.preventDefault();
    if (preview) { setState({ status: 'idle', error: 'Preview only: nothing is sent.' }); return; }
    const lead = buildAnswerLead(asCue, { answer: value, consent });
    if (lead.error) { setState({ status: 'idle', error: lead.error }); return; }
    setState({ status: 'sending', error: '' });
    const res = await onSubmit(lead.fields);
    if (res?.error) setState({ status: 'idle', error: typeof res.error === 'string' ? res.error : 'Your answer could not be sent. Please try again.' });
    else setState({ status: 'sent', error: '' });
  };
  return (
    <div className="pk-question" role="group" aria-label={cue.label} data-question={cue.id}>
      <h3 className="pk-iv-h">{cue.label}</h3>
      <form className="pk-question-form" onSubmit={send} noValidate>
        {cue.answer === 'choice' ? (
          <div className="pk-question-choices" role="radiogroup" aria-label={cue.label}>
            {(cue.choices || []).map((c) => (
              <label key={c} className="pk-question-choice"><input type="radio" name={`${uid}-a`} value={c} checked={value === c} disabled={done} onChange={() => setValue(c)} /><span>{c}</span></label>
            ))}
          </div>
        ) : cue.answer === 'none' ? null : (
          <label className="pk-field"><span className="pk-sr">Your answer</span><input type="text" name={`${uid}-a`} value={value} maxLength={500} placeholder="Your answer" disabled={done} autoComplete="off" onChange={(e) => setValue(e.target.value)} /></label>
        )}
        {cue.consent ? <label className="pk-question-consent"><input type="checkbox" name={`${uid}-c`} checked={consent} disabled={done} onChange={(e) => setConsent(e.target.checked)} /><span>{cue.consent}</span></label> : null}
        <div className="pk-question-row">
          {cue.answer === 'none' ? null : <button type="submit" className="pk-btn pk-btn--primary" disabled={done || state.status === 'sending'}>{done ? 'Sent' : 'Send answer'}</button>}
          <button type="button" className="pk-btn pk-btn--secondary" onClick={onClose}>{done || cue.answer === 'none' ? 'Keep watching' : 'Skip'}</button>
        </div>
        <p className="pk-status pk-question-status" role="status">{done ? 'Thanks, your answer was sent.' : state.error}</p>
      </form>
    </div>
  );
}
