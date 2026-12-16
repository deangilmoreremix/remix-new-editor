// @vitest-environment jsdom
/**
 * The studio as a complete app: user preferences (saved per customer in IndexedDB and applied), the hosted screens reachable from Settings
 * and Progress, the hosted coaching summary on Progress, Academy "open this module" and the copy buttons of the script library.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';

const voice = { speak: vi.fn(async () => undefined), cancel: vi.fn(), speaking: false, voices: [], voiceId: null as string | null, setVoiceId: vi.fn() };
vi.mock('../VoiceProvider', () => ({
  useVoice: () => voice, useVoiceOptional: () => null, VoiceProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>, VoiceSettings: () => null,
  KOKORO_VOICE_OPTIONS: [{ id: 'af_heart', name: 'Heart (US)', gender: 'female', lang: 'en-US', engine: 'kokoro' }, { id: 'am_michael', name: 'Michael (US)', gender: 'male', lang: 'en-US', engine: 'kokoro' }],
}));
vi.mock('../SpeechRecognition', () => ({ useSpeechRecognition: () => ({ supported: false, listening: false, interim: '', finalText: '', start: vi.fn(), stop: vi.fn(), reset: vi.fn(), error: null, level: 0, permission: 'prompt' }), MicrophoneControls: () => null }));
vi.mock('../AudioRecorder', () => ({ AudioRecorder: () => null }));
const advanced = vi.fn();
vi.mock('../AdvancedAI', () => ({ AdvancedAI: (p: Record<string, unknown>) => { advanced(p); return <div data-testid="advanced" /> } }));
vi.mock('@/src/shared/api/openaiKey', () => ({ getOpenAIKeyStatus: async () => ({ configured: true, masked: 'sk-••1234', updatedAt: null }) }));

import { FreePractice } from '../FreePractice';
import { SmartSalesAcademy } from '../SmartSalesAcademy';
import { SmartSalesPracticeLibrary } from '../SmartSalesPracticeLibrary';
import { SmartSalesDashboard } from '../SmartSalesDashboard';
import SmartSalesPage from '../SmartSalesPage';
import SmartSalesSettings from '../../../apps/smartsales/SmartSalesSettings';
import { SmartSalesPreferencesPanel } from '../SmartSalesPreferencesPanel';
import { clearStorageCaches, getStorage } from '../Storage';
import { DEFAULT_PREFERENCES, loadPreferences, type SmartSalesPreferences } from '../../../lib/smartsales/preferences';
import { LESSONS } from '../../../data/smartsales/lessons.js';

const L = LESSONS as unknown as Array<{ id: string; title: string; script: string }>;
const prefs = (p: Partial<SmartSalesPreferences> = {}): SmartSalesPreferences => ({ ...DEFAULT_PREFERENCES, ...p });

beforeEach(() => {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  clearStorageCaches();
  localStorage.clear();
  voice.setVoiceId.mockClear(); advanced.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('preferences applied by Free Practice', () => {
  it('starts at the preferred difficulty, with the customer speaking, and selects the preferred voice', async () => {
    render(<FreePractice customerId="cust-A" preferences={prefs({ difficulty: 'hard', speechMode: 'voice', voiceId: 'am_michael' })} />);
    expect((screen.getByLabelText('Hard') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Customer speaks aloud') as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect(voice.setVoiceId).toHaveBeenCalledWith('am_michael'));
  });
  it('picks the preference up when it arrives after the first render (it loads from IndexedDB)', async () => {
    const { rerender } = render(<FreePractice customerId="cust-A" preferences={DEFAULT_PREFERENCES} />);
    expect((screen.getByLabelText('Medium') as HTMLInputElement).checked).toBe(true);
    rerender(<FreePractice customerId="cust-A" preferences={prefs({ difficulty: 'easy' })} />);
    await waitFor(() => expect((screen.getByLabelText('Easy') as HTMLInputElement).checked).toBe(true));
  });
  it('an Academy module or deep link difficulty beats the preference', () => {
    render(<FreePractice customerId="cust-A" context={{ difficulty: 'hard' }} preferences={prefs({ difficulty: 'easy' })} />);
    expect((screen.getByLabelText('Hard') as HTMLInputElement).checked).toBe(true);
  });
});

describe('Settings: preferences and the hosted workspace', () => {
  it('every preference control reports its change', () => {
    const onChange = vi.fn();
    render(<SmartSalesPreferencesPanel prefs={DEFAULT_PREFERENCES} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Customer voice'), { target: { value: 'af_heart' } });
    expect(onChange).toHaveBeenLastCalledWith({ voiceId: 'af_heart' });
    fireEvent.click(screen.getByLabelText('Hard'));
    expect(onChange).toHaveBeenLastCalledWith({ difficulty: 'hard' });
    fireEvent.click(screen.getByLabelText('Customer speaks aloud'));
    expect(onChange).toHaveBeenLastCalledWith({ speechMode: 'voice' });
    fireEvent.change(screen.getByLabelText('Animations'), { target: { value: 'on' } });
    expect(onChange).toHaveBeenLastCalledWith({ reducedMotion: 'on' });
    fireEvent.click(screen.getByRole('button', { name: 'Reset preferences' }));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_PREFERENCES);
  });
  it('the page saves a preference to this customer\'s IndexedDB only, and a second customer does not see it', async () => {
    const { unmount } = render(<SmartSalesPage customerId="cust-A" initialSearch="" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    fireEvent.click(await screen.findByLabelText('Hard'));
    await waitFor(async () => expect((await loadPreferences(getStorage('cust-A'))).difficulty).toBe('hard'));
    expect((await loadPreferences(getStorage('cust-B'))).difficulty).toBe('medium');
    unmount();
  });
  it('reduced motion removes animation from the studio root', async () => {
    render(<SmartSalesPage customerId="cust-A" initialSearch="" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    fireEvent.change(await screen.findByLabelText('Animations'), { target: { value: 'on' } });
    await waitFor(() => expect(document.querySelector('[data-reduce-motion="true"]')).toBeTruthy());
  });
  it('workspace buttons open the hosted team, company, business profile and account screens', () => {
    const open = vi.fn();
    render(<SmartSalesSettings onOpenHosted={open} />);
    for (const id of ['team', 'company', 'offer', 'account']) fireEvent.click(document.querySelector(`[data-open-hosted="${id}"]`)!);
    expect(open.mock.calls.map((c) => c[0])).toEqual(['team', 'company', 'offer', 'account']);
  });
});

describe('Page routing between tabs', () => {
  it('Settings > Team opens Advanced AI and sends the frame request; the deep link waits for the click', async () => {
    render(<SmartSalesPage customerId="cust-A" initialSearch="" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Team and missions' }));
    expect(screen.getByRole('tab', { name: 'Advanced AI' }).getAttribute('aria-selected')).toBe('true');
    expect(advanced.mock.calls.at(-1)![0]).toMatchObject({ request: { id: 'team', n: 1 } });
  });
  it('?intent=hosted&view=team lands on Advanced AI with the screen set as initialView; an unknown view is ignored', () => {
    const { unmount } = render(<SmartSalesPage customerId="cust-A" initialSearch="?intent=hosted&view=team" />);
    expect(screen.getByRole('tab', { name: 'Advanced AI' }).getAttribute('aria-selected')).toBe('true');
    expect(advanced.mock.calls.at(-1)![0]).toMatchObject({ initialView: 'team', request: null });
    unmount();
    render(<SmartSalesPage customerId="cust-A" initialSearch="?intent=hosted&view=%2Fapi%2Fhost%2Fkey" />);
    expect(screen.getByRole('tab', { name: 'Free Practice' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('Progress: hosted coaching results', () => {
  const summary = { totals: { calls: 3, minutes: 12, averageScore: 71 }, trend: [{ at: '2026-12-01T00:00:00Z', score: 70 }], categories: [], recent: [{ id: 1, scenarioId: 2, at: '2026-12-01T00:00:00Z', scenarioTitle: 'Dental price objection', industry: 'Dentists', score: 80, objectivesMet: 3, objectivesTotal: 4 }], generatedAt: '' };
  it('cannot be loaded before Advanced AI runs (and then never contacts the pod)', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    render(<SmartSalesDashboard customerId="cust-A" podOrigin={null} onOpenHosted={() => undefined} />);
    const btn = await screen.findByRole('button', { name: 'Load Advanced AI results' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(btn);
    expect(f).not.toHaveBeenCalled();
  });
  it('loads the pod\'s summary with its cookie once Advanced AI runs, labelled as Advanced AI calls', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => summary })); vi.stubGlobal('fetch', f);
    render(<SmartSalesDashboard customerId="cust-A" podOrigin="https://pod.example" onOpenHosted={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load Advanced AI results' }));
    await screen.findByText('Dental price objection');
    expect(f).toHaveBeenCalledWith('https://pod.example/api/host/training-summary', expect.objectContaining({ credentials: 'include' }));
    expect(document.querySelector('[data-hosted]')!.textContent).toMatch(/separate from the free practice/);
  });
  it('reports an ended hosted session, and opens the hosted dashboard / history in the frame', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
    const open = vi.fn();
    render(<SmartSalesDashboard customerId="cust-A" podOrigin="https://pod.example" onOpenHosted={open} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load Advanced AI results' }));
    await screen.findByText(/hosted session has ended/);
    fireEvent.click(screen.getByRole('button', { name: 'Open hosted dashboard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hosted call history' }));
    expect(open.mock.calls.map((c) => c[0])).toEqual(['progress', 'calls']);
  });
});

describe('Academy and Library', () => {
  it('opens the module Progress asks for, and a second request for another module works', async () => {
    const { rerender } = render(<SmartSalesAcademy customerId="cust-A" openLesson={{ id: L[3].id, n: 1 }} />);
    await waitFor(() => expect(document.querySelector('[data-lesson-title]')!.textContent).toBe(L[3].title));
    rerender(<SmartSalesAcademy customerId="cust-A" openLesson={{ id: L[10].id, n: 2 }} />);
    await waitFor(() => expect(document.querySelector('[data-lesson-title]')!.textContent).toBe(L[10].title));
  });
  it('Copy script puts the lesson script on the clipboard and says so; a blocked clipboard is reported', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<SmartSalesAcademy customerId="cust-A" />);
    fireEvent.click(await screen.findByText('Copy script'));
    await screen.findByText('Copied.');
    expect(writeText).toHaveBeenCalledWith(L[0].script);
    writeText.mockRejectedValueOnce(new Error('denied'));
    fireEvent.click(screen.getByText('Copy script'));
    await screen.findByText(/blocked copying/);
  });
  it('Copy this response copies the objection, its rebuttal and the follow-up question', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<SmartSalesPracticeLibrary customerId="cust-A" onPractice={() => undefined} />);
    fireEvent.click(document.querySelector('[data-practice-select]')!);
    fireEvent.click(document.querySelector('[data-copy-objection]')!);
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toMatch(/Ask next:/);
  });
});
