'use client';

// Adapter: our shots in the shape aid-studio's storyboard list and card views (aid/, MIT) expect.
import React, { useState } from 'react';
import { Button } from 'antd';
import { StoryboardScriptListView } from './aid/components/steps/storyboard-script/StoryboardScriptListView';
import { StoryboardScriptCardView } from './aid/components/steps/storyboard-script/StoryboardScriptCardView';
import AidRoot from './aidViews/AidRoot.jsx';
import Overlay, { Preview, download } from './aidViews/Overlay.jsx';
import Toolbar, { Paid } from './aidViews/Toolbar.jsx';
import useShotList from './aidViews/useShotList.js';
import { Empty, Failure, Field, PaidButton } from './parts.jsx';
import { SECTION_LABEL } from './options.js';

function scriptText(shot, scene, assets) {
  const lines = [['Scene', scene], ['Visual', shot.visual], ['Motion', shot.motion], ['Sound', shot.audio],
    ['Dialogue', shot.dialogue && `${shot.speaker ? `${shot.speaker}: ` : ''}${shot.dialogue}`], ['In this shot', assets.map((a) => a.name).join(', ')]];
  return lines.map(([label, value]) => `${label}: ${value || 'None'}`).join('\n');
}

function Editor({ studio, shot }) {
  const { project, running, saveItem } = studio;
  const set = (key) => (value) => saveItem('shots', shot.id, { [key]: value });
  const toggle = (id) => saveItem('shots', shot.id, { asset_ids: shot.asset_ids.includes(id) ? shot.asset_ids.filter((x) => x !== id) : [...shot.asset_ids, id] });
  return (
    <>
      <Failure item={shot} />
      <Field label="What we see" rows={3} value={shot.visual} disabled={running} onSave={set('visual')} />
      <Field label="Motion" rows={2} value={shot.motion} disabled={running} onSave={set('motion')} />
      <Field label="Sound" value={shot.audio} disabled={running} onSave={set('audio')} />
      {project.assets.length > 0 && (
        <fieldset className="flex flex-wrap gap-x-3 gap-y-1" disabled={running}>
          <legend className={SECTION_LABEL}>In this shot</legend>
          {project.assets.map((a) => (
            <label key={a.id} className="text-xs text-white/70 flex items-center gap-1">
              <input type="checkbox" checked={shot.asset_ids.includes(a.id)} onChange={() => toggle(a.id)} />{a.name}
            </label>
          ))}
        </fieldset>
      )}
      <PaidButton studio={studio} action="frames" ids={[shot.id]} label={shot.frame_url ? 'Redo frame' : 'Make frame'} />
    </>
  );
}

export default function StoryboardStep({ studio, goStep }) {
  const { project, running } = studio;
  const { scenes, shots, assets } = project;
  const [mode, setMode] = useState('list');
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const list = useShotList(studio);
  const edited = shots.find((s) => s.id === editing);
  const planned = new Set(shots.map((s) => s.scene_id));

  const panels = shots.map((shot) => {
    const used = assets.filter((a) => shot.asset_ids.includes(a.id));
    const at = scenes.findIndex((s) => s.id === shot.scene_id);
    return {
      id: shot.id,
      images: shot.frame_url ? [{ id: shot.id, url: shot.frame_url }] : [],
      referenceImages: used.filter((a) => a.image_url).map((a) => ({ url: a.image_url, name: a.name })),
      scriptContent: scriptText(shot, at < 0 ? '' : `${at + 1}. ${scenes[at].title}`, used),
    };
  });
  const edit = (i) => setEditing(shots[i].id);
  const view = {
    panels,
    isProMode: false,
    editingId: null,
    editingTitle: '',
    onEditingTitleChange: () => {},
    onStartEditTitle: () => {}, // shots have no titles of their own
    onFinishEditTitle: () => {},
    onCancelEditTitle: () => {},
    isPanelImageGenerating: (p) => running && project.task.action === 'frames' && !p.images.length,
    onOpenStoryboardScriptModal: edit,
    onOpenStoryboardImage: edit,
    onCopyPanel: list.copy,
    onRemovePanel: list.remove,
    onJumpToVideoWithModal: () => goStep('Video'),
    onPreviewStoryboardImage: (i) => setPreview([{ url: shots[i].frame_url, name: `Shot ${i + 1} frame` }]),
    onDownloadStoryboardImage: (i) => download(shots[i].frame_url, `shot-${i + 1}.png`),
    onDeleteStoryboardImage: () => {},
    showStoryboardErrorBanner: false,
    generationError: null,
    canResumePartialFailed: false,
    isResumingPartialFailed: false,
    resumeBillingRequest: null,
    onResumePartialFailed: () => {},
    failedPanels: shots.map((s, i) => ({ id: s.id, title: `Shot ${i + 1}`, message: s.error, failed: s.status === 'failed' })).filter((s) => s.failed),
  };

  return (
    <AidRoot studio={studio}>
      <div className="storyboard-script create-step-storyboard-script storyboard-step">
        {scenes.length > 0 && (
          <Toolbar mode={mode} onMode={setMode} progress={`Storyboard progress: ${shots.filter((s) => s.frame_url).length}/${shots.length}`}>
            <Button size="small" className="storyboard-action-btn" disabled={running} data-help-text="Adds an empty shot to the last scene." onClick={list.add}>+ Add shot</Button>
            <Paid studio={studio} action="storyboard" label="Plan shots" />
            {shots.length > 0 && <Paid studio={studio} action="frames" label="Make all missing frames" />}
            {scenes.map((scene, i) => planned.has(scene.id) && <Paid key={scene.id} studio={studio} action="storyboard" ids={[scene.id]} label={`Redo shots: scene ${i + 1}`} />)}
          </Toolbar>
        )}
        {!scenes.length && <Empty>No scenes yet. Write the script first.</Empty>}
        {scenes.length > 0 && !shots.length && <Empty>No shots yet.</Empty>}
        {shots.length > 0 && (mode === 'card'
          ? <StoryboardScriptCardView {...view} />
          : (
            <StoryboardScriptListView {...view} {...list.listProps} isShotDragging={list.dragging} onPreviewReferenceImages={(p) => setPreview(p.referenceImages)}
              editScriptTooltipVisibleIndex={null} onEditScriptTooltipOpenChange={() => {}} />
          ))}
      </div>
      {edited && (
        <Overlay label={`Shot ${shots.indexOf(edited) + 1}`} onClose={() => setEditing(null)}>
          <Editor studio={studio} shot={edited} />
        </Overlay>
      )}
      {preview && <Preview items={preview} onClose={() => setPreview(null)} />}
    </AidRoot>
  );
}
