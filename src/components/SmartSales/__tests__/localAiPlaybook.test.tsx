// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const voice = { speak: vi.fn(async () => undefined), cancel: vi.fn(), speaking: false, voices: [], voiceId: 'v1' };
const sr = { supported: true, listening: false, interim: '', finalText: '', start: vi.fn(), stop: vi.fn(), reset: vi.fn(), error: null as string | null, level: 0, permission: 'granted' };
vi.mock('../VoiceProvider', () => ({ useVoice: () => voice, useVoiceOptional: () => null, VoiceProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>, VoiceSettings: () => null }));
vi.mock('../SpeechRecognition', () => ({ useSpeechRecognition: () => sr, MicrophoneControls: () => null }));

import { LocalAI } from '../LocalAI';

afterEach(() => cleanup());

async function runCall(context: Record<string, unknown>) {
  render(<LocalAI customerId="user_A" context={context} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
  fireEvent.change(await screen.findByLabelText('Your reply'), { target: { value: 'I understand, that is fair. What is going on with your numbers right now?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  const end = await screen.findByRole('button', { name: 'End call and get coaching' });
  await waitFor(() => expect((end as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(end);
  await screen.findByTestId('local-debrief', undefined, { timeout: 5000 });
}

describe('Local AI debrief for a SmartVideo playbook offer', () => {
  it('shows the recommended closing strategy and the ROI line', async () => {
    await runCall({ playbookId: 'sv-complete-package', industryId: 'dentists', objectionId: 'too-expensive' });
    expect(screen.getByTestId('recommended-close').textContent).toMatch(/Recommended closing strategy/);
    expect(screen.getByTestId('recommended-close').textContent).toMatch(/summary close|decision date/i);
    expect(screen.getByTestId('offer-roi').textContent).toMatch(/not a promised result/);
  });

  it('shows neither for a plain scenario', async () => {
    await runCall({ industryId: 'dentists', objectionId: 'too-expensive' });
    expect(screen.queryByTestId('recommended-close')).toBeNull();
    expect(screen.queryByTestId('offer-roi')).toBeNull();
  });
});
