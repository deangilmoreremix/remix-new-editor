// Ported and adapted from aid-studio (https://github.com/shijue-aid/aid-studio),
// components/steps/storyboard-script/storyboardScriptShared.ts and the parts its two views repeat.
// MIT License, Copyright (c) 2026 光子讯息(杭州)科技有限公司. See THIRD_PARTY_NOTICES.md.
import { useLayoutEffect, useRef } from 'react';

export const help = (name, text) => ({ 'data-help-name': name, 'data-help-text': text });
export const displayPanelTitle = (index) => `Shot ${String(index + 1).padStart(2, '0')}`;

/** Hosts a control the studio built itself (the paid buttons with their estimate and Confirm). */
export function Dom({ node, className }) {
  const ref = useRef(null);
  useLayoutEffect(() => { ref.current.replaceChildren(node); }, [node]);
  return <div ref={ref} className={className} />;
}

/** The shot's first frame: picture with its footer actions, a generating state, or the empty card. */
export function FrameCard({ shot, title, generating, redo, onPreview }) {
  if (generating) {
    return (
      <div className="storyboard-block-card storyboard-image-loading">
        <div className="asset-visual-generating-block" role="status" aria-live="polite">
          <div className="asset-visual-generating-block__shimmer" aria-hidden="true" />
          <p className="asset-visual-generating-block__text">Generating frame…</p>
        </div>
      </div>
    );
  }
  if (!shot.frame_url) {
    return (
      <div className="storyboard-block-card">
        <div className="storyboard-block-text">No frame yet</div>
        <Dom node={redo} />
      </div>
    );
  }
  return (
    <div className="storyboard-block-card has-image">
      <div className="storyboard-block-card-header">
        <span className="storyboard-block-image-title">Frame</span>
      </div>
      <div className="storyboard-block-image-wrap" onClick={() => onPreview([shot.frame_url])}>
        <img className="storyboard-block-thumb" src={shot.frame_url} alt={`${title} first frame`} />
      </div>
      <div className="scene-card-image-footer asset-action-footer">
        <button type="button" className="md-aid-btn" {...help('Preview', 'Shows the frame large.')} onClick={() => onPreview([shot.frame_url])}>⤢ Preview</button>
        <Dom node={redo} />
        <a className="md-aid-btn" href={shot.frame_url} download={`${shot.id}.png`} target="_blank" rel="noopener noreferrer" {...help('Download', 'Saves the frame image.')}>↓ Download</a>
      </div>
    </div>
  );
}
