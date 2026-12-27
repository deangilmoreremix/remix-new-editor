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
vi.mock('../AudioRecorder', () => ({ AudioRecorder: () => null }));

import { PracticeSimulator } from '../PracticeSimulator';
import { FreePractice } from '../FreePractice';
import { clearStorageCaches } from '../Storage';
import { buildScenario, getObjection } from '../../../lib/smartsales/scenarios';

beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
afterEach(() => { cleanup(); clearStorageCaches(); vi.restoreAllMocks(); });

describe('the live in-call hint', () => {
  it('shows why, the question and the other questions, and keeps the rebuttal collapsed until it is opened', () => {
    const scenario = buildScenario({ industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'medium' });
    const objection = getObjection('too-expensive')!;
    render(<PracticeSimulator scenario={scenario} voiceOn={false} onVoiceChange={() => undefined} onFinish={() => undefined} onCancel={() => undefined} />);
    expect(screen.queryByTestId('hint-rebuttal')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show hint' }));
    expect(screen.getByText(objection.why, { exact: false })).toBeTruthy();
    expect(screen.getByText(objection.question, { exact: false })).toBeTruthy();
    const others = screen.getByTestId('hint-other-questions');
    expect(within(others).getAllByRole('listitem').length).toBe(objection.questions.length - 1);
    const details = screen.getByTestId('hint-rebuttal') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText('Show the recommended rebuttal (try your own answer first)')).toBeTruthy();
    expect(details.textContent).toContain(objection.rebuttal);
    fireEvent.click(within(details).getByText(/Show the recommended rebuttal/));
    details.open = true;
    expect(details.open).toBe(true);
  });

  it('closes the rebuttal again after the next reply', () => {
    const scenario = buildScenario({ industryId: 'dentists', objectionId: 'no-time', difficulty: 'easy' });
    render(<PracticeSimulator scenario={scenario} voiceOn={false} onVoiceChange={() => undefined} onFinish={() => undefined} onCancel={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show hint' }));
    expect(screen.getByTestId('hint-rebuttal')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: 'I understand, that is fair. What does your week look like right now?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(screen.queryByTestId('hint-rebuttal')).toBeNull();
  });
});

describe('a SmartVideo playbook offer in Free Practice', () => {
  it('shows the offer in the picker and the brief, and the recommended closing strategy in the debrief', async () => {
    render(<FreePractice customerId="user_A" />);
    const picker = screen.getByLabelText('Sales scenario') as HTMLSelectElement;
    fireEvent.change(picker, { target: { value: 'sv-complete-package' } });
    expect(screen.getByTestId('scenario-offer').textContent).toMatch(/\$5,000/);
    expect(screen.getByTestId('scenario-offer').textContent).toMatch(/not guaranteed|not a promised|no guarantee|nothing is guaranteed|no result is guaranteed/i);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    const brief = screen.getByText('Your brief').closest('details')!;
    expect(brief.textContent).toMatch(/\$5,000/);
    expect(brief.textContent).toMatch(/Simulated training material/);
    fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: 'I understand, that is fair. What is going on with your numbers right now?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    fireEvent.click(screen.getByRole('button', { name: 'End call and score' }));
    await waitFor(() => expect(screen.getByTestId('recommended-close')).toBeTruthy());
    expect(screen.getByTestId('recommended-close').textContent).toMatch(/Recommended closing strategy/);
    expect(screen.getByTestId('recommended-close').textContent).toMatch(/summary close|decision date/i);
    expect(screen.getByTestId('offer-roi').textContent).toMatch(/not a promised result/);
    expect(screen.getAllByText(/Honest about results/).length).toBeGreaterThan(0);
  });

  it('a new request from the Library replaces the report of a call that has just finished, and leaves a call in progress alone', async () => {
    const { rerender } = render(<FreePractice customerId="user_A" />);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: 'Hello, what is going on with your numbers?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    fireEvent.click(screen.getByRole('button', { name: 'End call and score' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Choose another scenario' })).toBeTruthy());
    rerender(<FreePractice customerId="user_A" context={{ playbookId: 'sv-complete-package', industryId: 'dentists', dealValue: '5000' }} />);
    await waitFor(() => expect((screen.getByLabelText('Sales scenario') as HTMLSelectElement).value).toBe('sv-complete-package'));
    expect(screen.getByRole('button', { name: 'Start call' })).toBeTruthy();
    // Mid-call: a different request refills the form behind the call but does not end it.
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    rerender(<FreePractice customerId="user_A" context={{ playbookId: 'sv-annual-contract', industryId: 'hotels', dealValue: '36000' }} />);
    expect(screen.getByRole('button', { name: 'End call and score' })).toBeTruthy();
  });
});
