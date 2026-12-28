'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Download, Loader2, Redo2, Square, Type, Undo2, Upload, Wand2 } from 'lucide-react';
import type { CanvasAdjustments } from '../thumbnailPrompt';
import { THUMBNAIL_MAX_BYTES } from '@ohb/lib/thumbnailUpload';
import {
  addLayer, createProject, designChecks, duplicateLayer, makeImageLayer, makeShapeLayer, makeTextLayer, moveLayer, platformsForCanvas, removeLayer, sanitizeProject, saveVariant, swapBackgroundImage, updateLayer,
  type DesignBackground, type DesignProject, type VideoFrameRef, type ImageLayer, type ImageRole, type Layer, type MoveDirection, type ShapeType,
} from './model';
import { exportProject, type ExportFormat } from './exportImage';
import { renderProject, type RenderAssets } from './render';
import { MAX_UPLOAD_BYTES, canvasSizeFor, fileToDataUrl, loadImage, makeMeasure, naturalSize, plannedBackdrop, plannedLook } from './designerAssets';
import { chip, Hint, inputStyle } from './designerUi';
import DesignerStage, { MAX_ZOOM, MIN_ZOOM, type StageCommand } from './DesignerStage';
import LayerPanel from './LayerPanel';
import Inspector from './Inspector';
import { alignLayer, alignMany, distributeMany, removeMany, copyLayer, copiedLayer, flipLayer, pasteLayer, type AlignTo } from './layerOps';
import { duplicateMany, expandToGroups, groupLayers, groupsIn, renameGroup, reorderMany, setHiddenMany, setLockedMany, ungroup } from './groupOps';
import type { PictureTool } from './PictureTools';
import { runAiTool, runFreeTool } from './pictureTools';
import BackgroundControls from './BackgroundControls';
import EditRegionPanel from './EditRegionPanel';
import PersonalizePanel from './PersonalizePanel';
import QualityPanel from './QualityPanel';
import ExportPanel from './ExportPanel';
import mediaInfoWasmUrl from 'mediainfo.js/MediaInfoModule.wasm?url';
import VisualAssetToolsDisclosure from '../../../../../../components/bizintel/visual/VisualAssetToolsDisclosure';
import SavedDesignsPanel from './SavedDesignsPanel';
import MyTemplates from './MyTemplates';
import TemplateLibrary from './TemplateLibrary';
import { defaultDesignRemote } from './personalized/cloudClient';
import VideoFramesPanel from './VideoFramesPanel';
import { BulkPanel } from './BulkPanel';
import PlayButtonPanel from './PlayButtonPanel';
import { type AnimationKind, ANNOTATIONS, compileThumbnail, domainOf, isUniformScale, keepLocked, makeAnnotationLayers, applyDeviceFrame, removeDeviceFrame, findScreenshot, deviceOf, DEVICES, resolveProjectFields, restoreFields, scaleProject, toThumbData, useTemplateFonts, type ThumbData, type ThumbTemplate } from './personalized';
import ThumbnailPlatformPreview from '../ThumbnailPlatformPreview';
import type { DesignerGraphic } from '../ThumbnailExtras';

export interface DesignerResult {
  file: File;
  dataUrl: string;
  type: ExportFormat;
  width: number;
  height: number;
  scaledDown: boolean;
  /** The layered design, to be kept so it can be edited again. */
  project: DesignProject;
}

export interface ThumbnailDesignerProps {
  /** Contact/business values (same personalization schema) to start the Personalize tab with; optional. */
  personalization?: Partial<ThumbData>;
  /** A video already in the app, so its frames can be picked without choosing a file again. */
  videoUrl?: string;
  /** A saved design to continue; otherwise a new one is started from the other props. */
  initialProject?: DesignProject | null;
  /** The chosen concept picture, used as the background of a new design. */
  backgroundImageUrl?: string | null;
  aspectRatio?: string;
  /** Pre-fills a headline layer in a new design. */
  headline?: string;
  /** Exact blur / contrast / saturation (and planned colour) from the concept panel. */
  adjustments?: CanvasAdjustments | null;
  /** Image model picked in the Thumbnail step, used by "Edit a region". */
  model?: string;
  /** Optional AI graphics (made as SVG, shown as PNG) the user can add as picture layers. */
  graphics?: DesignerGraphic[];
  /** Open on the "Edit a region" panel. */
  openEditRegion?: boolean;
  /** Stack the picture above the panels. For a narrow host (a side panel), where the viewport width says nothing about the room. */
  compact?: boolean;
  onDone: (result: DesignerResult) => void;
  /** A host that wants the animated GIF (not just the picture): when set, a made GIF can be handed over with its still. */
  onGifDone?: (result: { gif: Blob; still: Blob; width: number; height: number; project: DesignProject }) => void;
  onCancel?: () => void;
}

type Tab = 'layers' | 'personalize' | 'video' | 'background' | 'bulk' | 'checks';
const SHAPES: { shape: ShapeType; label: string }[] = [
  { shape: 'arrow', label: 'Arrow' }, { shape: 'circle', label: 'Circle' }, { shape: 'badge', label: 'Badge' }, { shape: 'rect', label: 'Box' }, { shape: 'divider', label: 'Divider' },
];
const FORMATS: { value: ExportFormat; label: string }[] = [{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }];
const HISTORY_LIMIT = 60;

const addBtn = 'flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-medium text-white/70 transition-colors hover:bg-white/10';
const addStyle: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' };

function UploadButton({ label, onFile }: { label: string; onFile: (file: File) => void }) {
  return (
    <label className={`${addBtn} cursor-pointer focus-within:ring-2 focus-within:ring-[#d9ff00]`} style={addStyle}>
      <Upload size={12} />
      {label}
      <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Upload ${label.toLowerCase()}`} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
    </label>
  );
}

/** A small phone-sized rendering, so the text can be judged at the size most viewers see it. */
function PhonePreview({ project, assets }: { project: DesignProject; assets: RenderAssets }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cssW = 168;
  const pxW = cssW * 2;
  const pxH = Math.round((pxW * project.height) / project.width);
  const fonts = useTemplateFonts();
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(pxW / project.width, pxH / project.height);
    renderProject(ctx, project, assets);
    ctx.restore();
  }, [project, assets, pxW, pxH, fonts]);
  return (
    <div>
      <p className="mb-1 text-[10px] text-white/40">Phone preview</p>
      <canvas ref={ref} data-testid="designer-phone-preview" aria-label="Phone-size preview" width={pxW} height={pxH} className="block rounded-md" style={{ width: cssW, height: Math.round((cssW * project.height) / project.width), maxWidth: '100%', background: '#000', border: '1px solid rgba(255,255,255,0.12)' }} />
    </div>
  );
}

const designRemote = defaultDesignRemote();

export default function ThumbnailDesigner({ personalization, videoUrl, initialProject, backgroundImageUrl, aspectRatio, headline, adjustments, model, graphics, openEditRegion, compact, onDone, onGifDone, onCancel }: ThumbnailDesignerProps) {
  const [project, setProject] = useState<DesignProject>(() => {
    const saved = sanitizeProject(initialProject);
    if (saved) return saved;
    const size = canvasSizeFor(aspectRatio);
    let p = createProject(size.width, size.height, backgroundImageUrl ? { mode: 'image', imageSrc: backgroundImageUrl } : {});
    if (headline?.trim()) p = addLayer(p, makeTextLayer(p, 'headline', headline.trim()));
    return p;
  });
  const projectRef = useRef(project);
  const undoStack = useRef<DesignProject[]>([]);
  const redoStack = useRef<DesignProject[]>([]);
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const [, bump] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  // A new design opens on the layouts, where the templates are (the headline from the post is only a starting layer);
  // reopening a saved design opens on its layers.
  const [bulkCustom, setBulkCustom] = useState<{ name: string; project: DesignProject; fonts?: Record<string, string> } | null>(null);
  const [customAnim, setCustomAnim] = useState<AnimationKind | null>(null);
  const [tab, setTab] = useState<Tab>(() => (sanitizeProject(initialProject) ? 'layers' : 'personalize'));
  const [assets, setAssets] = useState<RenderAssets>({});
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [toolBusy, setToolBusy] = useState<string | null>(null);
  const [format, setFormat] = useState<ExportFormat>('image/png');
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const pending = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const measure = useMemo(() => makeMeasure(), []);

  // The template, contact values and picture sizes of the last applied template: lets a new shape be laid out again properly.
  const applied = useRef<{ template: ThumbTemplate; data: ThumbData; sizes: Record<string, { w: number; h: number }>; layers: string } | null>(null);
  // Which template record belongs with each design state, so undo and redo bring the template back too (not only its layers).
  /** The contact last chosen in Personalize, kept when a saved design replaces the canvas so its fields still fill in. */
  const lastData = useRef<ThumbData | null>(null);
  const appliedFor = useRef(new WeakMap<DesignProject, typeof applied.current>());
  const apply = useCallback((next: DesignProject) => {
    appliedFor.current.set(next, applied.current);
    projectRef.current = next;
    setProject(next);
    setExported(null);
  }, []);
  const restoreApplied = useCallback((p: DesignProject) => { applied.current = appliedFor.current.has(p) ? appliedFor.current.get(p) ?? null : null; }, []);

  /** Records an undo step; steps with the same key within a second (slider drags, nudges) count as one. */
  const pushHistory = useCallback((key?: string) => {
    const now = Date.now();
    if (key && lastKey.current && lastKey.current.key === key && now - lastKey.current.at < 1000) { lastKey.current.at = now; return; }
    lastKey.current = key ? { key, at: now } : null;
    undoStack.current = [...undoStack.current.slice(-(HISTORY_LIMIT - 1)), projectRef.current];
    redoStack.current = [];
    bump((n) => n + 1);
  }, []);

  const commit = useCallback((next: DesignProject, key?: string) => { pushHistory(key); apply(next); }, [apply, pushHistory]);
  const layersKey = (pr: DesignProject) => JSON.stringify(pr.layers);
  const resizeTo = useCallback((f: { width: number; height: number }) => {
    const cur = projectRef.current;
    if (f.width === cur.width && f.height === cur.height) return;
    if (applied.current && !isUniformScale(f, cur)) {
      const a = applied.current;
      // Laying the template out again replaces hand edits, so ask first when the design was changed after it was applied.
      const edited = layersKey(cur) !== a.layers;
      if (edited && !(typeof window !== 'undefined' && typeof window.confirm === 'function' && window.confirm('Changing the shape lays this template out again and replaces your edits. Undo brings them back. Continue?'))) return;
      const next = compileThumbnail(a.template, a.data, { width: f.width, height: f.height, measure, assetSizes: a.sizes }).project;
      applied.current = { ...a, layers: layersKey(next) };
      commit(next);
    } else commit(scaleProject(cur, f.width));
    setSelectedId(null);
  }, [commit, measure]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(projectRef.current);
    lastKey.current = null;
    restoreApplied(prev);
    apply(prev);
    bump((n) => n + 1);
  }, [apply, restoreApplied]);
  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(projectRef.current);
    lastKey.current = null;
    restoreApplied(next);
    apply(next);
    bump((n) => n + 1);
  }, [apply, restoreApplied]);

  // Keep the selection valid when its layer disappears (delete, undo).
  useEffect(() => {
    if (selectedId && !project.layers.some((l) => l.id === selectedId)) setSelectedId(null);
  }, [project, selectedId]);

  // Load every picture the design references (background + image layers).
  const sources = useMemo(() => {
    const list = project.layers.filter((l): l is ImageLayer => l.kind === 'image').map((l) => l.src);
    if (project.background.imageSrc) list.push(project.background.imageSrc);
    return Array.from(new Set(list));
  }, [project.layers, project.background.imageSrc]);

  useEffect(() => {
    for (const src of sources) {
      if (assets[src] || pending.current.has(src) || loadErrors[src]) continue;
      pending.current.add(src);
      loadImage(src)
        .then((img) => { if (mounted.current) setAssets((prev) => ({ ...prev, [src]: img })); })
        .catch((err) => { if (mounted.current) setLoadErrors((prev) => ({ ...prev, [src]: err instanceof Error ? err.message : 'The picture could not be loaded.' })); })
        .finally(() => pending.current.delete(src));
    }
  }, [sources, assets, loadErrors]);

  // Planned blur / contrast / saturation (and colour, when no picture is behind) from the concept panel.
  const lastAdj = useRef<string | null | undefined>(initialProject && sanitizeProject(initialProject) ? JSON.stringify(adjustments ?? null) : undefined);
  useEffect(() => {
    if (!adjustments) return;
    const key = JSON.stringify(adjustments);
    if (lastAdj.current === key) return;
    const first = lastAdj.current === undefined;
    lastAdj.current = key;
    const bg = projectRef.current.background;
    const patch: Partial<DesignBackground> = { ...plannedLook(adjustments), ...(bg.mode !== 'image' ? plannedBackdrop(adjustments) ?? {} : {}) };
    const next = { ...projectRef.current, background: { ...bg, ...patch } };
    if (first) apply(next); else commit(next);
  }, [adjustments, apply, commit]);

  const selected = selectedId ? project.layers.find((l) => l.id === selectedId) ?? null : null;

  // ---- layer operations
  const edit = useCallback((id: string, patch: Partial<Layer>) => commit(updateLayer(projectRef.current, id, patch), `${id}:${Object.keys(patch).join(',')}`), [commit]);
  const addNew = useCallback((layer: Layer) => { commit(addLayer(projectRef.current, layer)); setSelectedId(layer.id); setTab('layers'); }, [commit]);
  const addMany = useCallback((layers: Layer[]) => { if (!layers.length) return; commit(layers.reduce((p, l) => addLayer(p, l), projectRef.current)); setSelectedId(layers[0].id); setTab('layers'); }, [commit]);
  const onDelete = useCallback((id: string) => { commit(removeLayer(projectRef.current, id)); }, [commit]);
  const onDuplicate = useCallback((id: string) => {
    const r = duplicateLayer(projectRef.current, id);
    if (!r.id) return;
    commit(r.project);
    setSelectedId(r.id);
  }, [commit]);
  const [hasCopy, setHasCopy] = useState(() => !!copiedLayer());
  const [zoom, setZoom] = useState(1);
  const onCopy = useCallback((id: string) => { if (copyLayer(projectRef.current, id)) setHasCopy(true); }, []);
  const onPaste = useCallback(() => {
    const r = pasteLayer(projectRef.current);
    if (!r.id) return;
    commit(r.project);
    setSelectedId(r.id);
  }, [commit]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  useEffect(() => { setGroupIds((g) => { const keep = g.filter((id) => project.layers.some((l) => l.id === id)); return keep.length === g.length ? g : keep; }); }, [project]);
  /** Ticking a layer that is in a group ticks the whole group. */
  const onGroupToggle = useCallback((id: string) => setGroupIds((g) => {
    const members = expandToGroups(projectRef.current, [id]);
    return g.includes(id) ? g.filter((x) => !members.includes(x)) : Array.from(new Set([...g, ...members]));
  }), []);
  const [handTool, setHandTool] = useState(false);
  /** Group actions work on whole groups: a ticked member brings its group with it. */
  const setIds = expandToGroups(project, groupIds);
  const setLayers = project.layers.filter((l) => setIds.includes(l.id));
  const sharedGroup = setLayers.length > 0 && setLayers.every((l) => l.groupId && l.groupId === setLayers[0].groupId) ? setLayers[0].groupId as string : null;
  const anyGrouped = setLayers.some((l) => !!l.groupId);
  const allLocked = setLayers.length > 0 && setLayers.every((l) => l.locked);
  const allHidden = setLayers.length > 0 && setLayers.every((l) => l.hidden);
  const onDeleteMany = useCallback((ids: string[]) => { commit(removeMany(projectRef.current, ids)); setGroupIds([]); setSelectedId(null); }, [commit]);
  const [snapOn, setSnapOn] = useState(true);
  // The buttons under the canvas and the keyboard shortcuts (Ctrl/Cmd+G, +Shift+G, +D, +A, +0, +plus, +minus) run the same functions.
  const doGroup = () => { const g = groupLayers(projectRef.current, setIds); if (g.groupId) commit(g.project); };
  const doUngroup = () => { let q = projectRef.current; for (const g of groupsIn(q)) if (g.ids.some((id) => setIds.includes(id))) q = ungroup(q, g.id); commit(q); };
  const doDuplicate = () => { const d = duplicateMany(projectRef.current, setIds); if (d.ids.length) { commit(d.project); setGroupIds(d.ids.length >= 2 ? d.ids : []); setSelectedId(d.ids[d.ids.length - 1]); } };
  const zoomBy = (step: number) => setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((z + step) * 100) / 100)));
  const runCommand = (c: StageCommand) => {
    if (c === 'group') { if (setIds.length >= 2 && !sharedGroup) doGroup(); }
    else if (c === 'ungroup') { if (anyGrouped) doUngroup(); }
    else if (c === 'duplicate') { if (setIds.length >= 2) doDuplicate(); else if (selectedId) onDuplicate(selectedId); }
    else if (c === 'selectAll') { const ids = projectRef.current.layers.filter((l) => !l.hidden && !l.locked).map((l) => l.id); setGroupIds(ids.length >= 2 ? ids : []); setSelectedId(ids.length ? ids[ids.length - 1] : null); }
    else if (c === 'fit') { setZoom(1); setHandTool(false); }
    else if (c === 'zoomIn') zoomBy(0.5);
    else zoomBy(-0.5);
  };
  const onAlign = useCallback((id: string, to: AlignTo) => commit(alignLayer(projectRef.current, id, to)), [commit]);
  const onFlip = useCallback((id: string, axis: 'x' | 'y') => commit(flipLayer(projectRef.current, id, axis)), [commit]);
  const onMove = useCallback((id: string, dir: MoveDirection) => commit(moveLayer(projectRef.current, id, dir)), [commit]);
  const onToggle = useCallback((id: string, key: 'locked' | 'hidden') => {
    const layer = projectRef.current.layers.find((l) => l.id === id);
    if (layer) commit(updateLayer(projectRef.current, id, { [key]: !layer[key] } as Partial<Layer>));
  }, [commit]);
  const editBackground = useCallback((patch: Partial<DesignBackground>) => {
    const p = projectRef.current;
    commit({ ...p, background: { ...p.background, ...patch } }, `bg:${Object.keys(patch).join(',')}`);
  }, [commit]);

  const canEditRegion = project.background.mode === 'image' && !!project.background.imageSrc;
  useEffect(() => { if (openEditRegion && canEditRegion) setEditing(true); }, [openEditRegion, canEditRegion]);
  // Leave the panel when the picture it edits goes away (undo to a solid background).
  useEffect(() => { if (editing && !canEditRegion) setEditing(false); }, [editing, canEditRegion]);

  /** An edited background replaces ONLY the background picture, through the undo history; layers are untouched. */
  const acceptRegionEdit = useCallback((result: { url: string }) => {
    commit(swapBackgroundImage(projectRef.current, result.url));
    setEditNote('Background updated. Your layers were not touched. Undo brings the old background back.');
  }, [commit]);
  const onSaveVariant = useCallback(() => commit(saveVariant(projectRef.current)), [commit]);
  const onPickVariant = useCallback((src: string) => commit(swapBackgroundImage(projectRef.current, src)), [commit]);

  const readImageFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) throw new Error('Choose a PNG, JPEG or WebP picture.');
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('That picture is larger than 20 MB. Choose a smaller one.');
    const src = await fileToDataUrl(file);
    const img = await loadImage(src);
    if (mounted.current) setAssets((prev) => ({ ...prev, [src]: img }));
    return { src, img };
  }, []);

  const addImage = useCallback(async (file: File, role: ImageRole) => {
    setMessage(null);
    try {
      const { src, img } = await readImageFile(file);
      const { w, h } = naturalSize(img);
      if (mounted.current) addNew(makeImageLayer(projectRef.current, src, w, h, role));
    } catch (err) {
      if (mounted.current) setMessage(err instanceof Error ? err.message : 'The picture could not be added.');
    }
  }, [addNew, readImageFile]);

  const uploadBackground = useCallback(async (file: File) => {
    setMessage(null);
    try {
      const { src } = await readImageFile(file);
      if (mounted.current) editBackground({ mode: 'image', imageSrc: src });
    } catch (err) {
      if (mounted.current) setMessage(err instanceof Error ? err.message : 'The picture could not be used.');
    }
  }, [editBackground, readImageFile]);

  const [gifFrames, setGifFrames] = useState<string[]>([]);
  // In a narrow host (compact) the picture sits above the panels, so bring it back into view after a change made below it.
  const stageRef = useRef<HTMLDivElement>(null);
  // In a narrow host an empty design is just a blank rectangle, so the layouts come first and the picture moves up once one is chosen.
  const templatesFirst = !!compact && project.layers.length === 0;
  const showStage = useCallback(() => { if (compact) stageRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [compact]);
  // The picture moves above the panels the moment the first layout is chosen: scroll to it after that move, not before.
  const wasTemplatesFirst = useRef(templatesFirst);
  useEffect(() => {
    if (wasTemplatesFirst.current && !templatesFirst) stageRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    wasTemplatesFirst.current = templatesFirst;
  }, [templatesFirst]);
  const fromVideoFrame = useCallback(async (dataUrl: string, as: 'background' | 'picture', ref: VideoFrameRef) => {
    try {
      const img = await loadImage(dataUrl);
      if (!mounted.current) return;
      setAssets((prev) => ({ ...prev, [dataUrl]: img }));
      // The picture and the note of which video moment it is go in together, so undo takes both and a saved design keeps both.
      const p = projectRef.current;
      if (as === 'background') commit({ ...p, background: { ...p.background, mode: 'image', imageSrc: dataUrl }, videoFrame: ref }, 'bg:video');
      else { const { w, h } = naturalSize(img); const layer = makeImageLayer(p, dataUrl, w, h, 'photo'); commit({ ...addLayer(p, layer), videoFrame: ref }); setSelectedId(layer.id); setTab('layers'); }
      showStage();
    } catch { if (mounted.current) setMessage('That video frame could not be used.'); }
  }, [commit, showStage]);
  const gifGen = useRef(0);
  const chooseGifFrames = useCallback(async (urls: string[]) => {
    const gen = gifGen.current;
    const loaded = await Promise.all(urls.map(async (u) => [u, await loadImage(u)] as const));
    if (!mounted.current || gen !== gifGen.current) return;
    setAssets((prev) => ({ ...prev, ...Object.fromEntries(loaded) }));
    setGifFrames(urls);
    setMessage(`${urls.length} video frames will move behind the design in the GIF (see Export).`);
  }, []);

  /** Runs a picture tool on the selected picture layer: free ones in the browser, AI ones only when chosen. */
  const runTool = useCallback(async (tool: PictureTool) => {
    if (!selected || selected.kind !== 'image') return;
    const img = assets[selected.src];
    if (!img) { setMessage('Wait for the picture to finish loading, then try again.'); return; }
    const id = selected.id;
    const startSrc = selected.src;
    const isCutout = (tool.kind === 'free' && tool.id === 'cutout_person') || (tool.kind === 'ai' && (tool.id === 'remove_background' || tool.id === 'transparent_cutout'));
    setMessage(null);
    setToolBusy(tool.id);
    try {
      const dataUrl = tool.kind === 'free' ? await runFreeTool(tool.id, img) : await runAiTool(tool.id, img, tool.note);
      const next = await loadImage(dataUrl);
      if (!mounted.current) return;
      setAssets((prev) => ({ ...prev, [dataUrl]: next }));
      const { w, h } = naturalSize(next);
      if (projectRef.current.layers.some((l) => l.id === id && l.kind === 'image' && l.src === startSrc)) {
        edit(id, isCutout
          ? { src: dataUrl, naturalW: w, naturalH: h, role: 'subject', outline: 'white', name: 'Subject', fit: 'contain' } as Partial<ImageLayer>
          : { src: dataUrl, naturalW: w, naturalH: h } as Partial<ImageLayer>);
      }
    } catch (err) {
      if (mounted.current) setMessage(err instanceof Error ? err.message : 'That tool failed. Try again.');
    } finally {
      if (mounted.current) setToolBusy(null);
    }
  }, [assets, edit, selected]);

  // ---- checks and export
  // Text may hold {{fields}}. The saved design keeps them; what is drawn, checked and exported is the contact's values.
  const fieldData = useMemo(() => applied.current?.data ?? lastData.current ?? toThumbData(null, personalization ?? {}), [project, personalization]);
  const shown = useMemo(() => resolveProjectFields(project, fieldData), [project, fieldData]);
  const warnings = useMemo(() => designChecks(shown, measure, { platforms: platformsForCanvas(project.width, project.height) }), [shown, measure, project.width, project.height]);
  // Only pictures the design still uses count: an error for a removed layer or replaced background is stale.
  const neededSources = useMemo(
    () => [project.background.mode === 'image' ? project.background.imageSrc : undefined, ...project.layers.filter((l) => l.kind === 'image' && !l.hidden).map((l) => (l as ImageLayer).src)].filter((x): x is string => !!x),
    [project.background.mode, project.background.imageSrc, project.layers],
  );
  const brokenPictures = Array.from(new Set(neededSources.filter((s) => loadErrors[s]).map((s) => loadErrors[s])));
  const pictureProblem = neededSources.some((src) => loadErrors[src]) ? 'A picture in this design failed to load. Replace it or upload it as a photo, then try again.' : neededSources.some((src) => !assets[src]) ? 'Wait for the pictures to finish loading, then try again.' : null;
  // A GIF with video pictures replaces the original background in every frame, so a broken original background must not block it.
  const gifPictureProblem = useMemo(() => {
    const srcs = gifFrames.length ? project.layers.filter((l) => l.kind === 'image' && !l.hidden).map((l) => (l as ImageLayer).src).filter((x): x is string => !!x) : neededSources;
    if (srcs.some((src) => loadErrors[src])) return 'A picture in this design failed to load. Replace it or upload it as a photo, then try again.';
    if (srcs.some((src) => !assets[src])) return 'Wait for the pictures to finish loading, then try again.';
    return null;
  }, [gifFrames.length, project.layers, neededSources, loadErrors, assets]);

  const doExport = useCallback(async () => {
    setMessage(null);
    setExporting(true);
    try {
      try { await document.fonts?.ready; } catch { /* fonts API unavailable */ }
      const p = resolveProjectFields(projectRef.current, fieldData);
      const needed = neededSources;
      if (needed.some((src) => loadErrors[src])) { setMessage('A picture in this design failed to load. Replace it or upload it as a photo, then export.'); return; }
      if (needed.some((src) => !assets[src])) { setMessage('Wait for the pictures to finish loading, then export again.'); return; }
      const result = await exportProject(p, assets, { format, maxBytes: THUMBNAIL_MAX_BYTES });
      if (!mounted.current) return; // left the designer mid-export: discard the result
      const file = new File([result.blob], `thumbnail-${Date.now()}.${result.type === 'image/png' ? 'png' : result.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: result.type });
      const mb = (file.size / (1024 * 1024)).toFixed(2);
      if (mounted.current) setExported(`${result.width} × ${result.height}, ${result.type === 'image/png' ? 'PNG' : result.type === 'image/webp' ? 'WebP' : 'JPEG'}${result.fellBackFrom ? ' (this browser cannot make WebP, so a JPEG was made)' : ''}, ${mb} MB${result.scaledDown ? ' (made smaller to fit 2 MB)' : ''}`);
      onDone({ file, dataUrl: result.dataUrl, type: result.type, width: result.width, height: result.height, scaledDown: result.scaledDown, project: projectRef.current });
    } catch (err) {
      if (mounted.current) setMessage(err instanceof Error && !/tainted|insecure/i.test(err.message) ? err.message : 'The thumbnail could not be exported. A picture in it may come from a site that blocks editing; upload it as a photo instead.');
    } finally {
      if (mounted.current) setExporting(false);
    }
  }, [assets, loadErrors, format, onDone, neededSources]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'personalize', label: 'Personalize' },
    { id: 'layers', label: 'Layers' },
    { id: 'video', label: 'Video frames' },
    { id: 'background', label: 'Background' },
    { id: 'bulk', label: 'Bulk' },
    { id: 'checks', label: warnings.length ? `Checks (${warnings.length})` : 'Checks' },
  ];

  return (
    <div className="space-y-3" data-testid="thumbnail-designer" role="region" aria-label="Thumbnail designer">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-white/60 transition-colors hover:bg-white/10"><ArrowLeft size={13} />Back</button>
          )}
          <h3 className="text-sm font-semibold tracking-tight text-white">Design this thumbnail</h3>
          <span className="rounded-full px-2 py-0.5 text-[10px] text-white/40" style={{ background: 'rgba(255,255,255,0.05)' }}>{project.width} × {project.height}</span>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={undo} disabled={undoStack.current.length === 0} aria-label="Undo" title="Undo" className="flex h-8 w-8 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 disabled:opacity-30"><Undo2 size={14} /></button>
          <button type="button" onClick={redo} disabled={redoStack.current.length === 0} aria-label="Redo" title="Redo" className="flex h-8 w-8 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 disabled:opacity-30"><Redo2 size={14} /></button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Add to thumbnail">
        <button type="button" className={addBtn} style={addStyle} onClick={() => addNew(makeTextLayer(projectRef.current, 'headline', headline?.trim() || ''))}><Type size={12} />Headline</button>
        <button type="button" className={addBtn} style={addStyle} onClick={() => addNew(makeTextLayer(projectRef.current, 'subtitle'))}><Type size={11} />Subtitle</button>
        <UploadButton label="Logo" onFile={(f) => addImage(f, 'logo')} />
        <UploadButton label="Photo" onFile={(f) => addImage(f, 'photo')} />
        <UploadButton label="Subject" onFile={(f) => addImage(f, 'subject')} />
        {(graphics ?? []).map((g, i) => (
          <button key={g.id} type="button" className={addBtn} style={addStyle} onClick={async () => addImage(new File([await (await fetch(g.dataUrl)).blob()], `${g.name}.png`, { type: 'image/png' }), 'photo')}>Your graphic {i + 1}</button>
        ))}
        <button type="button" className={addBtn} style={{ ...addStyle, opacity: canEditRegion ? 1 : 0.4 }} disabled={!canEditRegion} onClick={() => { setEditNote(null); setEditing(true); }}><Wand2 size={12} />Edit a region</button>
        {SHAPES.map((s) => (
          <button key={s.shape} type="button" className={addBtn} style={addStyle} onClick={() => addNew(makeShapeLayer(projectRef.current, s.shape))}><Square size={11} />{s.label}</button>
        ))}
      </div>

      <details className="rounded-xl p-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="annotate">
        <summary className="cursor-pointer text-[11px] font-medium text-white/70">Annotate a website screenshot <Hint tip={{ title: 'Annotate a screenshot', body: 'Draw attention to parts of the screenshot: boxes, circles, arrows, numbered markers, a spotlight, callouts and the web address. Each one is a layer you can move, resize, turn and recolour.' }} /></summary>
        <div className="mt-2 flex flex-wrap gap-1.5" role="toolbar" aria-label="Annotations">
          {ANNOTATIONS.map((a) => (
            <button key={a.kind} type="button" title={a.tip} className={addBtn} style={addStyle} data-annotation={a.kind} onClick={() => addMany(makeAnnotationLayers(projectRef.current, a.kind, { text: a.kind === 'url' ? domainOf(applied.current?.data.website ?? '') : undefined }))}>{a.label}</button>
          ))}
        </div>
        <div className="mt-2 border-t pt-2" style={{ borderColor: 'rgba(255,255,255,0.08)' }} data-testid="device-frames">
          <p className="text-[11px] font-medium text-white/60">Put the screenshot in a device <Hint tip={{ title: 'Device frames', body: 'Places the website screenshot inside a browser window, laptop, phone or tablet. The frame is a few ordinary layers grouped with the screenshot, so you can move, resize or recolour them, and the screenshot picture itself is never changed. Remove the frame to give the screenshot its full space back.' }} /></p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="toolbar" aria-label="Device frames">
            {DEVICES.map((d) => {
              const shot = findScreenshot(project, selectedId);
              const on = !!shot && deviceOf(project, shot.id) === d.kind;
              return (
                <button key={d.kind} type="button" title={shot ? d.tip : 'Add a website screenshot first (Images tab)'} disabled={!shot} aria-pressed={on} className={addBtn} style={{ ...addStyle, ...(on ? { outline: '1px solid #d9ff00' } : {}) }} data-device={d.kind}
                  onClick={() => { if (shot) { commit(applyDeviceFrame(projectRef.current, shot.id, d.kind, { domain: domainOf(applied.current?.data.website ?? '') })); setSelectedId(shot.id); } }}>{d.label}</button>
              );
            })}
            {(() => { const shot = findScreenshot(project, selectedId); return shot && deviceOf(project, shot.id) ? <button type="button" className={addBtn} style={addStyle} data-device="none" onClick={() => { commit(removeDeviceFrame(projectRef.current, shot.id)); setSelectedId(shot.id); }}>Remove frame</button> : null; })()}
          </div>
          {!findScreenshot(project, selectedId) && <p className="mt-1 text-[10px] text-white/40" data-testid="device-empty">Add a website screenshot first (Personalize, then Images), then pick a device.</p>}
        </div>
      </details>

      {message && (
        <p role="alert" className="flex items-start gap-2 rounded-lg p-2.5 text-[11px] text-amber-200" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)' }}><AlertCircle size={13} className="mt-0.5 shrink-0" />{message}</p>
      )}

      {editing && canEditRegion && (
        <div className="space-y-2">
          <EditRegionPanel
            sourceUrl={project.background.imageSrc as string}
            boxWidth={project.width}
            boxHeight={project.height}
            model={model}
            aspectRatio={aspectRatio}
            onAccept={acceptRegionEdit}
            onClose={() => setEditing(false)}
          />
          {editNote && <p role="status" className="text-[11px] text-emerald-300">{editNote}</p>}
        </div>
      )}

      <div hidden={editing && canEditRegion}>
      <div className={compact ? 'grid gap-4' : 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]'}>
        {/* Sticky so the picture stays in view while the long Personalize / Checks panels scroll (side by side only). */}
        <div ref={stageRef} data-testid="designer-stage-wrap" className={compact ? `min-w-0 scroll-mt-2 space-y-2${templatesFirst ? ' order-2' : ''}` : 'min-w-0 space-y-2 lg:sticky lg:top-2 lg:self-start'}>
          <DesignerStage project={shown} assets={assets} selectedId={selectedId} onSelect={setSelectedId} onGestureStart={pushHistory} onChange={(n) => apply(restoreFields(n, projectRef.current))} onDelete={onDelete} onUndo={undo} onRedo={redo} onCopy={onCopy} onPaste={onPaste} zoom={zoom} onZoomChange={setZoom} multiIds={groupIds} onMulti={setGroupIds} onDeleteMany={onDeleteMany} handTool={handTool} snap={snapOn} onCommand={runCommand} />
          <div className="flex items-center justify-center gap-1" role="group" aria-label="Zoom" data-testid="designer-zoom">
            <button type="button" data-testid="zoom-out" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => zoomBy(-0.5)} title="Zoom out (Ctrl or Cmd and minus)" className="rounded-lg px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40" style={{ background: 'rgba(255,255,255,0.05)' }}>−</button>
            {[1, 1.5, 2].map((z) => (
              <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)} className="rounded-lg px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white" style={{ background: zoom === z ? 'rgba(217,255,0,0.18)' : 'rgba(255,255,255,0.05)' }}>{z === 1 ? 'Fit' : `${z * 100}%`}</button>
            ))}
            <button type="button" data-testid="zoom-in" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomBy(0.5)} title="Zoom in (Ctrl or Cmd and plus)" className="rounded-lg px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40" style={{ background: 'rgba(255,255,255,0.05)' }}>+</button>
            <button type="button" data-testid="snap-toggle" aria-pressed={snapOn} onClick={() => setSnapOn((v) => !v)} title="Snap: pull a layer onto the canvas edges and centre and onto other layers while you drag it. Hold Alt while dragging to skip it once." className="rounded-lg px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white" style={{ background: snapOn ? 'rgba(217,255,0,0.18)' : 'rgba(255,255,255,0.05)' }}>Snap</button>
            <button type="button" data-testid="hand-tool" aria-pressed={handTool} onClick={() => setHandTool((v) => !v)} title="Hand tool: drag to move around a zoomed canvas. Holding Space or the middle mouse button does the same." className="rounded-lg px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white" style={{ background: handTool ? 'rgba(217,255,0,0.18)' : 'rgba(255,255,255,0.05)' }}>Hand</button>
            <button type="button" data-testid="reset-view" disabled={zoom === 1} onClick={() => { setZoom(1); setHandTool(false); }} title="Fit the whole canvas and go back to the start position" className="rounded-lg px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40" style={{ background: 'rgba(255,255,255,0.05)' }}>Reset view</button>
          </div>
          {setIds.length > 0 && (
            <div className="space-y-1.5 rounded-lg p-2" style={{ background: 'rgba(217,255,0,0.06)', border: '1px solid rgba(217,255,0,0.2)' }} data-testid="group-actions">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-[11px] text-white/70">{setIds.length} selected{setIds.length < 2 ? ': drag a box round more layers, or Shift-click, to select several' : ''}</p>
                {sharedGroup && (
                  <label className="flex items-center gap-1 text-[10px] text-white/50">Group name
                    <input data-testid="group-name" value={setLayers[0].groupName ?? ''} maxLength={40} onChange={(e) => commit(renameGroup(projectRef.current, sharedGroup, e.target.value), `group-name-${sharedGroup}`)} className="w-28 rounded-md px-1.5 py-0.5 text-[11px]" style={inputStyle} />
                  </label>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {([
                  ['Group', 'group', setIds.length >= 2 && !sharedGroup, doGroup],
                  ['Ungroup', 'ungroup', anyGrouped, doUngroup],
                  ['Duplicate', 'duplicate', true, doDuplicate],
                  [allLocked ? 'Unlock' : 'Lock', 'lock', true, () => commit(setLockedMany(projectRef.current, setIds, !allLocked))],
                  [allHidden ? 'Show' : 'Hide', 'hide', true, () => commit(setHiddenMany(projectRef.current, setIds, !allHidden))],
                  ['Forward', 'forward', true, () => commit(reorderMany(projectRef.current, setIds, 'forward'))],
                  ['Backward', 'backward', true, () => commit(reorderMany(projectRef.current, setIds, 'backward'))],
                  ['To front', 'front', true, () => commit(reorderMany(projectRef.current, setIds, 'front'))],
                  ['To back', 'back', true, () => commit(reorderMany(projectRef.current, setIds, 'back'))],
                ] as Array<[string, string, boolean, () => void]>).map(([label, id, on, run]) => (
                  <button key={id} type="button" data-testid={`group-${id}`} disabled={!on} onClick={run} className="rounded-lg px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30" style={{ background: 'rgba(255,255,255,0.05)' }}>{label}</button>
                ))}
                <button type="button" onClick={() => { setGroupIds([]); setSelectedId(null); }} className="rounded-lg px-2 py-1 text-[11px] text-white/60 hover:bg-white/10" style={{ background: 'rgba(255,255,255,0.05)' }}>Clear selection</button>
              </div>
            </div>
          )}
          <p className="text-center text-[10px] text-white/30">Drag to move, use the squares to resize and the round knob to turn. Drag a box round several layers to select them; Shift-click adds and Ctrl-click toggles. Hold Space to move the view, Ctrl and the wheel zooms; on a touch screen pinch with two fingers. Layers snap to the canvas and to each other (hold Alt to skip). Arrow keys nudge, Delete removes. Ctrl or Cmd with G groups, Shift+G ungroups, D duplicates, A selects all, 0 fits the view.</p>
        </div>

        <div data-testid="designer-panels" className={`min-w-0 space-y-3 rounded-xl p-3${templatesFirst ? ' order-1' : ''}`} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div role="tablist" aria-label="Designer panels" className="flex gap-1">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" id={`designer-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`designer-panel-${t.id}`} onClick={() => setTab(t.id)} className="flex-1 rounded-lg py-1.5 text-[11px] font-medium transition-all" style={chip(tab === t.id)}>{t.label}</button>
            ))}
          </div>

          <div role="tabpanel" id="designer-panel-personalize" aria-labelledby="designer-tab-personalize" hidden={tab !== 'personalize'}>
              <TemplateLibrary project={project} remote={designRemote} refreshKey={tab} bulkName={bulkCustom?.name ?? null} onUseInBulk={(d) => { setBulkCustom(d ? { name: d.name, project: structuredClone(d.project), ...(d.fonts ? { fonts: d.fonts } : {}) } : null); if (d) setMessage(`Bulk will use your template "${d.name}". Open the Bulk tab to choose the contacts.`); }} onOpen={(p, anim) => { applied.current = null; gifGen.current += 1; setGifFrames([]); setCustomAnim((anim as AnimationKind | null) ?? null); commit(p); setSelectedId(null); setTab('layers'); setMessage('Your template is open: fields fill in from the chosen contact.'); }} />
              <MyTemplates refreshKey={tab} onOpen={(p) => { applied.current = null; gifGen.current += 1; setGifFrames([]); commit(p); setSelectedId(null); setTab('layers'); setMessage('Your template is open: fields fill in from the chosen contact.'); }} />
              <PersonalizePanel width={project.width} height={project.height} editStamp={project} measure={measure} initialData={personalization} onApply={(next, info) => { lastData.current = info.data; const out = info.keepLocked ? keepLocked(project, next) : next; applied.current = { template: info.template, data: info.data, sizes: info.sizes, layers: layersKey(out) }; commit(out); setSelectedId(null); setMessage(`${info.template.name} applied: every part is still editable in Layers.`); showStage(); }} />
            </div>
          <div role="tabpanel" id="designer-panel-video" aria-labelledby="designer-tab-video" hidden={tab !== 'video'}>
              <VideoFramesPanel videoUrl={videoUrl} savedFrame={project.videoFrame ?? null} onUseBackground={(u, r) => void fromVideoFrame(u, 'background', r)} onUsePicture={(u, r) => void fromVideoFrame(u, 'picture', r)} onUseForGif={(u) => void chooseGifFrames(u)} />
            </div>
          {tab === 'layers' && (
            <div role="tabpanel" id="designer-panel-layers" aria-labelledby="designer-tab-layers" className="space-y-3">
              <PlayButtonPanel project={project} brand={applied.current?.data.brandColor} onChange={(n) => commit(n, 'play-button')} />
              <LayerPanel project={project} selectedId={selectedId} onSelect={setSelectedId} onToggle={onToggle} onMove={onMove} onDuplicate={onDuplicate} onDelete={onDelete} onCopy={onCopy} groupIds={groupIds} onGroupToggle={onGroupToggle} />
              {groupIds.length > 0 && (
                <div className="space-y-1.5 rounded-lg p-2" style={{ background: 'rgba(217,255,0,0.06)', border: '1px solid rgba(217,255,0,0.2)' }} data-testid="align-actions">
                  <p className="text-[11px] text-white/70">{groupIds.length} ticked{groupIds.length < 2 ? ': tick another to align or spread them' : ''}</p>
                  {groupIds.length >= 2 && (
                    <div className="flex flex-wrap gap-1">
                      {([['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']] as const).map(([to, label]) => (
                        <button key={to} type="button" onClick={() => commit(alignMany(projectRef.current, groupIds, to))} className="rounded-lg px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white" style={{ background: 'rgba(255,255,255,0.05)' }}>{label}</button>
                      ))}
                      <button type="button" disabled={groupIds.length < 3} title={groupIds.length < 3 ? 'Needs three layers' : undefined} onClick={() => commit(distributeMany(projectRef.current, groupIds, 'x'))} className="rounded-lg px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30" style={{ background: 'rgba(255,255,255,0.05)' }}>Spread across</button>
                      <button type="button" disabled={groupIds.length < 3} title={groupIds.length < 3 ? 'Needs three layers' : undefined} onClick={() => commit(distributeMany(projectRef.current, groupIds, 'y'))} className="rounded-lg px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30" style={{ background: 'rgba(255,255,255,0.05)' }}>Spread down</button>
                    </div>
                  )}
                  <div className="flex gap-1">
                    <button type="button" onClick={() => { commit(removeMany(projectRef.current, groupIds)); setGroupIds([]); }} className="rounded-lg px-2 py-1 text-[11px] text-red-300 hover:bg-white/10" style={{ background: 'rgba(255,255,255,0.05)' }}>Delete ticked</button>
                    <button type="button" onClick={() => setGroupIds([])} className="rounded-lg px-2 py-1 text-[11px] text-white/60 hover:bg-white/10" style={{ background: 'rgba(255,255,255,0.05)' }}>Clear ticks</button>
                  </div>
                </div>
              )}
              {hasCopy && (
                <button type="button" data-testid="paste-layer" onClick={onPaste} className="w-full rounded-lg px-3 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/10" style={{ background: 'rgba(255,255,255,0.05)' }}>Paste copied layer</button>
              )}
              {selected && (
                <div className="pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  {selected.locked && <p className="mb-2 text-[10px] text-white/40">This layer is locked: unlock it to move it on the canvas.</p>}
                  <Inspector layer={selected} onChange={(patch) => edit(selected.id, patch)} onTool={selected.kind === 'image' ? runTool : undefined} toolBusy={toolBusy} onAlign={(to) => onAlign(selected.id, to)} onFlip={(axis) => onFlip(selected.id, axis)} />
                </div>
              )}
            </div>
          )}
          {tab === 'background' && (
            <div role="tabpanel" id="designer-panel-background" aria-labelledby="designer-tab-background">
              <BackgroundControls background={project.background} onChange={editBackground} planned={adjustments} onUploadBackground={uploadBackground} onEditRegion={() => { setEditNote(null); setEditing(true); }} variants={project.variants} onSaveVariant={onSaveVariant} onPickVariant={onPickVariant} />
            </div>
          )}
          {tab === 'bulk' && (
            <div role="tabpanel" id="designer-panel-bulk" aria-labelledby="designer-tab-bulk">
              <BulkPanel custom={bulkCustom} template={applied.current?.template ?? null} baseData={applied.current?.data ?? null} width={project.width} height={project.height} measure={measure} />
            </div>
          )}
          {tab === 'checks' && (
            <div role="tabpanel" id="designer-panel-checks" aria-labelledby="designer-tab-checks" className="space-y-2" data-testid="designer-checks">
              <QualityPanel project={shown} measure={measure} />
              {warnings.length === 0 && brokenPictures.length === 0 && (
                <p className="flex items-center gap-2 text-[11px] text-emerald-300"><CheckCircle2 size={13} />Looks good: text fits, is readable and stays inside the safe area.</p>
              )}
              {warnings.map((w, i) => (
                <button key={`${w.id}-${w.layerId ?? i}`} type="button" onClick={() => { if (w.layerId) { setSelectedId(w.layerId); setTab('layers'); } }} className="flex w-full items-start gap-2 rounded-lg p-2 text-left text-[11px] text-amber-200" style={{ background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.2)' }}>
                  <AlertCircle size={13} className="mt-0.5 shrink-0" />{w.message}
                </button>
              ))}
              {brokenPictures.map((m) => (
                <p key={m} className="flex items-start gap-2 rounded-lg p-2 text-[11px] text-red-200" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}><AlertCircle size={13} className="mt-0.5 shrink-0" />{m}</p>
              ))}
            </div>
          )}
        </div>
      </div>
      </div>

      <SavedDesignsPanel remote={designRemote} project={project} onOpen={(p) => { applied.current = null; gifGen.current += 1; setGifFrames([]); commit(p); setTab('layers'); }} />
      <ExportPanel videoFrames={gifFrames} project={shown} assets={assets} canRelayout={!!applied.current} onResize={resizeTo} defaultAnimation={applied.current?.template.animation ?? customAnim} pictureProblem={gifPictureProblem} onUseGif={onGifDone ? (r) => onGifDone({ gif: r.gif, still: r.still, width: r.settings.width, height: r.settings.height, project: projectRef.current }) : undefined} />
      <VisualAssetToolsDisclosure accent="#d9ff00" loadKonva={() => import('konva')} loadMediaInfo={() => import('mediainfo.js')} mediaInfoLocateFile={() => mediaInfoWasmUrl} />
      <div className="flex flex-wrap items-end gap-4 rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }} data-testid="designer-export">
        <PhonePreview project={shown} assets={assets} />
        <div className="min-w-[200px] flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="File format" className="flex gap-1">
              {FORMATS.map((f) => (
                <button key={f.value} type="button" role="radio" aria-checked={format === f.value} onClick={() => setFormat(f.value)} className="rounded-lg px-3 py-1.5 text-[11px] font-medium" style={chip(format === f.value)}>{f.label}</button>
              ))}
            </div>
            <span className="text-[10px] text-white/40">Kept under 2 MB (YouTube limit)</span>
          </div>
          <button type="button" onClick={doExport} disabled={exporting} className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-all disabled:opacity-50 bg-primary border border-[#d9ff00]/55 text-[#d9ff00]">
            {exporting ? <><Loader2 size={14} className="animate-spin" />Exporting…</> : <><Download size={14} />Use this thumbnail</>}
          </button>
          {exported && <p role="status" className="flex items-center gap-1.5 text-[11px] text-emerald-300"><CheckCircle2 size={12} />Saved as the thumbnail: {exported}</p>}
        </div>
      </div>
      <div className="rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-white/30">How it will look</p>
        <ThumbnailPlatformPreview project={shown} assets={assets} />
      </div>
    </div>
  );
}
