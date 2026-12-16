'use client';

/** SmartSales AI practice library: 25 simulated industries and 12 standard objections. Pick one and launch Free Practice. */
import React, { useEffect, useMemo, useState } from 'react';
import { INDUSTRIES, OBJECTIONS } from '../../data/smartsales/industries.js';
import { copyText } from './SmartSalesAcademy';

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

export interface LibraryPracticeContext { industryId: string; objectionId: string; difficulty: 'easy' | 'medium' | 'hard'; stage: string; businessName?: string; source: 'library' }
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
  const on = 'border-primary bg-primary/15 text-primary';
  const off = 'border-white/15 text-white/70 hover:border-white/35';

  const start = () => {
    if (!industry || !onPractice) return;
    const ctx: LibraryPracticeContext = { industryId: industry.id, objectionId: chosenObjectionId, difficulty: PRACTICE_DIFFICULTY[chosenLevel], stage: industry.scenario.stage, source: 'library' };
    if (businessName.trim()) ctx.businessName = businessName.trim();
    onPractice(ctx);
    setStatus(`Starting a ${ctx.difficulty} role-play for ${industry.name}.`);
  };

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 p-3 text-white sm:p-6" data-smartsales-practice-library>
      <header>
        <h2 className="text-xl font-bold sm:text-2xl">Practice library</h2>
        <p className="mt-1 text-sm text-white/60">Twenty-five industries and twelve standard objections. Choose a business, read the scenario, then practise the call.</p>
        <p className="mt-2 rounded-lg border border-yellow-400/40 bg-yellow-400/10 px-3 py-2 text-xs font-semibold text-yellow-100" data-practice-simulated-note>Practice scenario: simulated prospect, not a real business.</p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="pl-search" className="mb-1 block text-xs font-semibold text-white/70">Search</label>
          <input id="pl-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, buyer or pain point" className="w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm placeholder:text-white/35 focus:border-primary focus:outline-none" />
        </div>
        <div>
          <label htmlFor="pl-level" className="mb-1 block text-xs font-semibold text-white/70">Difficulty</label>
          <select id="pl-level" value={level} onChange={(e) => setLevel(e.target.value as 'all' | Level)} className="w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm focus:border-primary focus:outline-none">
            <option value="all">All levels</option>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pl-stage" className="mb-1 block text-xs font-semibold text-white/70">Call stage</label>
          <select id="pl-stage" value={stage} onChange={(e) => setStage(e.target.value)} className="w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm focus:border-primary focus:outline-none">
            <option value="all">All stages</option>{STAGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-white/50" aria-live="polite" data-practice-count>Showing {shown.length} of {IND.length} industries.</p>

      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          {shown.length === 0 ? <li className="col-span-full rounded-2xl border border-white/10 p-6 text-sm text-white/60">No industry matches those filters.</li> : null}
          {shown.map((i) => (
            <li key={i.id} data-practice-card data-industry-id={i.id} className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-4 ${i.id === selected ? 'border-primary bg-primary/5' : 'border-white/10 bg-white/[0.03]'}`}>
              <div className="flex items-start justify-between gap-2"><h3 className="font-bold">{i.name}</h3><span className="flex-none rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-white/70">{LEVEL_LABEL[i.scenario.difficulty]}</span></div>
              <p className="text-sm text-white/65">{i.description}</p>
              <p className="text-xs text-white/55"><strong className="text-white/75">Buyer:</strong> {i.buyer}</p>
              <p className="text-xs text-white/45">{i.objections.length} objections · {STAGE_LABEL[i.scenario.stage]} focus</p>
              <button type="button" data-practice-select={i.id} aria-expanded={i.id === selected} onClick={() => { setSelected(i.id === selected ? null : i.id); setStatus(''); }} className="mt-auto self-start rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold text-white/80 hover:border-white/40">{i.id === selected ? 'Hide scenario' : 'View scenario'}</button>
            </li>
          ))}
        </ul>

        <section aria-label="Scenario detail" data-practice-detail className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4 xl:sticky xl:top-2 xl:self-start">
          {!industry ? <p className="text-sm text-white/60" data-practice-detail-empty>Choose an industry card to see the buyer, pain points, opening line and objections.</p> : (
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-bold" data-practice-detail-title>{industry.name}</h3><span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-white/70">{LEVEL_LABEL[chosenLevel]} · {STAGE_LABEL[industry.scenario.stage]}</span></div>
              <Block title="Buyer">{industry.buyer}</Block>
              <div><h4 className="text-xs font-bold uppercase tracking-wide text-primary">Pain points</h4><ul className="mt-1 list-disc pl-5 text-sm text-white/75">{industry.painPoints.map((p) => <li key={p}>{p}</li>)}</ul></div>
              <Block title="What SmartVideo does for them">{industry.offer}</Block>
              <Block title="Scenario">{industry.scenario.context}</Block>
              <div><h4 className="text-xs font-bold uppercase tracking-wide text-primary">The prospect opens with</h4><blockquote data-practice-opening className="mt-1 rounded-xl border-l-2 border-primary/70 bg-white/[0.04] px-3 py-2 text-sm italic text-white/85">&ldquo;{industry.scenario.openingLine}&rdquo;</blockquote><p className="mt-1 text-sm text-white/70">Your goal: {industry.scenario.goal}</p></div>
              <fieldset className="min-w-0"><legend className="text-xs font-bold uppercase tracking-wide text-primary">Choose the objection to handle</legend>
                <div className="mt-1 flex flex-wrap gap-2">{objectionIds.map((id) => { const o = OBJ_BY_ID.get(id); return o ? <button key={id} type="button" data-practice-objection={id} aria-pressed={id === chosenObjectionId} title={o.why} onClick={() => setObjectionChoice((c) => ({ ...c, [industry.id]: id }))} className={`${toggle} text-left ${id === chosenObjectionId ? on : off}`}>{o.label}</button> : null; })}</div>
                <label className="mt-2 flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={allObjections} onChange={(e) => setAllObjections(e.target.checked)} className="h-4 w-4 accent-[#8b7bff]" />Show all 12 objections</label>
              </fieldset>
              {chosenObjection ? (
                <div className="rounded-xl bg-white/[0.04] p-3 text-sm text-white/75" data-practice-objection-detail>
                  <p><strong className="text-white/90">What is really behind it:</strong> {chosenObjection.why}</p>
                  <p className="mt-1"><strong className="text-white/90">A response a trainer would accept:</strong> {chosenObjection.rebuttal}</p>
                  <p className="mt-1"><strong className="text-white/90">Ask next:</strong> {chosenObjection.question}</p>
                  <button type="button" data-copy-objection onClick={async () => setCopyNote((await copyText(`${chosenObjection.label}\n${chosenObjection.rebuttal}\nAsk next: ${chosenObjection.question}`)) ? 'Copied.' : 'Your browser blocked copying.')} className="mt-2 rounded-full border border-white/20 px-3 py-1 text-xs font-bold text-white/80 hover:border-white/40">Copy this response</button>
                  <span role="status" className="ml-2 text-xs text-emerald-300">{copyNote}</span>
                </div>
              ) : null}
              <fieldset><legend className="text-xs font-bold uppercase tracking-wide text-primary">Run it at this level</legend>
                <div className="mt-1 flex flex-wrap gap-2">{LEVELS.map((l) => <button key={l} type="button" data-practice-difficulty={l} aria-pressed={l === chosenLevel} onClick={() => setLevelChoice((c) => ({ ...c, [industry.id]: l }))} className={`${toggle} ${l === chosenLevel ? on : off}`}>{LEVEL_LABEL[l]}</button>)}</div>
              </fieldset>
              <div><label htmlFor="pl-biz" className="mb-1 block text-xs font-semibold text-white/70">Their business name (optional)</label><input id="pl-biz" value={businessName} maxLength={80} onChange={(e) => setBusinessName(e.target.value)} className="w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm focus:border-primary focus:outline-none" /></div>
              <button type="button" data-practice-start disabled={!onPractice} onClick={start} className="self-start rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-black hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">Practise this call</button>
              <p role="status" className="text-xs text-emerald-300" data-practice-status>{status}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h4 className="text-xs font-bold uppercase tracking-wide text-primary">{title}</h4><p className="mt-1 text-sm text-white/75">{children}</p></div>;
}

export default SmartSalesPracticeLibrary;
