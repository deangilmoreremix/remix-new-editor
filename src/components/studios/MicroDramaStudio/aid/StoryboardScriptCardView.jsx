// Ported and adapted from aid-studio (https://github.com/shijue-aid/aid-studio),
// components/steps/storyboard-script/StoryboardScriptCardView.tsx.
// MIT License, Copyright (c) 2026 光子讯息(杭州)科技有限公司. See THIRD_PARTY_NOTICES.md.
// Changes: English text, a <details> menu instead of the antd Dropdown, cards grouped by scene.
import { Dom, FrameCard, help, displayPanelTitle } from './shared.jsx';

export function StoryboardScriptCardView({ scenes, shots, busy, onEditScript, isGenerating, tools, ops, onPreview }) {
  let number = 0;
  return (
    <div className="storyboard-cards">
      {scenes.map((scene, i) => [
        <div key={scene.id} className="storyboard-cards-status md-aid-scene">
          <h3>{scene.title || `Scene ${i + 1}`}</h3>
          <Dom node={tools.scene.get(scene.id)} />
        </div>,
        ...shots.filter((s) => s.scene_id === scene.id).map((shot) => {
          const title = displayPanelTitle(number++);
          const item = (label, text, onClick, extra = {}) => (
            <button type="button" {...help(label, text)} {...extra} onClick={(e) => { e.currentTarget.closest('details').open = false; onClick(); }}>{label}</button>
          );
          return (
            <div key={shot.id} className="storyboard-card" data-shot={shot.id}>
              <div className="storyboard-card-header">
                <div className="storyboard-card-title"><span className="storyboard-card-title-text">{title}</span></div>
                <details className="md-aid-menu">
                  <summary className="storyboard-card-more" aria-label={`${title} actions`} {...help('Shot actions', 'Edit, copy, delete or go to video.')}>⋮</summary>
                  <div className="md-aid-menu__list">
                    {item('Edit script', 'Opens this shot in the list view for editing.', () => onEditScript(shot.id))}
                    {item('Copy shot', 'Adds a copy of this script, without its media. Save to keep it.', () => ops.copy(shot), { disabled: busy })}
                    {item('Delete shot', 'Takes this shot out of the project when you save.', () => ops.remove(shot), { disabled: busy, className: 'md-aid-btn--danger' })}
                    {item('Video generation', 'Goes to the Video step. Generates nothing.', () => ops.go('video'))}
                  </div>
                </details>
              </div>
              {shot.status === 'failed' ? <div className="storyboard-failed-item" role="alert"><div className="storyboard-failed-item__desc">Failed: {shot.error || 'no reason given'}</div></div> : null}
              <div className="storyboard-card-body">
                <div className="storyboard-block storyboard-block-small">
                  <div className="storyboard-block-title">Frame:</div>
                  <FrameCard shot={shot} title={title} generating={isGenerating(shot)} redo={tools.frame.get(shot.id)} onPreview={onPreview} />
                </div>
              </div>
            </div>
          );
        }),
      ])}
    </div>
  );
}
