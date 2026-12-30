'use client';

// Adapter: our assets as the `ctx` aid-studio's scene, character and prop list views (aid/, MIT) read.
// Each asset has one image, so it is shown to them as a single "look".
import React, { useState } from 'react';
import { Segmented } from 'antd';
import { ScpSceneListView } from './aid/components/steps/scene-character-prop/ScpSceneListView';
import { ScpCharacterListView } from './aid/components/steps/scene-character-prop/ScpCharacterListView';
import { ScpPropListView } from './aid/components/steps/scene-character-prop/ScpPropListView';
import AidRoot from './aidViews/AidRoot.jsx';
import Overlay, { Preview, download } from './aidViews/Overlay.jsx';
import Toolbar, { Paid } from './aidViews/Toolbar.jsx';
import { Empty, Failure, Field, PaidButton, Select } from './parts.jsx';
import { VOICES } from './options.js';

const KINDS = [['character', 'Characters'], ['scene', 'Locations'], ['prop', 'Props']];
const voiceName = (id) => (id || '').replace('English_', '').replace(/_/g, ' ');
const VOICE_OPTIONS = [{ id: '', label: 'No voice chosen' }, ...VOICES.map((id) => ({ id, label: voiceName(id) }))];
const signal = (value, set = () => {}) => ({ value, set });
const nothing = () => {};

function Editor({ studio, asset }) {
  const { running, saveItem } = studio;
  const set = (key) => (value) => saveItem('assets', asset.id, { [key]: value });
  return (
    <>
      <Failure item={asset} />
      <Field label="Name" value={asset.name} disabled={running} onSave={set('name')} />
      <Field label="Description" rows={3} value={asset.description} disabled={running} onSave={set('description')} />
      {asset.kind === 'character' && (
        <>
          <Field label="Outfit" value={asset.outfit} disabled={running} onSave={set('outfit')} />
          <Select label="Voice" options={VOICE_OPTIONS} value={asset.voice_id} disabled={running} onSave={set('voice_id')} />
        </>
      )}
      <PaidButton studio={studio} action="images" ids={[asset.id]} label={asset.image_url ? 'Redo image' : 'Make image'} />
    </>
  );
}

export default function AssetsStep({ studio }) {
  const { project, running, save, saveItem } = studio;
  const { assets } = project;
  const [tab, setTab] = useState('character');
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [name, setName] = useState({ index: null, text: '' });
  const items = assets.filter((a) => a.kind === tab);
  const edited = assets.find((a) => a.id === editing);

  const at = (i) => items[i];
  const rows = () => items.map((a, index) => ({ index, name: a.name }));
  const images = items.map((a) => (a.image_url ? [{ url: a.image_url, title: 'Image', sourceType: 'ai_auto' }] : []));
  const status = items.map((a) => {
    if (running && project.task.action === 'images' && !a.image_url) return 'generating';
    return a.status === 'failed' && !a.image_url ? 'failed' : '';
  });
  const byForm = (list) => Object.fromEntries(list.map((value, i) => [`${i}-0`, value]));
  const edit = (i) => setEditing(at(i).id);
  const show = (i) => setPreview([{ url: at(i).image_url, name: at(i).name }]);
  const save_ = (i) => download(at(i).image_url, `${at(i).name}.png`);
  const make = (i) => studio.run('images', { ids: [at(i).id] });
  const canMake = () => !running;
  const startName = (i, text) => setName({ index: i, text });
  const setText = (text) => setName((n) => ({ ...n, text }));
  const endName = (i) => {
    const text = name.text.trim();
    setName({ index: null, text: '' });
    if (text && text !== at(i).name) saveItem('assets', at(i).id, { name: text });
  };
  const remove = (i) => saveItem('assets', at(i).id, null);
  // What the character and prop views ask about their "looks": one per asset.
  const forms = items.map((a) => [{ name: 'Look', voiceover: voiceName(a.voice_id), voiceoverId: a.voice_id }]);
  const nameProps = (Kind) => ({
    [`editing${Kind}Index`]: signal(name.index), [`editing${Kind}Name`]: signal(name.text, setText),
    [`startEdit${Kind}Name`]: startName, [`handle${Kind}NameBlur`]: endName, [`remove${Kind}`]: remove,
  });
  const formProps = (Kind, kind) => ({
    [`${kind}Forms`]: signal(forms), [`${kind}FormImages`]: signal(byForm(images)), [`${kind}FormGenerationStatus`]: signal(byForm(status)),
    [`${kind}AssetIds`]: signal(items.map((a) => a.id)),
    [`visibleManual${Kind}sList`]: rows, [`pending${Kind}FormCards`]: () => [],
    [`canAutoGenerate${Kind}FormImage`]: canMake, [`handleAutoGenerate${Kind}Form`]: make,
    [`handle${Kind}FormImageMiddleActionByIndex`]: make,
    [`handleEdit${Kind}FormSetting`]: edit, [`handleEdit${Kind}FormImageWithIndex`]: show,
    [`handlePreview${Kind}FormImageByIndex`]: show, [`handleDownload${Kind}FormImageByIndex`]: save_,
  });
  const ctx = {
    imageRequest: (_, i) => ({ action: 'images', ids: [at(i).id] }),
    editingImageTitleIndex: signal(null), editingImageTitle: signal(''),
    editingPendingFormCardKey: signal(null), editingPendingFormTitle: signal(''), pendingFormGenBusy: signal({}),
    // Locations
    ...nameProps('Scene'), visibleManualScenesList: rows, pendingSceneFormCards: () => [],
    sceneImages: signal(images), sceneGenerationStatus: signal(status), sceneAssetIds: signal(items.map((a) => a.id)),
    handleEditSceneSetting: edit, handleEditSceneImageWithIndex: show, handlePreviewSceneImageByIndex: show,
    handleDownloadSceneImageByIndex: save_, handleSceneImageMiddleActionByIndex: make, handleAutoGenerateScene: make,
    canAutoGenerateSceneImage: canMake, resolveSceneAutoGenerateBillingRequest: (i) => ({ action: 'images', ids: [at(i).id] }),
    startEditImageTitle: nothing, handleImageTitleBlur: nothing,
    handleCopyScene: (i) => save((p) => {
      const n = p.assets.findIndex((a) => a.id === at(i).id);
      const { name: copied, description, outfit, voice_id: voice, kind } = p.assets[n];
      return { assets: [...p.assets.slice(0, n + 1), { id: '', kind, name: `${copied} copy`, description, outfit, voice_id: voice }, ...p.assets.slice(n + 1)] };
    }),
    // Characters and props
    ...nameProps('Character'), ...formProps('Character', 'character'), ...nameProps('Prop'), ...formProps('Prop', 'prop'),
    editingFormIndex: signal(null), editingFormName: signal(''), startEditFormName: nothing, handleFormNameBlur: nothing,
    editingPropFormIndex: signal(null), editingPropFormName: signal(''), startEditPropFormName: nothing, handlePropFormNameBlur: nothing,
    handleCharacterFormImageTitleBlur: nothing, handlePropFormImageTitleBlur: nothing,
    startEditCharacterFormImageTitle: nothing, startEditPropFormImageTitle: nothing,
    openVoiceTimbrePicker: edit,
    characterFormGeneratingLabel: () => 'Generating character image…',
  };
  const View = { scene: ScpSceneListView, character: ScpCharacterListView, prop: ScpPropListView }[tab];

  return (
    <AidRoot studio={studio}>
      <div className="scp-root create-step-scp">
        <div className="storyboard-step"> {/* the toolbar's styles live under this class */}
        <Toolbar progress={`Images: ${assets.filter((a) => a.image_url).length}/${assets.length}`}>
          <Paid studio={studio} action="assets" label={assets.length ? 'List them again' : 'List characters, locations and props'} />
          {assets.length > 0 && <Paid studio={studio} action="images" label="Make all missing images" />}
        </Toolbar>
        </div>
        {!assets.length && <Empty>Nothing listed yet. Write the script first.</Empty>}
        {assets.length > 0 && (
          <>
            <Segmented data-help-text="Shows characters, locations or props." value={tab} onChange={(value) => { setTab(value); setName({ index: null, text: '' }); }}
              options={KINDS.map(([value, label]) => ({ value, label: `${label} (${assets.filter((a) => a.kind === value).length})` }))} />
            {items.map((a) => <Failure key={a.id} item={a} />)}
            <div className="scp-content"><View ctx={ctx} /></div>
          </>
        )}
      </div>
      {edited && (
        <Overlay label={edited.name || 'Unnamed'} onClose={() => setEditing(null)}>
          <Editor studio={studio} asset={edited} />
        </Overlay>
      )}
      {preview && <Preview items={preview} onClose={() => setPreview(null)} />}
    </AidRoot>
  );
}
