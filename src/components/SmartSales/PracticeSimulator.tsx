'use client';

/**
 * SmartSales AI: the live scripted conversation. Runs entirely in the browser: the customer's lines come from the
 * branching dialogue engine (src/lib/smartsales/scenarios), so there is no network and no AI.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { startState, step, moodLabel, getObjection, outcomeLabel, STAGE_LABEL } from '../../lib/smartsales/scenarios';
import type { DialogueState, Scenario } from '../../lib/smartsales/scenarios';
import type { SessionTurn } from './CoachingEngine';
import { useVoice } from './VoiceProvider';
import { useSpeechRecognition } from './SpeechRecognition';

export interface SimulatorResult { turns: SessionTurn[]; state: DialogueState; startedAt: number }
export interface PracticeSimulatorProps {
  scenario: Scenario;
  onFinish: (result: SimulatorResult) => void;
  onCancel: () => void;
  voiceOn: boolean;
  onVoiceChange: (on: boolean) => void;
}

const speechMs = (text: string) => Math.max(800, Math.round((text.trim().split(/\s+/).length / 2.5) * 1000));
const MOOD_STYLE: Record<string, string> = { hostile: 'bg-ss-bad', guarded: 'bg-ss-warn', neutral: 'bg-ss-warn', warm: 'bg-ss-good', sold: 'bg-ss-good' };

export function PracticeSimulator({ scenario, onFinish, onCancel, voiceOn, onVoiceChange }: PracticeSimulatorProps) {
  const voice = useVoice();
  const sr = useSpeechRecognition({ lang: 'en-US' });
  const startedAt = useRef(Date.now());
  const now = () => Date.now() - startedAt.current;
  const [dialogue, setDialogue] = useState<DialogueState>(() => startState(scenario));
  const [turns, setTurns] = useState<SessionTurn[]>(() => [{ speaker: 'customer', text: scenario.openingLine, startMs: 0, endMs: speechMs(scenario.openingLine) }]);
  const [input, setInput] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const repStart = useRef<number | null>(null);
  const source = useRef<'typed' | 'voice'>('typed');
  const logRef = useRef<HTMLDivElement>(null);
  const spokenFor = useRef<string>('');
  const objection = getObjection(scenario.objectionId);

  // Speak the newest customer line. When it finishes, the measured end of the line replaces the estimate.
  const lastCustomer = turns.length ? turns[turns.length - 1] : null;
  useEffect(() => {
    if (!voiceOn || !lastCustomer || lastCustomer.speaker !== 'customer' || spokenFor.current === `${turns.length}`) return;
    spokenFor.current = `${turns.length}`;
    const idx = turns.length - 1;
    const began = now();
    Promise.resolve(voice.speak(lastCustomer.text, { interrupt: true }))
      .then(() => setTurns((t) => t.map((x, i) => (i === idx ? { ...x, startMs: began, endMs: Math.max(began + 300, now()) } : x))))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns.length, voiceOn]);

  useEffect(() => () => { try { voice.cancel(); } catch { /* ignore */ } try { sr.stop(); } catch { /* ignore */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight }); }, [turns.length]);

  // Words recognised from the microphone land in the reply box so the learner can fix them before sending.
  useEffect(() => {
    if (sr.finalText) {
      if (repStart.current == null) repStart.current = now();
      source.current = 'voice';
      setInput(sr.finalText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sr.finalText]);

  const ended = dialogue.ended;

  const send = useCallback(() => {
    const text = input.trim();
    if (!text || ended) return;
    try { sr.stop(); } catch { /* ignore */ }
    try { voice.cancel(); } catch { /* ignore */ }
    const end = now();
    const prevCustomer = [...turns].reverse().find((t) => t.speaker === 'customer');
    let start = repStart.current ?? Math.max(0, end - 1500);
    // Reading a line is not talking over it: only a rep who starts while the customer's voice is playing interrupts.
    if (!voiceOn && prevCustomer) start = Math.max(start, prevCustomer.endMs);
    if (end <= start) start = Math.max(0, end - 500);
    const res = step(scenario, dialogue, text, { now: end });
    const custStart = end + 300;
    const custTurn: SessionTurn = { speaker: 'customer', text: res.customerLine, startMs: custStart, endMs: custStart + speechMs(res.customerLine) };
    setTurns((t) => [...t, { speaker: 'rep', text, startMs: start, endMs: end, source: source.current }, custTurn]);
    setDialogue(res.state);
    setLastDelta(res.moodDelta);
    setInput('');
    setShowHint(false);
    repStart.current = null;
    source.current = 'typed';
    try { sr.reset(); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, ended, turns, dialogue, scenario, voiceOn]);

  const toggleMic = () => {
    if (sr.listening) { sr.stop(); return; }
    sr.reset();
    repStart.current = now();
    source.current = 'voice';
    sr.start();
  };

  const mood = dialogue.mood;
  const label = moodLabel(mood);
  const outcomeText = useMemo(() => {
    if (!ended) return '';
    if (scenario.playbook?.kind === 'gates') return `${outcomeLabel(scenario, dialogue.outcome)}.`;
    return dialogue.outcome === 'booked' ? 'Appointment booked.' : dialogue.outcome === 'followup' ? 'Follow-up agreed.' : 'The call was lost.';
  }, [ended, dialogue.outcome, scenario]);

  return (
    <section aria-label="Practice call" className="flex min-w-0 flex-col gap-3 text-ss-ink">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold">{scenario.persona.name}</h3>
          <p className="break-words text-sm text-ss-ink2">{scenario.persona.role}, {scenario.persona.businessName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-ss-ink2">
            <input type="checkbox" checked={voiceOn} onChange={(e) => onVoiceChange(e.target.checked)} className="h-4 w-4 accent-ss-action" />
            Customer voice
          </label>
          <button type="button" onClick={() => { try { voice.cancel(); } catch { /* ignore */ } onCancel(); }} className="rounded-full border border-ss-line2 px-3 py-1.5 text-xs font-bold text-ss-ink hover:border-ss-ink3">
            Leave call
          </button>
        </div>
      </header>

      <details className="rounded-xl border border-ss-line bg-ss-surface p-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ss-ink">Your brief</summary>
        <p className="mt-2 text-ss-ink2"><span className="font-semibold text-ss-ink">Situation:</span> {scenario.briefing.context}</p>
        <p className="mt-1 text-ss-ink2"><span className="font-semibold text-ss-ink">Your goal:</span> {scenario.briefing.goal}</p>
        {scenario.playbook ? <p className="mt-2 text-ss-ink2" data-testid="playbook-brief"><span className="font-semibold text-ss-ink">Scenario:</span> {scenario.playbook.name}. <span className="font-semibold text-ss-ink">You are speaking to:</span> {scenario.playbook.customerRole}.</p> : null}
        <p className="mt-2"><span className="font-semibold text-ss-ink">Stage:</span> <span className="text-ss-ink2">{STAGE_LABEL[scenario.stage]}</span></p>
        <div className="mt-2" data-testid="objectives">
          <p className="font-semibold text-ss-ink">Three things to achieve on this call</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-ss-ink2">
            {scenario.objectives.map((o) => <li key={o.id}><span className="font-medium text-ss-ink">{o.label}</span><span className="block text-xs text-ss-ink3">{o.measure}</span></li>)}
          </ol>
        </div>
        <p className="mt-2 text-xs text-ss-ink3">Simulated training material. The customer, the budget and the prices are made up for practice. Not a real business.</p>
      </details>

      <div className="flex flex-col gap-1" data-testid="mood">
        <div className="flex items-center justify-between text-xs text-ss-ink2">
          <span>Customer mood: <strong className="capitalize text-ss-ink">{label}</strong></span>
          <span className="tabular-nums">{mood}/100{lastDelta ? <span className={lastDelta > 0 ? 'ml-1 text-ss-good' : 'ml-1 text-ss-bad'}>({lastDelta > 0 ? '+' : ''}{lastDelta})</span> : null}</span>
        </div>
        <div role="progressbar" aria-label="Customer mood" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mood} aria-valuetext={`${label}, ${mood} out of 100`} className="h-2.5 w-full overflow-hidden rounded-full bg-ss-sunken">
          <div className={`h-full rounded-full transition-[width] duration-300 ${MOOD_STYLE[label]}`} style={{ width: `${mood}%` }} />
        </div>
      </div>

      <div ref={logRef} role="log" aria-live="polite" aria-label="Conversation" className="flex max-h-[45vh] min-h-[10rem] min-w-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-ss-line bg-ss-surface p-3">
        {turns.map((t, i) => (
          <div key={i} className={`max-w-[90%] break-words rounded-2xl px-3 py-2 text-sm leading-relaxed sm:max-w-[80%] ${t.speaker === 'rep' ? 'self-end bg-ss-action/20 text-ss-ink' : 'self-start bg-ss-sunken text-ss-ink'}`}>
            <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-ss-ink3">{t.speaker === 'rep' ? 'You' : scenario.persona.name.split(' ')[0]}</span>
            {t.text}
          </div>
        ))}
        {voice.speaking ? <p className="self-start text-xs text-ss-ink3">{scenario.persona.name.split(' ')[0]} is speaking…</p> : null}
      </div>

      {ended ? (
        <div role="status" className="flex flex-col gap-2 rounded-2xl border border-ss-action/50 bg-ss-action/10 p-4">
          <p className="font-bold">{outcomeText}</p>
          <button type="button" onClick={() => onFinish({ turns, state: dialogue, startedAt: startedAt.current })} className="self-start rounded-full bg-ss-action px-4 py-2 text-sm font-bold text-white hover:opacity-90">
            See my coaching report
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor="smartsales-reply" className="text-xs font-semibold text-ss-ink2">Your reply</label>
          <textarea
            id="smartsales-reply"
            rows={3}
            value={input}
            onChange={(e) => { if (repStart.current == null && e.target.value) repStart.current = now(); setInput(e.target.value); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Type what you would say, or press the microphone and speak"
            className="w-full resize-y rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm text-ss-ink placeholder:text-ss-ink3 focus:border-ss-action focus:outline-none"
          />
          {sr.interim ? <p className="text-xs italic text-ss-ink3" aria-live="polite">Hearing: {sr.interim}</p> : null}
          {sr.error ? <p role="alert" className="text-xs text-ss-bad">{String(sr.error)}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={send} disabled={!input.trim()} className="rounded-full bg-ss-action px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">Send reply</button>
            {sr.supported ? (
              <button type="button" onClick={toggleMic} aria-pressed={sr.listening} className={`rounded-full border px-4 py-2 text-sm font-bold ${sr.listening ? 'border-ss-bad bg-ss-bad/15 text-ss-bad' : 'border-ss-line2 text-ss-ink hover:border-ss-ink3'}`}>
                {sr.listening ? 'Stop microphone' : 'Speak your reply'}
              </button>
            ) : <span className="text-xs text-ss-ink3">Voice input is not available in this browser. Typing works everywhere.</span>}
            <button type="button" onClick={() => setShowHint((s) => !s)} aria-expanded={showHint} className="rounded-full border border-ss-line px-3 py-2 text-xs font-bold text-ss-ink2 hover:border-ss-ink3">{showHint ? 'Hide hint' : 'Show hint'}</button>
            <button type="button" onClick={() => onFinish({ turns, state: { ...dialogue, ended: true, outcome: dialogue.outcome || 'lost' }, startedAt: startedAt.current })} className="ml-auto rounded-full border border-ss-line px-3 py-2 text-xs font-bold text-ss-ink2 hover:border-ss-ink3">End call and score</button>
          </div>
          {showHint && objection ? (
            <div className="rounded-xl border border-ss-line bg-ss-surface p-3 text-sm text-ss-ink2">
              <p><span className="font-semibold text-ss-ink">What is behind it:</span> {objection.why}</p>
              <p className="mt-1"><span className="font-semibold text-ss-ink">A good question to ask:</span> {objection.question}</p>
              {objection.questions.length > 1 ? (
                <ul className="mt-1 list-disc pl-5 text-xs text-ss-ink3" data-testid="hint-other-questions">
                  {objection.questions.filter((q) => q !== objection.question).map((q) => <li key={q}>{q}</li>)}
                </ul>
              ) : null}
              <details className="mt-2 rounded-lg border border-ss-line p-2" data-testid="hint-rebuttal">
                <summary className="cursor-pointer text-xs font-semibold text-ss-ink">Show the recommended rebuttal (try your own answer first)</summary>
                <p className="mt-1">{objection.rebuttal}</p>
              </details>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

export default PracticeSimulator;
