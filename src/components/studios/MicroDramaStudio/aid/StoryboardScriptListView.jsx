// Ported and adapted from aid-studio (https://github.com/shijue-aid/aid-studio),
// components/steps/storyboard-script/StoryboardScriptListView.tsx.
// MIT License, Copyright (c) 2026 光子讯息(杭州)科技有限公司. See THIRD_PARTY_NOTICES.md.
// Changes: English text, plain controls instead of antd, native drag and drop instead of react-sortablejs, data is
// this studio's shots grouped by scene, and the script is edited in place (the gateway takes plain fields).
import { useState } from 'react';
import { Dom, FrameCard, help, displayPanelTitle } from './shared.jsx';

function ScriptFields({ shot, assets, speakers, busy, onChange }) {
  const set = (key) => (e) => onChange(() => { shot[key] = e.target.value; });
  const area = (key, label, text, rows) => (
    <label className="md-aid-field">
      <span>{label}</span>
      <textarea rows={rows} value={shot[key] || ''} disabled={busy} aria-label={label} {...help(label, text)} onChange={set(key)} />
    </label>
  );
  return (
    <div className="md-aid-editor">
      {area('visual', 'Visual', 'What the first frame shows. Changing this clears the frame and clips.', 3)}
      {area('motion', 'Motion', 'What moves in the clip. Changing this clears the clips.', 2)}
      {area('audio', 'Sound', 'What is heard. Changing this clears the clips.', 1)}
      <label className="md-aid-field">
        <span>Speaker</span>
        <select value={shot.speaker || ''} disabled={busy} aria-label="Speaker" {...help('Speaker', 'Who says the line.')} onChange={set('speaker')}>
          {[...speakers, ...(shot.speaker && !speakers.includes(shot.speaker) ? [shot.speaker] : [])].map((n) => <option key={n} value={n}>{n}</option>)}
          <option value="">Nobody</option>
        </select>
      </label>
      {area('dialogue', 'Dialogue', 'The spoken line. Changing this clears voice and lip sync.', 2)}
      <div className="md-aid-chips">
        {assets.map((asset) => (
          <label key={asset.id}>
            <input
              type="checkbox"
              checked={!!shot.asset_ids?.includes(asset.id)}
              disabled={busy}
              {...help(asset.name || 'Asset', "Uses this asset's image in the shot's frame.")}
              onChange={(e) => onChange(() => { shot.asset_ids = e.target.checked ? [...(shot.asset_ids || []), asset.id] : shot.asset_ids.filter((x) => x !== asset.id); })}
            />
            {asset.name || 'Unnamed'}
          </label>
        ))}
      </div>
    </div>
  );
}

function InsertGap({ label, always, disabled, onInsert }) {
  return (
    <div className="storyboard-insert-gap">
      <div className={`storyboard-insert-ui${always ? '' : ' storyboard-insert-ui--hover'}`}>
        <div className="storyboard-insert-dash-line" aria-hidden="true" />
        <button type="button" className="storyboard-insert-label" disabled={disabled} {...help(label, 'Adds an empty shot here. Save to keep it.')} onClick={onInsert}>
          ＋ {label}
        </button>
      </div>
    </div>
  );
}

export function StoryboardScriptListView({ scenes, shots, assets, busy, editingId, onEditScript, onChange, isGenerating, tools, ops, onPreview }) {
  const [dragId, setDragId] = useState(null);
  const speakers = assets.filter((a) => a.kind === 'character' && a.name).map((a) => a.name);
  let number = 0;

  return (
    <div className="storyboard-list">
      {scenes.map((scene, i) => {
        const mine = shots.filter((s) => s.scene_id === scene.id);
        return (
          <section key={scene.id} className="md-aid-group">
            <div className="md-aid-scene">
              <h3>{scene.title || `Scene ${i + 1}`}</h3>
              <Dom node={tools.scene.get(scene.id)} />
            </div>
            {mine.map((shot, n) => {
              const index = number++;
              const title = displayPanelTitle(index);
              const editing = editingId === shot.id;
              const refs = assets.filter((a) => shot.asset_ids?.includes(a.id));
              const images = refs.filter((a) => a.image_url);
              const lines = [['Visual', shot.visual], ['Motion', shot.motion], ['Sound', shot.audio], ['Speaker', shot.speaker], ['Dialogue', shot.dialogue || 'None']];
              return (
                <div key={shot.id}>
                  {n > 0 ? <InsertGap label="Insert blank shot" disabled={busy} onInsert={() => ops.insert(scene.id, shot.id)} /> : null}
                  <div
                    className={`storyboard-list-item${dragId === shot.id ? ' storyboard-list-item--dragging' : ''}${editing ? ' md-aid-editing' : ''}`}
                    data-shot={shot.id}
                    onDragOver={(e) => { if (mine.some((s) => s.id === dragId)) e.preventDefault(); }}
                    onDrop={(e) => { e.preventDefault(); ops.move(dragId, shot.id); setDragId(null); }}
                  >
                    <div className="storyboard-list-header">
                      <span
                        className="storyboard-drag-handle"
                        aria-label="Drag to reorder"
                        {...help('Drag to reorder', 'Drag onto another shot of the same scene. Save to keep the order.')}
                        draggable={!busy}
                        onDragStart={(e) => { e.dataTransfer?.setData('text/plain', shot.id); setDragId(shot.id); }}
                        onDragEnd={() => setDragId(null)}
                      >
                        ⠿
                      </span>
                      <div className="storyboard-list-title"><span className="storyboard-title-text">{title}</span></div>
                      <div className="storyboard-list-actions">
                        <button type="button" className="storyboard-action-link" {...help('Video generation', 'Goes to the Video step. Generates nothing.')} onClick={() => ops.go('video')}>Video generation</button>
                        <button type="button" className="md-aid-btn" aria-expanded={editing} {...help('Edit script', "Edit this shot's script here.")} onClick={() => onEditScript(editing ? null : shot.id)}>{editing ? 'Done editing' : 'Edit script'}</button>
                        <button type="button" className="md-aid-btn" disabled={busy} {...help('Copy shot', 'Adds a copy of this script, without its media. Save to keep it.')} onClick={() => ops.copy(shot)}>Copy shot</button>
                        <button type="button" className="md-aid-btn md-aid-btn--danger" disabled={busy} {...help('Delete shot', 'Takes this shot out of the project when you save.')} onClick={() => ops.remove(shot)}>Delete shot</button>
                      </div>
                    </div>
                    {shot.status === 'failed' ? <div className="storyboard-failed-item" role="alert"><div className="storyboard-failed-item__desc">Failed: {shot.error || 'no reason given'}</div></div> : null}
                    <div className="storyboard-list-body">
                      <div className="storyboard-block storyboard-block-small">
                        <div className="storyboard-block-title">Frame:</div>
                        <FrameCard shot={shot} title={title} generating={isGenerating(shot)} redo={tools.frame.get(shot.id)} onPreview={onPreview} />
                      </div>
                      <div className="storyboard-block storyboard-block-small">
                        <div className="storyboard-block-title">Reference images:</div>
                        {!images.length ? (
                          <div className="storyboard-reference-card">No reference images yet</div>
                        ) : (
                          <div className="storyboard-block-card storyboard-reference-card has-image storyboard-reference-card--has-image">
                            <div className="storyboard-block-card-header">
                              <span className="storyboard-block-image-title">
                                {images[0].name}
                                {images.length > 1 ? <span className="storyboard-reference-count">{images.length} images</span> : null}
                              </span>
                            </div>
                            <div className="storyboard-block-image-wrap" onClick={() => onPreview(images.map((a) => a.image_url))}>
                              <img className="storyboard-block-thumb" src={images[0].image_url} alt={images[0].name} />
                            </div>
                            <div className="scene-card-image-footer asset-action-footer">
                              <button type="button" className="md-aid-btn" {...help('Preview references', 'Shows the reference images large.')} onClick={() => onPreview(images.map((a) => a.image_url))}>⤢ Preview</button>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="storyboard-block storyboard-block-script">
                        <div className="storyboard-block-title">Storyboard script:</div>
                        {editing ? (
                          <ScriptFields shot={shot} assets={assets} speakers={speakers} busy={busy} onChange={onChange} />
                        ) : shot.visual || shot.motion || shot.dialogue ? (
                          <div className="storyboard-script-content" onClick={() => onEditScript(shot.id)}>
                            <p>Shot: {String(index + 1).padStart(3, '0')}</p>
                            {lines.filter(([, v]) => v).map(([k, v]) => <p key={k}>{k}: {v}</p>)}
                            {refs.length ? <p>Uses: {refs.map((a) => a.name || 'Unnamed').join(', ')}</p> : null}
                          </div>
                        ) : (
                          <div className="storyboard-script-tip" onClick={() => onEditScript(shot.id)}>Click “Edit script” to write this shot.</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            <InsertGap label="Add shot" always disabled={busy} onInsert={() => ops.insert(scene.id)} />
          </section>
        );
      })}
    </div>
  );
}
