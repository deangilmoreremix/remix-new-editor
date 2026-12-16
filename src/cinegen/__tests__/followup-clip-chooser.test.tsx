// @vitest-environment jsdom
// The clip chooser shown before a CineGen follow-up is created: the picks, swapping, the logo checkbox, own footage and Cancel.
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FollowupClipChooser } from '@cinegen/components/analytics/followup-clip-chooser';
import type { LibraryClip } from '@cinegen/lib/leads/followup-templates';

const clip = (id: string, over: Partial<LibraryClip> = {}): LibraryClip => ({
  id, title: `Clip ${id}`, videoSrc: `/cdn/${id}.webm`, posterSrc: `/cdn/${id}.jpg`, duration: 6, aspectRatio: '16:9', category: 'Commercial', subcategory: 'Sushi', group: 'Food', topics: [], tags: [], branding: 'none', orientation: 'landscape', ...over,
});
// Titles score by the order of the ids: s1..s5 plain (title match), plus a logo clip that scores higher.
const library = [
  clip('s1', { title: 'Sushi one' }), clip('s2', { title: 'Sushi two' }), clip('s3', { title: 'Sushi three' }), clip('s4', { title: 'Sushi four' }), clip('s5', { title: 'Sushi five' }),
  clip('logo', { title: 'Sushi sushi bar', branding: 'logo' }),
];
const setup = () => {
  const onCreate = vi.fn(); const onUseOwnFootage = vi.fn(); const onCancel = vi.fn();
  render(<FollowupClipChooser brief={{ interest: 'Sushi' }} interestMap={[]} library={library} onCreate={onCreate} onUseOwnFootage={onUseOwnFootage} onCancel={onCancel} />);
  return { onCreate, onUseOwnFootage, onCancel };
};
const pickIds = () => within(screen.getByTestId('followup-picks')).getAllByRole('listitem').map((li) => li.getAttribute('data-testid')!.replace('followup-pick-', ''));
afterEach(cleanup);

describe('FollowupClipChooser', () => {
  it('shows the three best clips with poster, title and duration, and the rest as alternates', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Choose clips for this follow-up' })).toBeInTheDocument();
    const ids = pickIds();
    expect(ids).toHaveLength(3);
    const card = screen.getByTestId(`followup-pick-${ids[0]}`);
    expect(within(card).getByText(/^Clip |Sushi/)).toBeInTheDocument();
    expect(card.querySelector('img')).toHaveAttribute('src', `/cdn/${ids[0]}.jpg`);
    expect(within(card).getByText('6 s')).toBeInTheDocument();
    expect(within(screen.getByTestId('followup-alternates')).getAllByRole('listitem')).toHaveLength(2); // the logo clip is not offered yet
    expect(screen.queryByTestId('followup-pick-logo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('followup-alt-logo')).not.toBeInTheDocument();
  });

  it('swaps a pick for an alternate: remove one, add another, and the choice goes out in order', () => {
    const { onCreate } = setup();
    const [first, second, third] = pickIds();
    fireEvent.click(screen.getAllByRole('button', { name: /^Add/ })[0]); // full: ignored
    expect(pickIds()).toHaveLength(3);
    fireEvent.click(within(screen.getByTestId(`followup-pick-${second}`)).getByRole('button', { name: /^Remove/ }));
    expect(pickIds()).toEqual([first, third]);
    const alt = within(screen.getByTestId('followup-alternates')).getAllByRole('listitem')[0].getAttribute('data-testid')!.replace('followup-alt-', '');
    fireEvent.click(screen.getByTestId(`followup-alt-${alt}`).querySelector('button')!);
    expect(pickIds()).toEqual([first, third, alt]);
    fireEvent.click(screen.getByTestId('followup-clips-create'));
    expect(onCreate).toHaveBeenCalledWith([first, third, alt]);
  });

  it('never goes below one pick', () => {
    setup();
    for (let i = 0; i < 5; i += 1) {
      const btn = within(screen.getByTestId('followup-picks')).getAllByRole('button', { name: /^Remove/ })[0];
      fireEvent.click(btn);
    }
    expect(pickIds()).toHaveLength(1);
    expect(screen.getByTestId('followup-clips-create')).not.toBeDisabled();
  });

  it('recomputes the candidates when logo clips are included', () => {
    setup();
    const box = screen.getByLabelText('Include clips with a logo or watermark');
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(box).toBeChecked();
    expect(pickIds()[0]).toBe('logo'); // the branded clip scores highest
    expect(pickIds()).toHaveLength(3);
    fireEvent.click(box);
    expect(pickIds()).not.toContain('logo');
  });

  it('Use my own footage instead and Cancel report back without clips', () => {
    const { onCreate, onUseOwnFootage, onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Use my own footage instead' }));
    expect(onUseOwnFootage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('followup-clips-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onCreate).not.toHaveBeenCalled();
  });
});
