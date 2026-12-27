// Ported and adapted from aid-studio (https://github.com/shijue-aid/aid-studio),
// the toolbar and view switch of components/steps/StoryboardScript.tsx.
// MIT License, Copyright (c) 2026 光子讯息(杭州)科技有限公司. See THIRD_PARTY_NOTICES.md.
// Changes: English text, plain controls instead of antd, this studio's data and actions (passed in by stepsStory.js).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Dom, help } from './shared.jsx';
import { StoryboardScriptListView } from './StoryboardScriptListView.jsx';
import { StoryboardScriptCardView } from './StoryboardScriptCardView.jsx';
import './aid.css';

export function StoryboardStep({ project, busy, tools, ops }) {
  const [viewMode, setViewMode] = useState('list');
  const [editingId, setEditingId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [, setVersion] = useState(0);
  const { scenes, shots, assets, task } = project;
  const done = shots.filter((s) => s.frame_url).length;

  const shared = {
    scenes, shots, assets, busy, tools, ops, editingId,
    onPreview: setPreview,
    onEditScript: (id) => { setEditingId(id); if (id) setViewMode('list'); },
    onChange: (mutate) => { mutate(); ops.edit(); setVersion((v) => v + 1); },
    isGenerating: (shot) => !!task?.running && task.action === 'frames' && !shot.frame_url && shot.status !== 'failed',
  };
  const View = viewMode === 'card' ? StoryboardScriptCardView : StoryboardScriptListView;

  return (
    <div className="md-aid storyboard-script">
      <div className="storyboard-toolbar">
        <div className="storyboard-toolbar-left">
          <div className="storyboard-view-toggle" role="group" aria-label="View">
            {[['list', '☰ List', 'One row per shot, with script and images.'], ['card', '▦ Cards', 'A grid of frames.']].map(([id, label, text]) => (
              <button key={id} type="button" className={`md-aid-btn${viewMode === id ? ' md-aid-btn--primary' : ''}`} aria-pressed={viewMode === id} {...help(label.slice(2), text)} onClick={() => setViewMode(id)}>{label}</button>
            ))}
          </div>
          <div className="storyboard-progress"><span>Storyboard progress: {done}/{shots.length}</span></div>
        </div>
        <div className="storyboard-toolbar-right">
          <button type="button" className="storyboard-action-btn md-aid-btn" disabled={busy || !scenes.length} {...help('Add shot', 'Adds an empty shot to the last scene. Save to keep it.')} onClick={() => ops.insert(scenes.at(-1).id)}>＋ Add shot</button>
          <details className="md-aid-menu" open={!shots.length || undefined}>
            <summary className="storyboard-action-btn md-aid-btn md-aid-btn--cyan" {...help('Batch actions', 'Plan shots or make frames for everything missing, with the cost shown first.')}>Batch actions ▾</summary>
            <div className="md-aid-menu__list md-aid-menu__batch">
              {tools.batch.map((node, i) => <Dom key={i} node={node} />)}
            </div>
          </details>
        </div>
      </div>

      <div className={`storyboard-step-shell${shots.length ? ' storyboard-step-shell--has-list' : ''}`}>
        {!scenes.length ? (
          <div className="storyboard-empty-content"><div className="storyboard-empty-inner"><p className="storyboard-empty-title">No shots yet. Write the script first.</p></div></div>
        ) : (
          <View {...shared} />
        )}
      </div>

      {preview ? createPortal(
        <div className="md-aid md-aid-lightbox" role="dialog" aria-label="Preview" onClick={() => setPreview(null)}>
          {preview.map((url) => <img key={url} src={url} alt="" />)}
          <button type="button" className="md-aid-btn" {...help('Close', 'Closes the preview.')}>Close</button>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
