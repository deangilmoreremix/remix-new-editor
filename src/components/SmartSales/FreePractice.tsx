'use client';

/**
 * SmartSales AI: Free Practice. A scripted, branching customer conversation that runs entirely in the browser.
 * Zero network, no AI. Scoring and coaching are computed locally and saved on this device under the signed-in customer.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SmartSalesPreferences } from '../../lib/smartsales/preferences';
import { INDUSTRIES, OBJECTIONS } from '../../data/smartsales/industries.js';
import { LESSONS } from '../../data/smartsales/lessons.js';
import { buildScenario, scoreOutcome, DIFFICULTIES, getIndustry, getObjection } from '../../lib/smartsales/scenarios';
import type { Difficulty, Scenario } from '../../lib/smartsales/scenarios';
import { METRIC_IDS, formatTime, type CoachingReport } from './CoachingEngine';
import { PracticeSimulator, type SimulatorResult } from './PracticeSimulator';
import { AudioRecorder } from './AudioRecorder';
import { VoiceProvider, useVoice, useVoiceOptional } from './VoiceProvider';
import { ScoreBar } from './charts';
import { newSessionId, saveFinishedSession } from './sessionData';
import { useSmartSalesStorage } from './useSmartSalesStorage';

export interface FreePracticeContext { industryId?: string; objectionId?: string; difficulty?: string; lessonId?: string; businessName?: string; source?: string }
export interface FreePracticeProps {
  customerId: string;
  context?: FreePracticeContext;
  /** The customer's saved preferences: the default difficulty, whether the customer speaks aloud and which voice. */
  preferences?: SmartSalesPreferences;
}

interface LessonLite { id: string; title: string; script: string; evaluation: string[]; practice: { industry: string; objection: string; difficulty: string } }
const LESSON_LIST = LESSONS as unknown as LessonLite[];
const IND = INDUSTRIES as unknown as Array<{ id: string; name: string }>;
const OBJ = OBJECTIONS as unknown as Array<{ id: string; label: string }>;
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function toDifficulty(v?: string): Difficulty {
  if (v === 'beginner') return 'easy';
  if (v === 'intermediate') return 'medium';
  if (v === 'advanced') return 'hard';
  return DIFFICULTIES.includes(v as Difficulty) ? (v as Difficulty) : 'medium';
}

type Phase = 'setup' | 'call' | 'report';
interface Finished { report: CoachingReport; result: SimulatorResult; score: number; reasons: string[]; saved: boolean; saveError: string | null }

const selectCls = 'w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm text-white focus:border-primary focus:outline-none';

/** Works with or without an ambient <VoiceProvider>: when the page has none, the call supplies its own. */
export function FreePractice(props: FreePracticeProps) {
  const ambient = useVoiceOptional();
  const inner = <FreePracticeInner {...props} />;
  return ambient ? inner : <VoiceProvider>{inner}</VoiceProvider>;
}

function FreePracticeInner({ customerId, context, preferences }: FreePracticeProps) {
  const { storage, error: storageError } = useSmartSalesStorage(customerId);
  const voice = useVoice();
  const initial = useMemo(() => {
    const lesson = LESSON_LIST.find((l) => l.id === context?.lessonId);
    return {
      industryId: getIndustry(context?.industryId || '') ? (context?.industryId as string) : lesson?.practice.industry || IND[0].id,
      objectionId: getObjection(context?.objectionId || '') ? (context?.objectionId as string) : lesson?.practice.objection || OBJ[0].id,
      difficulty: toDifficulty(context?.difficulty || lesson?.practice.difficulty),
      businessName: context?.businessName || '',
      lessonId: lesson?.id,
    };
  }, [context?.industryId, context?.objectionId, context?.difficulty, context?.lessonId, context?.businessName]);
  const [industryId, setIndustryId] = useState(initial.industryId);
  const [objectionId, setObjectionId] = useState(initial.objectionId);
  const explicitDifficulty = Boolean(context?.difficulty || LESSON_LIST.find((l) => l.id === context?.lessonId));
  const [difficulty, setDifficulty] = useState<Difficulty>(explicitDifficulty || !preferences ? initial.difficulty : preferences.difficulty);
  const [businessName, setBusinessName] = useState(initial.businessName);
  const [lessonId, setLessonId] = useState<string | undefined>(initial.lessonId);
  const [phase, setPhase] = useState<Phase>('setup');
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [voiceOn, setVoiceOn] = useState(preferences?.speechMode === 'voice');
  const [finished, setFinished] = useState<Finished | null>(null);
  const sessionId = useRef<string>('');
  const recording = useRef<Blob | null>(null);

  // A new request from the Academy or Library (different context) refills the form.
  const ctxKey = `${initial.industryId}|${initial.objectionId}|${initial.difficulty}|${initial.lessonId}|${initial.businessName}`;
  const seenCtx = useRef(ctxKey);
  if (seenCtx.current !== ctxKey) {
    seenCtx.current = ctxKey;
    setIndustryId(initial.industryId); setObjectionId(initial.objectionId); setDifficulty(initial.difficulty);
    setBusinessName(initial.businessName); setLessonId(initial.lessonId);
  }

  // Saved preferences (they arrive asynchronously): the default difficulty when nothing else chose one, the speech mode and the voice.
  const prefDifficulty = preferences?.difficulty, prefSpeech = preferences?.speechMode, prefVoice = preferences?.voiceId;
  useEffect(() => { if (!explicitDifficulty && prefDifficulty) setDifficulty(prefDifficulty); }, [prefDifficulty, explicitDifficulty]);
  useEffect(() => { if (prefSpeech) setVoiceOn(prefSpeech === 'voice'); }, [prefSpeech]);
  useEffect(() => { if (prefVoice) voice.setVoiceId(prefVoice); }, [prefVoice]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    sessionId.current = newSessionId();
    recording.current = null;
    setScenario(buildScenario({ industryId, objectionId, difficulty, businessName }));
    setFinished(null);
    setPhase('call');
  };

  const onRecorded = useCallback((arg: unknown) => {
    const blob = arg instanceof Blob ? arg : (arg as { blob?: Blob } | null)?.blob;
    if (blob) recording.current = blob;
  }, []);

  const finish = useCallback(async (result: SimulatorResult) => {
    if (!scenario) return;
    const lesson = LESSON_LIST.find((l) => l.id === lessonId);
    const { score, reasons } = scoreOutcome(scenario, result.state);
    let saved = false, saveError: string | null = null;
    let report: CoachingReport | null = null;
    const meta = {
      id: sessionId.current, startedAt: result.startedAt, mode: 'free', industryId: scenario.industryId, industryName: scenario.industryName,
      objectionId: scenario.objectionId, difficulty: scenario.difficulty, lessonId, businessName: scenario.persona.businessName,
      customerName: scenario.persona.name, outcome: result.state.outcome || 'lost',
    };
    const coach = { customerName: scenario.persona.name, businessName: scenario.persona.businessName, script: lesson?.script, evaluation: lesson?.evaluation };
    if (storage) {
      try {
        const out = await saveFinishedSession(storage, meta, result.turns, coach);
        report = out.score.report;
        if (recording.current) await storage.saveRecording(meta.id, recording.current);
        saved = true;
      } catch (e) { saveError = e instanceof Error ? e.message : 'Could not save this session.'; }
    }
    if (!report) {
      const { analyzeSession } = await import('./CoachingEngine');
      report = analyzeSession({ ...coach, turns: result.turns });
      saveError = saveError || storageError || 'Not saved: no signed-in storage.';
    }
    setFinished({ report, result, score, reasons, saved, saveError });
    setPhase('report');
  }, [scenario, storage, storageError, lessonId]);

  const industryObjections = useMemo(() => {
    const ind = getIndustry(industryId) as { objections?: string[] } | null;
    return new Set(ind?.objections || []);
  }, [industryId]);

  if (phase === 'call' && scenario) {
    return (
      <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 p-3 sm:p-6">
        <AudioRecorder onRecorded={onRecorded} persistence={storage ? storage.persistenceAdapter(sessionId.current) : undefined} />
        <PracticeSimulator scenario={scenario} voiceOn={voiceOn} onVoiceChange={setVoiceOn} onCancel={() => setPhase('setup')} onFinish={finish} />
      </div>
    );
  }

  if (phase === 'report' && finished && scenario) {
    return <Report finished={finished} scenario={scenario} onAgain={start} onSetup={() => setPhase('setup')} />;
  }

  const lesson = LESSON_LIST.find((l) => l.id === lessonId);
  return (
    <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 p-3 text-white sm:p-6">
      <header>
        <h2 className="text-xl font-bold sm:text-2xl">Free Practice</h2>
        <p className="mt-1 text-sm text-white/60">Talk to a simulated customer. They react to what you actually say. It runs on this device: no cost, nothing is sent anywhere.</p>
      </header>
      {lesson ? <p className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-white/85">Practising Academy module: <strong>{lesson.title}</strong>. Your call will be graded on that lesson&apos;s objectives.</p> : null}
      {storageError ? <p role="alert" className="rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-3 py-2 text-sm text-yellow-100">{storageError}</p> : null}
      <form className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); start(); }}>
        <div>
          <label htmlFor="fp-industry" className="mb-1 block text-xs font-semibold text-white/70">Industry</label>
          <select id="fp-industry" value={industryId} onChange={(e) => setIndustryId(e.target.value)} className={selectCls}>
            {IND.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="fp-objection" className="mb-1 block text-xs font-semibold text-white/70">Objection</label>
          <select id="fp-objection" value={objectionId} onChange={(e) => setObjectionId(e.target.value)} className={selectCls}>
            {OBJ.map((o) => <option key={o.id} value={o.id}>{o.label}{industryObjections.has(o.id) ? ' (common here)' : ''}</option>)}
          </select>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-xs font-semibold text-white/70">Difficulty</legend>
          <div className="flex flex-wrap gap-2">
            {DIFFICULTIES.map((d) => (
              <label key={d} className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold ${difficulty === d ? 'border-primary bg-primary/15 text-primary' : 'border-white/15 text-white/70'}`}>
                <input type="radio" name="fp-difficulty" value={d} checked={difficulty === d} onChange={() => setDifficulty(d)} className="sr-only" />
                {DIFF_LABEL[d]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sm:col-span-2">
          <label htmlFor="fp-business" className="mb-1 block text-xs font-semibold text-white/70">Their business name (optional)</label>
          <input id="fp-business" value={businessName} maxLength={80} onChange={(e) => setBusinessName(e.target.value)} placeholder="Leave blank for a made-up one" className={selectCls} />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-black hover:opacity-90">Start call</button>
          <label className="flex items-center gap-2 text-sm text-white/70">
            <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} className="h-4 w-4 accent-[#8b7bff]" />
            Customer speaks aloud
          </label>
        </div>
      </form>
    </div>
  );
}

function Report({ finished, scenario, onAgain, onSetup }: { finished: Finished; scenario: Scenario; onAgain: () => void; onSetup: () => void }) {
  const { report, result, score, reasons } = finished;
  const o = result.state.outcome;
  const outcomeLabel = o === 'booked' ? 'Appointment booked' : o === 'followup' ? 'Follow-up agreed' : 'Call lost';
  return (
    <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 p-3 text-white sm:p-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-xl font-bold sm:text-2xl">Coaching report</h2>
        <p className="text-sm text-white/60">{scenario.industryName}, {scenario.persona.name} at {scenario.persona.businessName}. {DIFF_LABEL[scenario.difficulty]}. Call length {formatTime(report.durationMs)}.</p>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-xs uppercase tracking-wide text-white/45">Outcome</p><p className="mt-1 text-lg font-bold">{outcomeLabel}</p></div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-xs uppercase tracking-wide text-white/45">Call score</p><p className="mt-1 text-lg font-bold tabular-nums">{score}/100</p></div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-xs uppercase tracking-wide text-white/45">Skills score</p><p className="mt-1 text-lg font-bold tabular-nums">{report.overall}/100</p></div>
      </div>
      <p role="status" className={`text-xs ${finished.saved ? 'text-emerald-300' : 'text-yellow-200'}`}>{finished.saved ? 'Saved to this device. Find it under Progress.' : finished.saveError}</p>
      <section aria-label="Why this score" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 className="text-sm font-bold text-primary">How the call went</h3>
        <ul className="mt-2 list-disc pl-5 text-sm text-white/80">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </section>
      <section aria-label="What the customer was hiding" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/80">
        <h3 className="text-sm font-bold text-primary">What the customer was really thinking</h3>
        <p className="mt-2"><span className="font-semibold text-white/90">They said:</span> {scenario.hidden.statedObjection}</p>
        <p className="mt-1"><span className="font-semibold text-white/90">The real reason:</span> {scenario.hidden.realReason}</p>
        <p className="mt-1"><span className="font-semibold text-white/90">Budget they would approve:</span> {scenario.hidden.budgetText}</p>
        <p className="mt-1"><span className="font-semibold text-white/90">What gets a yes:</span> {scenario.hidden.whatGetsYes}</p>
      </section>
      {report.strengths.length || report.improvements.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/5 p-4"><h3 className="text-sm font-bold text-emerald-300">Strengths</h3><ul className="mt-2 list-disc pl-5 text-sm text-white/80">{report.strengths.map((s) => <li key={s}>{s}</li>)}</ul></section>
          <section className="rounded-2xl border border-orange-400/30 bg-orange-400/5 p-4"><h3 className="text-sm font-bold text-orange-300">Work on next</h3><ul className="mt-2 list-disc pl-5 text-sm text-white/80">{report.improvements.map((s) => <li key={s}>{s}</li>)}</ul></section>
        </div>
      ) : null}
      <section aria-label="Skill scores" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 className="text-sm font-bold text-primary">Every skill, with the evidence</h3>
        <p className="mt-1 text-xs text-white/50">Measured = counted exactly from your transcript or timing. Estimated = a keyword check that can miss unusual wording.</p>
        <ul className="mt-3 flex flex-col gap-3">
          {METRIC_IDS.map((id) => {
            const m = report.metrics[id];
            return (
              <li key={id} className="min-w-0">
                <ScoreBar label={m.label} value={m.score} note={m.basis} />
                <p className="mt-1 break-words text-xs text-white/65">{m.feedback}</p>
                {m.evidence.length ? (
                  <details className="mt-1 text-xs text-white/55">
                    <summary className="cursor-pointer">Evidence ({m.evidence.length})</summary>
                    <ul className="mt-1 list-disc pl-5">{m.evidence.slice(0, 6).map((e, i) => <li key={i} className="break-words">&ldquo;{e.quote}&rdquo; at {formatTime(e.atMs)}</li>)}</ul>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onAgain} className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-black hover:opacity-90">Try this scenario again</button>
        <button type="button" onClick={onSetup} className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold text-white/80 hover:border-white/40">Choose another scenario</button>
      </div>
    </div>
  );
}

export default FreePractice;
