// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SmartChatDemo, { CHAT_STEPS, CLIP_SECONDS, PLAN, SAMPLE_PAUSES, START_STATE, cutSeconds, totalSeconds } from '../SmartChatDemo';

afterEach(() => cleanup());
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

describe('SmartChat demo page', () => {
  it('says it is a demo, needs no sign-in, and links to the app and the guide', () => {
    render(<SmartChatDemo openUrl="/x-open" aboutUrl="/x-about/" />);
    expect(screen.getByTestId('demo-banner').textContent).toMatch(/made-up sample data/i);
    expect(screen.getByTestId('demo-banner').textContent).toMatch(/Nothing is uploaded, edited, generated or exported/i);
    expect(screen.getAllByRole('link', { name: 'Open SmartChat' })[0].getAttribute('href')).toBe('/x-open');
    expect(screen.getByRole('link', { name: 'About SmartChat' }).getAttribute('href')).toBe('/x-about/');
  });

  it('shows the AI header image with the title over it, and a plain title without one', () => {
    const { unmount } = render(<SmartChatDemo headerSrc="/h.webp" />);
    expect(screen.getByTestId('demo-header').getAttribute('style')).toContain('/h.webp');
    expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1);
    unmount();
    render(<SmartChatDemo />);
    expect(screen.queryByTestId('demo-header')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Try SmartChat');
  });

  it('chat: each message adds a reply and moves the sample timeline; the finished edit matches the real run', () => {
    render(<SmartChatDemo />);
    expect(screen.getByTestId('chip-length').textContent).toMatch(/empty/);
    fireEvent.click(screen.getByTestId('send-next'));
    expect(screen.getByTestId('chip-length').textContent).toBe('Length 30.00 s');
    fireEvent.click(screen.getByTestId('send-next'));
    expect(screen.getByTestId('chip-length').textContent).toBe('Length 24.97 s');
    for (let i = 2; i < CHAT_STEPS.length; i++) fireEvent.click(screen.getByTestId('send-next'));
    expect(screen.getByText(/That is the whole edit/)).toBeTruthy();
    expect(screen.getByText(/9:16 vertical/)).toBeTruthy();
    expect(screen.getByText(/Exported \(sample\)/)).toBeTruthy();
    expect(screen.getByTestId('chat-log').textContent).toMatch(/aero-blender-finished\.mp4/);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByTestId('chip-length').textContent).toMatch(/empty/);
  });

  it('state maths: silences shorten the talk clip and speed-up halves the b-roll', () => {
    const end = CHAT_STEPS.reduce((s, c) => c.apply(s), START_STATE);
    expect(end.talk).toBe(18.97);
    expect(end.broll).toBe(3);
    expect(totalSeconds(end)).toBe(21.97);
  });

  it('silences: only pauses at least as long as the setting are cut, and undo restores the clip', () => {
    render(<SmartChatDemo />);
    tab('Cut the silences');
    expect(screen.getByTestId('silence-note').textContent).toMatch(/will be cut/);
    fireEvent.click(screen.getByTestId('remove-silences'));
    const all = cutSeconds(SAMPLE_PAUSES, 1);
    expect(screen.getByTestId('silence-note').textContent).toContain(`Removed ${all.toFixed(2)} s`);
    expect(screen.getByTestId('pause-a').className).not.toMatch(/scd-gone/);
    expect(screen.getByTestId('pause-b').className).toMatch(/scd-gone/);
    fireEvent.change(screen.getByTestId('min-pause'), { target: { value: '3' } });
    expect(screen.getByTestId('silence-note').textContent).toMatch(/will be cut/);
    fireEvent.click(screen.getByTestId('remove-silences'));
    expect(screen.getByTestId('silence-note').textContent).toContain('Removed 0.00 s');
    expect(CLIP_SECONDS).toBe(24);
  });

  it('review: apply is disabled with nothing ticked and reports the number applied', () => {
    render(<SmartChatDemo />);
    tab('Review team');
    expect(screen.getByTestId('review-note').textContent).toMatch(/Nothing changes until/);
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect((screen.getByTestId('apply-checked') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(new RegExp(PLAN[0].text.slice(0, 20))));
    fireEvent.click(screen.getByTestId('apply-checked'));
    expect(screen.getByTestId('review-note').textContent).toMatch(/Applied 1 edit in one step/);
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    fireEvent.click(screen.getByTestId('apply-checked'));
    expect(screen.getByTestId('review-note').textContent).toMatch(new RegExp(`Applied ${PLAN.length} edits`));
  });

  it('product: the brief follows the ticked selling points', () => {
    render(<SmartChatDemo />);
    tab('Product library');
    expect(screen.getByTestId('product-brief').textContent).toMatch(/Self-cleaning in 30 seconds; Three speeds/);
    fireEvent.click(screen.getByLabelText('Three speeds'));
    fireEvent.click(screen.getByLabelText('Self-cleaning in 30 seconds'));
    expect(screen.getByTestId('product-brief').textContent).toMatch(/Pick at least one selling point/);
  });

  it('uses outlined buttons only: no inline filled backgrounds', () => {
    const { container } = render(<SmartChatDemo />);
    const css = container.querySelector('style')!.textContent!;
    const btn = css.split('\n').find((l) => l.startsWith('.scd-btn{'))!;
    expect(btn).toMatch(/background:transparent/);
    expect(btn).toMatch(/border:1px solid var\(--scd-accent\)/);
  });
});
