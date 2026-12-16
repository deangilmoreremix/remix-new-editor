

import { useEffect, useState, type MutableRefObject } from 'react';
import type { ExportPreset } from '@cinegen/types/export';
// [remix] OpenChatCut export bitrate modes (export/bitrate.ts) and auto-QA preference (export/autoQa.ts)
import { DEFAULT_CUSTOM_BITRATE_MBPS, MAX_VIDEO_BITRATE_MBPS, MIN_VIDEO_BITRATE_MBPS, requestedVideoBitrateBps, type VideoBitrateMode } from '../../../openchatcut/export/bitrate';
// [remix] OpenChatCut master-quality policy (media/qualityPolicy.ts): master → high default bitrate
import { ASPECTS } from '@cinegen/lib/occ/frame-geometry';
import { defaultBitrateModeForQuality, getQualityMode, setQualityMode } from '../../../openchatcut/media/qualityPolicy';
import { ExportFormatSelect } from './export-format-select'; // [remix] Stage 11
import { isAudioOnlyContainer, type ExportContainer } from '@cinegen/lib/export/containers';
import { browserVideoProbe, FRAME_RATES, normalizeCustomSize, probeExportCapabilities, probeFrameRates, PRESET_FRAME, type ExportCapabilities } from '../../../lib/export/exportCapabilities';
import type { Eligibility } from '@cinegen/lib/export/fastAudioPath';
import { loadExportAutoQaPreference, saveExportAutoQaPreference } from '../../../openchatcut/export/autoQa';

export interface ExportExtras { size?: { width: number; height: number }; /** [remix] REN-018 keep the original picture, write the new sound only */ fastAudio?: boolean; videoBitrate?: number; qa: boolean; aspect?: string; container?: ExportContainer /* [remix] Stage 11 */; /** one video per listed contact (Personalized output) */ contactIds?: string[] }
function aspectFrame(w: number, h: number, aspect: string): [number, number] {
  const [a, b] = aspect.split(':').map(Number); const r = a / b; const short = Math.min(w, h);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return r >= 1 ? [even(short * r), short] : [short, even(short / r)];
}
const PRESET_SIZE: Record<ExportPreset, [number, number]> = PRESET_FRAME;

interface ExportSettingsProps {
  /** [remix] project frame ratio (Timeline.aspect): shared with the viewer */
  aspect?: string;
  onAspect?: (aspect: string) => void;
  /** [remix] picture fit saved on the timeline (absent = legacy Cover) */
  fit?: 'contain' | 'cover';
  onFit?: (fit: 'contain' | 'cover') => void;
  hasClips: boolean;
  /** [remix] why Render is unavailable even though the timeline has clips */
  blockedReason?: string;
  onRender: (preset: ExportPreset, fps: number, extras: ExportExtras) => void;
  /** [remix] REN-018: whether the picture is the untouched original (fast audio-only path) or why not */
  fastPath?: Eligibility;
  /** [remix] Personalized output renders one video per contact with the options chosen here */
  renderRef?: MutableRefObject<((contactIds?: string[]) => void) | null>;
}

export function ExportSettings({ fastPath, hasClips, blockedReason, onRender, aspect = '16:9', onAspect, fit = 'cover', onFit, renderRef }: ExportSettingsProps) {
  const [preset, setPreset] = useState<ExportPreset>('standard');
  const [fps, setFps] = useState<number>(30);
  const [caps, setCaps] = useState<ExportCapabilities | null>(null);
  const [rates, setRates] = useState<Record<number, boolean> | null>(null);
  const [custom, setCustom] = useState(false);
  const [cw, setCw] = useState(1920);
  const [ch, setCh] = useState(1080);
  const [useFast, setUseFast] = useState(true);
  useEffect(() => { let live = true; void probeExportCapabilities(browserVideoProbe).then((c) => { if (live) setCaps(c); }).catch(() => {}); return () => { live = false; }; }, []);
  const [container, setContainer] = useState<ExportContainer>('mp4'); // [remix] Stage 11
  const setAspect = (a: string) => onAspect?.(a);
  const [bitrateMode, setBitrateMode] = useState<VideoBitrateMode>(() => defaultBitrateModeForQuality());
  const [master, setMaster] = useState(() => getQualityMode() === 'master');
  const [customMbps, setCustomMbps] = useState(DEFAULT_CUSTOM_BITRATE_MBPS);
  const [qa, setQa] = useState(() => loadExportAutoQaPreference().enabled);
  const [pw, ph] = PRESET_SIZE[preset];
  const customSize = custom ? normalizeCustomSize(cw, ch) : null;
  const customOk = customSize && !('error' in customSize) ? customSize : null;
  const [w, h] = customOk ? [customOk.width, customOk.height] : aspectFrame(pw, ph, aspect);
  const presetCap = caps?.preset[preset];
  const fastOn = !!fastPath?.ok && useFast && !isAudioOnlyContainer(container);
  // the frame rates the encoder accepts at THIS frame size (asked of the browser, not assumed)
  useEffect(() => { let live = true; setRates(null); void probeFrameRates(browserVideoProbe, w, h).then((r) => { if (live) setRates(r); }).catch(() => {}); return () => { live = false; }; }, [w, h]);
  // no H.264 here but VP9 works: the format follows the browser instead of failing at render time
  useEffect(() => { if (caps && container === 'mp4' && caps.preset[preset].container === 'webm') setContainer('webm'); }, [caps, preset, container]);
  const requested = requestedVideoBitrateBps({ mode: bitrateMode, width: w, height: h, fps, customMbps });

  // Hand the current options to Personalized output after each render, not during it.
  useEffect(() => {
    if (!renderRef) return undefined;
    renderRef.current = hasClips ? (contactIds) => onRender(preset, fps, { videoBitrate: requested, qa: contactIds?.length ? false : qa, aspect, ...(customOk ? { size: { width: customOk.width, height: customOk.height } } : {}), ...(contactIds?.length ? { contactIds } : {}) }) : null;
    return () => { renderRef.current = null; };
  });

  const presets: { value: ExportPreset; label: string; resolution: string }[] = [
    { value: 'draft', label: 'Draft', resolution: '720p' },
    { value: 'standard', label: 'Standard', resolution: '1080p' },
    { value: 'high', label: 'High Quality', resolution: '4K' },
  ];

  return (
    <div className="export-settings">
      <div className="export-settings__section">
        <div className="export-settings__label">Preset</div>
        <div className="export-settings__presets">
          {presets.map((p) => (
            <button
              key={p.value}
              data-help={p.label}
              data-testid={`export-preset-${p.value}`}
              disabled={caps ? !caps.preset[p.value].ok : false}
              title={caps && caps.preset[p.value].reason ? caps.preset[p.value].reason : undefined}
              className={`export-settings__preset-card${preset === p.value ? ' export-settings__preset-card--active' : ''}`}
              onClick={() => setPreset(p.value)}
            >
              <div className="export-settings__preset-name">{p.label}</div>
              <div className="export-settings__preset-res">{p.resolution}</div>
            </button>
          ))}
        </div>
      </div>

      {presetCap?.reason && <p data-testid="export-capability-note" style={{ fontSize: 11, opacity: 0.8, margin: '4px 0' }}>{presetCap.reason}</p>}
      {caps && !caps.preset.high.ok && <p data-testid="export-4k-unavailable" style={{ fontSize: 11, opacity: 0.8, margin: '4px 0' }}>4K is not offered: {caps.preset.high.reason}</p>}

      <ExportFormatSelect value={container} onChange={setContainer} />

      <div className="export-settings__section">
        <div className="export-settings__label">Frame Rate</div>
        <select
          className="export-settings__fps-select"
          data-help="export frame rate"
          value={fps}
          data-testid="export-fps"
          onChange={(e) => setFps(Number(e.target.value))}
        >
          {FRAME_RATES.map((r) => {
            const okRate = !rates || rates[r];
            return <option key={r} value={r} disabled={!okRate}>{r} fps{okRate ? '' : ' (not supported at this size)'}</option>;
          })}
        </select>
      </div>

      <div className="export-settings__section">
        <div className="export-settings__label">Aspect ratio</div>
        <div className="export-settings__row">
        <select className="export-settings__fps-select" data-help="aspect ratio" data-testid="export-aspect" value={custom ? 'custom' : aspect} onChange={(e) => { if (e.target.value === 'custom') setCustom(true); else { setCustom(false); setAspect(e.target.value); } }}>
          {ASPECTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          <option value="custom">Custom size…</option>
        </select>
        {custom && (<>
          <input className="export-settings__fps-select" data-help="export custom width" data-testid="export-custom-width" type="number" min={16} max={7680} value={cw} onChange={(e) => setCw(Number(e.target.value))} style={{ width: 80, minWidth: 80 }} aria-label="export custom width" />
          <span>×</span>
          <input className="export-settings__fps-select" data-help="export custom height" data-testid="export-custom-height" type="number" min={16} max={7680} value={ch} onChange={(e) => setCh(Number(e.target.value))} style={{ width: 80, minWidth: 80 }} aria-label="export custom height" />
        </>)}
        <span data-testid="export-frame-size" style={{ fontSize: 11, opacity: 0.65 }}>{w}×{h}</span>
        {customSize && 'error' in customSize && <span role="alert" data-testid="export-custom-error" style={{ fontSize: 11, color: '#f87171' }}>{customSize.error}</span>}
        {customOk?.note && <span style={{ fontSize: 11, opacity: 0.65 }}>{customOk.note}</span>}
        <select className="export-settings__fps-select" data-help="export picture fit" data-testid="export-fit" title="How pictures fill the frame (clips can override this)" value={fit} onChange={(e) => onFit?.(e.target.value as 'contain' | 'cover')}>
          <option value="contain">Contain (whole picture)</option>
          <option value="cover">Cover (fill frame)</option>
        </select>
        </div>
      </div>

      <div className="export-settings__section">
        <div className="export-settings__label">Video bitrate</div>
        <div className="export-settings__row">
        <select className="export-settings__fps-select" data-help="export video bitrate" data-testid="export-bitrate-mode" value={bitrateMode} onChange={(e) => setBitrateMode(e.target.value as VideoBitrateMode)}>
          <option value="auto">Auto</option>
          <option value="compact">Compact (smaller file)</option>
          <option value="recommended">Recommended</option>
          <option value="high">High (larger file)</option>
          <option value="custom">Custom…</option>
        </select>
        {bitrateMode === 'custom' && (
          <input className="export-settings__fps-select" data-help="export custom bitrate" type="number" data-testid="export-bitrate-custom" min={MIN_VIDEO_BITRATE_MBPS} max={MAX_VIDEO_BITRATE_MBPS} value={customMbps} onChange={(e) => setCustomMbps(Number(e.target.value))} style={{ width: 90, minWidth: 90 }} />
        )}
        {requested ? <span style={{ fontSize: 11, opacity: 0.65 }}>{(requested / 1_000_000).toFixed(1)} Mbps</span> : null}
        </div>
      </div>

      <div className="export-settings__section">
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, marginBottom: 6 }}>
          <input type="checkbox" data-help="export master quality" data-testid="export-master-quality" checked={master} onChange={(e) => { const m = e.target.checked ? 'master' : 'balanced'; setMaster(e.target.checked); setQualityMode(m); setBitrateMode(defaultBitrateModeForQuality(m)); }} />
          Master quality (higher default bitrate)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
          <input type="checkbox" data-help="export check finished file" data-testid="export-auto-qa" checked={qa} onChange={(e) => { setQa(e.target.checked); saveExportAutoQaPreference({ enabled: e.target.checked }); }} />
          Check the finished export (duration, size, black / frozen frames, silence, peak level)
        </label>
      </div>

      {fastPath && (
        <div className="export-settings__section" data-testid="export-fast-path">
          {fastPath.ok ? (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
              <input type="checkbox" data-help="export fast audio path" data-testid="export-fast-audio" checked={useFast} onChange={(e) => setUseFast(e.target.checked)} />
              Fast path: keep the original picture as it is and write only the new sound (no re-encode of the video)
            </label>
          ) : (
            <p data-testid="export-fast-path-reason" style={{ fontSize: 11, opacity: 0.75, margin: 0 }}>Full render will be used. {fastPath.reason}</p>
          )}
        </div>
      )}

      <button
        className="export-settings__render-btn"
        data-help="export render"
        disabled={!hasClips || (!!customSize && 'error' in customSize) || (!!caps && !caps.preset[preset].ok && !isAudioOnlyContainer(container))}
        onClick={() => onRender(preset, fps, { videoBitrate: requested, qa, aspect, container, ...(customOk ? { size: { width: customOk.width, height: customOk.height } } : {}), ...(fastOn ? { fastAudio: true } : {}) })}
        title={hasClips ? undefined : (blockedReason || 'Add clips to the timeline first')}
      >
        Render
      </button>
    </div>
  );
}
