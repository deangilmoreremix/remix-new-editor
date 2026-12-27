'use client';

/**
 * SmartSales AI: Free Practice. A scripted, branching customer conversation that runs entirely in the browser.
 * Zero network, no AI. Scoring and coaching are computed locally and saved on this device under the signed-in customer.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SmartSalesPreferences } from '../../lib/smartsales/preferences';
import { INDUSTRIES, OBJECTIONS } from '../../data/smartsales/industries.js';
import { LESSONS } from '../../data/smartsales/lessons.js';
import { buildScenario, buildPlaybookScenario, getSalesScenario, outcomeLabel, scoreOutcome, scenarioScorecard, assessObjectives, DIFFICULTIES, getIndustry, getObjection, STAGE_LABEL } from '../../lib/smartsales/scenarios';
import { ScenarioPicker, NO_SCENARIO } from './ScenarioPicker';
import type { Difficulty, Scenario } from '../../lib/smartsales/scenarios';
import { METRIC_IDS, formatTime, type CoachingReport } from './CoachingEngine';
import { PracticeSimulator, type SimulatorResult } from './PracticeSimulator';
import { AudioRecorder } from './AudioRecorder';
import { VoiceProvider, useVoice, useVoiceOptional } from './VoiceProvider';
import { Phone } from 'lucide-react';
import { LatestCalls, MayComeUp, WhereYouStand, scoreTone, stamp } from './PracticeHome';
import { newSessionId, saveFinishedSession } from './sessionData';
import { useSessionRecords, useSmartSalesStorage } from './useSmartSalesStorage';

export interface FreePracticeContext { industryId?: string; objectionId?: string; difficulty?: string; lessonId?: string; businessName?: string; source?: string; playbookId?: string; dealValue?: string | number }
export interface FreePracticeProps {
  customerId: string;
  context?: FreePracticeContext;
  /** The customer's saved preferences: the default difficulty, whether the customer speaks aloud and which voice. */
  preferences?: SmartSalesPreferences;
  /** Optional shortcuts from the home screen to the Progress and Library tabs. */
  onOpenProgress?: () => void;
  onOpenLibrary?: () => void;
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

const selectCls = 'w-full rounded-lg border border-ss-line2 bg-ss-surface px-3 py-2.5 text-sm text-ss-ink focus:border-ss-action focus:outline-none focus:ring-1 focus:ring-ss-action';

/** Works with or without an ambient <VoiceProvider>: when the page has none, the call supplies its own. */
export function FreePractice(props: FreePracticeProps) {
  const ambient = useVoiceOptional();
  const inner = <FreePracticeInner {...props} />;
  return ambient ? inner : <VoiceProvider>{inner}</VoiceProvider>;
}

function FreePracticeInner({ customerId, context, preferences, onOpenProgress, onOpenLibrary }: FreePracticeProps) {
  const { storage, error: storageError } = useSmartSalesStorage(customerId);
  const { records, reload: reloadRecords } = useSessionRecords(storage);
  const voice = useVoice();
  const initial = useMemo(() => {
    const lesson = LESSON_LIST.find((l) => l.id === context?.lessonId);
    return {
      industryId: getIndustry(context?.industryId || '') ? (context?.industryId as string) : lesson?.practice.industry || IND[0].id,
      objectionId: getObjection(context?.objectionId || '') ? (context?.objectionId as string) : lesson?.practice.objection || OBJ[0].id,
      difficulty: toDifficulty(context?.difficulty || lesson?.practice.difficulty),
      businessName: context?.businessName || '',
      playbookId: getSalesScenario(context?.playbookId || '') ? (context?.playbookId as string) : NO_SCENARIO,
      dealValue: Number(context?.dealValue) > 0 ? Number(context?.dealValue) : null,
      lessonId: lesson?.id,
    };
  }, [context?.industryId, context?.objectionId, context?.difficulty, context?.lessonId, context?.businessName, context?.playbookId, context?.dealValue]);
  const [industryId, setIndustryId] = useState(initial.industryId);
  const [objectionId, setObjectionId] = useState(initial.objectionId);
  const explicitDifficulty = Boolean(context?.difficulty || LESSON_LIST.find((l) => l.id === context?.lessonId));
  const [difficulty, setDifficulty] = useState<Difficulty>(explicitDifficulty || !preferences ? initial.difficulty : preferences.difficulty);
  const [businessName, setBusinessName] = useState(initial.businessName);
  const [lessonId, setLessonId] = useState<string | undefined>(initial.lessonId);
  const [playbookId, setPlaybookId] = useState<string>(initial.playbookId);
  const [dealValue, setDealValue] = useState<number | null>(initial.dealValue);
  const [phase, setPhase] = useState<Phase>('setup');
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [voiceOn, setVoiceOn] = useState(preferences?.speechMode === 'voice');
  const [finished, setFinished] = useState<Finished | null>(null);
  const sessionId = useRef<string>('');
  const recording = useRef<Blob | null>(null);

  // A new request from the Academy or Library (different context) refills the form.
  const ctxKey = `${initial.industryId}|${initial.objectionId}|${initial.difficulty}|${initial.lessonId}|${initial.businessName}|${initial.playbookId}|${initial.dealValue}`;
  const seenCtx = useRef(ctxKey);
  if (seenCtx.current !== ctxKey) {
    seenCtx.current = ctxKey;
    setIndustryId(initial.industryId); setObjectionId(initial.objectionId); setDifficulty(initial.difficulty);
    setBusinessName(initial.businessName); setLessonId(initial.lessonId); setPlaybookId(initial.playbookId); setDealValue(initial.dealValue);
    // A finished call's report must not hide the new request: go back to the form it just refilled. A call in progress is left alone.
    if (phase === 'report') setPhase('setup');
  }

  // Saved preferences (they arrive asynchronously): the default difficulty when nothing else chose one, the speech mode and the voice.
  const prefDifficulty = preferences?.difficulty, prefSpeech = preferences?.speechMode, prefVoice = preferences?.voiceId;
  useEffect(() => { if (!explicitDifficulty && prefDifficulty) setDifficulty(prefDifficulty); }, [prefDifficulty, explicitDifficulty]);
  useEffect(() => { if (prefSpeech) setVoiceOn(prefSpeech === 'voice'); }, [prefSpeech]);
  useEffect(() => { if (prefVoice) voice.setVoiceId(prefVoice); }, [prefVoice]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    sessionId.current = newSessionId();
    recording.current = null;
    setScenario(playbookId
      ? buildPlaybookScenario({ scenarioId: playbookId, industryId, objectionId, difficulty, businessName, dealValue: dealValue ?? undefined })
      : buildScenario({ industryId, objectionId, difficulty, businessName }));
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
      // Optional, so sessions saved before the objectives existed still load.
      playbookId: scenario.playbook?.id, playbookName: scenario.playbook?.name, dealValue: scenario.playbook?.dealValue?.amount,
      stage: scenario.stage, objectivesMet: assessObjectives(scenario, result.state).filter((o) => o.met).length, objectivesTotal: scenario.objectives.length,
    };
    const coach = { customerName: scenario.persona.name, businessName: scenario.persona.businessName, script: lesson?.script, evaluation: [...(scenario.playbook?.evaluation || []), ...(lesson?.evaluation || [])] };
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

  // A call that just finished is in the list when the customer comes back to the home screen.
  useEffect(() => { if (phase === 'setup') reloadRecords(); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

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
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-10 p-4 text-ss-ink sm:p-8 lg:px-12 lg:py-12">
      <header>
        <p className="text-[15px] text-ss-ink3">Free Practice</p>
        <h2 className="ss-display mt-2 text-4xl font-bold leading-none sm:text-5xl">Ready for a call?</h2>
        <p className="mt-3 max-w-2xl text-[15px] text-ss-ink2">Talk to a simulated customer. They react to what you actually say. It runs on this device: no cost, nothing is sent anywhere.</p>
      </header>
      <details open={records.length === 0} className="ss-card -mt-4 p-5 text-ss-ink sm:p-6" data-help-name="How Free Practice works" data-help-text="Five steps from choosing a scenario to reading your coaching report.">
        <summary className="cursor-pointer text-[15px] font-semibold text-ss-brandtext">How this works: five steps</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-ss-ink2">
          <li>Choose an industry, the kind of customer (their objection) and a difficulty below.</li>
          <li>Press <strong>Start call</strong>. The customer speaks first.</li>
          <li>Reply by typing, or press <strong>Speak your reply</strong>. Stuck? Press <strong>Show hint</strong>.</li>
          <li>Press <strong>End call</strong> when you are done. You get a coaching report with a score and what to practise next.</li>
          <li>Every call is saved on this device. Open <strong>Progress</strong> to see how you improve.</li>
        </ol>
        <p className="mt-3 text-sm text-ss-ink3">Want to learn first? <strong>Academy</strong> teaches 22 lessons and <strong>Library</strong> drills one objection at a time. <strong>Local AI</strong> uses an AI model on your device, and <strong>Advanced AI</strong> uses live AI customers (it needs your own OpenAI key).</p>
      </details>
      {lesson ? <p className="rounded-xl border border-ss-action/40 bg-ss-action/10 px-3 py-2 text-sm text-ss-ink">Practising Academy module: <strong>{lesson.title}</strong>. Your call will be graded on that lesson&apos;s objectives.</p> : null}
      {storageError ? <p role="alert" className="rounded-xl border border-ss-warn/40 bg-ss-warn/10 px-3 py-2 text-sm text-ss-warn">{storageError}</p> : null}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[3fr_2fr] lg:gap-12">
        <form className="ss-card grid min-w-0 grid-cols-1 gap-4 p-6 sm:grid-cols-2 sm:p-8" onSubmit={(e) => { e.preventDefault(); start(); }}>
          <div className="sm:col-span-2">
            <h3 className="ss-display text-3xl font-bold leading-tight">A situation is waiting for you.</h3>
            <p className="mt-3 text-[17px] leading-relaxed text-ss-ink2">A cold prospect, a price objection, a customer who has already said no. Pick the shape of it, and the person on the other end decides how it goes.</p>
          </div>
          <ScenarioPicker idPrefix="fp" scenarioId={playbookId} onScenarioChange={setPlaybookId} dealValue={dealValue} onDealValueChange={setDealValue} selectClassName={selectCls} />
          <div className={playbookId ? 'sm:col-span-2' : ''}>
            <label htmlFor="fp-industry" className="mb-1 block text-xs font-semibold text-ss-ink2">Industry</label>
            <select id="fp-industry" value={industryId} onChange={(e) => setIndustryId(e.target.value)} className={selectCls}>
              {IND.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </div>
          <div hidden={Boolean(playbookId)}>
            <label htmlFor="fp-objection" className="mb-1 block text-xs font-semibold text-ss-ink2">Objection</label>
            <select id="fp-objection" value={objectionId} onChange={(e) => setObjectionId(e.target.value)} className={selectCls}>
              {OBJ.map((o) => <option key={o.id} value={o.id}>{o.label}{industryObjections.has(o.id) ? ' (common here)' : ''}</option>)}
            </select>
          </div>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1 text-xs font-semibold text-ss-ink2">Difficulty</legend>
            <div className="flex flex-wrap gap-2">
              {DIFFICULTIES.map((d) => (
                <label key={d} className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-ss-brand ${difficulty === d ? 'border-ss-action bg-ss-action/10 text-ss-brandtext' : 'border-ss-line2 text-ss-ink2 hover:border-ss-ink3'}`}>
                  <input type="radio" name="fp-difficulty" value={d} checked={difficulty === d} onChange={() => setDifficulty(d)} className="sr-only" />
                  {DIFF_LABEL[d]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="sm:col-span-2">
            <label htmlFor="fp-business" className="mb-1 block text-xs font-semibold text-ss-ink2">Their business name (optional)</label>
            <input id="fp-business" value={businessName} maxLength={80} onChange={(e) => setBusinessName(e.target.value)} placeholder="Leave blank for a made-up one" className={selectCls} />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:col-span-2">
            <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-ss-action px-6 py-3.5 text-[17px] font-semibold text-white transition-colors hover:brightness-90"><Phone aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} />Start call</button>
            <label className="flex items-center gap-2 text-sm text-ss-ink2">
              <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} className="h-4 w-4 accent-ss-action" />
              Customer speaks aloud
            </label>
          </div>
        </form>
        <WhereYouStand records={records} levelLabel={DIFF_LABEL[difficulty]} />
      </div>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[3fr_2fr] lg:gap-12">
        <LatestCalls records={records} onSeeAll={onOpenProgress} />
        <MayComeUp items={OBJ.slice(0, 9).map((o) => o.label)} onOpen={onOpenLibrary} />
      </div>
    </div>
  );
}

function Criterion({ label, score, basis, feedback, evidence }: { label: string; score: number | null; basis?: string; feedback: string; evidence: Array<{ quote: string; atMs: number }> }) {
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score));
  const tone = scoreTone(pct);
  return (
    <li className="min-w-0 border-b border-ss-line py-4 first:pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="ss-display min-w-0 break-words text-lg font-semibold">{label}</h4>
        <span className={`ss-mono flex-none text-lg ${tone}`}>{score == null ? 'n/a' : (Math.round(pct) / 10).toFixed(1).replace(/\.0$/, '')}<span className="text-ss-ink3"> / 10</span>{basis ? <span className="ml-2 text-xs text-ss-ink3">{basis}</span> : null}</span>
      </div>
      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-ss-sunken" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className={`h-full rounded-full ${pct >= 75 ? 'bg-ss-good' : pct >= 50 ? 'bg-ss-warn' : 'bg-ss-bad'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 break-words text-[15px] leading-relaxed text-ss-ink2">{feedback}</p>
      {evidence.length ? (
        <details className="mt-1 text-xs text-ss-ink2">
          <summary className="cursor-pointer">Evidence ({evidence.length})</summary>
          <ul className="mt-1 list-disc pl-5">{evidence.slice(0, 6).map((e, i) => <li key={i} className="break-words">&ldquo;{e.quote}&rdquo; at {formatTime(e.atMs)}</li>)}</ul>
        </details>
      ) : null}
    </li>
  );
}


function dealPrices(s: Scenario): string {
  const p = s.deal.pricing, m = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
  const o = s.playbook?.offer;
  if (o) return `${o.chosenPrice} (${o.priceLabel} in the library). Lowest worth taking: ${m(p.minimum)}. ${o.negotiation} (training figures, not real pricing.)`;
  const offer = [p.project != null ? `${m(p.project)} project` : '', p.retainer != null ? `${m(p.retainer)} a month` : ''].filter(Boolean).join(' or ');
  return `${offer || 'No price set'}. Lowest worth taking: ${m(p.minimum)}. ${p.payment} ${p.contract} (training figures, not real pricing.)`;
}

function Report({ finished, scenario, onAgain, onSetup }: { finished: Finished; scenario: Scenario; onAgain: () => void; onSetup: () => void }) {
  const { report, result, score, reasons } = finished;
  const o = result.state.outcome;
  const outcomeText = outcomeLabel(scenario, o);
  const tone = scoreTone(score);
  const bar = score >= 75 ? 'bg-ss-good' : score >= 50 ? 'bg-ss-warn' : 'bg-ss-bad';
  const objectives = useMemo(() => assessObjectives(scenario, result.state), [scenario, result.state]);
  const scorecard = useMemo(() => scenarioScorecard(scenario, result.state), [scenario, result.state]);
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-8 p-4 text-ss-ink sm:p-8 lg:px-12 lg:py-12">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 max-w-3xl">
          <p className="ss-mono text-[15px] text-ss-ink3">{stamp(result.startedAt)}</p>
          <h2 className="ss-display mt-2 text-4xl font-bold leading-[1.05] sm:text-5xl">Coaching report</h2>
          <p className="mt-3 text-lg text-ss-ink2">{scenario.industryName}, {scenario.persona.name} at {scenario.persona.businessName}. {DIFF_LABEL[scenario.difficulty]}. Call length {formatTime(report.durationMs)}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onSetup} className="rounded-lg border border-ss-line2 bg-ss-surface px-4 py-2.5 text-[15px] font-semibold text-ss-ink hover:border-ss-ink3">Choose another scenario</button>
          <button type="button" onClick={onAgain} className="rounded-lg bg-ss-action px-4 py-2.5 text-[15px] font-semibold text-white hover:brightness-90">Try this scenario again</button>
        </div>
      </header>
      <section aria-label="Score" className="ss-card grid grid-cols-1 gap-8 p-6 sm:p-8 md:grid-cols-[13rem_1fr]">
        <div className="min-w-0">
          <p className="sr-only">Call score</p>
          <p className={`ss-display text-8xl font-bold leading-none tracking-tight ${tone}`}>{score}<span className="ss-mono ml-1 text-2xl font-medium text-ss-ink3">/100</span></p>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-ss-sunken"><div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.max(0, Math.min(100, score))}%` }} /></div>
          <p className="mt-3 text-[15px] text-ss-ink3">Skills score <span className="ss-mono font-medium text-ss-ink">{report.overall}/100</span></p>
        </div>
        <div className="min-w-0">
          <p className="ss-display text-2xl font-bold leading-tight sm:text-[28px]">{outcomeText}</p>
          <h3 className="mt-5 text-sm font-bold text-ss-brandtext">How the call went</h3>
          <ul className="mt-2 list-disc pl-5 text-[17px] leading-relaxed text-ss-ink">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          <p role="status" className={`mt-5 text-sm ${finished.saved ? 'text-ss-good' : 'text-ss-warn'}`}>{finished.saved ? 'Saved to this device. Find it under Progress.' : finished.saveError}</p>
        </div>
      </section>
      <section aria-label="Scenario objectives and scorecard" className="ss-card grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-2" data-testid="scenario-debrief">
        <div className="min-w-0">
          <h3 className="ss-display text-xl font-bold">The three objectives</h3>
          <p className="mt-1 text-sm text-ss-ink3">{STAGE_LABEL[scenario.stage]}. Each is judged on its own, from what you said.</p>
          <ul className="mt-3 flex flex-col gap-3">
            {objectives.map((o) => (
              <li key={o.id} className="min-w-0 text-[15px]">
                <p className="flex items-start gap-2 font-semibold text-ss-ink"><span aria-hidden="true" className={o.met ? 'text-ss-good' : 'text-ss-bad'}>{o.met ? '✓' : '✗'}</span><span className="min-w-0 break-words">{o.label}<span className="sr-only">{o.met ? ' (achieved)' : ' (not achieved)'}</span></span></p>
                <p className="ml-6 break-words text-ss-ink2">{o.evidence}</p>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <h3 className="ss-display text-xl font-bold">Scorecard</h3>
          <ul className="mt-3 flex flex-col gap-2">
            {scorecard.map((it) => (
              <li key={it.id} className="min-w-0 text-[15px]">
                <div className="flex items-baseline justify-between gap-3"><span className="font-semibold text-ss-ink">{it.label}</span><span className="ss-mono text-sm text-ss-ink2">{it.score == null ? 'n/a' : `${Math.round(it.score)}/100`}</span></div>
                <p className="break-words text-xs text-ss-ink3">{it.evidence}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-ss-ink3 lg:col-span-2">Simulated training material: the customer, the budget, the prices and the reactions are made up for practice. They are not real business data and not a promise of results.</p>
      </section>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[3fr_2fr] lg:gap-12">
        <section aria-label="Skill scores" className="min-w-0">
          <div className="flex items-baseline justify-between gap-3 border-b border-ss-line pb-4">
            <h3 className="ss-display text-xl font-bold">Every skill, with the evidence</h3>
            <span className="text-[15px] text-ss-ink3">Out of 10</span>
          </div>
          <p className="mt-3 text-xs text-ss-ink3">Measured = counted exactly from your transcript or timing. Estimated = a keyword check that can miss unusual wording.</p>
          <ul>
            {METRIC_IDS.map((id) => { const m = report.metrics[id]; return <Criterion key={id} label={m.label} score={m.score} basis={m.basis} feedback={m.feedback} evidence={m.evidence} />; })}
          </ul>
        </section>
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-label="What the customer was hiding" className="min-w-0">
            <div className="border-b border-ss-line pb-4"><h3 className="ss-display text-xl font-bold">What the customer was really thinking</h3></div>
            <dl className="mt-4 flex flex-col gap-4 text-[15px] leading-relaxed text-ss-ink2">
              <div><dt className="font-semibold text-ss-ink">They said</dt><dd>{scenario.hidden.statedObjection}</dd></div>
              <div><dt className="font-semibold text-ss-ink">The real reason</dt><dd>{scenario.hidden.realReason}</dd></div>
              <div><dt className="font-semibold text-ss-ink">Budget they would approve</dt><dd>{scenario.hidden.budgetText}</dd></div>
              <div><dt className="font-semibold text-ss-ink">Who signs off</dt><dd>{scenario.hidden.decisionMaker}</dd></div>
              <div><dt className="font-semibold text-ss-ink">What gets a yes</dt><dd>{scenario.hidden.whatGetsYes}</dd></div>
              <div><dt className="font-semibold text-ss-ink">Simulated prices</dt><dd>{dealPrices(scenario)}</dd></div>
              <div><dt className="font-semibold text-ss-ink">What they wanted</dt><dd>{scenario.deal.customer.outcome}</dd></div>
              <div><dt className="font-semibold text-ss-ink">Their earlier experience</dt><dd>{scenario.deal.customer.history}</dd></div>
              <div><dt className="font-semibold text-ss-ink">What would make them say yes</dt><dd>{scenario.deal.customer.conditions.join(' ')}</dd></div>
              {scenario.playbook?.recommendedClose ? <div data-testid="recommended-close"><dt className="font-semibold text-ss-ink">Recommended closing strategy</dt><dd>{scenario.playbook.recommendedClose}</dd></div> : null}
              {scenario.playbook?.offer ? <div data-testid="offer-roi"><dt className="font-semibold text-ss-ink">What to say about results</dt><dd>{scenario.playbook.offer.roi}</dd></div> : null}
            </dl>
          </section>
          {report.strengths.length || report.improvements.length ? (
            <div className="grid grid-cols-1 gap-3">
              <section className="rounded-2xl border border-ss-good/30 bg-ss-good/5 p-4"><h3 className="text-sm font-bold text-ss-good">Strengths</h3><ul className="mt-2 list-disc pl-5 text-sm text-ss-ink">{report.strengths.map((s) => <li key={s}>{s}</li>)}</ul></section>
              <section className="rounded-2xl border border-ss-warn/30 bg-ss-warn/5 p-4"><h3 className="text-sm font-bold text-ss-warn">Work on next</h3><ul className="mt-2 list-disc pl-5 text-sm text-ss-ink">{report.improvements.map((s) => <li key={s}>{s}</li>)}</ul></section>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default FreePractice;
