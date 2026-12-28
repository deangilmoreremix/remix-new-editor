// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import SmartSocialDemo, { CHANNELS, SAMPLE_POSTS, SAMPLE_ROWS } from '../SmartSocialDemo';

afterEach(() => cleanup());
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

describe('SmartSocial demo page', () => {
  it('says it is a demo, needs no sign-in, and links to the app and the public page', () => {
    render(<SmartSocialDemo openUrl="/x-open" aboutUrl="/x-about/" />);
    expect(screen.getByTestId('demo-banner').textContent).toMatch(/made-up sample data/i);
    expect(screen.getByTestId('demo-banner').textContent).toMatch(/Nothing is saved, generated, sent or posted/i);
    expect(screen.getAllByRole('link', { name: 'Open SmartSocial' })[0].getAttribute('href')).toBe('/x-open');
    expect(screen.getByRole('link', { name: 'About SmartSocial' }).getAttribute('href')).toBe('/x-about/');
  });

  it('calendar: moving a post changes its plan only and says it was not posted', () => {
    render(<SmartSocialDemo />);
    const first = SAMPLE_POSTS[0];
    const post = screen.getByTestId(`post-${first.id}`);
    fireEvent.change(within(post).getByRole('combobox'), { target: { value: '5' } });
    const sat = screen.getByRole('listitem', { name: 'Sat' });
    expect(within(sat).getByText(first.title)).toBeTruthy();
    expect(screen.getByTestId('calendar-note').textContent).toMatch(/not posted/i);
    expect(screen.getByText(/nothing is posted automatically/i)).toBeTruthy();
  });

  it('composer: shows a preview per channel, flags the channel whose limit is passed, and saves a draft locally', () => {
    render(<SmartSocialDemo />);
    tab('Composer');
    const x = CHANNELS.find((c) => c.id === 'x')!;
    fireEvent.change(screen.getByTestId('composer-text'), { target: { value: 'a'.repeat(x.limit + 20) } });
    expect(screen.getByTestId('count-x').textContent).toBe(`${x.limit + 20} / ${x.limit}`);
    expect(within(screen.getByTestId('preview-x')).getByRole('alert').textContent).toMatch(/20 characters over/);
    expect(within(screen.getByTestId('preview-linkedin')).queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByLabelText('Instagram'));
    expect(screen.getByTestId('preview-instagram')).toBeTruthy();
    fireEvent.click(screen.getByTestId('save-draft'));
    expect(screen.getByTestId('draft-note').textContent).toMatch(/Nothing was posted or stored/);
  });

  it('bulk: one project per row, a missing value leaves the layer off, and paid generation stays at 0 in every mode', () => {
    render(<SmartSocialDemo />);
    tab('Bulk Create');
    expect(screen.getByTestId('bulk-facts').textContent).toContain(`${SAMPLE_ROWS.length} rows become ${SAMPLE_ROWS.length} editable video projects`);
    expect(screen.getByTestId('headline-priya').textContent).toBe('Nair Dental');
    expect(screen.getByTestId('omitted-sofia').textContent).toMatch(/left off/);
    expect(screen.queryByTestId('omitted-priya')).toBeNull();
    fireEvent.change(screen.getByTestId('map-headline'), { target: { value: 'name' } });
    expect(screen.getByTestId('headline-priya').textContent).toBe('Priya');
    for (const mode of ['Hybrid', 'Full AI']) {
      fireEvent.click(screen.getByLabelText(new RegExp(`^${mode}`)));
      expect(screen.getByTestId('mode-note').textContent).toMatch(/This demo generates nothing/);
      expect(screen.getByTestId('paid-count').textContent).toBe('0');
    }
  });

  it('approvals: publish needs the explicit tick and ends with nothing sent', () => {
    render(<SmartSocialDemo />);
    tab('Approvals');
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve as the client' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark ready to publish' }));
    const publish = screen.getByTestId('publish') as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('confirm-publish'));
    expect(publish.disabled).toBe(false);
    fireEvent.click(publish);
    expect(screen.getByTestId('approval-note').textContent).toMatch(/nothing was sent anywhere/i);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByRole('button', { name: 'Send for approval' })).toBeTruthy();
  });

  it('makes no network request', () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    render(<SmartSocialDemo />);
    for (const n of ['Composer', 'Bulk Create', 'Approvals']) tab(n);
    expect(f).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
