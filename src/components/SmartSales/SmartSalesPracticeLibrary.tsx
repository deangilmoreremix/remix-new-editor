'use client';

/** SmartSales AI practice library: 25 simulated industries and 12 standard objections. Pick one and launch Free Practice. */
import React, { useEffect, useMemo, useState } from 'react';
import { INDUSTRIES, OBJECTIONS } from '../../data/smartsales/industries.js';
import { copyText } from './SmartSalesAcademy';
import { SalesScenarioLibrary, type ScenarioPracticeRequest } from './SalesScenarioLibrary';

interface Industry {
  id: string; name: string; description: string; buyer: string; painPoints: string[]; offer: string;
  scenario: { context: string; goal: string; openingLine: string; difficulty: 'beginner' | 'intermediate' | 'advanced'; stage: string };
  objections: string[];
}
interface Objection { id: string; label: string; why: string; rebuttal: string; question: string }
const IND = INDUSTRIES as unknown as Industry[];
const OBJ = OBJECTIONS as unknown as Objection[];
const OBJ_BY_ID = new Map(OBJ.map((o) => [o.id, o]));

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
type Level = (typeof LEVELS)[number];
const LEVEL_LABEL: Record<Level, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const PRACTICE_DIFFICULTY: Record<Level, 'easy' | 'medium' | 'hard'> = { beginner: 'easy', intermediate: 'medium', advanced: 'hard' };
const STAGES: Array<[string, string]> = [['opening', 'Opening'], ['discovery', 'Discovery'], ['presentation', 'Presentation'], ['objection-handling', 'Objection handling'], ['pricing', 'Pricing'], ['closing', 'Closing']];
const STAGE_LABEL = Object.fromEntries(STAGES);

export interface LibraryPracticeContext { industryId: string; objectionId: string; difficulty: 'easy' | 'medium' | 'hard'; stage: string; businessName?: string; source: 'library'; playbookId?: string; dealValue?: number }
export interface SmartSalesPracticeLibraryProps { customerId: string; onPractice?: (ctx: LibraryPracticeContext) => void }

export function SmartSalesPracticeLibrary({ onPractice }: SmartSalesPracticeLibraryProps) {
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | Level>('all');
  const [stage, setStage] = useState('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [objectionChoice, setObjectionChoice] = useState<Record<string, string>>({});
  const [levelChoice, setLevelChoice] = useState<Record<string, Level>>({});
  const [allObjections, setAllObjections] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [status, setStatus] = useState('');
  const [copyNote, setCopyNote] = useState('');
  const [view, setView] = useState<'industries' | 'scenarios'>('industries');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return IND.filter((i) => (level === 'all' || i.scenario.difficulty === level) && (stage === 'all' || i.scenario.stage === stage)
      && (!q || [i.name, i.buyer, i.description, ...i.painPoints].some((t) => t.toLowerCase().includes(q))));
  }, [query, level, stage]);
  const industry = IND.find((i) => i.id === selected) || null;
  const chosenLevel = industry ? levelChoice[industry.id] || industry.scenario.difficulty : 'beginner';
  const chosenObjectionId = industry ? objectionChoice[industry.id] || industry.objections[0] : '';
  const chosenObjection = OBJ_BY_ID.get(chosenObjectionId);
  useEffect(() => setCopyNote(''), [chosenObjectionId]);
  const objectionIds = industry ? (allObjections ? OBJ.map((o) => o.id) : industry.objections) : [];

  const toggle = 'rounded-full border px-3 py-1.5 text-xs font-bold';
  const on = 'border-ss-action bg-ss-action/15 text-ss-brandtext';
  const off = 'border-ss-line text-ss-ink2 hover:border-ss-ink3';

  const start = () => {
    if (!industry || !onPractice) return;
    const ctx: LibraryPracticeContext = { industryId: industry.id, objectionId: chosenObjectionId, difficulty: PRACTICE_DIFFICULTY[chosenLevel], stage: industry.scenario.stage, source: 'library' };
    if (businessName.trim()) ctx.businessName = businessName.trim();
    onPractice(ctx);
    setStatus(`Starting a ${ctx.difficulty} role-play for ${industry.name}.`);
  };

  const startScenario = (req: ScenarioPracticeRequest) => {
    if (!onPractice) return;
    onPractice({ industryId: req.industryId, objectionId: '', difficulty: req.difficulty, stage: '', source: 'library', playbookId: req.playbookId, ...(req.dealValue ? { dealValue: req.dealValue } : {}) });
  };

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 p-4 text-ss-ink sm:p-8 lg:px-12 lg:py-10" data-smartsales-practice-library>
      <header>
        <h2 className="ss-display text-3xl font-bold leading-tight sm:text-4xl">Practice library</h2>
        <p className="mt-1 text-sm text-ss-ink2">Twenty-five industries and twelve standard objections. Choose a business, read the scenario, then practise the call.</p>
        <p className="mt-2 rounded-lg border border-ss-warn/40 bg-ss-warn/10 px-3 py-2 text-xs font-semibold text-ss-warn" data-practice-simulated-note>Practice scenario: simulated prospect, not a real business.</p>
      </header>

      <div role="tablist" aria-label="Library view" className="flex flex-wrap gap-2">
        <button type="button" role="tab" id="pl-tab-industries" aria-selected={view === 'industries'} onClick={() => setView('industries')} className={`${toggle} ${view === 'industries' ? on : off}`}>Industries (25)</button>
        <button type="button" role="tab" id="pl-tab-scenarios" aria-selected={view === 'scenarios'} onClick={() => setView('scenarios')} className={`${toggle} ${view === 'scenarios' ? on : off}`}>Sales scenarios (40)</button>
      </div>
      {view === 'scenarios' ? <SalesScenarioLibrary onPractice={onPractice ? startScenario : undefined} /> : (
      <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="pl-search" className="mb-1 block text-xs font-semibold text-ss-ink2">Search</label>
          <input id="pl-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, buyer or pain point" className="w-full rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm placeholder:text-ss-ink3 focus:border-ss-action focus:outline-none" />
        </div>
        <div>
          <label htmlFor="pl-level" className="mb-1 block text-xs font-semibold text-ss-ink2">Difficulty</label>
          <select id="pl-level" value={level} onChange={(e) => setLevel(e.target.value as 'all' | Level)} className="w-full rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm focus:border-ss-action focus:outline-none">
            <option value="all">All levels</option>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pl-stage" className="mb-1 block text-xs font-semibold text-ss-ink2">Call stage</label>
          <select id="pl-stage" value={stage} onChange={(e) => setStage(e.target.value)} className="w-full rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm focus:border-ss-action focus:outline-none">
            <option value="all">All stages</option>{STAGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-ss-ink3" aria-live="polite" data-practice-count>Showing {shown.length} of {IND.length} industries.</p>

      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          {shown.length === 0 ? <li className="col-span-full rounded-2xl border border-ss-line p-6 text-sm text-ss-ink2">No industry matches those filters.</li> : null}
          {shown.map((i) => (
            <li key={i.id} data-practice-card data-industry-id={i.id} className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-4 ${i.id === selected ? 'border-ss-action bg-ss-action/5' : 'border-ss-line bg-ss-surface'}`}>
              <div className="flex items-start justify-between gap-2"><h3 className="font-bold">{i.name}</h3><span className="flex-none rounded-full bg-ss-sunken px-2 py-0.5 text-[10px] font-bold uppercase text-ss-ink2">{LEVEL_LABEL[i.scenario.difficulty]}</span></div>
              <p className="text-sm text-ss-ink2">{i.description}</p>
              <p className="text-xs text-ss-ink2"><strong className="text-ss-ink2">Buyer:</strong> {i.buyer}</p>
              <p className="text-xs text-ss-ink3">{i.objections.length} objections · {STAGE_LABEL[i.scenario.stage]} focus</p>
              <button type="button" data-practice-select={i.id} aria-expanded={i.id === selected} onClick={() => { setSelected(i.id === selected ? null : i.id); setStatus(''); }} className="mt-auto self-start rounded-full border border-ss-line2 px-3 py-1.5 text-xs font-bold text-ss-ink hover:border-ss-ink3">{i.id === selected ? 'Hide scenario' : 'View scenario'}</button>
            </li>
          ))}
        </ul>

        <section aria-label="Scenario detail" data-practice-detail className="min-w-0 rounded-2xl border border-ss-line bg-ss-surface p-4 xl:sticky xl:top-2 xl:self-start">
          {!industry ? <p className="text-sm text-ss-ink2" data-practice-detail-empty>Choose an industry card to see the buyer, pain points, opening line and objections.</p> : (
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-bold" data-practice-detail-title>{industry.name}</h3><span className="rounded-full bg-ss-sunken px-2 py-0.5 text-[10px] font-bold uppercase text-ss-ink2">{LEVEL_LABEL[chosenLevel]} · {STAGE_LABEL[industry.scenario.stage]}</span></div>
              <Block title="Buyer">{industry.buyer}</Block>
              <div><h4 className="text-xs font-bold uppercase tracking-wide text-ss-brandtext">Pain points</h4><ul className="mt-1 list-disc pl-5 text-sm text-ss-ink2">{industry.painPoints.map((p) => <li key={p}>{p}</li>)}</ul></div>
              <Block title="What SmartVideo does for them">{industry.offer}</Block>
              <Block title="Scenario">{industry.scenario.context}</Block>
              <div><h4 className="text-xs font-bold uppercase tracking-wide text-ss-brandtext">The prospect opens with</h4><blockquote data-practice-opening className="mt-1 rounded-xl border-l-2 border-ss-action/70 bg-ss-surface px-3 py-2 text-sm italic text-ss-ink">&ldquo;{industry.scenario.openingLine}&rdquo;</blockquote><p className="mt-1 text-sm text-ss-ink2">Your goal: {industry.scenario.goal}</p></div>
              <fieldset className="min-w-0"><legend className="text-xs font-bold uppercase tracking-wide text-ss-brandtext">Choose the objection to handle</legend>
                <div className="mt-1 flex flex-wrap gap-2">{objectionIds.map((id) => { const o = OBJ_BY_ID.get(id); return o ? <button key={id} type="button" data-practice-objection={id} aria-pressed={id === chosenObjectionId} title={o.why} onClick={() => setObjectionChoice((c) => ({ ...c, [industry.id]: id }))} className={`${toggle} text-left ${id === chosenObjectionId ? on : off}`}>{o.label}</button> : null; })}</div>
                <label className="mt-2 flex items-center gap-2 text-xs text-ss-ink2"><input type="checkbox" checked={allObjections} onChange={(e) => setAllObjections(e.target.checked)} className="h-4 w-4 accent-ss-action" />Show all 12 objections</label>
              </fieldset>
              {chosenObjection ? (
                <div className="rounded-xl bg-ss-surface p-3 text-sm text-ss-ink2" data-practice-objection-detail>
                  <p><strong className="text-ss-ink">What is really behind it:</strong> {chosenObjection.why}</p>
                  <p className="mt-1"><strong className="text-ss-ink">A response a trainer would accept:</strong> {chosenObjection.rebuttal}</p>
                  <p className="mt-1"><strong className="text-ss-ink">Ask next:</strong> {chosenObjection.question}</p>
                  <button type="button" data-copy-objection onClick={async () => setCopyNote((await copyText(`${chosenObjection.label}\n${chosenObjection.rebuttal}\nAsk next: ${chosenObjection.question}`)) ? 'Copied.' : 'Your browser blocked copying.')} className="mt-2 rounded-full border border-ss-line2 px-3 py-1 text-xs font-bold text-ss-ink hover:border-ss-ink3">Copy this response</button>
                  <span role="status" className="ml-2 text-xs text-ss-good">{copyNote}</span>
                </div>
              ) : null}
              <fieldset><legend className="text-xs font-bold uppercase tracking-wide text-ss-brandtext">Run it at this level</legend>
                <div className="mt-1 flex flex-wrap gap-2">{LEVELS.map((l) => <button key={l} type="button" data-practice-difficulty={l} aria-pressed={l === chosenLevel} onClick={() => setLevelChoice((c) => ({ ...c, [industry.id]: l }))} className={`${toggle} ${l === chosenLevel ? on : off}`}>{LEVEL_LABEL[l]}</button>)}</div>
              </fieldset>
              <div><label htmlFor="pl-biz" className="mb-1 block text-xs font-semibold text-ss-ink2">Their business name (optional)</label><input id="pl-biz" value={businessName} maxLength={80} onChange={(e) => setBusinessName(e.target.value)} className="w-full rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm focus:border-ss-action focus:outline-none" /></div>
              <button type="button" data-practice-start disabled={!onPractice} onClick={start} className="self-start rounded-full bg-ss-action px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">Practise this call</button>
              <p role="status" className="text-xs text-ss-good" data-practice-status>{status}</p>
            </div>
          )}
        </section>
      </div>
      </>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h4 className="text-xs font-bold uppercase tracking-wide text-ss-brandtext">{title}</h4><p className="mt-1 text-sm text-ss-ink2">{children}</p></div>;
}

export default SmartSalesPracticeLibrary;
