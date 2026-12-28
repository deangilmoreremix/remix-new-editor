'use client';

// Adapter: our shots in the shape aid-studio's video list and card views (aid/, MIT) expect.
import React, { useRef, useState } from 'react';
import { StoryboardVideoListView } from './aid/components/steps/storyboard-video/StoryboardVideoListView';
import { StoryboardVideoCardView } from './aid/components/steps/storyboard-video/StoryboardVideoCardView';
import AidRoot from './aidViews/AidRoot.jsx';
import Overlay, { Preview, download } from './aidViews/Overlay.jsx';
import Toolbar, { Paid } from './aidViews/Toolbar.jsx';
import useShotList from './aidViews/useShotList.js';
import { Empty, Failure, Field, Media, PaidButton } from './parts.jsx';

export default function VideoStep({ studio, goStep }) {
  const { project, running, saveItem } = studio;
  const { shots } = project;
  const [mode, setMode] = useState('list');
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [playing, setPlaying] = useState(-1);
  const [ready, setReady] = useState({});
  const players = useRef({});
  const list = useShotList(studio);
  const edited = shots.find((s) => s.id === editing);
  if (!shots.length) return <Empty>No shots yet. Make the storyboard first.</Empty>;

  const show = (i) => setPreview([{ url: shots[i].video_url, kind: 'video', name: `Shot ${i + 1} clip` }]);
  const request = (i) => ({ action: 'videos', ids: [shots[i].id] });
  const view = {
    panels: shots.map((s) => ({ id: s.id, finalVideoUrl: s.video_url, videos: [] })),
    displayPanelTitle: (_, i) => `Shot ${String(i + 1).padStart(2, '0')}`,
    isPanelVideoGenerating: (_, i) => running && project.task.action === 'videos' && !shots[i].video_url,
    panelVideoGenerateError: (_, i) => (shots[i].status === 'failed' && !shots[i].video_url ? shots[i].error || 'failed' : undefined),
    editingId: null,
    editingTitle: '',
    onEditingTitleChange: () => {},
    onStartEditTitle: () => {},
    onFinishEditTitle: () => {},
    onCancelEditTitle: () => {},
    onOpenEditVideoModal: (i) => setEditing(shots[i].id),
    onCopyPanel: list.copy,
    onRemovePanel: list.remove,
    onJumpToScriptWithImageModal: () => goStep('Storyboard'),
    onJumpToDubbingWithModal: () => goStep('Voice'),
    onOpenSoundtrack: () => {},
    onRegeneratePanel: (i) => studio.run('videos', { ids: [shots[i].id] }),
    resolveRegeneratePanelBillingRequest: async (i) => request(i),
    onCancelStoryboardVideo: () => {},
    onPreviewStoryboardVideo: show,
    onDownloadStoryboardVideo: (i) => download(shots[i].video_url, `shot-${i + 1}.mp4`),
    playingPanelIndex: playing,
    panelVideoMediaReady: ready,
    setPanelVideoRef: (el, i) => { players.current[i] = el; },
    onMarkPanelVideoMediaReady: (i) => setReady((r) => (r[i] ? r : { ...r, [i]: true })),
    onPanelVideoEnded: () => setPlaying(-1),
    onPanelVideoPause: () => setPlaying(-1),
    onPlayPanelVideo: (i) => { setPlaying(i); players.current[i]?.videoRef?.play(); },
    onFullscreenPanelVideo: show,
  };

  return (
    <AidRoot studio={studio}>
      <div className="storyboard-video create-step-storyboard-video storyboard-step">
        <Toolbar mode={mode} onMode={setMode} progress={`Video progress: ${shots.filter((s) => s.video_url).length}/${shots.length}`}>
          <Paid studio={studio} action="videos" label="Make all missing clips" />
        </Toolbar>
        {shots.map((s, i) => <Failure key={s.id} item={{ ...s, error: `Shot ${i + 1}: ${s.error}` }} />)}
        {mode === 'card'
          ? <StoryboardVideoCardView {...view} />
          : <StoryboardVideoListView {...view} {...list.listProps} isVideoDragging={list.dragging} />}
      </div>
      {edited && (
        <Overlay label={`Shot ${shots.indexOf(edited) + 1} video`} onClose={() => setEditing(null)}>
          {!edited.video_url && <Media url={edited.frame_url} kind="image" label="First frame" />}
          <Media url={edited.video_url} kind="video" label="Clip" />
          <Field label="Motion" rows={2} value={edited.motion} disabled={running} onSave={(motion) => saveItem('shots', edited.id, { motion })} />
          <PaidButton studio={studio} action="videos" ids={[edited.id]} label={edited.video_url ? 'Redo clip' : 'Make clip'} />
        </Overlay>
      )}
      {preview && <Preview items={preview} onClose={() => setPreview(null)} />}
    </AidRoot>
  );
}
