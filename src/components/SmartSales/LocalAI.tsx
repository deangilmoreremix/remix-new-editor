'use client';

/**
 * SmartSales AI: Local AI practice mode.
 * REAL on-device generation (transformers.js in a Web Worker, Hugging Face ONNX weights cached in the browser).
 * Never calls OpenAI, Beam or any paid AI. The only network traffic is the model download from huggingface.co after explicit consent.
 * Falls back to a built-in scripted customer on unsupported, low-memory, declined or failed devices.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fmtBytes } from '../../lib/smartsales/browserAI/capabilities';
import { buildCoachMessages, buildMessages, cleanReply, type Difficulty, type Persona, type Turn } from '../../lib/smartsales/browserAI/conversation';
import { buildScenarioSystemPrompt } from '../../lib/smartsales/browserAI/scenarioPrompt';
import { ScenarioPicker, NO_SCENARIO } from './ScenarioPicker';
import { PlaybookCloseNotes } from './PlaybookCloseNotes';
import { assessObjectives, buildScenario, buildPlaybookScenario, getSalesScenario, getIndustry, getObjection, industryIds, objectionIds, scenarioScorecard, startState, step, type DialogueState, type ObjectiveResult, type ScorecardItem } from '../../lib/smartsales/scenarios';
import { downloadBytes, dtypeFor } from '../../lib/smartsales/browserAI/modelRegistry';
import { SCRIPTED_OPENER, scriptedCoaching, scriptedReply } from '../../lib/smartsales/browserAI/scripted';
import { LESSONS } from '../../data/smartsales/lessons.js';
import { useLocalLLM } from './local/useLocalLLM';
import { MicrophoneControls, useSpeechRecognition } from './SpeechRecognition';
import { useVoiceOptional, VoiceProvider, VoiceSettings } from './VoiceProvider';

const REPLY_TOKENS = 90;

async function runDeterministicCoaching(turns: Turn[]): Promise<Array<[string, string]> | null> {
  try {
    // CoachingEngine is owned by another module and may be absent or have a different shape: never let it break the session
    const mod: any = await import('./CoachingEngine');
    const fn = mod.analyzeSession ?? mod.coachingEngine?.analyzeSession;
    if (typeof fn !== 'function') return null;
    const out = await fn(turns);
    if (!out || typeof out !== 'object') return null;
    return Object.entries(out as Record<string, unknown>)
      .filter(([, v]) => typeof v === 'number' || typeof v === 'string')
      .slice(0, 10)
      .map(([k, v]) => [k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v)]);
  } catch { return null; }
}

/** The same 25 industries and 12 objections Free Practice uses: Local AI plays them, it does not keep a second, smaller library. */
const IND_IDS = industryIds();
const OBJ_IDS = objectionIds();
const personaFor = (industryId: string, objectionId: string, difficulty: Difficulty): Persona => ({
  industry: getIndustry(industryId)?.name || industryId,
  objection: getObjection(objectionId)?.label || objectionId,
  difficulty,
  industryId,
  objectionId,
});
/** A saved setup from before the shared library (free-text industry names) is mapped by name, or falls back to the first entry. */
function restorePersona(saved: Partial<Persona> | null): Persona | null {
  if (!saved || typeof saved !== 'object') return null;
  const difficulty: Difficulty = saved.difficulty === 'easy' || saved.difficulty === 'hard' ? saved.difficulty : 'medium';
  const ind = IND_IDS.includes(saved.industryId || '') ? (saved.industryId as string)
    : IND_IDS.find((id) => getIndustry(id)?.name.toLowerCase() === String(saved.industry || '').toLowerCase()) || IND_IDS[0];
  const obj = OBJ_IDS.includes(saved.objectionId || '') ? (saved.objectionId as string) : OBJ_IDS[0];
  const playbookId = getSalesScenario(saved.playbookId || '') ? (saved.playbookId as string) : undefined;
  return { ...personaFor(ind, obj, difficulty), ...(playbookId ? { playbookId } : {}), ...(playbookId && Number(saved.dealValue) > 0 ? { dealValue: Number(saved.dealValue) } : {}) };
}

/** What a deep link, the Academy, the Library or a studio hand-off asks for: the same keys Free Practice reads. */
export interface LocalAIContext { industryId?: string; objectionId?: string; difficulty?: string; lessonId?: string; businessName?: string; source?: string; playbookId?: string; dealValue?: string | number }
/** The briefing a studio saved for the business (only what the pickers need). */
export interface LocalAIBriefing { businessName?: string; industryId?: string }
const LESSON_PRACTICE = new Map((LESSONS as unknown as Array<{ id: string; practice: { industry: string; objection: string; difficulty: string } }>).map((l) => [l.id, l.practice]));

/** The persona a context asks for, or null when it asks for nothing. Unknown ids are ignored; a lesson fills what the context leaves out. */
export function personaFromContext(base: Persona, ctx?: LocalAIContext | null, briefing?: LocalAIBriefing | null): Persona | null {
  if (!ctx) return null;
  const lesson = LESSON_PRACTICE.get(ctx.lessonId || '');
  const industryId = IND_IDS.includes(ctx.industryId || '') ? ctx.industryId : IND_IDS.includes(lesson?.industry || '') ? lesson?.industry : IND_IDS.includes(briefing?.industryId || '') ? briefing?.industryId : undefined;
  const objectionId = OBJ_IDS.includes(ctx.objectionId || '') ? ctx.objectionId : OBJ_IDS.includes(lesson?.objection || '') ? lesson?.objection : undefined;
  const raw = ctx.difficulty || lesson?.difficulty;
  const difficulty: Difficulty | undefined = raw === 'easy' || raw === 'medium' || raw === 'hard' ? raw : undefined;
  const playbookId = getSalesScenario(ctx.playbookId || '') ? (ctx.playbookId as string) : undefined;
  const deal = Number(ctx.dealValue);
  if (!industryId && !objectionId && !difficulty && !playbookId) return null;
  return {
    ...personaFor(industryId || base.industryId || IND_IDS[0], objectionId || base.objectionId || OBJ_IDS[0], difficulty || base.difficulty),
    ...(playbookId ? { playbookId } : {}),
    ...(playbookId && deal > 0 ? { dealValue: deal } : {}),
  };
}

function LocalAIInner({ customerId, context, briefing }: { customerId: string; context?: LocalAIContext; briefing?: LocalAIBriefing | null }) {
  const llm = useLocalLLM();
  const voice = useVoiceOptional();
  const [persona, setPersona] = useState<Persona>(() => personaFor(IND_IDS[0], OBJ_IDS[0], 'medium'));
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState('');
  const [busy, setBusy] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [coach, setCoach] = useState<{ metrics: Array<[string, string]> | null; text: string; engine: 'local-llm' | 'scripted'; objectives: ObjectiveResult[]; scorecard: ScorecardItem[] } | null>(null);
  const [coaching, setCoaching] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const salesTurns = useRef(0);
  const scenario = useMemo(
    () => (persona.playbookId
      ? buildPlaybookScenario({ scenarioId: persona.playbookId, industryId: persona.industryId || IND_IDS[0], objectionId: persona.objectionId || OBJ_IDS[0], difficulty: persona.difficulty, dealValue: persona.dealValue })
      : buildScenario({ industryId: persona.industryId || IND_IDS[0], objectionId: persona.objectionId || OBJ_IDS[0], difficulty: persona.difficulty })),
    [persona.industryId, persona.objectionId, persona.difficulty, persona.playbookId, persona.dealValue],
  );
  const dialogue = useRef<DialogueState>(startState(scenario));
  const endRef = useRef<HTMLDivElement>(null);

  // remember the practice setup per customer (preferences only; no transcripts are stored)
  const storeKey = `smartsales.localai.persona.${customerId}`;
  useEffect(() => { try { const p = restorePersona(JSON.parse(localStorage.getItem(storeKey) || 'null')); if (p) setPersona(p); } catch { /* ignore */ } }, [storeKey]);
  // A request from the Academy, Library, a studio hand-off or a deep link fills the pickers (after the saved setup, so it wins). It starts no call.
  const ctxKey = [context?.industryId, context?.objectionId, context?.difficulty, context?.lessonId, context?.playbookId, context?.dealValue, briefing?.industryId].join('|');
  useEffect(() => { setPersona((cur) => personaFromContext(cur, context, briefing) ?? cur); }, [ctxKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify(persona)); } catch { /* ignore */ } }, [persona, storeKey]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [turns, streaming]);

  const append = useCallback((t: Turn) => setTurns((cur) => [...cur, t]), []);
  const speakMaybe = useCallback((text: string) => { if (speakReplies && voice) void voice.speak(text, { interrupt: true }); }, [speakReplies, voice]);

  const start = useCallback(() => {
    salesTurns.current = 0;
    setCoach(null);
    dialogue.current = startState(scenario);
    const opener = scenario.openingLine || SCRIPTED_OPENER(persona);
    setTurns([{ speaker: 'customer', text: opener, time: Date.now() }]);
    speakMaybe(opener);
  }, [persona, scenario, speakMaybe]);

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    setInput('');
    voice?.cancel();
    const mine: Turn = { speaker: 'salesperson', text, time: Date.now() };
    const history = [...turns, mine];
    setTurns(history);
    salesTurns.current += 1;
    setBusy(true);
    // the director: the same engine Free Practice uses decides what this salesperson line has earned (empathy, a real question, value)
    const directed = step(scenario, dialogue.current, text);
    dialogue.current = directed.state;
    let reply = '';
    try {
      if (llm.engine.engine === 'local-llm') {
        const { messages } = buildMessages(persona, history, { contextTokens: llm.model.contextTokens, reserveForReply: REPLY_TOKENS + 40 }, buildScenarioSystemPrompt(scenario, directed.state));
        setStreaming('');
        const r = await llm.generate(messages, { maxNewTokens: REPLY_TOKENS, temperature: 0.7, onToken: (p) => setStreaming((s) => s + p) });
        reply = cleanReply(r.text);
      }
    } catch { /* generation failed: the engine flips to scripted via llm.engine; fall through to the scripted reply */ }
    // no model (or it failed): the scripted customer answers from the same scenario, so the industry still shapes the call
    if (!reply) reply = directed.customerLine || scriptedReply(persona, text, salesTurns.current);
    setStreaming('');
    append({ speaker: 'customer', text: reply, time: Date.now() });
    setBusy(false);
    speakMaybe(reply);
  }, [busy, turns, llm, persona, scenario, voice, append, speakMaybe]);

  const recognition = useSpeechRecognition({ onFinal: (t) => setInput((cur) => (cur ? `${cur} ${t}` : t)) });

  const endSession = useCallback(async () => {
    voice?.cancel();
    recognition.stop();
    const sales = turns.filter((t) => t.speaker === 'salesperson');
    if (!sales.length) return;
    setCoaching(true);
    const metrics = await runDeterministicCoaching(turns);
    let text = '';
    let engine: 'local-llm' | 'scripted' = 'scripted';
    if (llm.engine.engine === 'local-llm') {
      try {
        const r = await llm.generate(buildCoachMessages(persona, turns, scenario.playbook?.evaluation), { maxNewTokens: 140, temperature: 0.4 });
        text = r.text.trim();
        engine = 'local-llm';
      } catch { /* fall back */ }
    }
    if (!text) text = scriptedCoaching(sales.map((s) => s.text)).join('\n');
    setCoach({ metrics, text, engine, objectives: assessObjectives(scenario, dialogue.current), scorecard: scenarioScorecard(scenario, dialogue.current) });
    setCoaching(false);
  }, [turns, persona, llm, voice, recognition, scenario]);

  const dtype = llm.caps && llm.report?.device ? dtypeFor(llm.report.device, llm.caps) : null;
  const busyLoading = llm.phase === 'downloading' || llm.phase === 'loading';
  const supportedForModel = llm.report && llm.report.verdict !== 'unsupported';

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 text-ss-ink" data-testid="local-ai">
      <div role="status" className="rounded border border-ss-good/40 bg-ss-good/10 px-3 py-2 text-sm text-ss-good" data-testid="local-ai-banner">
        Runs on this device — no AI credits used
      </div>

      {llm.report && (
        <section aria-label="Device compatibility" className="rounded-lg border border-ss-line p-3 text-sm" data-testid="compat-report">
          <div className="flex items-center gap-2 font-medium">
            <span className={`rounded px-2 py-0.5 text-xs text-white ${llm.report.verdict === 'supported' ? 'bg-ss-good' : llm.report.verdict === 'slow' ? 'bg-ss-warn' : 'bg-ss-bad'}`} data-testid="compat-verdict">{llm.report.verdict}</span>
            <span>{llm.report.headline}</span>
          </div>
          <ul className="mt-1 list-disc pl-5 opacity-80">{llm.report.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </section>
      )}

      {supportedForModel && (
        <section aria-label="AI model" className="space-y-2 rounded-lg border border-ss-line p-3 text-sm">
          <div className="font-medium">On-device model</div>
          <div className="space-y-1" role="radiogroup" aria-label="Model">
            {llm.models.map((m) => {
              const size = dtype ? fmtBytes(downloadBytes(m, dtype)) : '';
              const low = llm.caps?.deviceMemoryGB != null && llm.caps.deviceMemoryGB < m.minMemoryGB;
              return (
                <label key={m.id} className="flex items-start gap-2">
                  <input type="radio" name="llm-model" checked={llm.modelId === m.id} disabled={busyLoading} onChange={() => llm.selectModel(m.id)} />
                  <span>
                    <span className="font-medium">{m.label}</span> <span className="opacity-70">{size} {dtype}</span>
                    {llm.cached[m.id] && <span className="ml-2 rounded bg-ss-good/20 px-1.5 text-xs text-ss-good">downloaded</span>}
                    {llm.recommended?.id === m.id && <span className="ml-2 rounded bg-ss-action/10 px-1.5 text-xs text-ss-ink2">recommended</span>}
                    {low && <span className="ml-2 text-xs text-ss-warn">needs about {m.minMemoryGB} GB memory</span>}
                    <span className="block text-xs opacity-70">{m.description}</span>
                  </span>
                </label>
              );
            })}
          </div>

          {llm.phase === 'consent' && llm.consent && (
            <div role="alertdialog" aria-label="Confirm model download" className="space-y-2 rounded border border-ss-warn/50 bg-ss-warn/10 p-3 text-ss-warn" data-testid="consent-dialog">
              <p>{llm.consent.message}</p>
              <p className="text-xs opacity-80">From: {llm.consent.hosts.join(', ')} · Stored in this browser · You can delete it any time.</p>
              <div className="flex gap-2">
                <button type="button" className="rounded bg-ss-action px-3 py-1 font-semibold text-white disabled:opacity-40" disabled={!llm.consent.quotaOk} onClick={() => void llm.confirmConsent()}>Download {llm.consent.sizeLabel}</button>
                <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={llm.declineConsent}>Use scripted practice instead</button>
              </div>
            </div>
          )}

          {llm.phase === 'downloading' && (
            <div className="space-y-1" data-testid="download-progress">
              <progress className="w-full" value={Math.round(llm.progress * 100)} max={100} aria-label="Model download progress" />
              <div className="flex items-center justify-between"><span>{Math.round(llm.progress * 100)}% ({fmtBytes(llm.bytesDownloaded)})</span><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={llm.cancelDownload}>Cancel download</button></div>
            </div>
          )}
          {llm.phase === 'loading' && <p>Loading the model into memory...</p>}
          {llm.phase === 'error' && <p role="alert" className="text-ss-bad">The model could not run: {llm.error?.replace(/\.$/, '')}. Practice continues with built-in scripted replies.</p>}

          <div className="flex flex-wrap items-center gap-2">
            {llm.phase !== 'ready' && !busyLoading && llm.phase !== 'consent' && (
              <button type="button" className="rounded bg-ss-action px-3 py-1 font-semibold text-white disabled:opacity-40" onClick={() => void llm.requestLoad()}>{llm.cached[llm.modelId] ? 'Load model' : 'Download and load model'}</button>
            )}
            {llm.cached[llm.modelId] && !busyLoading && <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void llm.deleteModel()}>Delete downloaded model</button>}
            {llm.storageUsed != null && <span className="text-xs opacity-60">Browser storage in use: {fmtBytes(llm.storageUsed)}</span>}
          </div>
        </section>
      )}

      <div className="text-sm" data-testid="engine-status">
        Replies by: <strong>{llm.engine.engine === 'local-llm' ? `${llm.model.label} (on-device AI)` : 'built-in scripted customer'}</strong>
        <span className="opacity-70"> · {llm.engine.reason}</span>
        {llm.lastStats && llm.engine.engine === 'local-llm' && <span className="opacity-70"> · {llm.lastStats.tokensPerSec} tokens/s</span>}
      </div>

      {(context?.businessName || briefing?.businessName) && (
        <p className="text-xs text-ss-ink2" data-testid="localai-business">Practising for <strong>{context?.businessName || briefing?.businessName}</strong>. This is a rehearsal only: no one is contacted.</p>
      )}

      <section aria-label="Practice setup" className="grid gap-2 sm:grid-cols-3 text-sm">
        <div className="sm:col-span-3">
          <ScenarioPicker
            idPrefix="lai" scenarioId={persona.playbookId || NO_SCENARIO}
            onScenarioChange={(id) => setPersona((p) => ({ ...p, playbookId: id || undefined, dealValue: undefined }))}
            dealValue={persona.dealValue ?? null}
            onDealValueChange={(v) => setPersona((p) => ({ ...p, dealValue: v ?? undefined }))}
            selectClassName="w-full rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1"
          />
        </div>
        <label className="space-y-1"><span>Industry</span>
          <select className="w-full rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1" value={persona.industryId} onChange={(e) => setPersona({ ...personaFor(e.target.value, persona.objectionId || OBJ_IDS[0], persona.difficulty), playbookId: persona.playbookId, dealValue: persona.dealValue })}>{IND_IDS.map((id) => <option key={id} value={id}>{getIndustry(id)?.name}</option>)}</select></label>
        <label className="space-y-1" hidden={Boolean(persona.playbookId)}><span>Main objection</span>
          <select className="w-full rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1" value={persona.objectionId} onChange={(e) => setPersona({ ...personaFor(persona.industryId || IND_IDS[0], e.target.value, persona.difficulty), playbookId: persona.playbookId, dealValue: persona.dealValue })}>{OBJ_IDS.map((id) => <option key={id} value={id}>{getObjection(id)?.label}</option>)}</select></label>
        <label className="space-y-1"><span>Difficulty</span>
          <select className="w-full rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1" value={persona.difficulty} onChange={(e) => setPersona({ ...persona, difficulty: e.target.value as Difficulty })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded bg-ss-action px-3 py-1 text-sm font-semibold text-white disabled:opacity-40" onClick={start} disabled={busy}>{turns.length ? 'Restart call' : 'Start call'}</button>
        {turns.some((t) => t.speaker === 'salesperson') && <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={() => void endSession()} disabled={busy || coaching}>End call and get coaching</button>}
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={speakReplies} onChange={(e) => setSpeakReplies(e.target.checked)} /> Speak customer replies</label>
        <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={() => setShowVoice((s) => !s)}>{showVoice ? 'Hide voice settings' : 'Voice settings'}</button>
      </div>
      {showVoice && <VoiceSettings />}

      <section aria-label="Conversation" className="max-h-80 space-y-2 overflow-y-auto rounded-lg border border-ss-line p-3" data-testid="conversation">
        {!turns.length && <p className="text-sm opacity-70">Press Start call. The customer ({customerId}) will pick up.</p>}
        {turns.map((t, i) => (
          <div key={i} className={`text-sm ${t.speaker === 'salesperson' ? 'text-right' : ''}`}>
            <span className="text-xs opacity-60">{t.speaker === 'salesperson' ? 'You' : 'Customer'}</span>
            <div className={`inline-block max-w-[85%] rounded-lg px-3 py-1.5 ${t.speaker === 'salesperson' ? 'bg-ss-action text-white' : 'bg-ss-sunken'}`} data-testid={`turn-${t.speaker}`}>{t.text}</div>
          </div>
        ))}
        {busy && (
          <div className="text-sm"><span className="text-xs opacity-60">Customer</span>
            <div className="inline-block max-w-[85%] rounded-lg bg-ss-sunken px-3 py-1.5" data-testid="streaming-reply">{streaming || 'thinking...'}</div>
          </div>
        )}
        <div ref={endRef} />
      </section>

      {turns.length > 0 && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
          <input aria-label="Your reply" className="flex-1 rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type your reply or use the microphone" disabled={busy} />
          <button type="submit" className="rounded bg-ss-action px-3 py-1 text-sm font-semibold text-white disabled:opacity-40" disabled={busy || !input.trim()}>Send</button>
          {busy && llm.engine.engine === 'local-llm' && <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={llm.interrupt}>Stop</button>}
        </form>
      )}
      {turns.length > 0 && <MicrophoneControls recognition={recognition} onTranscript={(t) => void send(t)} />}

      {(coaching || coach) && (
        <section aria-label="Coaching" className="space-y-2 rounded-lg border border-ss-line p-3 text-sm" data-testid="coaching">
          <div className="font-medium">Coaching {coach && <span className="text-xs font-normal opacity-60">({coach.engine === 'local-llm' ? 'on-device AI' : 'built-in rules'})</span>}</div>
          {coaching && <p>Reviewing your call on this device...</p>}
          {coach?.metrics && <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">{coach.metrics.map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="opacity-70">{k}</dt><dd>{v}</dd></div>)}</dl>}
          {coach && <p className="whitespace-pre-wrap">{coach.text}</p>}
          {coach && (
            <div data-testid="local-debrief" className="space-y-2 border-t border-ss-line pt-2">
              <div className="font-medium">The three objectives</div>
              <ul className="space-y-1">{coach.objectives.map((o) => <li key={o.id}><span aria-hidden="true" className={o.met ? 'text-ss-good' : 'text-ss-bad'}>{o.met ? '✓' : '✗'}</span> {o.label}<span className="sr-only">{o.met ? ' (achieved)' : ' (not achieved)'}</span><span className="block pl-5 text-xs opacity-70">{o.evidence}</span></li>)}</ul>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">{coach.scorecard.map((it) => <div key={it.id} className="flex justify-between gap-2"><dt className="opacity-70">{it.label}</dt><dd>{it.score == null ? 'n/a' : `${Math.round(it.score)}/100`}</dd></div>)}</dl>
              {scenario.playbook ? <dl className="space-y-1 text-sm"><PlaybookCloseNotes playbook={scenario.playbook} /></dl> : null}
              <p className="text-xs opacity-60">Simulated training material: the customer, the budget and the prices are made up for practice.</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function LocalAI({ customerId, context, briefing }: { customerId: string; context?: LocalAIContext; briefing?: LocalAIBriefing | null }) {
  // a VoiceProvider higher up is reused (shared voice choice); otherwise this view brings its own
  const ambient = useVoiceOptional();
  const inner = useMemo(() => <LocalAIInner customerId={customerId} context={context} briefing={briefing} />, [customerId, context, briefing]);
  return ambient ? inner : <VoiceProvider>{inner}</VoiceProvider>;
}

export default LocalAI;
