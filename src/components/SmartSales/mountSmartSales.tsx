'use client';

// Bridge between the vanilla-DOM SmartSales page (src/components/SmartSalesPage.js) and the React panels ported from OpenHiggsBolt:
// Free Practice (scripted branching, local scoring), Local AI (in-browser model), this-device progress/reports and preferences.
// Everything here runs in the browser; none of it contacts the hosted app (Beam) or any AI provider.
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import './smartsales-theme.css';
import { FreePractice } from './FreePractice';
import { LocalAI } from './LocalAI';
import { SmartSalesAcademy, type AcademyPracticeContext } from './SmartSalesAcademy';
import { SalesScenarioLibrary, type ScenarioPracticeRequest } from './SalesScenarioLibrary';
import { SmartSalesDashboard } from './SmartSalesDashboard';
import { SmartSalesPreferencesPanel } from './SmartSalesPreferencesPanel';
import { PracticeBriefingPanel } from './PracticeBriefingPanel';
import { useSmartSalesStorage } from './useSmartSalesStorage';
import { useSmartSalesPreferences } from './usePreferences';
import { practiceContext, type PracticeContext } from '../../lib/smartsalesContext';
import { clearBriefing, peekBriefing, type PracticeBriefing } from '../../lib/smartsales/briefing';
import { importLegacyAcademyProgress } from '../../lib/smartsalesAcademyMigration';
import { relevantObjectionIds } from '../../lib/smartsales/pitch';
import { HOSTED_VIEWS, type HostedViewId } from '../../lib/smartsales/hostedRoutes';

export type LocalPanelKind = 'free' | 'local' | 'dashboard' | 'settings' | 'scenarios' | 'academy';
export interface LocalPanelProps {
  customerId: string;
  /** Bumped by the page each time the Progress tab is opened, so it reads the calls saved since it was last shown (the panel stays mounted). */
  shown?: number;
  /** `?intent=…` query of the deep link (or ''), read once. */
  search?: string;
  /** Context handed over by the Academy / Library / Progress tabs. */
  context?: PracticeContext;
  /** Academy: opens this module (Progress' "Open module"). `n` changes per request so the same module can be asked for twice. */
  lessonRequest?: { id: string; n: number } | null;
  onOpenLesson?: (lessonId: string) => void;
  onPractice?: (payload: Record<string, unknown>) => void;
  onOpenLibrary?: () => void;
  onOpenProgress?: () => void;
  /** Settings tab: the masked state of the customer's Advanced AI key (the key itself never reaches a panel). */
  keyState?: KeyState;
  /** Settings tab: opens an original Décroche screen in the Advanced AI frame (starts Advanced AI when it is not running). */
  onOpenHosted?: (id: HostedViewId) => void;
  /** Settings tab: opens the SmartVideo Settings modal where the OpenAI key is saved. */
  onOpenApiSettings?: () => void;
  onCheckKey?: () => void;
  onRemoveKey?: () => void;
}

export interface KeyState { status: 'unknown' | 'connected' | 'missing' | 'invalid' | 'unsupported' | 'removed' | 'error'; mask: string | null; saved: boolean; busy: '' | 'check' | 'remove'; message: string }

const KEY_TEXT: Record<KeyState['status'], { label: string; tone: string; hint: string }> = {
  unknown: { label: 'Not checked yet', tone: 'text-ss-ink2', hint: 'Nothing here contacts the Advanced AI server until you press Check connection or open Advanced AI.' },
  connected: { label: 'Connected', tone: 'text-ss-good', hint: 'Advanced AI is using your OpenAI key from SmartVideo Settings.' },
  missing: { label: 'Not connected', tone: 'text-ss-warn', hint: 'No key is connected to Advanced AI yet.' },
  invalid: { label: 'Invalid', tone: 'text-ss-bad', hint: 'OpenAI did not accept this key. Update it in SmartVideo Settings; it is checked again when you open Advanced AI.' },
  unsupported: { label: 'Not available', tone: 'text-ss-ink2', hint: 'This deployment uses a shared provider; no key is needed.' },
  removed: { label: 'Removed', tone: 'text-ss-ink2', hint: 'The key was removed from Advanced AI. Your SmartVideo Settings are unchanged; it is sent again the next time you open Advanced AI.' },
  error: { label: 'Could not check', tone: 'text-ss-bad', hint: 'Something went wrong. Try again in a moment.' },
};

const WORKSPACE_LINKS: HostedViewId[] = ['team', 'company', 'offer', 'account'];

type Intent = 'practice' | 'objections' | 'pitch';
const INTENTS = new Set<string>(['practice', 'objections', 'pitch']);

export function readDeepLink(search: string): { context: PracticeContext; intent: Intent } | null {
  const params = new URLSearchParams(search);
  const intent = params.get('intent') ?? '';
  if (!INTENTS.has(intent)) return null;
  const ctx = practiceContext(Object.fromEntries(params.entries()));
  return ctx.source ? { context: ctx, intent: intent as Intent } : null;
}

/** The briefing a studio saved for this link: only when it is for the same business name, so a stale one never leaks into another practice. */
function briefingFor(context: PracticeContext): PracticeBriefing | null {
  const b = peekBriefing();
  if (!b || !context.businessName || b.businessName.toLowerCase() !== context.businessName.toLowerCase()) return null;
  return b;
}

const Wrap = ({ children }: { children: React.ReactNode }) => (
  <div className="h-full w-full overflow-y-auto bg-ss-bg text-ss-ink" data-smartsales-local>{children}</div>
);

function FreeTab({ customerId, search = '', context: external }: LocalPanelProps) {
  const { storage } = useSmartSalesStorage(customerId);
  const preferences = useSmartSalesPreferences(storage);
  const [context, setContext] = useState<PracticeContext>({});
  const [briefing, setBriefing] = useState<PracticeBriefing | null>(null);
  const [showPitch, setShowPitch] = useState(false);

  useEffect(() => {
    const link = readDeepLink(search);
    if (!link) return;
    const found = briefingFor(link.context);
    const objectionId = link.intent === 'objections' ? link.context.objectionId || (found ? relevantObjectionIds(found)[0] : undefined) : link.context.objectionId;
    setBriefing(found);
    setShowPitch(link.intent === 'pitch');
    setContext(practiceContext({ ...link.context, industryId: link.context.industryId || found?.industryId, objectionId }));
  }, [search]);
  useEffect(() => { if (external && Object.keys(external).length) setContext(external); }, [external]);

  return (
    <Wrap>
      {briefing && (
        <div className="px-4 pt-4">
          <PracticeBriefingPanel
            briefing={briefing}
            showPitch={showPitch}
            onDismiss={() => { clearBriefing(); setBriefing(null); }}
            onPracticeObjection={(objectionId) => setContext((c) => practiceContext({ ...c, source: c.source || 'academy', industryId: c.industryId || briefing.industryId, objectionId }))}
          />
        </div>
      )}
      <FreePractice customerId={customerId} context={context} preferences={preferences.prefs} />
    </Wrap>
  );
}

/** Local AI: the deep link and the Academy / Library / studio hand-offs fill its pickers, the same way they fill Free Practice. */
function LocalTab({ customerId, search = '', context: external }: LocalPanelProps) {
  const link = useMemo(() => readDeepLink(search), [search]);
  const briefing = useMemo(() => (link ? briefingFor(link.context) : null), [link]);
  const context = useMemo<PracticeContext>(() => {
    if (external && Object.keys(external).length) return external;
    if (!link) return {};
    const objectionId = link.intent === 'objections' ? link.context.objectionId || (briefing ? relevantObjectionIds(briefing)[0] : undefined) : link.context.objectionId;
    return practiceContext({ ...link.context, industryId: link.context.industryId || briefing?.industryId, objectionId });
  }, [link, briefing, external]);
  return <Wrap><LocalAI customerId={customerId} context={context} briefing={briefing} /></Wrap>;
}

/** The React Academy (per-customer IndexedDB). Progress the old vanilla Academy kept in this browser is imported once first. */
function AcademyTab({ customerId, lessonRequest, onPractice }: LocalPanelProps) {
  const [ready, setReady] = useState(false);
  const { storage } = useSmartSalesStorage(customerId);
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    (async () => {
      // Never block the lessons on the import: a browser that stalls IndexedDB opens the Academy after a moment, and the import is retried next time.
      try { if (storage) await Promise.race([importLegacyAcademyProgress(storage), new Promise((resolve) => setTimeout(resolve, 3000))]); } catch { /* the Academy still opens; the old key is left as it was */ }
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, [storage]);
  if (!ready) return <Wrap><p className="p-6 text-sm text-ss-ink2">Loading your lessons…</p></Wrap>;
  return <Wrap><SmartSalesAcademy customerId={customerId} openLesson={lessonRequest} onPractice={onPractice as ((ctx: AcademyPracticeContext) => void) | undefined} /></Wrap>;
}

function HistoryTab({ customerId, onOpenLesson, onPractice, shown }: LocalPanelProps) {
  return <Wrap><SmartSalesDashboard key={shown ?? 0} customerId={customerId} onOpenLesson={onOpenLesson} onPractice={onPractice as never} /></Wrap>;
}

function SettingsTab({ customerId, keyState, onOpenHosted, onOpenApiSettings, onCheckKey, onRemoveKey }: LocalPanelProps) {
  const { storage } = useSmartSalesStorage(customerId);
  const preferences = useSmartSalesPreferences(storage);
  const state: KeyState = keyState ?? { status: 'unknown', mask: null, saved: false, busy: '', message: '' };
  const shown = KEY_TEXT[state.status] ?? KEY_TEXT.error;
  const connected = state.status === 'connected';
  return (
    <Wrap>
      <div className="mx-auto max-w-3xl space-y-6 p-4 text-sm text-ss-ink md:p-8 lg:px-12 lg:py-10">
        <SmartSalesPreferencesPanel prefs={preferences.prefs} onChange={preferences.update} error={preferences.error} />

        {onOpenHosted && (
          <section aria-labelledby="ss-workspace" data-testid="workspace-links" className="space-y-2">
            <h2 id="ss-workspace" className="text-base font-bold">Your Advanced AI workspace</h2>
            <p className="text-ss-ink2">Team missions and assignments, the business profile the AI customers know and your account live in the hosted workspace. These open it, and start it if it is not running.</p>
            <div className="flex flex-wrap gap-2">
              {WORKSPACE_LINKS.map((id) => {
                const v = HOSTED_VIEWS.find((x) => x.id === id);
                if (!v) return null;
                return <button key={id} type="button" data-open-hosted={id} title={v.help} onClick={() => onOpenHosted(id)} className="rounded-lg border border-ss-line px-3 py-1.5 text-xs font-semibold hover:bg-ss-sunken">{v.label}</button>;
              })}
            </div>
          </section>
        )}

        <section aria-labelledby="ss-modes">
          <h2 id="ss-modes" className="mb-2 text-base font-bold">Which modes need a key</h2>
          <ul className="divide-y divide-ss-line rounded-xl border border-ss-line bg-ss-surface">
            {['Free Practice', 'Local AI', 'Academy', 'Library', 'Progress'].map((m) => (
              <li key={m} className="flex justify-between px-4 py-2.5"><span>{m}</span><span className="text-ss-good">No key needed</span></li>
            ))}
            <li className="flex justify-between px-4 py-2.5"><span>Advanced AI</span><span className="text-ss-ink2">Uses your OpenAI key</span></li>
          </ul>
        </section>

        <section aria-labelledby="ss-adv" className="space-y-3">
          <h2 id="ss-adv" className="text-base font-bold">Advanced AI key</h2>
          <p className="text-ss-ink2">
            Advanced AI uses the OpenAI key you saved in your SmartVideo Settings, so you never type it again here. It is sent privately, server to server, to your own workspace when Advanced AI opens.
            {state.saved ? <> A key is saved in SmartVideo Settings.</> : null}
          </p>
          {!state.saved && (
            <p className="rounded-lg border border-ss-warn/30 bg-ss-warn/5 p-3 text-ss-warn">
              You have not saved an OpenAI key yet.{' '}
              {onOpenApiSettings && <button type="button" onClick={onOpenApiSettings} className="underline">Open API settings</button>}
            </p>
          )}
          <div className="rounded-xl border border-ss-line p-4" aria-live="polite">
            <div className="flex items-center justify-between">
              <span className="text-ss-ink2">Connection</span>
              <span className={`font-semibold ${shown.tone}`} data-testid="key-status">{shown.label}{state.mask ? ` (${state.mask})` : ''}</span>
            </div>
            <p className="mt-1 text-xs text-ss-ink3">{shown.hint}</p>
            {state.message && <p role="alert" className="mt-2 text-xs text-ss-bad">{state.message}</p>}
            <button type="button" disabled={!onCheckKey || state.busy !== ''} onClick={onCheckKey} className="mt-3 rounded-lg border border-ss-line px-3 py-1.5 text-xs font-semibold hover:bg-ss-sunken disabled:opacity-50">
              {state.busy === 'check' ? 'Checking…' : 'Check connection'}
            </button>
            <span className="ml-2 text-xs text-ss-ink3">Checking contacts the Advanced AI server and may start it.</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!onRemoveKey || state.busy !== '' || !connected} onClick={onRemoveKey} className="rounded-lg border border-ss-line px-4 py-2 text-xs font-semibold hover:bg-ss-sunken disabled:opacity-40">
              {state.busy === 'remove' ? 'Removing…' : 'Remove from Advanced AI'}
            </button>
            {onOpenApiSettings && <button type="button" onClick={onOpenApiSettings} className="rounded-lg border border-ss-line px-4 py-2 text-xs font-semibold hover:bg-ss-sunken">SmartVideo API settings</button>}
          </div>
        </section>
      </div>
    </Wrap>
  );
}

function Panel({ kind, ...props }: LocalPanelProps & { kind: LocalPanelKind }) {
  const body = useMemo(() => {
    switch (kind) {
      case 'free': return <FreeTab {...props} />;
      case 'local': return <LocalTab {...props} />;
      case 'academy': return <AcademyTab {...props} />;
      // The Library's second view: lists the 40 sales scenarios and hands one to Free Practice. It starts nothing and makes no request.
      case 'scenarios': return <div className="w-full text-ss-ink" data-smartsales-local><SalesScenarioLibrary onPractice={props.onPractice as ((req: ScenarioPracticeRequest) => void) | undefined} /></div>;
      case 'dashboard': return <HistoryTab {...props} />;
      default: return <SettingsTab {...props} />;
    }
  }, [kind, props.customerId, props.search, props.context, props.keyState, props.shown, props.lessonRequest]);
  return body;
}

export interface LocalPanelHandle { update(props: Partial<LocalPanelProps>): void; unmount(): void }

/** Renders one panel into `host`. `update` re-renders it with new props (e.g. a practice context from the Academy). */
export function mountSmartSalesPanel(kind: LocalPanelKind, host: HTMLElement, initial: LocalPanelProps): LocalPanelHandle {
  const root: Root = createRoot(host);
  let props = initial;
  const render = () => root.render(<Panel kind={kind} {...props} />);
  render();
  return {
    update(next) { props = { ...props, ...next }; render(); },
    unmount() { root.unmount(); },
  };
}

