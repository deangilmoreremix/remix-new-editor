'use client';

/**
 * SmartSales AI: the live scripted conversation. Runs entirely in the browser: the customer's lines come from the
 * branching dialogue engine (src/lib/smartsales/scenarios), so there is no network and no AI.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { startState, step, moodLabel, getObjection } from '../../lib/smartsales/scenarios';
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
const MOOD_STYLE: Record<string, string> = { hostile: 'bg-red-500', guarded: 'bg-orange-400', neutral: 'bg-yellow-400', warm: 'bg-lime-400', sold: 'bg-emerald-400' };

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
    return dialogue.outcome === 'booked' ? 'Appointment booked.' : dialogue.outcome === 'followup' ? 'Follow-up agreed.' : 'The call was lost.';
  }, [ended, dialogue.outcome]);

  return (
    <section aria-label="Practice call" className="flex min-w-0 flex-col gap-3 text-white">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold">{scenario.persona.name}</h3>
          <p className="break-words text-sm text-white/60">{scenario.persona.role}, {scenario.persona.businessName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-white/70">
            <input type="checkbox" checked={voiceOn} onChange={(e) => onVoiceChange(e.target.checked)} className="h-4 w-4 accent-[#8b7bff]" />
            Customer voice
          </label>
          <button type="button" onClick={() => { try { voice.cancel(); } catch { /* ignore */ } onCancel(); }} className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold text-white/80 hover:border-white/40">
            Leave call
          </button>
        </div>
      </header>

      <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
        <summary className="cursor-pointer font-semibold text-white/80">Your brief</summary>
        <p className="mt-2 text-white/70"><span className="font-semibold text-white/85">Situation:</span> {scenario.briefing.context}</p>
        <p className="mt-1 text-white/70"><span className="font-semibold text-white/85">Your goal:</span> {scenario.briefing.goal}</p>
        <p className="mt-2 text-xs text-white/45">Simulated customer. Not a real business.</p>
      </details>

      <div className="flex flex-col gap-1" data-testid="mood">
        <div className="flex items-center justify-between text-xs text-white/60">
          <span>Customer mood: <strong className="capitalize text-white/85">{label}</strong></span>
          <span className="tabular-nums">{mood}/100{lastDelta ? <span className={lastDelta > 0 ? 'ml-1 text-emerald-300' : 'ml-1 text-red-300'}>({lastDelta > 0 ? '+' : ''}{lastDelta})</span> : null}</span>
        </div>
        <div role="progressbar" aria-label="Customer mood" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mood} aria-valuetext={`${label}, ${mood} out of 100`} className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-[width] duration-300 ${MOOD_STYLE[label]}`} style={{ width: `${mood}%` }} />
        </div>
      </div>

      <div ref={logRef} role="log" aria-live="polite" aria-label="Conversation" className="flex max-h-[45vh] min-h-[10rem] min-w-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        {turns.map((t, i) => (
          <div key={i} className={`max-w-[90%] break-words rounded-2xl px-3 py-2 text-sm leading-relaxed sm:max-w-[80%] ${t.speaker === 'rep' ? 'self-end bg-primary/20 text-white' : 'self-start bg-white/10 text-white/90'}`}>
            <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-white/45">{t.speaker === 'rep' ? 'You' : scenario.persona.name.split(' ')[0]}</span>
            {t.text}
          </div>
        ))}
        {voice.speaking ? <p className="self-start text-xs text-white/45">{scenario.persona.name.split(' ')[0]} is speaking…</p> : null}
      </div>

      {ended ? (
        <div role="status" className="flex flex-col gap-2 rounded-2xl border border-primary/50 bg-primary/10 p-4">
          <p className="font-bold">{outcomeText}</p>
          <button type="button" onClick={() => onFinish({ turns, state: dialogue, startedAt: startedAt.current })} className="self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-black hover:opacity-90">
            See my coaching report
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor="smartsales-reply" className="text-xs font-semibold text-white/70">Your reply</label>
          <textarea
            id="smartsales-reply"
            rows={3}
            value={input}
            onChange={(e) => { if (repStart.current == null && e.target.value) repStart.current = now(); setInput(e.target.value); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Type what you would say, or press the microphone and speak"
            className="w-full resize-y rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm text-white placeholder:text-white/35 focus:border-primary focus:outline-none"
          />
          {sr.interim ? <p className="text-xs italic text-white/50" aria-live="polite">Hearing: {sr.interim}</p> : null}
          {sr.error ? <p role="alert" className="text-xs text-red-300">{String(sr.error)}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={send} disabled={!input.trim()} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-black hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">Send reply</button>
            {sr.supported ? (
              <button type="button" onClick={toggleMic} aria-pressed={sr.listening} className={`rounded-full border px-4 py-2 text-sm font-bold ${sr.listening ? 'border-red-400 bg-red-400/15 text-red-200' : 'border-white/20 text-white/80 hover:border-white/40'}`}>
                {sr.listening ? 'Stop microphone' : 'Speak your reply'}
              </button>
            ) : <span className="text-xs text-white/45">Voice input is not available in this browser. Typing works everywhere.</span>}
            <button type="button" onClick={() => setShowHint((s) => !s)} aria-expanded={showHint} className="rounded-full border border-white/15 px-3 py-2 text-xs font-bold text-white/70 hover:border-white/35">{showHint ? 'Hide hint' : 'Show hint'}</button>
            <button type="button" onClick={() => onFinish({ turns, state: { ...dialogue, ended: true, outcome: dialogue.outcome || 'lost' }, startedAt: startedAt.current })} className="ml-auto rounded-full border border-white/15 px-3 py-2 text-xs font-bold text-white/70 hover:border-white/35">End call and score</button>
          </div>
          {showHint && objection ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm text-white/75">
              <p><span className="font-semibold text-white/90">What is behind it:</span> {objection.why}</p>
              <p className="mt-1"><span className="font-semibold text-white/90">A good question to ask:</span> {objection.question}</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

export default PracticeSimulator;
