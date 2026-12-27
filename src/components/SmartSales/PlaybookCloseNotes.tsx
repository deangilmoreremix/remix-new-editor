import React from 'react';

/** The SmartVideo playbook part of a debrief: recommended closing strategy and the honest ROI line. Shared by Free Practice and Local AI. */
export function PlaybookCloseNotes({ playbook }: { playbook?: { recommendedClose?: string | null; offer?: { roi: string } | null } | null }) {
  if (!playbook) return null;
  return (
    <>
      {playbook.recommendedClose ? <div data-testid="recommended-close"><dt className="font-semibold text-ss-ink">Recommended closing strategy</dt><dd>{playbook.recommendedClose}</dd></div> : null}
      {playbook.offer ? <div data-testid="offer-roi"><dt className="font-semibold text-ss-ink">What to say about results</dt><dd>{playbook.offer.roi}</dd></div> : null}
    </>
  );
}

export default PlaybookCloseNotes;
