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
// Each card has a Preview button and an Add / Remove button: this finds the second.
const actionButton = (testId: string) => within(screen.getByTestId(testId)).getByRole('button', { name: /^(Add|Remove) / });
afterEach(cleanup);

describe('FollowupClipChooser', () => {
  it('shows the three best clips with poster, title and duration, and the rest as alternates', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Choose clips for this follow-up' })).toBeInTheDocument();
    expect(pickIds()).toEqual(['s1', 's2', 's3']);
    const card = screen.getByTestId('followup-pick-s1');
    expect(within(card).getByText('Sushi one')).toBeInTheDocument();
    expect(card.querySelector('img')).toHaveAttribute('src', '/cdn/s1.jpg');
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
    fireEvent.click(screen.getByTestId(`followup-alt-${alt}`).querySelector('button[data-action]')!);
    expect(pickIds()).toEqual([first, third, alt]);
    fireEvent.click(screen.getByTestId('followup-clips-create'));
    expect(onCreate).toHaveBeenCalledWith([first, third, alt]);
  });

  it('moves focus to the clip in its new list after Add and Remove, and disables the buttons at the limits', () => {
    setup();
    expect(actionButton('followup-alt-s4')).toBeDisabled(); // three picks: Add is disabled
    fireEvent.click(actionButton('followup-pick-s2'));
    expect(actionButton('followup-alt-s2')).toHaveFocus();
    fireEvent.click(actionButton('followup-alt-s2'));
    expect(actionButton('followup-pick-s2')).toHaveFocus();
  });

  it('never goes below one pick', () => {
    setup();
    for (let i = 0; i < 5; i += 1) {
      const btn = within(screen.getByTestId('followup-picks')).getAllByRole('button', { name: /^Remove/ })[0];
      fireEvent.click(btn);
    }
    expect(pickIds()).toHaveLength(1);
    expect(actionButton(`followup-pick-${pickIds()[0]}`)).toBeDisabled();
    expect(screen.getByText('One clip is the minimum.')).toBeInTheDocument();
    expect(screen.getByTestId('followup-clips-create')).not.toBeDisabled();
  });

  it('recomputes the candidates when logo clips are included', () => {
    setup();
    const box = screen.getByLabelText('Include clips with a logo or watermark');
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(box).toBeChecked();
    expect(pickIds()).toEqual(['s1', 's2', 's3']); // current picks stay
    expect(screen.getByTestId('followup-alt-logo')).toBeInTheDocument(); // the logo clip is now offered
    fireEvent.click(actionButton('followup-pick-s3'));
    fireEvent.click(actionButton('followup-alt-logo'));
    expect(pickIds()).toEqual(['s1', 's2', 'logo']);
    fireEvent.click(box);
    expect(pickIds()).toEqual(['s1', 's2', 's3']); // the excluded logo pick is dropped and the vacancy backfilled
  });

  it('keeps a swapped pick when the logo box is toggled', () => {
    setup();
    fireEvent.click(actionButton('followup-pick-s3')); // remove s3
    fireEvent.click(actionButton('followup-alt-s4')); // add s4
    expect(pickIds()).toEqual(['s1', 's2', 's4']);
    fireEvent.click(screen.getByLabelText('Include clips with a logo or watermark'));
    expect(pickIds()).toEqual(['s1', 's2', 's4']); // the logo clip would rank first, but the owner's picks stay
    fireEvent.click(screen.getByLabelText('Include clips with a logo or watermark'));
    expect(pickIds()).toEqual(['s1', 's2', 's4']);
  });

  it('keeps an eligible pick that ranks below the candidate limit when the logo box admits more clips', () => {
    // 14 plain clips (only the best 12 are offered as alternates) plus 3 logo clips that outrank all of them.
    const many = [
      ...Array.from({ length: 14 }, (_, i) => clip(`p${String(i).padStart(2, '0')}`, { title: i < 3 ? 'Sushi bar' : `Sushi ${'x'.repeat(i)}` })),
      ...['l1', 'l2', 'l3'].map((id) => clip(id, { title: 'Sushi sushi bar sushi', branding: 'logo' })),
    ];
    render(<FollowupClipChooser brief={{ interest: 'Sushi' }} interestMap={[]} library={many} onCreate={vi.fn()} onUseOwnFootage={vi.fn()} onCancel={vi.fn()} />);
    // Swap the third pick for the lowest-ranked offered alternate (position 12 of the plain ranking).
    const alts = within(screen.getByTestId('followup-alternates')).getAllByRole('listitem').map((li) => li.getAttribute('data-testid')!.replace('followup-alt-', ''));
    const last = alts[alts.length - 1];
    fireEvent.click(actionButton(`followup-pick-${pickIds()[2]}`));
    fireEvent.click(actionButton(`followup-alt-${last}`));
    const before = pickIds();
    expect(before).toContain(last);
    fireEvent.click(screen.getByLabelText('Include clips with a logo or watermark')); // the logo clips push `last` out of the top 12
    expect(pickIds()).toEqual(before);
    expect(screen.getByTestId(`followup-pick-${last}`)).toBeInTheDocument();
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

  describe('preview', () => {
    it('plays one clip in place, muted, and stopping or previewing another swaps it', () => {
      setup();
      expect(screen.queryByTestId('followup-preview-video')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Preview Sushi one' }));
      const video = screen.getByTestId('followup-preview-video') as HTMLVideoElement;
      expect(video).toHaveAttribute('src', '/cdn/s1.webm');
      expect(video).toHaveAttribute('poster', '/cdn/s1.jpg');
      expect(video.muted).toBe(true);
      expect(screen.getByTestId('followup-pick-s1').querySelector('img')).toBeNull(); // the video replaces the poster
      expect(screen.getByRole('button', { name: 'Stop preview of Sushi one' })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Preview Sushi four' })); // only one plays at a time
      expect(screen.getAllByTestId('followup-preview-video')).toHaveLength(1);
      expect(within(screen.getByTestId('followup-alt-s4')).getByTestId('followup-preview-video')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Stop preview of Sushi four' }));
      expect(screen.queryByTestId('followup-preview-video')).not.toBeInTheDocument();
      expect(screen.getByTestId('followup-alt-s4').querySelector('img')).toHaveAttribute('src', '/cdn/s4.jpg'); // the poster is back
    });

    it('does not change the picks, and keeps playing when a clip moves between the lists', () => {
      const { onCreate } = setup();
      fireEvent.click(screen.getByRole('button', { name: 'Preview Sushi two' }));
      fireEvent.click(actionButton('followup-pick-s2')); // remove it: it becomes an alternate, still previewing
      expect(within(screen.getByTestId('followup-alt-s2')).getByTestId('followup-preview-video')).toBeInTheDocument();
      expect(actionButton('followup-alt-s2')).toHaveFocus(); // focus goes to the Add button, not the Preview button
      fireEvent.click(screen.getByTestId('followup-clips-create'));
      expect(onCreate).toHaveBeenCalledWith(['s1', 's3']);
    });

    it('says so when a preview cannot load, and closes it', () => {
      setup();
      fireEvent.click(screen.getByRole('button', { name: 'Preview Sushi one' }));
      fireEvent.error(screen.getByTestId('followup-preview-video'));
      expect(screen.queryByTestId('followup-preview-video')).not.toBeInTheDocument();
      expect(within(screen.getByTestId('followup-pick-s1')).getByRole('status')).toHaveTextContent('Preview could not load.');
      fireEvent.click(screen.getByRole('button', { name: 'Preview Sushi one' })); // trying again clears the message
      expect(within(screen.getByTestId('followup-pick-s1')).queryByRole('status')).not.toBeInTheDocument();
    });
  });
});
