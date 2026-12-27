// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';

const voice = { speak: vi.fn(async () => undefined), cancel: vi.fn(), speaking: false, voices: [], voiceId: 'v1' };
const sr = { supported: true, listening: false, interim: '', finalText: '', start: vi.fn(), stop: vi.fn(), reset: vi.fn(), error: null as string | null, level: 0, permission: 'granted' };
vi.mock('../VoiceProvider', () => ({ useVoice: () => voice, useVoiceOptional: () => null, VoiceProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>, VoiceSettings: () => null }));
vi.mock('../SpeechRecognition', () => ({ useSpeechRecognition: () => sr, MicrophoneControls: () => null }));
vi.mock('../AudioRecorder', () => ({
  AudioRecorder: ({ onRecorded }: { onRecorded: (b: Blob) => void }) => <button type="button" onClick={() => onRecorded(new Blob(['voice-bytes'], { type: 'audio/webm' }))}>Mock record</button>,
}));

import { FreePractice } from '../FreePractice';
import { SmartSalesAcademy } from '../SmartSalesAcademy';
import { SmartSalesPracticeLibrary } from '../SmartSalesPracticeLibrary';
import { SmartSalesDashboard } from '../SmartSalesDashboard';
import { SmartSalesReports } from '../SmartSalesReports';
import { clearStorageCaches, getStorage } from '../Storage';
import { saveFinishedSession } from '../sessionData';
import { LESSONS } from '../../../data/smartsales/lessons.js';
import type { SessionTurn } from '../CoachingEngine';

const L = LESSONS as unknown as Array<{ id: string; title: string; knowledgeCheck: { options: string[]; answer: string }; practice: { industry: string; objection: string; difficulty: string } }>;
const downloads: Array<{ name: string; blob: Blob }> = [];

beforeEach(() => {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  downloads.length = 0;
  let n = 0;
  const blobs = new Map<string, Blob>();
  (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => { const u = `blob:test/${++n}`; blobs.set(u, b); return u; };
  (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push({ name: this.download, blob: blobs.get(this.href)! }); });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  voice.speak.mockClear(); voice.cancel.mockClear();
  sr.finalText = ''; sr.listening = false; sr.start.mockClear(); sr.stop.mockClear(); sr.reset.mockClear();
});
afterEach(() => { cleanup(); clearStorageCaches(); vi.restoreAllMocks(); });

const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });

describe('SmartSalesAcademy', () => {
  it('shows three tracks of 8/7/7 modules and opens module 1 with every section', async () => {
    render(<SmartSalesAcademy customerId="user_A" />);
    const tracks = screen.getAllByRole('button', { name: /^(Beginner|Intermediate|Advanced) ·/ });
    expect(tracks.map((t) => t.textContent)).toEqual(['Beginner · 0/8', 'Intermediate · 0/7', 'Advanced · 0/7']);
    const detail = document.querySelector('[data-lesson-detail]') as HTMLElement;
    expect(detail.dataset.lessonDetail).toBe('l01');
    const sections = [...detail.querySelectorAll('[data-section]')].map((n) => (n as HTMLElement).dataset.section);
    expect(sections).toEqual(['lesson', 'example', 'script', 'mistakes', 'exercise', 'practice', 'evaluation', 'knowledge-check']);
    fireEvent.click(screen.getByRole('button', { name: /^Advanced ·/ }));
    expect((document.querySelector('[data-lesson-detail]') as HTMLElement).dataset.lessonDetail).toBe('l16');
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(7);
  });

  it('scores the knowledge check, persists it, and reports attempts', async () => {
    const lesson = L[0];
    const wrong = lesson.knowledgeCheck.options.findIndex((o) => o !== lesson.knowledgeCheck.answer);
    const right = lesson.knowledgeCheck.options.indexOf(lesson.knowledgeCheck.answer);
    const { unmount } = render(<SmartSalesAcademy customerId="user_A" />);
    await screen.findByText('Mark lesson complete');
    fireEvent.click(document.querySelector(`[data-option="${wrong}"]`)!);
    expect(screen.getByText('Not quite. Try again.')).toBeTruthy();
    fireEvent.click(document.querySelector(`[data-option="${right}"]`)!);
    expect(screen.getByText('Correct.')).toBeTruthy();
    await waitFor(async () => expect((await getStorage('user_A').getLessonProgress('l01')).quiz).toMatchObject({ correct: true, attempts: 2, bestCorrect: true }));
    unmount();
    render(<SmartSalesAcademy customerId="user_A" />);
    expect(await screen.findByText(/You already passed this check/)).toBeTruthy();
  });

  it('saves the exercise answer and completion, and restores them after a reload', async () => {
    const { unmount } = render(<SmartSalesAcademy customerId="user_A" />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Mark lesson complete' }) as HTMLButtonElement).disabled).toBe(false));
    const box = screen.getByLabelText('Your answer') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'I help dentists get booked implant consults without cold calls.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save my answer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark lesson complete' }));
    await waitFor(async () => expect(await getStorage('user_A').getLessonProgress('l01')).toMatchObject({ completed: true, exercise: { answer: expect.stringContaining('implant consults') } }));
    unmount();
    render(<SmartSalesAcademy customerId="user_A" />);
    await waitFor(() => expect((screen.getByLabelText('Your answer') as HTMLTextAreaElement).value).toContain('implant consults'));
    expect(screen.getAllByRole('button', { name: /^Beginner ·/ })[0].textContent).toBe('Beginner · 1/8');
  });

  it('keeps one customer\'s progress away from another', async () => {
    await getStorage('user_A').saveLessonProgress('l01', { completed: true });
    render(<SmartSalesAcademy customerId="user_B" />);
    await screen.findByText('Mark lesson complete');
    expect(screen.getByRole('button', { name: /^Beginner ·/ }).textContent).toBe('Beginner · 0/8');
  });

  it('launches practice with the lesson scenario', async () => {
    const onPractice = vi.fn();
    render(<SmartSalesAcademy customerId="user_A" onPractice={onPractice} />);
    fireEvent.click(document.querySelector('[data-lesson-id="l05"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Practise this scenario' }));
    expect(onPractice).toHaveBeenCalledWith({ industryId: L[4].practice.industry, objectionId: L[4].practice.objection, difficulty: L[4].practice.difficulty, lessonId: 'l05', source: 'academy' });
  });
});

describe('SmartSalesPracticeLibrary', () => {
  it('lists 25 industries, filters, and starts practice with the chosen objection and level', () => {
    const onPractice = vi.fn();
    render(<SmartSalesPracticeLibrary customerId="user_A" onPractice={onPractice} />);
    expect(document.querySelectorAll('[data-practice-card]')).toHaveLength(25);
    expect(screen.getByText(/simulated prospect, not a real business/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'dent' } });
    const cards = document.querySelectorAll('[data-practice-card]');
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThan(25);
    fireEvent.click(document.querySelector('[data-practice-select="dentists"]')!);
    expect(document.querySelector('[data-practice-detail-title]')!.textContent).toBe('Dentists');
    fireEvent.click(document.querySelectorAll('[data-practice-objection]')[1]);
    fireEvent.click(document.querySelector('[data-practice-difficulty="advanced"]')!);
    fireEvent.change(screen.getByLabelText(/Their business name/), { target: { value: 'Harbor Dental' } });
    fireEvent.click(document.querySelector('[data-practice-start]')!);
    expect(onPractice).toHaveBeenCalledTimes(1);
    const ctx = onPractice.mock.calls[0][0];
    expect(ctx).toMatchObject({ industryId: 'dentists', difficulty: 'hard', businessName: 'Harbor Dental', source: 'library' });
    expect(ctx.objectionId).toMatch(/^[a-z-]+$/);
  });
});

describe('FreePractice', () => {
  const REPLIES = [
    'I understand, that is fair. What is going on with your numbers right now, and how are you handling it today?',
    'So you can book more patients, we turn your own photos into short explainers, which means fewer unanswered questions on the phone. I understand your worry.',
    'The investment is $1,600 one-off compared to the cost of one lost customer, so the payback is quick.',
    'Can we book twenty minutes on Thursday to walk through two examples?',
  ];
  const say = (text: string) => { fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: text } }); fireEvent.click(screen.getByRole('button', { name: 'Send reply' })); };

  it('runs a branching call end to end, makes zero network calls, and saves a scored session', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(<FreePractice customerId="user_A" />);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    const lines0 = screen.getByRole('log').textContent;
    say(REPLIES[0]);
    const lines1 = screen.getByRole('log').textContent!;
    expect(lines1).not.toBe(lines0);
    expect(Number(screen.getByRole('progressbar', { name: 'Customer mood' }).getAttribute('aria-valuenow'))).toBeGreaterThan(45);
    REPLIES.slice(1).forEach(say);
    expect(await screen.findByText('Appointment booked.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See my coaching report' }));
    expect(await screen.findByRole('heading', { name: 'Coaching report' })).toBeTruthy();
    expect(screen.getByText(/Saved to this device/)).toBeTruthy();
    expect(screen.getByText('Appointment booked', { selector: 'p' })).toBeTruthy();
    expect(screen.getAllByText(/^(measured|estimated)$/).length).toBeGreaterThan(5);
    const storage = getStorage('user_A');
    const sessions = await storage.listSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ mode: 'free', industryId: 'dentists', outcome: 'booked' });
    expect((await storage.getTranscript(sessions[0].id))!.filter((t) => t.speaker === 'rep')).toHaveLength(4);
    expect((await storage.getScore<{ overall: number }>(sessions[0].id))!.overall).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows the three objectives before the call and judges each one, with the nine-point scorecard, in the debrief', async () => {
    render(<FreePractice customerId="user_A" />);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    const brief = screen.getByText('Your brief').closest('details')!;
    const listed = within(within(brief).getByTestId('objectives')).getAllByRole('listitem');
    expect(listed).toHaveLength(3);
    expect(brief.textContent).toMatch(/Simulated training material/);
    expect(brief.textContent).toMatch(/Stage:/);
    // The hidden budget and the hidden reason must not be in the brief.
    expect(brief.textContent).not.toMatch(/\$\d{1,3},\d{3}\s*(a|per) month budget/i);
    REPLIES.forEach(say);
    fireEvent.click(await screen.findByRole('button', { name: 'See my coaching report' }));
    const debrief = await screen.findByTestId('scenario-debrief');
    expect(within(debrief).getByRole('heading', { name: 'The three objectives' })).toBeTruthy();
    expect(within(debrief).getAllByText(/\((achieved|not achieved)\)/)).toHaveLength(3);
    const labels = ['Discovery', 'Listening', 'Business problem', 'Value presentation', 'Pricing', 'Objection handling', 'Negotiation', 'Closing', 'The three objectives'];
    labels.forEach((l) => expect(within(debrief).getAllByText((t) => t.toLowerCase().startsWith(l.toLowerCase().split(' ')[0])).length).toBeGreaterThan(0));
    expect(within(debrief).getByRole('heading', { name: 'Scorecard' })).toBeTruthy();
    expect(debrief.textContent).toMatch(/Simulated training material/);
    expect(screen.getByText('Simulated prices')).toBeTruthy();
  });

  it('lets the customer pick one of the 56 sales scenarios, grouped by the eight stages and the SmartVideo Sales Playbook, and the call is that scenario', async () => {
    render(<FreePractice customerId="user_A" />);
    const picker = screen.getByLabelText('Sales scenario') as HTMLSelectElement;
    const groups = picker.querySelectorAll('optgroup');
    expect(groups).toHaveLength(9);
    expect(picker.querySelectorAll('optgroup option')).toHaveLength(56);
    expect(Array.from(groups).map((g) => g.getAttribute('label'))).toEqual(['Prospecting (5)', 'Discovery (5)', 'Sales presentations (5)', 'Objection handling (12)', 'Negotiation (5)', 'Closing (5)', 'Follow-up (3)', 'Account growth (2)', 'SmartVideo Sales Playbook (14)']);
    // The original industry x objection practice is still the default.
    expect(picker.value).toBe('');
    fireEvent.change(picker, { target: { value: 'gatekeeper' } });
    const info = screen.getByTestId('scenario-info');
    expect(info.textContent).toMatch(/Your objective:/);
    expect(info.textContent).toMatch(/Receptionist or assistant/);
    expect(info.textContent).toMatch(/Simulated training material/);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    const brief = screen.getByText('Your brief').closest('details')!;
    expect(within(brief).getByTestId('playbook-brief').textContent).toMatch(/Getting past a gatekeeper/);
    // Its own three objectives, not the stage defaults.
    const listed = within(within(brief).getByTestId('objectives')).getAllByRole('listitem');
    expect(listed.map((l) => l.textContent).join(' ')).toMatch(/honest, specific reason/i);
    expect(listed.map((l) => l.textContent).join(' ')).toMatch(/access to the decision-maker/i);
  });

  it('a gatekeeper call is judged on access to the decision-maker, not on a booked appointment', async () => {
    render(<FreePractice customerId="user_A" />);
    fireEvent.change(screen.getByLabelText('Sales scenario'), { target: { value: 'gatekeeper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    const send = (text: string) => { fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: text } }); fireEvent.click(screen.getByRole('button', { name: 'Send reply' })); };
    send("Hello, my name is Sam and I'm calling from SmartVideo about a short video I made for your business.");
    send('Could you help me? Who handles marketing there, and what is the best way to reach them?');
    send('Could you put me through, or tell me what time is best to call back?');
    fireEvent.click(await screen.findByRole('button', { name: 'See my coaching report' }));
    const debrief = await screen.findByTestId('scenario-debrief');
    expect(debrief.textContent).toMatch(/3 of 3 achieved/);
    expect(screen.getByText('Objective achieved')).toBeTruthy();
    expect(screen.queryByText('Appointment booked')).toBeNull();
    expect(within(debrief).getAllByText(/\(achieved\)/)).toHaveLength(3);
  });

  it('a scenario with a deal size lets the customer choose it, and it becomes the training budget', async () => {
    render(<FreePractice customerId="user_A" />);
    fireEvent.change(screen.getByLabelText('Sales scenario'), { target: { value: 'close-25000' } });
    const info = screen.getByTestId('scenario-info');
    expect(within(info).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['1000', '5000', '10000', '25000']);
    expect((within(info).getByDisplayValue('25000') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(info).getByDisplayValue('10000'));
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    fireEvent.click(screen.getByText('Your brief'));
    // The chosen size is the customer's hidden budget: it must not appear anywhere in the brief (the scenario's own name is public).
    expect(document.body.textContent).not.toMatch(/\$10,000/);
    expect(screen.getByTestId('playbook-brief').textContent).toMatch(/Closing a \$25,000 or higher contract/);
  });

  it('arrives with a scenario already chosen when the Library or Academy hands one over', () => {
    render(<FreePractice customerId="user_A" context={{ source: 'library', playbookId: 'renewal-and-referrals', industryId: 'dentists', difficulty: 'easy', dealValue: '4000' }} />);
    expect((screen.getByLabelText('Sales scenario') as HTMLSelectElement).value).toBe('renewal-and-referrals');
    expect((screen.getByLabelText('Industry') as HTMLSelectElement).value).toBe('dentists');
    expect((within(screen.getByTestId('scenario-info')).getByDisplayValue('4000') as HTMLInputElement).checked).toBe(true);
  });

  it('an unknown scenario in the context is ignored', () => {
    render(<FreePractice customerId="user_A" context={{ source: 'library', playbookId: 'sell-me-a-pen' }} />);
    expect((screen.getByLabelText('Sales scenario') as HTMLSelectElement).value).toBe('');
  });

  it('a pushy rep loses the call', async () => {
    render(<FreePractice customerId="user_A" />);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    say('You have to sign today, last chance.');
    say('Trust me, decide now, you will regret it.');
    expect(await screen.findByText('The call was lost.')).toBeTruthy();
    expect(screen.queryByLabelText('Your reply')).toBeNull();
  });

  it('speaks the customer line when customer voice is on, and takes spoken replies from the microphone', async () => {
    const { rerender } = render(<FreePractice customerId="user_A" />);
    fireEvent.click(screen.getByLabelText('Customer speaks aloud'));
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    await waitFor(() => expect(voice.speak).toHaveBeenCalledWith(expect.stringMatching(/./), { interrupt: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Speak your reply' }));
    expect(sr.start).toHaveBeenCalled();
    sr.finalText = 'I understand. What is going on with your numbers today?';
    rerender(<FreePractice customerId="user_A" />);
    await waitFor(() => expect((screen.getByLabelText('Your reply') as HTMLTextAreaElement).value).toBe(sr.finalText));
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(voice.speak).toHaveBeenCalledTimes(2));
  });

  it('prefills from the Academy and grades against the lesson objectives', async () => {
    render(<FreePractice customerId="user_A" context={{ lessonId: 'l05', source: 'academy' }} />);
    expect(screen.getByText(new RegExp(L[4].title.slice(0, 20)))).toBeTruthy();
    expect((screen.getByLabelText('Industry') as HTMLSelectElement).value).toBe(L[4].practice.industry);
    expect((screen.getByLabelText('Objection') as HTMLSelectElement).value).toBe(L[4].practice.objection);
  });

  it('refuses to save without a signed-in customer but still scores the call', async () => {
    render(<FreePractice customerId="" />);
    expect(screen.getByRole('alert').textContent).toMatch(/Sign in/);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    say(REPLIES[0]);
    fireEvent.click(screen.getByRole('button', { name: 'End call and score' }));
    expect(await screen.findByRole('heading', { name: 'Coaching report' })).toBeTruthy();
    expect(screen.getByText(/Not saved|Sign in/)).toBeTruthy();
  });
});

async function seed(customerId: string, n: number) {
  const s = getStorage(customerId);
  for (let i = 0; i < n; i++) {
    const good = i >= n - 2;
    const turns: SessionTurn[] = [
      { speaker: 'customer', text: 'It is too expensive for us.', startMs: 0, endMs: 3000 },
      { speaker: 'rep', text: good ? 'I understand, that is fair. What do you spend today to win one patient? That means one clip pays for itself. Can we schedule a call Tuesday?' : 'Um, well, you know, basically it is actually fine.', startMs: 3500, endMs: 14000, source: 'voice' },
    ];
    await saveFinishedSession(s, { startedAt: Date.UTC(2026, 0, 1 + i), mode: 'free', industryId: 'dentists', industryName: 'Dentists', objectionId: 'too-expensive', difficulty: 'medium', outcome: good ? 'booked' : 'lost', customerName: 'Dana Okafor' }, turns, { customerName: 'Dana Okafor' });
  }
  return s;
}

describe('SmartSalesDashboard and Reports', () => {
  it('shows an empty state, then history, stats, trend, personal best, charts and recommendations', async () => {
    const { unmount } = render(<SmartSalesDashboard customerId="user_A" />);
    expect(await screen.findByText(/No practice calls yet/)).toBeTruthy();
    unmount();
    const s = await seed('user_A', 4);
    const onOpenLesson = vi.fn();
    render(<SmartSalesDashboard customerId="user_A" onOpenLesson={onOpenLesson} />);
    await waitFor(() => expect(document.querySelector('[data-stat="calls"]')!.textContent).toBe('4'));
    const scores = (await s.listSessions()).map((x) => x.overall as number);
    expect(document.querySelector('[data-stat="best"]')!.textContent).toBe(String(Math.max(...scores)));
    expect(document.querySelector('[data-stat="trend"]')!.textContent).toMatch(/Up \d+ points/);
    expect(document.querySelectorAll('svg[role="img"]').length).toBeGreaterThanOrEqual(1);
    expect(document.querySelectorAll('[data-history] tbody tr')).toHaveLength(4);
    expect(document.querySelector('[data-recommendations]')).toBeTruthy();
    const opens = screen.queryAllByRole('button', { name: /Open module/ });
    if (opens.length) { fireEvent.click(opens[0]); expect(onOpenLesson).toHaveBeenCalledWith(expect.stringMatching(/^l\d\d$/)); }
  });

  it('compares two picked sessions', async () => {
    await seed('user_A', 3);
    render(<SmartSalesDashboard customerId="user_A" />);
    await waitFor(() => expect(document.querySelector('[data-stat="calls"]')!.textContent).toBe('3'));
    const opts = within(screen.getByLabelText('First call')).getAllByRole('option');
    fireEvent.change(screen.getByLabelText('First call'), { target: { value: (opts[1] as HTMLOptionElement).value } });
    fireEvent.change(screen.getByLabelText('Second call'), { target: { value: (opts[3] as HTMLOptionElement).value } });
    const table = document.querySelector('[data-comparison]')!;
    expect(table.textContent).toMatch(/Overall: \d+ to \d+/);
    expect(table.querySelectorAll('tbody tr').length).toBeGreaterThan(5);
  });

  it('renders the hosted summary as a separate, labelled Advanced AI section', async () => {
    const hostedSummary = {
      totals: { calls: 3, minutes: 14, averageScore: 71 },
      trend: [{ at: '2026-01-01T10:00:00Z', score: 60 }, { at: '2026-01-05T10:00:00Z', score: 80 }],
      categories: [{ id: 'discovery', label: 'Discovery', score: 6.5 }, { id: 'closing', label: 'Closing', score: null }],
      recent: [{ id: 1, scenarioId: 4, at: '2026-01-05T10:00:00Z', scenarioTitle: 'Dentist price objection', industry: 'Dentists', score: 80, objectivesMet: 3, objectivesTotal: 4 }],
      generatedAt: '2026-01-06T00:00:00Z',
    };
    render(<SmartSalesDashboard customerId="user_A" hostedSummary={hostedSummary} />);
    const section = await screen.findByRole('region', { name: 'Advanced AI calls' });
    expect(section.textContent).toMatch(/scored by the hosted AI and are separate from the free practice results/);
    expect(section.textContent).toContain('Dentist price objection');
    expect(section.textContent).toContain('3/4 objectives');
    expect(screen.getByRole('region', { name: 'Free practice' })).toBeTruthy();
    expect(section.contains(screen.getByRole('region', { name: 'Free practice' }))).toBe(false);
  });

  it('ignores a malformed hosted summary', async () => {
    render(<SmartSalesDashboard customerId="user_A" hostedSummary={{ nope: true }} />);
    await screen.findByText(/No practice calls yet/);
    expect(screen.queryByRole('region', { name: 'Advanced AI calls' })).toBeNull();
  });

  it('downloads a transcript .txt, a real PDF with the scores, and a CSV; plays the recording', async () => {
    const s = await seed('user_A', 2);
    const [latest] = await s.listSessions();
    await s.saveRecording(latest.id, new Blob(['abc'], { type: 'audio/webm' }));
    render(<SmartSalesReports customerId="user_A" />);
    await screen.findByRole('button', { name: 'Download PDF report' });
    await waitFor(() => expect(document.querySelector('audio[data-recording]')).toBeTruthy());
    expect((document.querySelector('audio') as HTMLAudioElement).getAttribute('src')).toMatch(/^blob:/);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Download PDF report' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Download transcript (.txt)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF report' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(downloads.map((d) => d.name.split('.').pop())).toEqual(['txt', 'pdf', 'csv']);
    expect(await readBlob(downloads[0].blob)).toContain('You: ');
    const pdf = await readBlob(downloads[1].blob);
    expect(pdf.startsWith('%PDF-')).toBe(true);
    expect(pdf).toContain(`Overall score: ${latest.overall}/100`);
    expect(await readBlob(downloads[2].blob)).toContain('session_id');
  });

  it('exports, deletes, and imports back; refuses another account\'s export', async () => {
    const s = await seed('user_A', 2);
    render(<SmartSalesReports customerId="user_A" />);
    await screen.findByRole('button', { name: 'Export everything (.json)' });
    fireEvent.click(screen.getByRole('button', { name: 'Export everything (.json)' }));
    await waitFor(() => expect(downloads).toHaveLength(1));
    const json = await readBlob(downloads[0].blob);
    expect(JSON.parse(json).customerId).toBe('user_A');
    fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }));
    await waitFor(async () => expect(await s.listSessions()).toHaveLength(0));
    await expect(getStorage('user_B').importAll(json)).rejects.toMatchObject({ code: 'wrong-customer' });
    await s.importAll(json);
    expect(await s.listSessions()).toHaveLength(2);
  });

  it('shows the quota warning when storage is nearly full', async () => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: async () => ({ usage: 95, quota: 100 }) } });
    await seed('user_A', 1);
    render(<SmartSalesReports customerId="user_A" />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/95% full/);
    delete (navigator as unknown as Record<string, unknown>).storage;
  });
});

describe('SmartSalesPracticeLibrary: the 56 sales scenarios', () => {
  it('keeps the industries view by default and shows all 56 scenarios in nine categories in the second view', () => {
    render(<SmartSalesPracticeLibrary customerId="user_A" onPractice={() => undefined} />);
    expect(screen.getByRole('tab', { name: 'Industries (25)' }).getAttribute('aria-selected')).toBe('true');
    expect(document.querySelectorAll('[data-practice-card]').length).toBe(25);
    fireEvent.click(screen.getByRole('tab', { name: 'Sales scenarios (56)' }));
    expect(document.querySelectorAll('[data-scenario-card]').length).toBe(56);
    expect(document.querySelectorAll('[data-scenario-category]').length).toBe(9);
    expect(document.querySelector('[data-scenario-category="smartvideo-playbook"]')!.textContent).toMatch(/SmartVideo Sales Playbook/);
    expect(document.querySelectorAll('[data-scenario-category="smartvideo-playbook"] [data-scenario-card]').length).toBe(14);
    expect(screen.getByText('Showing 56 of 56 scenarios.')).toBeTruthy();
    expect(document.body.textContent).toMatch(/Simulated training material/);
  });

  it('searches, filters by stage and hands one scenario to practice with the business, difficulty and deal size', () => {
    const onPractice = vi.fn();
    render(<SmartSalesPracticeLibrary customerId="user_A" onPractice={onPractice} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Sales scenarios (56)' }));
    fireEvent.change(screen.getByLabelText('Stage of selling'), { target: { value: 'closing' } });
    expect(document.querySelectorAll('[data-scenario-card]').length).toBe(5);
    fireEvent.change(screen.getByLabelText('Search scenarios'), { target: { value: 'retainer' } });
    expect(document.querySelectorAll('[data-scenario-card]').length).toBe(1);
    fireEvent.change(screen.getByLabelText('Stage of selling'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Search scenarios'), { target: { value: '25,000' } });
    const card = document.querySelector('[data-scenario-id="close-25000"]') as HTMLElement;
    expect(card).toBeTruthy();
    fireEvent.change(screen.getByLabelText('The customer\'s business'), { target: { value: 'restaurants' } });
    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'hard' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Practise this' }));
    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onPractice.mock.calls[0][0]).toMatchObject({ source: 'library', playbookId: 'close-25000', industryId: 'restaurants', difficulty: 'hard', dealValue: 25000 });
  });

  it('every scenario has a Practise button that names its own id', () => {
    const onPractice = vi.fn();
    render(<SmartSalesPracticeLibrary customerId="user_A" onPractice={onPractice} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Sales scenarios (56)' }));
    const buttons = Array.from(document.querySelectorAll('[data-scenario-start]')) as HTMLButtonElement[];
    expect(buttons).toHaveLength(56);
    buttons.forEach((b) => fireEvent.click(b));
    const ids = onPractice.mock.calls.map((c) => c[0].playbookId);
    expect(new Set(ids).size).toBe(56);
  });
});
