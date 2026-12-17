'use client';

// Bridge between the vanilla-DOM SmartSales page (src/components/SmartSalesPage.js) and the React panels ported from OpenHiggsBolt:
// Free Practice (scripted branching, local scoring), Local AI (in-browser model), this-device progress/reports and preferences.
// Everything here runs in the browser; none of it contacts the hosted app (Beam) or any AI provider.
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import './smartsales-theme.css';
import { FreePractice } from './FreePractice';
import { LocalAI } from './LocalAI';
import { SmartSalesDashboard } from './SmartSalesDashboard';
import { SmartSalesPreferencesPanel } from './SmartSalesPreferencesPanel';
import { PracticeBriefingPanel } from './PracticeBriefingPanel';
import { useSmartSalesStorage } from './useSmartSalesStorage';
import { useSmartSalesPreferences } from './usePreferences';
import { practiceContext, type PracticeContext } from '../../lib/smartsalesContext';
import { clearBriefing, peekBriefing, type PracticeBriefing } from '../../lib/smartsales/briefing';
import { relevantObjectionIds } from '../../lib/smartsales/pitch';

export type LocalPanelKind = 'free' | 'local' | 'dashboard' | 'history' | 'settings';
export interface LocalPanelProps {
  customerId: string;
  /** `?intent=…` query of the deep link (or ''), read once. */
  search?: string;
  /** Context handed over by the Academy / Library / Progress tabs. */
  context?: PracticeContext;
  onOpenLesson?: (lessonId: string) => void;
  onPractice?: (payload: Record<string, unknown>) => void;
  onOpenLibrary?: () => void;
  onOpenProgress?: () => void;
}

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

function HistoryTab({ customerId, onOpenLesson, onPractice }: LocalPanelProps) {
  return <Wrap><SmartSalesDashboard customerId={customerId} onOpenLesson={onOpenLesson} onPractice={onPractice as never} /></Wrap>;
}

function SettingsTab({ customerId }: LocalPanelProps) {
  const { storage } = useSmartSalesStorage(customerId);
  const preferences = useSmartSalesPreferences(storage);
  return (
    <Wrap>
      <div className="mx-auto max-w-2xl space-y-6 p-4 text-sm text-ss-ink md:p-6">
        <SmartSalesPreferencesPanel prefs={preferences.prefs} onChange={preferences.update} error={preferences.error} />
        <section aria-labelledby="ss-modes">
          <h2 id="ss-modes" className="mb-2 text-base font-bold">Which modes need a key</h2>
          <ul className="divide-y divide-ss-line rounded-xl border border-ss-line bg-ss-surface">
            {['Free practice', 'Local AI', 'Academy', 'Practice library', 'This device'].map((m) => (
              <li key={m} className="flex justify-between px-4 py-2.5"><span>{m}</span><span className="text-ss-good">No key needed</span></li>
            ))}
            <li className="flex justify-between px-4 py-2.5"><span>Practice call (Advanced AI)</span><span className="text-ss-ink3">Uses your OpenAI key (SmartVideo Settings)</span></li>
          </ul>
        </section>
      </div>
    </Wrap>
  );
}

function Panel({ kind, ...props }: LocalPanelProps & { kind: LocalPanelKind }) {
  const body = useMemo(() => {
    switch (kind) {
      case 'free': return <FreeTab {...props} />;
      case 'local': return <Wrap><LocalAI customerId={props.customerId} /></Wrap>;
      case 'dashboard':
      case 'history': return <HistoryTab {...props} />;
      default: return <SettingsTab {...props} />;
    }
  }, [kind, props.customerId, props.search, props.context]); // eslint-disable-line react-hooks/exhaustive-deps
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

