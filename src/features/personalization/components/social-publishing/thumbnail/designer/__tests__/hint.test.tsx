// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { Hint } from '../designerUi';
import { TIPS } from '../personalized';

afterEach(cleanup);

describe('Hint tooltip', () => {
  it('opens on focus, describes the button, and closes on Escape', () => {
    render(<Hint tip={TIPS.landingUrl} />);
    const b = screen.getByTestId('hint-button');
    expect(screen.queryByTestId('hint-popup')).toBeNull();
    fireEvent.focus(b);
    const pop = screen.getByRole('tooltip');
    expect(pop.textContent).toContain('QR code');
    expect(b.getAttribute('aria-describedby')).toBe(pop.id);
    fireEvent.keyDown(b, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('a tap that follows the hover or focus which opened the hint keeps it open', () => {
    render(<Hint tip={TIPS.firstName} />);
    const b = screen.getByTestId('hint-button');
    fireEvent.focus(b);
    fireEvent.click(b);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.click(b);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(b.parentElement as HTMLElement);
    fireEvent.click(b);
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });
  it('toggles on tap and never submits a surrounding form', () => {
    const onSubmit = (e: React.FormEvent) => { e.preventDefault(); throw new Error('submitted'); };
    render(<form onSubmit={onSubmit}><Hint tip={TIPS.firstName} /></form>);
    const b = screen.getByTestId('hint-button');
    fireEvent.click(b);
    expect(screen.getByRole('tooltip').textContent).toContain('Hi Priya');
    fireEvent.click(b);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('every tip has a title and a plain-language body, and none promise results the engine does not give', () => {
    for (const [k, t] of Object.entries(TIPS)) {
      expect(t.title.length, k).toBeGreaterThan(2);
      expect(t.body.length, k).toBeGreaterThan(30);
      expect(t.body, k).not.toMatch(/guarantee|boost your|more clicks/i)
    }
  });
});
