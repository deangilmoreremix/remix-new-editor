'use client';

// Adapter: our shots in the shape aid-studio's dubbing list and card views (aid/, MIT) expect.
import React, { useState } from 'react';
import { DubbingListView } from './aid/components/steps/dubbing/DubbingListView';
import { DubbingCardView } from './aid/components/steps/dubbing/DubbingCardView';
import AidRoot from './aidViews/AidRoot.jsx';
import Overlay, { Preview } from './aidViews/Overlay.jsx';
import Toolbar, { Paid } from './aidViews/Toolbar.jsx';
import useShotList from './aidViews/useShotList.js';
import { Empty, Failure, Field, Media, PaidButton, Select } from './parts.jsx';

function Editor({ studio, shot }) {
  const { project, running, saveItem } = studio;
  const characters = project.assets.filter((a) => a.kind === 'character');
  const known = characters.some((c) => c.name === shot.speaker);
  const options = [{ id: '', label: 'Nobody' }, ...characters.map((c) => ({ id: c.name, label: c.name })),
    ...(shot.speaker && !known ? [{ id: shot.speaker, label: characters.find((c) => c.id === shot.speaker)?.name || shot.speaker }] : [])];
  return (
    <>
      <Failure item={shot} />
      <Media url={shot.lipsync_url || shot.video_url} kind="video" label="Clip" />
      <Select label="Speaker" options={options} value={shot.speaker} disabled={running} onSave={(speaker) => saveItem('shots', shot.id, { speaker })} />
      <Field label="Dialogue" rows={2} value={shot.dialogue} disabled={running} onSave={(dialogue) => saveItem('shots', shot.id, { dialogue })} />
      <Media url={shot.voice_url} kind="audio" label="Voice" />
      {shot.dialogue && (
        <div className="flex flex-wrap gap-2">
          <PaidButton studio={studio} action="voices" ids={[shot.id]} label={shot.voice_url ? 'Redo voice' : 'Make voice'} />
          {shot.video_url && shot.voice_url && <PaidButton studio={studio} action="lipsync" ids={[shot.id]} label={shot.lipsync_url ? 'Redo lip sync' : 'Lip sync'} />}
        </div>
      )}
    </>
  );
}

export default function VoiceStep({ studio, goStep }) {
  const { project, running } = studio;
  const { shots, assets } = project;
  const [mode, setMode] = useState('list');
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [hover, setHover] = useState(null);
  const list = useShotList(studio);
  const edited = shots.find((s) => s.id === editing);
  if (!shots.length) return <Empty>No shots yet. Make the storyboard first.</Empty>;

  const clip = (i) => shots[i].lipsync_url || shots[i].video_url || '';
  const speaker = (s) => assets.find((a) => a.id === s.speaker)?.name || s.speaker || 'Nobody';
  const spoken = shots.filter((s) => s.dialogue);
  const view = {
    panels: shots.map((s) => ({ id: s.id, status: s.voice_url ? 'done' : 'pending', dubbingType: s.dialogue ? 'Dialogue' : 'No dialogue', speakerRole: speaker(s) })),
    hoverIndex: hover,
    onHoverIndexChange: setHover,
    displayPanelTitle: (_, i) => `Shot ${String(i + 1).padStart(2, '0')}`,
    isDubbingBatchGenerating: (i) => running && !!shots[i].dialogue
      && ((project.task.action === 'voices' && !shots[i].voice_url) || (project.task.action === 'lipsync' && !shots[i].lipsync_url && !!shots[i].voice_url)),
    hasVideoForIndex: (i) => !!clip(i),
    getVideoUrlForIndex: clip,
    getRenderedDialogue: (i) => shots[i].dialogue || 'No dialogue',
    onGoStep: (step) => goStep(step === 3 ? 'Storyboard' : 'Video'),
    onEditDubbing: (i) => setEditing(shots[i].id),
    onCopyPanel: list.copy,
    onRemovePanel: list.remove,
    onPreviewDubbingVideo: (i) => setPreview([{ url: clip(i), kind: 'video', name: `Shot ${i + 1} clip` }]),
    goToStoryboardVideo: () => goStep('Video'),
  };

  return (
    <AidRoot studio={studio}>
      <div className="dubbing-step create-step-dubbing storyboard-step">
        <Toolbar mode={mode} onMode={setMode} progress={`Voice progress: ${spoken.filter((s) => s.voice_url).length}/${spoken.length}`}>
          <Paid studio={studio} action="voices" label="Make all missing voices" />
          <Paid studio={studio} action="lipsync" label="Lip sync all missing" />
        </Toolbar>
        <Empty>Each character&apos;s voice is chosen in the Assets step. Only shots with dialogue get speech.</Empty>
        {shots.map((s, i) => <Failure key={s.id} item={{ ...s, error: `Shot ${i + 1}: ${s.error}` }} />)}
        {mode === 'card'
          ? <DubbingCardView {...view} />
          : (
            <DubbingListView {...view} listInteractive isDubbingDragging={list.dragging} editingId={null} editingTitle=""
              onEditingTitleChange={() => {}} onStartEditTitle={() => {}} onFinishEditTitle={() => {}} onCancelEditTitle={() => {}}
              onDragStart={list.listProps.onDragStart} onDragEnd={list.listProps.onDragEnd} onListDragChange={list.listProps.onListDragChange} />
          )}
      </div>
      {edited && (
        <Overlay label={`Shot ${shots.indexOf(edited) + 1} voice`} onClose={() => setEditing(null)}>
          <Editor studio={studio} shot={edited} />
        </Overlay>
      )}
      {preview && <Preview items={preview} onClose={() => setPreview(null)} />}
    </AidRoot>
  );
}
