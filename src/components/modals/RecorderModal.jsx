import { BUILTIN_BACKGROUNDS, effectsActive, loadEffects, saveEffects, applyCameraEffects } from '../../lib/recorder/effects.js';
import { loadPresenter, savePresenter, presenterFrameCss, SHAPES, POSITIONS, presetLayout, layoutPreset, dragLayout, resizeLayout, clampLayout, shapeId, MIN_SIZE, MAX_SIZE } from '../../lib/recorder/presenterLayout.js';
import { BaseModal } from './BaseModal.jsx';
import { EmbeddedMediaViewer } from './EmbeddedMediaViewer.jsx';
import { keepAwake } from '../../lib/recorder/wakeLock.js';
import { mediaPermissions, permissionMessage, watchMediaPermissions } from '../../lib/recorder/permissions.js';
import { COLORS as DRAW_COLORS, pointOnPicture } from '../../lib/recorder/annotate.js';
import { createTeleprompterClock, loadTeleprompter, readingPosition, saveTeleprompter, scriptLines, teleprompterSettings, PROMPTER_POSITIONS, PROMPTER_WIDTHS, prompterBoxStyle, personalizeScript, scriptVariables } from '../../lib/recorder/teleprompter.js';
import { openMonitorWindow, monitorSupported } from '../../lib/recorder/monitorWindow.js';
import { createLevelMeter, levelHint, loadAudioSettings, mixAudioTracks, recordMicTest, saveAudioSettings } from '../../lib/recorder/audio.js';
import { clampGain, gainLabel } from '../../lib/recorder/gainStream.js';
import { createCountdown } from '../../lib/recorder/countdown.js';
import { createPresenterAssist, loadCoach, saveCoach } from '../../lib/recorder/presenterAssist.js';
import { ACTIONS, GESTURES, GESTURE_LABEL, loadSettings as loadGestureSettings, saveSettings as saveGestureSettings } from '../../lib/outreach/gestureControls.js';
import { lineStartMs } from '../../lib/recorder/teleprompter.js';
import { GAZE_PRESETS, STATE_LABEL, createLiveGazeCoach, loadGazeSettings, saveGazeOn, saveGazeSensitivity, saveCalibration, stampCalibration, prompterAdvice } from '../../lib/outreach/gazeCoach.js';

// Camera quality. Screen recordings use the screen's own size; audio takes have none.
const QUALITY_OPTIONS = [
  { id: '1080p', name: '1080p HD', resolution: '1920x1080', fps: 30 },
  { id: '720p', name: '720p', resolution: '1280x720', fps: 30 },
  { id: '480p', name: '480p', resolution: '854x480', fps: 30 }
];

// Frame rate choices (the camera and the screen share are asked for this; the device may give less).
export const FPS_OPTIONS = [15, 24, 30, 60];

const MODES = [
  { id: 'screen', label: 'Screen', title: 'Record your screen', tip: 'Record your screen, a window or a tab, with your voice' },
  { id: 'camera', label: 'Camera', title: 'Record your camera', tip: 'Record yourself on camera' },
  { id: 'both', label: 'Screen + Camera', title: 'Record screen and camera', tip: 'Your screen with your face in a bubble. Each source is also kept as its own file.' },
  { id: 'audio', label: 'Audio', title: 'Record audio', tip: 'Record your voice only' },
];

const DEFAULT_MIC_OPTIONS = [{ id: 'default', label: 'Default microphone' }];
const DEFAULT_CAMERA_OPTIONS = [{ id: 'default', label: 'Default camera' }];
const COUNTDOWN_KEY = 'recorder-countdown';

// Outline icons (stroke = currentColor), so buttons stay unfilled.
const ICON_PATHS = {
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  camera: '<path d="M15 10l5-3v10l-5-3z"/><rect x="3" y="6" width="12" height="12" rx="2"/>',
  both: '<rect x="3" y="4" width="18" height="12" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M8 20h8"/>',
  audio: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  micOff: '<path d="M3 3l18 18M9 9v2a3 3 0 0 0 5 2.2M15 9.5V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3"/>',
  script: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 10h7M9 14h7M9 18h4"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  spot: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  share: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 13V7M9 10l3-3 3 3M8 20h8"/>',
};
const icon = (name, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
const escAttr = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// A full-screen recorder: big preview in the middle, side panel for settings, controls along the bottom.
const RECORDER_STYLES = `
  .modal-content.rec-modal { max-width: none !important; width: 100% !important; border-left: 0; background: #0b0c0f; }
  .rec-modal .modal-header { padding: 12px 20px; }
  .rec-modal .modal-body { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: 12px 20px 0; overflow: auto; }
  .recorder-container { flex: 1; display: flex; flex-direction: column; gap: 12px; min-width: 0; min-height: 0; }
  .recorder-container button { font: inherit; cursor: pointer; }
  .rec-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
  .recorder-type-selector { display: inline-flex; gap: 4px; padding: 4px; border: 1px solid var(--border); border-radius: 12px; }
  .recorder-type-selector .type-btn { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--muted); font-size: 13px; font-weight: 600; white-space: nowrap; }
  .recorder-type-selector .type-btn:hover { color: var(--text); }
  .recorder-type-selector .type-btn.active { border-color: var(--primary); color: var(--primary); }
  .rec-mode-label { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; font-weight: 600; }
  .rec-tools { display: flex; flex-wrap: wrap; gap: 6px; }
  .preview-toggle { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--border); border-radius: 999px; background: transparent; color: var(--text); font-size: 12px; font-weight: 600; white-space: nowrap; }
  .preview-toggle:hover { border-color: rgba(255,255,255,.32); }
  .preview-toggle.active { border-color: var(--primary); color: var(--primary); }
  .preview-toggle:disabled { opacity: .5; cursor: default; }
  .rec-main { flex: 1; display: flex; gap: 16px; min-height: 0; }
  .rec-stage { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
  .eye-badge { position: absolute; left: 10px; top: 10px; z-index: 6; padding: 3px 9px; border-radius: 999px; background: rgba(0,0,0,.62); border: 1px solid rgba(255,255,255,.25); color: #fff; font-size: 11px; font-weight: 600; pointer-events: none; }
  .preview-viewport { position: relative; padding: 0; width: min(100%, calc((100vh - 270px) * 16 / 9)); aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: #000; border: 1px solid var(--border); }
  .preview-viewport > div { position: absolute; inset: 0; }
  .preview-viewport .webcam-feed, .preview-viewport .screen-choice { width: 100%; height: 100%; object-fit: cover; display: block; }
  .preview-viewport .screen-choice { object-fit: contain; }
  .preview-placeholder { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 16px; text-align: center; color: var(--muted); font-size: 14px; }
  .preview-placeholder svg { opacity: .7; }
  .combined-preview { container-type: inline-size; }
  .combined-preview .screen-area { position: absolute; inset: 0; }
  .audio-preview { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; color: var(--muted); font-size: 14px; }
  .rec-big-meter { width: 60%; height: 14px; border-radius: 999px; border: 1px solid var(--border); overflow: hidden; }
  .rec-big-meter > span, .rec-meter > span { display: block; height: 100%; width: 0; background: #2fb344; transition: width .06s linear; }
  .preview-viewport > .recording-status { position: absolute; top: 12px; left: 12px; right: auto; bottom: auto; z-index: 5; display: flex; align-items: center; gap: 8px; padding: 5px 11px; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; font-size: 13px; font-weight: 700; }
  .rec-dot { width: 9px; height: 9px; border-radius: 50%; background: #ef4444; animation: rec-blink 1.2s ease-in-out infinite; }
  .is-paused .rec-dot { animation: none; background: #f5a524; }
  @keyframes rec-blink { 50% { opacity: .3; } }
  .rec-count { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(0,0,0,.45); color: #fff; cursor: pointer; }
  .rec-count b { font-size: 120px; line-height: 1; font-weight: 800; }
  .rec-count span { font-size: 13px; opacity: .8; }
  .rec-side { width: 340px; flex: none; overflow: auto; max-height: calc(100vh - 220px); }
  .rec-panel { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid var(--border); border-radius: 14px; }
  .rec-panel h4 { margin: 4px 0 0; font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .rec-switch { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; align-items: start; font-size: 13px; cursor: pointer; }
  .rec-switch input { margin-top: 3px; }
  .rec-switch small { grid-column: 2; color: var(--muted); font-size: 11px; line-height: 1.35; }
  .quality-options { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .quality-btn { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 9px; background: transparent; color: var(--text); font-size: 12px; text-align: left; }
  .quality-btn.active { border-color: var(--primary); color: var(--primary); }
  .quality-res { color: var(--muted); font-size: 11px; }
  .recorder-notice { font-size: 13px; color: var(--muted); text-align: center; max-width: 720px; }
  .rec-review-host { width: min(100%, 900px); --pm-max-h: max(200px, calc(100vh - 480px)); }
  .rec-busy { display: flex; flex-direction: column; align-items: center; gap: 12px; color: var(--muted); font-size: 14px; }
  .rec-spinner { width: 34px; height: 34px; border-radius: 50%; border: 3px solid rgba(255,255,255,.15); border-top-color: var(--primary); animation: rec-spin .8s linear infinite; }
  @keyframes rec-spin { to { transform: rotate(360deg); } }
  .rec-transcribe { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; width: min(100%, 720px); font-size: 12px; color: var(--muted); }
  .rec-trim { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; width: min(100%, 720px); font-size: 12px; color: var(--muted); }
  .rec-trim-track { position: relative; height: 28px; }
  .rec-trim-track input { position: absolute; inset: 0; width: 100%; margin: 0; background: transparent; pointer-events: none; -webkit-appearance: none; appearance: none; }
  .rec-trim-track input::-webkit-slider-thumb { pointer-events: auto; -webkit-appearance: none; width: 14px; height: 26px; border-radius: 4px; border: 2px solid var(--primary); background: #0b0c0f; cursor: ew-resize; }
  .rec-trim-track input::-moz-range-thumb { pointer-events: auto; width: 12px; height: 24px; border-radius: 4px; border: 2px solid var(--primary); background: #0b0c0f; cursor: ew-resize; }
  .rec-trim-rail { position: absolute; left: 0; right: 0; top: 11px; height: 6px; border-radius: 999px; background: rgba(255,255,255,.12); }
  .rec-trim-kept { position: absolute; top: 11px; height: 6px; border-radius: 999px; background: var(--primary); }
  .rec-bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding: 12px 0 16px; border-top: 1px solid var(--border); }
  .rec-bar-left, .rec-bar-right { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
  .rec-bar-right { justify-content: flex-end; }
  .rec-bar-center { display: flex; align-items: center; gap: 10px; }
  .rec-select { max-width: 210px; padding: 7px 10px; border: 1px solid var(--border); border-radius: 9px; background: var(--panel); color: var(--text); font: inherit; font-size: 12px; }
  .rec-meter { width: 70px; height: 8px; border-radius: 999px; border: 1px solid var(--border); overflow: hidden; }
  .rec-hint { font-size: 11px; color: #f5a524; }
  .rec-go { width: 62px; height: 62px; border-radius: 50%; border: 2px solid #ef4444; background: transparent; color: #ef4444; display: grid; place-items: center; }
  .rec-go:hover { border-color: #ff6b6b; color: #ff6b6b; }
  .rec-go.stop { border-color: #ef4444; }
  .rec-time { min-width: 56px; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 15px; }
  .rec-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px solid var(--border); border-radius: 10px; background: transparent; color: var(--text); font-size: 13px; font-weight: 600; white-space: nowrap; }
  .rec-btn:hover { border-color: rgba(255,255,255,.32); }
  .rec-btn.primary { border-color: var(--primary); color: var(--primary); }
  .rec-btn.danger { border-color: rgba(239,68,68,.6); color: #ff8a8d; }
  .rec-btn:disabled { opacity: .5; cursor: default; }
  .rec-keys { font-size: 11px; color: var(--muted); }
  @media (max-width: 900px) {
    .rec-main { flex-direction: column; }
    .rec-side { width: auto; max-height: none; }
    .preview-viewport { width: 100%; }
    .rec-bar { grid-template-columns: 1fr; justify-items: center; }
    .rec-bar-left, .rec-bar-right { justify-content: center; }
    .recorder-type-selector { width: 100%; overflow-x: auto; }
  }
`;

export class RecorderModal extends BaseModal {
  constructor(options = {}) {
    super({
      title: 'Record',
      size: 'full',
      showFooter: false,
      closeOnBackdrop: false,
      ...options
    });

    // Video Outreach turns this on: every piece of a take is also kept in IndexedDB, so an interrupted take can be recovered
    // (src/lib/outreach/recordingRecovery.js). Off for every other studio.
    // Prospect variables ({{firstname}}, {{company}}…): the script is shown with one prospect's values filled in. The stored script keeps the {{tokens}}.
    this.prospects = Array.isArray(options.prospects) ? options.prospects.filter(Boolean).slice(0, 500) : [];
    this.prospectFallbacks = options.fallbacks || {};
    this.prospectIndex = 0;
    this.recovery = !!options.recovery;
    this.recoveryJournals = [];
    this.recoveryHandedOff = false;
    this.recordingType = 'screen';
    this.selectedQuality = '1080p';
    this.selectedFps = 30;
    this.micOptions = DEFAULT_MIC_OPTIONS;
    this.selectedMic = 'default';
    this.cameraList = DEFAULT_CAMERA_OPTIONS;
    this.selectedCamera = 'default';
    this.micEnabled = true;
    // Noise suppression, echo cancellation, automatic volume, computer sound (src/lib/recorder/audio.js).
    this.audio = loadAudioSettings();
    // Seconds of 3-2-1 before a take (0 = start at once). Tests set 0.
    this.countdownSeconds = options.countdown ?? readCountdown();
    this.counting = null;
    this.countValue = 0;
    // 'circle' is the face bubble used by video-outreach tools; 'rounded' is a
    // plain picture-in-picture rectangle. Only used by the Both (screen + cam) mode.
    // The shape and place you used last time are remembered (presenterLayout.js).
    // Each studio that opens the recorder keeps its own presenter place (`options.studio`); see presenterLayout.js.
    this.studio = typeof options.studio === 'string' ? options.studio : '';
    const presenter = loadPresenter(undefined, undefined, this.studio);
    this.camShape = presenter.shape;
    // Where the presenter window sits and how big it is (presenterLayout.js): drag it, resize it or pick a corner.
    this.camLayout = presenter.layout;
    // Camera effects (src/lib/recorder/effects.js): blur, virtual background, touch-up, mirror.
    this.effects = loadEffects();
    this.showEffects = false;
    this.showSettings = false;
    // Optional presenter help (src/lib/recorder/presenterAssist.js): short hints while you set up and record, and hand-gesture controls.
    // Both are off until switched on, run on this device, and never store or send a frame.
    this.coachOn = loadCoach();
    this.gesture = loadGestureSettings();
    this.assist = null;
    // Eye-contact coaching (VO-08, src/lib/outreach/gazeCoach.js): OFF until switched on, then remembered. Measures and coaches; it does not change the video.
    this.gaze = loadGazeSettings();
    this.gazeCoach = null;
    this.gazeView = null;
    this.gazeSig = '';
    this.gazeNote = '';
    this.eyeOptIn = false; // the experimental eye adjustment's opt-in question is showing (it is asked again every time)
    this.eyeStatusText = '';
    this.eyeHolding = false;
    this.hints = [];
    this.gestureProgress = null;
    this.assistNote = '';
    this.marks = []; // { t: seconds into the take, kind: 'good' | 'edit' }
    // Teleprompter (src/lib/recorder/teleprompter.js): the script over the preview, never recorded.
    // A script passed in (Video Outreach's Script card) wins over the last one used.
    this.prompter = teleprompterSettings({ ...loadTeleprompter(), ...(options.script ? { script: options.script, on: true } : {}) });
    this.onScriptChange = options.onScriptChange || null;
    // Research notes about the prospect (Video Outreach research card): shown beside the script in the setup panel only, never over the preview and never recorded.
    this.researchNotes = Array.isArray(options.notes) ? options.notes.map((n) => String(n ?? '').slice(0, 160)).filter(Boolean).slice(0, 8) : [];
    this.showPrompterPanel = false;
    this.prompterClock = createTeleprompterClock();
    this.prompterClock.onFrame((ms) => this.paintPrompter(ms));
    // Drawing on screen (src/lib/recorder/annotate.js) and camera spotlight (Both), while recording.
    this.annotator = null;
    this.drawTool = 'pen';
    this.drawColor = DRAW_COLORS[0];
    this.spotlights = [];   // [{ start, end }] in seconds of the take
    this.activeMs = 0;      // recorded time, without pauses
    this.activeSince = null;
    this.previewFx = null;
    this.isRecording = false;
    this.isPaused = false;
    this.recordingTime = 0;
    this.recordedBlob = null;
    this.previewUrl = null;
    this.takeLength = 0;            // seconds of the finished take
    this.reviewTranscript = null;   // on-device transcript of this take: memory only, never saved or uploaded
    this.transcribeStatus = '';
    this.transcribeAbort = null;
    this.trim = { start: 0, end: null };
    // Raw per-source recordings from a Both take, kept so a later editor can
    // re-layout screen and camera independently. { screen?: Blob, camera?: Blob }
    this.trackBlobs = {};
    this.hasAudio = false;
    this.notice = '';
    this.webcamStream = null; // live camera preview only
    this.chosenDisplay = null; // a screen chosen before recording (shown in the preview)
    this.meterStream = null;  // microphone for the level meter before recording
    this.stopMeter = null;
    this.liveStreams = [];    // the streams being recorded
    this.session = null;      // src/lib/recorder/session.js
    this.stopping = false;
    this.combining = false;
    this.recordingInterval = null;

    // Fire-and-forget: populates real input devices once permission/labels
    // are available, then re-renders the camera and microphone pickers.
    this.loadMicDevices();
  }

  // Cameras and microphones (labels appear once the browser has been allowed to use them).
  async loadMicDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter(d => d.kind === 'audioinput');
      const cams = devices.filter(d => d.kind === 'videoinput');
      if (mics.length) {
        this.micOptions = mics.map((d, i) => ({ id: d.deviceId || 'default', label: d.label || `Microphone ${i + 1}` }));
        if (!this.micOptions.some(m => m.id === this.selectedMic)) this.selectedMic = this.micOptions[0].id;
      }
      if (cams.length) {
        this.cameraList = cams.map((d, i) => ({ id: d.deviceId || 'default', label: d.label || `Camera ${i + 1}` }));
        if (!this.cameraList.some(c => c.id === this.selectedCamera)) this.selectedCamera = this.cameraList[0].id;
      }
      if ((mics.length || cams.length) && this.overlay && this.phase === 'setup') this.rerender();
    } catch (err) {
      console.error('Failed to list cameras and microphones:', err);
    }
  }

  // setup → (countdown) → recording → review
  get phase() {
    if (this.counting) return 'countdown';
    if (this.isRecording) return 'recording';
    if (this.recordedBlob || this.stopping || this.combining) return 'review';
    return 'setup';
  }

  usesCamera() { return this.recordingType === 'camera' || this.recordingType === 'both'; }
  usesScreen() { return this.recordingType === 'screen' || this.recordingType === 'both'; }
  usesMic() { return this.recordingType === 'audio' || this.micEnabled; }

  renderBody() {
    const phase = this.phase;
    const mode = MODES.find((m) => m.id === this.recordingType) || MODES[0];
    return `
      <style>${RECORDER_STYLES}</style>
      <div class="recorder-container" data-phase="${phase}">
        <div class="rec-top">
          ${phase === 'setup' ? `
            <div class="recorder-type-selector" role="tablist">
              ${MODES.map((m) => `<button type="button" role="tab" aria-selected="${m.id === this.recordingType}" class="type-btn ${m.id === this.recordingType ? 'active' : ''}" data-type="${m.id}" data-tooltip="${escAttr(m.tip)}">${icon(m.id)}<span class="type-label">${m.label}</span></button>`).join('')}
            </div>
            <div class="rec-tools">
              ${this.recordingType !== 'audio' ? `<button type="button" class="preview-toggle ${this.prompter.on ? 'active' : ''}" data-action="toggle-prompter" data-tooltip="Show your script over the preview while you record">${icon('script', 14)} Teleprompter</button>` : ''}
              ${this.usesCamera() ? `<button type="button" class="preview-toggle ${effectsActive(this.effects) || this.showEffects ? 'active' : ''}" data-action="toggle-effects" data-tooltip="Background blur, virtual background, touch-up and mirror">${icon('sparkle', 14)} Effects</button>` : ''}
              ${this.recordingType === 'both' ? `
                ${SHAPES.map((sh) => `<button type="button" class="preview-toggle ${this.camShape === sh.id ? 'active' : ''}" data-shape="${sh.id}" data-tooltip="${sh.tip}">${sh.label}</button>`).join('')}
                <select class="preview-toggle" data-cam-pos aria-label="Presenter position" data-tooltip="Where your camera sits. You can also drag it in the preview.">
                  ${layoutPreset(this.camLayout) ? '' : '<option value="" selected>Custom position</option>'}
                  ${POSITIONS.map((p) => `<option value="${p.id}" ${layoutPreset(this.camLayout) === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
                </select>
                <input type="range" data-cam-size min="${MIN_SIZE}" max="${MAX_SIZE}" step="0.01" value="${this.camLayout.size}" aria-label="Presenter size" data-tooltip="Size of your camera window" style="width:80px;">
              ` : ''}
              <button type="button" class="preview-toggle ${this.showSettings ? 'active' : ''}" data-action="toggle-settings" data-tooltip="Audio settings, video quality and countdown">${icon('gear', 14)} Settings</button>
            </div>
          ` : `<div class="rec-mode-label">${phase === 'review' ? `${icon('check')} Review your take` : `${icon(mode.id)} ${phase === 'countdown' ? 'Get ready…' : 'Recording'}`}</div>
               ${phase === 'recording' && this.recordingType !== 'audio' ? `<div class="rec-tools"><button type="button" class="preview-toggle ${this.prompter.on ? 'active' : ''}" data-action="toggle-prompter">${icon('script', 14)} Teleprompter</button></div>` : ''}`}
        </div>

        <div class="rec-main">
          <div class="rec-stage">
            ${phase === 'review' ? this.renderReview() : this.renderViewport()}
            ${this.isRecording && this.annotator ? this.renderDrawTools() : ''}
            ${this.notice ? `<div class="recorder-notice" role="status">${this.notice}</div>` : ''}
          </div>
          ${this.renderSidePanel(phase)}
        </div>

        ${this.renderBar(phase)}
      </div>
    `;
  }

  // Inline style of the presenter window in the Both preview: from the layout, shape and (while setting up) a drag cursor.
  // The look comes from presenterFrameCss (presenterLayout.js), so the preview has the same proportions as the finished video (border,
  // corner radius and shadow are fractions of the frame width, in cqw of the .combined-preview size container).
  camWindowStyle() {
    const c = presenterFrameCss(this.camShape, this.camLayout);
    return `position:absolute;left:${c.left};bottom:${c.bottom};width:${c.width};aspect-ratio:1/1;overflow:hidden;box-sizing:border-box;border:${c.border};border-radius:${c.borderRadius};box-shadow:${c.boxShadow};z-index:4;${this.phase === 'setup' ? 'cursor:grab;touch-action:none;' : ''}`;
  }

  // The corner handle that resizes the presenter window. A circle or rounded frame clips its corner, so the handle sits inside.
  camHandleHtml() {
    const inset = { circle: '15%', rounded: '4%' }[this.camShape] || '0';
    return `<div data-cam-resize aria-label="Resize camera window" style="position:absolute;right:${inset};bottom:${inset};width:18px;height:18px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,#fff 50%);opacity:.85;"></div>`;
  }

  // Experimental small gaze adjustment (src/lib/recorder/eyeCorrect.js). Off by default; turning it on asks first, every time.
  renderEyePanel() {
    const fx = this.effects;
    const box = 'display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid rgba(255,255,255,.12);border-radius:10px;';
    if (this.eyeOptIn) {
      return `
        <div data-eye-optin role="alertdialog" aria-labelledby="eye-optin-title" style="${box}border-color:#f5b942;">
          <b id="eye-optin-title" style="font-size:12px;">Eye contact correction (experimental)</b>
          <span style="font-size:12px;">This alters how your eyes look in the recording. Experimental. Not available as automatic correction for large look-aways. Viewers may not be told unless you tell them.</span>
          <span style="font-size:11px;opacity:.6;">Small adjustments only. It runs on your device with a face model (about 4 MB, downloaded once when you turn it on) and the change is recorded into the video. Glasses and glare are not detected, so check the result before you send.</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="preview-toggle active" data-eye-optin-yes>I understand, turn it on</button>
            <button type="button" class="preview-toggle" data-eye-optin-no>Cancel</button>
          </div>
        </div>`;
    }
    return `
      <div data-eye-panel style="${box}">
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Eye contact</span><input type="checkbox" ${fx.eyeCorrect ? 'checked' : ''} data-fx-eye><span>Eye contact correction (experimental, small adjustments only)</span></label>
        ${fx.eyeCorrect ? `
          <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Strength</span><input type="range" min="0" max="1" step="0.05" value="${fx.eyeStrength}" data-fx-eyestrength style="flex:1;"></label>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="preview-toggle" data-eye-compare ${this.phase === 'setup' && this.webcamStream ? '' : 'disabled'} title="Hold to see the camera as it is, without the adjustment">Hold to see original</button>
            <span style="font-size:11px;opacity:.6;">Preview only: the recording never has this overlay.</span>
          </div>
          <span style="font-size:12px;" data-eye-status aria-live="polite">${this.eyeStatusText || 'Starting…'}</span>` : ''}
        <span style="font-size:11px;opacity:.5;">Experimental, small adjustments only. It never works on large look-aways, and it is baked into the take when you record. Turned off every time you open the recorder.</span>
      </div>`;
  }

  // Live status from the pipeline (preview or take): updates the status line and the badge without redrawing the page.
  onEyeStatus(st) {
    this.eyeStatusText = st ? st.text : '';
    this.paintEyeStatus();
  }

  paintEyeStatus() {
    const line = this.overlay?.querySelector('[data-eye-status]');
    if (line && this.eyeStatusText) line.textContent = this.eyeStatusText;
    const badge = this.overlay?.querySelector('[data-eye-badge]');
    if (badge) badge.textContent = this.eyeHolding ? 'Showing the original (not recorded)' : `Eye adjustment: experimental${this.eyeStatusText && /^Bypassed/.test(this.eyeStatusText) ? ' (bypassed)' : ''}`;
  }

  // Hold-to-compare: the preview shows the raw camera while held. Only the preview element changes; the recording is untouched.
  holdEyeCompare(on) {
    this.eyeHolding = on;
    const el = this.overlay?.querySelector('.webcam-feed');
    if (el && this.webcamStream && this.previewFx) el.srcObject = on ? this.webcamStream : this.previewFx.stream;
    this.paintEyeStatus();
  }

  renderViewport() {
    const phase = this.phase;
    const live = phase === 'countdown' || phase === 'recording';
    const choose = `<button type="button" class="rec-btn primary" data-action="choose-screen">${icon('share')} Choose what to share</button>`;
    const screenArea = this.chosenDisplay && !live
      ? '<video class="screen-choice" autoplay muted playsinline></video>'
      : `<div class="preview-placeholder">${icon('screen', 40)}<span>${live ? 'Recording your screen' : 'Pick a screen, window or tab to see it here. You can also pick it when you press record.'}</span>${live ? '' : choose}</div>`;
    return `
      <div class="preview-viewport ${this.isPaused ? 'is-paused' : ''}">
        ${this.renderLiveStrip()}
        ${this.recordingType === 'screen' ? `
          <div class="screen-preview">${screenArea}</div>
        ` : this.recordingType === 'camera' ? `
          <div class="camera-preview">
            <video class="webcam-feed" autoplay muted playsinline></video>
          </div>
        ` : this.recordingType === 'both' ? `
          <div class="combined-preview">
            <div class="screen-area">${screenArea}</div>
            <div class="webcam-overlay" data-cam-window style="${this.camWindowStyle()}">
              <video class="webcam-feed" autoplay muted playsinline style="width:100%;height:100%;object-fit:cover;pointer-events:none;"></video>
              ${phase === 'setup' ? this.camHandleHtml() : ''}
            </div>
          </div>
        ` : `
          <div class="audio-preview">
            ${icon('audio', 44)}
            <div class="rec-big-meter" data-mic-meter><span data-mic-level></span></div>
            <span data-mic-hint>${live ? 'Recording your voice' : 'Say something to check your level'}</span>
          </div>
        `}

        ${(live) && this.annotator ? this.renderDrawLayer() : ''}
        ${this.effects.eyeCorrect && this.usesCamera() ? '<div class="eye-badge" data-eye-badge role="status">Eye adjustment: experimental</div>' : ''}
        ${this.prompter.on && this.prompter.script.trim() && this.recordingType !== 'audio' ? this.renderPrompterOverlay() : ''}
        ${this.isRecording ? `
          <div class="recording-status">
            <span class="rec-dot"></span>
            <span class="rec-label">${this.isPaused ? 'PAUSED' : 'REC'}</span>
            <span class="rec-time">${this.formatTime(this.recordingTime)}</span>
          </div>
        ` : ''}
        ${phase === 'countdown' ? `<div class="rec-count" data-countdown><b data-count-value>${this.countValue}</b><span>Click to start now · Esc to cancel</span></div>` : ''}
      </div>`;
  }

  renderReview() {
    if (this.stopping || this.combining || !this.recordedBlob) {
      return `<div class="rec-busy"><div class="rec-spinner"></div><span>${this.combining ? 'Combining screen and camera…' : 'Saving your take…'}</span></div>`;
    }
    const len = this.takeLength || this.recordingTime || 0;
    const start = this.trim.start;
    const end = this.trim.end ?? len;
    const pct = (v) => (len ? (v / len) * 100 : 0);
    const audioOnly = /^audio\//.test(this.recordedBlob.type || '') || this.recordingType === 'audio';
    return `
      ${audioOnly
        ? `<div class="audio-preview" style="padding:40px 0;">${icon('audio', 44)}<audio class="recorded-playback" src="${this.getPreviewUrl()}" controls style="width:min(520px,100%);"></audio></div>`
        : `<div class="rec-review-host" data-review-host data-src="${this.getPreviewUrl()}"></div>`}
      ${len > 1 ? `
        <div class="rec-trim" data-trim>
          <span>Trim</span>
          <div class="rec-trim-track">
            <div class="rec-trim-rail"></div>
            <div class="rec-trim-kept" data-trim-kept style="left:${pct(start)}%;width:${pct(end) - pct(start)}%;"></div>
            <input type="range" min="0" max="${len.toFixed(2)}" step="0.1" value="${start}" data-trim-start aria-label="Trim start">
            <input type="range" min="0" max="${len.toFixed(2)}" step="0.1" value="${end}" data-trim-end aria-label="Trim end">
          </div>
          <span data-trim-label>${this.formatTime(Math.round(start))} – ${this.formatTime(Math.round(end))}</span>
        </div>` : ''}
      ${this.renderTranscribe(audioOnly)}`;
  }

  /** Optional, on-device transcript of the take for the viewer's Chapters/transcript tool. Video takes only. */
  renderTranscribe(audioOnly) {
    if (audioOnly) return '';
    const busy = !!this.transcribeAbort;
    return `
      <div class="rec-transcribe" data-transcribe>
        <button type="button" class="rec-btn" data-action="transcribe" ${busy ? 'disabled' : ''} data-tooltip="Make a searchable transcript of this take. It runs on this computer and nothing is uploaded or saved.">${this.reviewTranscript ? 'Transcribe again' : 'Transcribe on this device'}</button>
        <button type="button" class="rec-btn" data-action="transcribe-cancel" ${busy ? '' : 'hidden'}>Stop</button>
        <span data-transcribe-status role="status" aria-live="polite">${escAttr(this.transcribeStatus)}</span>
      </div>`;
  }

  renderSidePanel(phase) {
    if (phase !== 'setup') {
      // The script can still be edited while recording is paused; nothing else changes mid-take.
      return this.showPrompterPanel && phase === 'recording' && this.recordingType !== 'audio' ? `<div class="rec-side">${this.renderPrompterPanel()}</div>` : '';
    }
    let inner = '';
    if (this.showSettings) inner = this.renderSettingsPanel();
    else if (this.showPrompterPanel && this.recordingType !== 'audio') inner = this.renderPrompterPanel();
    else if (this.showEffects && this.usesCamera()) inner = this.renderEffectsPanel();
    return inner ? `<div class="rec-side">${inner}</div>` : '';
  }

  renderSettingsPanel() {
    const a = this.audio;
    const sw = (key, label, help, disabled = false) => `
      <label class="rec-switch"><input type="checkbox" data-audio-setting="${key}" ${a[key] ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span>${label}</span><small>${help}</small></label>`;
    return `
      <div class="rec-panel" data-recorder-settings>
        <h4>Microphone</h4>
        <select class="rec-select mic-select" data-mic-select-panel style="max-width:none;" aria-label="Microphone">
          ${this.micOptions.map(mic => `<option value="${escAttr(mic.id)}" ${this.selectedMic === mic.id ? 'selected' : ''}>${escAttr(mic.label)}</option>`).join('')}
        </select>
        <div style="display:flex;align-items:center;gap:8px;">
          <div class="rec-meter" data-mic-meter style="flex:1;width:auto;height:10px;"><span data-mic-level></span></div>
        </div>
        <span class="rec-hint" data-mic-hint></span>
        <label class="rec-switch" style="flex-direction:column;align-items:stretch;gap:2px;"><span>Microphone gain: ${gainLabel(a.micGain ?? 1)}</span><input type="range" min="-12" max="12" step="1" value="${Math.round(20 * Math.log10(clampGain(a.micGain ?? 1)))}" data-audio-gain aria-label="Microphone gain"><small>Turn a quiet microphone up. A limiter after it stops loud moments from clipping. Watch the level bar above.</small></label>
        ${sw('noiseSuppression', 'Noise suppression', 'Removes steady background noise like fans, hum and keyboard clicks.')}
        ${sw('echoCancellation', 'Echo cancellation', 'Stops sound from your speakers coming back through the microphone. Leave on unless you use headphones and want the most natural sound.')}
        ${sw('autoGainControl', 'Automatic volume', 'Evens out loud and quiet speech. Turn off if your volume pumps up and down.')}
        ${sw('rnnoise', 'Remove background noise (model)', 'Uses a small noise-removal model that runs on this device, so it can also take out a keyboard, a fan or a street, not just steady hiss. The first time it downloads about 149 KB, which your browser keeps. Voices and music can be a little thinner. If your browser cannot run it, the take is recorded as usual.')}
        ${a.rnnoise ? `<label class="rec-switch" style="flex-direction:column;align-items:stretch;gap:2px;"><span>Noise removal strength: ${Math.round((a.rnnoiseAmount ?? 0.8) * 100)}%</span><input type="range" min="0" max="100" step="5" value="${Math.round((a.rnnoiseAmount ?? 0.8) * 100)}" data-audio-amount="rnnoiseAmount" aria-label="Noise removal strength"></label>` : ''}
        ${sw('voiceLeveler', 'Even out my voice', 'Turns room hiss down between sentences, lifts a quiet voice and stops loud moments from distorting, as you record. If your browser cannot do this, the take is recorded as usual.')}
        ${this.usesScreen() ? sw('systemAudio', 'Include computer sound', 'Records the sound of the tab or screen you share, mixed with your voice. In the share picker, tick "Share tab audio" or "Share system audio".') : ''}
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button type="button" class="preview-toggle" data-action="mic-test" ${this.micTesting ? 'disabled' : ''} style="align-self:flex-start;">${icon('audio', 14)} ${this.micTesting ? 'Recording… speak now' : 'Test my microphone'}</button>
          ${this.micTestUrl ? `${this.micTestRawUrl ? `<small style="color:var(--muted);font-size:11px;">Original (the microphone as it is)</small><audio src="${this.micTestRawUrl}" controls data-mic-test-original style="width:100%;"></audio><small style="color:var(--muted);font-size:11px;">Enhanced (with your switches${this.micTestApplied?.length ? `: ${this.micTestApplied.join(', ')}` : ''})</small>` : ''}<audio src="${this.micTestUrl}" controls data-mic-test-playback style="width:100%;"></audio><small style="color:var(--muted);font-size:11px;">${this.micTestRawUrl ? 'Both were recorded at the same time from the same microphone, so you can compare them.' : 'This is how you will sound.'} ${this.micTestSkipped?.length ? `Not available here: ${this.micTestSkipped.join('; ')}. ` : ''}Try the switches above and test again.</small>` : ''}
        </div>
        ${this.usesCamera() ? `
          <h4>Camera quality</h4>
          <div class="quality-options">
            ${QUALITY_OPTIONS.map(q => `<button type="button" class="quality-btn ${this.selectedQuality === q.id ? 'active' : ''}" data-quality="${q.id}"><span class="quality-name">${q.name}</span><span class="quality-res">${q.resolution}</span></button>`).join('')}
          </div>` : ''}
        ${this.usesCamera() || this.usesScreen() ? `
          <h4>Frame rate</h4>
          <div class="fps-options" style="display:flex;gap:6px;">
            ${FPS_OPTIONS.map((n) => `<button type="button" class="preview-toggle ${this.selectedFps === n ? 'active' : ''}" data-fps="${n}">${n} fps</button>`).join('')}
          </div>` : ''}
        ${this.usesCamera() ? this.renderAssistSettings() : ''}
        <h4>Countdown</h4>
        <div style="display:flex;gap:6px;">
          ${[0, 3, 5].map((n) => `<button type="button" class="preview-toggle ${this.countdownSeconds === n ? 'active' : ''}" data-countdown-set="${n}">${n ? `${n} seconds` : 'Off'}</button>`).join('')}
        </div>
      </div>`;
  }

  // ---- Presenter help: hints and hand gestures ----

  renderLiveStrip() {
    if (!this.usesCamera() || (!this.coachOn && !this.gesture.on && !this.gaze.on)) return '';
    const hints = this.hints.map((h) => `<div class="rec-hint-chip" style="background:rgba(20,20,24,.82);color:#fde68a;border:1px solid rgba(253,230,138,.35);border-radius:8px;padding:4px 10px;font-size:12px;">${escAttr(h.text)}</div>`).join('');
    const p = this.gestureProgress;
    const prog = p && p.gesture ? `<div data-gesture-bar style="background:rgba(20,20,24,.82);color:#fff;border-radius:8px;padding:4px 10px;font-size:12px;">${escAttr(GESTURE_LABEL[p.gesture] || p.gesture)}: ${escAttr(ACTIONS[p.action] || '')} <span style="display:inline-block;vertical-align:middle;width:60px;height:6px;border-radius:3px;background:rgba(255,255,255,.2);margin-left:6px;overflow:hidden;"><span style="display:block;height:100%;width:${Math.round(p.fraction * 100)}%;background:#34d399;"></span></span></div>` : '';
    return `<div data-live-strip role="status" aria-live="polite" style="position:absolute;top:8px;left:8px;right:8px;z-index:6;display:flex;flex-direction:column;gap:6px;align-items:flex-start;pointer-events:none;">${this.renderGazeChip()}${hints}${prog}</div>`;
  }

  // The live eye-contact indicator and its lens marker. A DOM overlay on the preview, like the teleprompter: it is never part of the recorded stream.
  renderGazeChip() {
    if (!this.gaze.on) return '';
    const v = this.gazeView;
    const cal = v?.calibration;
    const tone = { looking: '#34d399', away: '#fb923c', down: '#fb923c', reading: '#fbbf24', closed: '#a1a1aa', none: '#a1a1aa' };
    const state = cal?.state === 'collecting' ? 'calibrating' : (v?.state || 'none');
    const label = cal?.state === 'collecting' ? `Look at the camera lens… ${Math.round((cal.progress || 0) * 3)}/3 s` : (STATE_LABEL[state] || 'No face');
    const m = v?.marker;
    const dot = m ? `<span style="position:absolute;left:${50 + m.x * 45}%;top:${50 + m.y * 45}%;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:${tone[state] || '#a1a1aa'};"></span>` : '';
    const pad = `<span data-gaze-lens aria-hidden="true" title="The centre is the camera lens; the dot is where your eyes point (estimated)" style="position:relative;display:inline-block;width:34px;height:22px;border:1px solid rgba(255,255,255,.35);border-radius:6px;background:rgba(255,255,255,.06);flex:none;"><span style="position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border:1px solid rgba(255,255,255,.7);border-radius:50%;"></span>${dot}</span>`;
    const warn = v?.warning ? `<div data-gaze-warning style="background:rgba(20,20,24,.9);color:#fed7aa;border:1px solid rgba(251,146,60,.5);border-radius:8px;padding:4px 10px;font-size:12px;max-width:360px;">${escAttr(v.warning.text)}</div>` : '';
    const advice = this.gazeAdvice();
    const adv = advice.length ? `<div data-gaze-advice style="display:flex;gap:6px;flex-wrap:wrap;pointer-events:auto;">${advice.map((a) => `<button type="button" class="preview-toggle" data-gaze-apply="${a.id}" style="font-size:11px;">${escAttr(a.label)}</button>`).join('')}</div>` : '';
    return `<div data-gaze-chip data-gaze-state="${state}" style="display:flex;flex-direction:column;gap:6px;align-items:flex-start;"><div style="display:flex;align-items:center;gap:8px;background:rgba(20,20,24,.82);color:#fff;border:1px solid ${tone[state] || 'rgba(255,255,255,.2)'};border-radius:8px;padding:4px 10px;font-size:12px;">${pad}<span>${escAttr(label)} <small style="opacity:.6;">(estimated)</small></span></div>${warn}${adv}</div>`;
  }

  /** One-click teleprompter changes, offered while reading or looking down (or when the script sits away from the lens). */
  gazeAdvice() {
    if (!this.gaze.on || !this.prompter.on || !this.prompter.script.trim()) return [];
    const st = this.gazeView?.state;
    return prompterAdvice(this.prompter, { reading: st === 'reading', down: st === 'down' });
  }

  /** Called about 8 times a second with the face the model found. Updates the indicator only when something visible changed. */
  onGazeReading(face, now, phase) {
    if (!this.gazeCoach) return;
    const view = this.gazeCoach.feed({ t: now, face, recording: phase === 'recording' });
    this.gazeView = view;
    if (view.calibration?.state === 'done') this.finishCalibration(view.calibration.result);
    const sig = `${view.state}|${view.calibration?.state === 'collecting' ? Math.floor((view.calibration.progress || 0) * 6) : ''}|${view.marker ? `${Math.round(view.marker.x * 8)},${Math.round(view.marker.y * 8)}` : ''}|${view.warning?.text || ''}|${this.gazeAdvice().map((a) => a.id).join()}`;
    if (sig !== this.gazeSig) { this.gazeSig = sig; this.paintLiveStrip(); }
  }

  finishCalibration(result) {
    if (result?.ok) {
      const stamped = stampCalibration(result);
      saveCalibration(stamped); this.gaze = { ...this.gaze, calibration: stamped };
      this.gazeCoach?.setCalibration(stamped);
      this.gazeNote = 'Calibrated to your own "looking at the lens". Estimates now measure from there.';
    } else this.gazeNote = result?.message || 'Calibration did not work. Try again.';
    this.rerender();
  }

  startGazeCalibration() {
    if (!this.gaze.on || !this.gazeCoach) { this.gazeNote = 'Switch on eye-contact coaching first.'; this.rerender(); return; }
    if (this.assistPhase() !== 'setup') { this.gazeNote = 'Calibrate before you start recording.'; this.rerender(); return; }
    this.gazeCoach.startCalibration();
    this.gazeNote = 'Look straight at the camera lens for 3 seconds.';
    this.rerender();
  }

  resetGazeCalibration() {
    saveCalibration(null); this.gaze = { ...this.gaze, calibration: null };
    this.gazeCoach?.setCalibration(null);
    this.gazeNote = 'Calibration cleared.';
    this.rerender();
  }

  setGazeSensitivity(id) {
    if (!GAZE_PRESETS[id]) return;
    saveGazeSensitivity(id); this.gaze = { ...this.gaze, sensitivity: id };
    this.gazeCoach?.setSensitivity(id);
  }

  applyGazeAdvice(id) {
    const a = this.gazeAdvice().find((x) => x.id === id);
    if (a) this.setPrompter(a.patch, { rerender: true });
  }

  paintLiveStrip() {
    const strip = this.overlay?.querySelector('[data-live-strip]');
    if (strip) strip.outerHTML = this.renderLiveStrip();
    else if (this.overlay?.querySelector('.preview-viewport') && (this.hints.length || this.gestureProgress?.gesture)) this.overlay.querySelector('.preview-viewport').insertAdjacentHTML('afterbegin', this.renderLiveStrip());
  }

  renderAssistSettings() {
    const g = this.gesture;
    const mapRow = GESTURES.map((name) => `
      <label style="display:flex;align-items:center;gap:8px;font-size:12px;">
        <span style="width:130px;">${escAttr(GESTURE_LABEL[name])}</span>
        <select class="rec-select" data-gesture-map="${name}" aria-label="${escAttr(GESTURE_LABEL[name])}" style="max-width:none;flex:1;">
          ${Object.entries(ACTIONS).map(([k, label]) => `<option value="${k}" ${g.map[name] === k ? 'selected' : ''}>${escAttr(label)}</option>`).join('')}
        </select>
      </label>`).join('');
    return `
      <h4>Presenter help (optional)</h4>
      <label class="rec-switch"><input type="checkbox" data-assist="coach" ${this.coachOn ? 'checked' : ''}><span>Tell me when I drift out of the picture</span><small>Short hints on the preview: your face leaving the picture, your head tilted, the camera too low or high. Runs on this computer; nothing is stored or sent. The first time downloads a face model of about 4 MB.</small></label>
      <label class="rec-switch"><input type="checkbox" data-assist="gestures" ${g.on ? 'checked' : ''}><span>Control the recording with hand gestures</span><small>Hold a gesture to the camera for about ${(g.holdMs / 1000).toFixed(1)} seconds to act; stopping needs ${(g.stopHoldMs / 1000).toFixed(1)}. These are this studio's own choices, set below. The first time downloads a hand model of about 8 MB, whose licence could not be verified here.</small></label>
      ${g.on ? `<div style="display:flex;flex-direction:column;gap:6px;" data-gesture-map-box>${mapRow}</div>` : ''}
      <label class="rec-switch"><input type="checkbox" data-assist="gaze" ${this.gaze.on ? 'checked' : ''}><span>Coach my eye contact (estimated)</span><small>Shows whether you are looking at the camera, away, down or reading, and warns after a few seconds. It measures and coaches; it does not change your video. Blinks are ignored. Runs on this computer and nothing is stored or sent. The first time downloads the face model of about 4 MB, which your browser keeps.</small></label>
      ${this.gaze.on ? `<div data-gaze-controls style="display:flex;flex-direction:column;gap:6px;">
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;"><span style="width:130px;">Sensitivity</span><select class="rec-select" data-gaze-sensitivity aria-label="Eye-contact sensitivity" style="max-width:none;flex:1;">${Object.values(GAZE_PRESETS).map((p) => `<option value="${p.id}" ${this.gaze.sensitivity === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}</select></label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="preview-toggle" data-gaze-calibrate>Calibrate: look at the lens for 3 s</button>${this.gaze.calibration ? '<button type="button" class="preview-toggle" data-gaze-reset>Reset calibration</button>' : ''}</div>
        <span class="rec-hint" data-gaze-cal-status>${this.gaze.calibration ? 'Calibrated for you on this browser.' : 'Not calibrated: standard limits are used. Calibrating fits them to how you look at the lens.'}</span>
      </div>` : ''}
      ${this.gazeNote ? `<span class="rec-hint" data-gaze-note role="status">${escAttr(this.gazeNote)}</span>` : ''}
      ${this.assistNote ? `<span class="rec-hint" data-assist-note role="status">${escAttr(this.assistNote)}</span>` : ''}`;
  }

  async setAssist(which, on) {
    this.assistNote = '';
    if (on) {
      try {
        const [{ ensureVisionConsent }, { askConfirm }] = await Promise.all([import('../../lib/outreach/vision/consent.js'), import('../outreach/AskDialog.js')]);
        const keys = which === 'gestures' ? ['gesture'] : ['face']; // 'coach' and 'gaze' share the one face model
        await ensureVisionConsent(keys, { ask: (q) => askConfirm({ title: q.title, message: q.message, details: q.details, confirmLabel: 'Download', cancelLabel: 'Not now' }) });
      } catch (err) {
        this.assistNote = err?.name === 'AbortError' ? 'Not switched on: the model was not downloaded.' : `Could not switch this on: ${err?.message || err}`;
        this.rerender(); return;
      }
    }
    if (which === 'gaze') { this.gaze = { ...this.gaze, on: !!on }; saveGazeOn(!!on); this.gazeView = null; this.gazeSig = ''; if (!on) this.gazeCoach = null; }
    else if (which === 'coach') { this.coachOn = !!on; saveCoach(this.coachOn); this.hints = []; } else { this.gesture = { ...this.gesture, on: !!on }; saveGestureSettings(this.gesture); this.gestureProgress = null; }
    this.syncAssist();
    this.rerender();
  }

  setGestureMap(name, action) {
    if (!GESTURES.includes(name) || !Object.hasOwn(ACTIONS, action)) return; // an unknown gesture or action changes nothing
    this.gesture = { ...this.gesture, map: { ...this.gesture.map, [name]: action } };
    saveGestureSettings(this.gesture);
    this.gesture = loadGestureSettings();
    this.syncAssist();
  }

  setRecordingType(type) {
    this.recordingType = type;
    if (!this.usesScreen()) this.releaseChosenDisplay();
    this.notice = '';
    this.rerender();
    this.syncAssist(); // a remembered coaching or gesture choice starts (or stops) with the camera
  }

  assistPhase() {
    if (this.counting) return 'countdown';
    if (this.isRecording) return this.isPaused ? 'paused' : 'recording';
    if (this.recordedBlob || this.stopping || this.combining) return 'review';
    return 'setup';
  }

  /** (Re)start or stop the live hints and gesture reading to match what is switched on and whether the camera is in use. */
  async syncAssist() {
    if (this.destroyed) return;
    if (!this.usesCamera() || (!this.coachOn && !this.gesture.on && !this.gaze.on)) { this.assist?.stop(); this.hints = []; this.gestureProgress = null; this.gazeView = null; if (this.assist) this.releaseFaceIfIdle(); return; }
    if (this.gaze.on && !this.gazeCoach) this.gazeCoach = createLiveGazeCoach({ sensitivity: this.gaze.sensitivity, calibration: this.gaze.calibration });
    let vision;
    try { ({ vision } = await import('../../lib/outreach/vision/loader.js')); } catch (err) { this.assistNote = `Could not load the model: ${err?.message || err}`; return; }
    if (this.destroyed) return;
    if (!this.assist) {
      this.assist = createPresenterAssist({
        getVideo: () => this.overlay?.querySelector('.webcam-feed') || null,
        getPhase: () => this.assistPhase(),
        prompterOn: () => !!(this.prompter.on && this.prompter.script.trim()),
        takeSeconds: () => this.recordingTime || 0,
        coachOn: () => this.coachOn,
        gestureSettings: () => this.gesture,
        gaze: { on: () => this.gaze.on, onReading: (face, now, phase) => this.onGazeReading(face, now, phase), onStop: () => { this.gazeView = null; this.gazeSig = ''; this.gazeCoach?.resetTake(); } },
        vision,
        actions: {
          pause: () => this.pauseRecording(), resume: () => this.resumeRecording(), stop: () => this.stopRecording(),
          countdown: () => this.startRecording(), nextLine: () => this.advanceTeleprompter(),
          mark: (kind, t) => this.addMark(kind, t),
        },
        onHints: (hints) => { const same = hints.length === this.hints.length && hints.every((h, i) => h.id === this.hints[i].id && h.text === this.hints[i].text); this.hints = hints; if (!same) this.paintLiveStrip(); },
        onProgress: (p) => { this.gestureProgress = p; this.paintLiveStrip(); },
        onAction: ({ action }) => { if (action === 'markGood' || action === 'markEdit') this.paintMarkNote(action); },
        onError: (err) => { this.assistNote = `Presenter help stopped: ${err?.message || err}`; this.hints = []; this.gestureProgress = null; this.rerender(); },
      });
    }
    this.assist.sync();
    this.releaseFaceIfIdle();
  }

  // The face model is only needed while the hints or the eye-contact coach are on; switching them off frees it (the downloaded file stays cached).
  async releaseFaceIfIdle() {
    if (this.coachOn || this.gaze.on) return;
    try { const { vision } = await import('../../lib/outreach/vision/loader.js'); vision.close('face', 'VIDEO'); } catch { /* nothing was loaded */ }
  }

  addMark(kind, seconds) {
    this.marks.push({ t: Math.max(0, Math.round(seconds)), kind: kind === 'edit' ? 'edit' : 'good' });
  }

  paintMarkNote(action) {
    const n = this.marks.filter((m) => m.kind === (action === 'markEdit' ? 'edit' : 'good')).length;
    this.notice = `${action === 'markEdit' ? 'Marked a part to edit' : 'Marked a good part'} at ${this.formatTime(this.recordingTime)} (${n} so far).`;
    this.rerender();
  }

  // Gesture "move the teleprompter on": jump to the start of the next line.
  advanceTeleprompter() {
    const lines = scriptLines(this.promptText());
    if (!lines.length) return;
    if (this.prompter.follow) {
      import('../../lib/recorder/voiceFollow.js').then((m) => {
        const words = this.followWords || m.scriptWords(lines);
        const now = m.lineForWord(words, this.followAt || 0);
        const next = words.findIndex((w) => w.line > now);
        if (next >= 0) { this.followAt = next; this.paintPrompter(this.prompterClock.elapsed()); }
      });
      return;
    }
    const { index } = readingPosition(lines, this.prompterClock.elapsed(), this.prompter.wpm);
    this.prompterClock.seek(lineStartMs(lines, Math.min(index + 1, lines.length), this.prompter.wpm));
  }

  renderBar(phase) {
    const meter = `<div class="rec-meter" data-mic-meter title="Microphone level"><span data-mic-level></span></div>`;
    if (phase === 'setup') {
      return `
        <div class="rec-bar">
          <div class="rec-bar-left">
            ${this.usesCamera() ? `<select class="rec-select" data-camera-select aria-label="Camera">${this.cameraList.map(c => `<option value="${escAttr(c.id)}" ${this.selectedCamera === c.id ? 'selected' : ''}>${escAttr(c.label)}</option>`).join('')}</select>` : ''}
            ${this.recordingType !== 'audio' ? `<button type="button" class="preview-toggle ${this.micEnabled ? 'active' : ''}" data-action="toggle-mic" data-tooltip="${this.micEnabled ? 'Mute microphone' : 'Record microphone'}">${icon(this.micEnabled ? 'audio' : 'micOff', 14)} Mic ${this.micEnabled ? 'on' : 'off'}</button>` : ''}
            ${this.usesMic() ? `<select class="rec-select mic-select" aria-label="Microphone">${this.micOptions.map(mic => `<option value="${escAttr(mic.id)}" ${this.selectedMic === mic.id ? 'selected' : ''}>${escAttr(mic.label)}</option>`).join('')}</select>${meter}<span class="rec-hint" data-mic-hint></span>` : ''}
          </div>
          <div class="rec-bar-center">
            <button type="button" class="rec-go" data-action="start" aria-label="Start recording" data-tooltip="Start recording">${'<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor"/></svg>'}</button>
          </div>
          <div class="rec-bar-right">
            <button type="button" class="rec-btn modal-cancel">Cancel</button>
          </div>
        </div>`;
    }
    if (phase === 'countdown') {
      return `<div class="rec-bar"><div class="rec-bar-left"></div><div class="rec-bar-center"><button type="button" class="rec-btn primary" data-action="skip-countdown">Start now</button><button type="button" class="rec-btn" data-action="cancel-countdown">Cancel</button></div><div class="rec-bar-right"></div></div>`;
    }
    if (phase === 'recording') {
      return `
        <div class="rec-bar">
          <div class="rec-bar-left">
            ${this.usesMic() ? `${icon('audio', 14)}${meter}<span class="rec-hint" data-mic-hint></span>` : '<span class="rec-keys">Microphone off</span>'}
          </div>
          <div class="rec-bar-center">
            <span class="rec-time" data-bar-time>${this.formatTime(this.recordingTime)}</span>
            <button type="button" class="rec-btn" data-action="${this.isPaused ? 'resume' : 'pause'}" data-tooltip="${this.isPaused ? 'Resume recording (Space)' : 'Pause recording (Space)'}">${icon(this.isPaused ? 'play' : 'pause')} ${this.isPaused ? 'Resume' : 'Pause'}</button>
            <button type="button" class="rec-go stop" data-action="stop" aria-label="Stop recording" data-tooltip="Stop recording (Esc)">${icon('stop', 24)}</button>
            <button type="button" class="rec-btn" data-action="restart-take" data-tooltip="Throw this take away and start again">${icon('restart')} Restart</button>
            ${this.recordingType === 'both' ? `<button type="button" class="rec-btn ${this.spotlightOn() ? 'primary' : ''}" data-action="spotlight" data-tooltip="Make your camera big in the middle; click again to shrink it">${icon('spot')} Spotlight</button>` : ''}
          </div>
          <div class="rec-bar-right">
            <span class="rec-keys">Space pause · Esc stop</span>
            ${monitorSupported() ? `<button type="button" class="rec-btn" data-action="monitor" data-tooltip="A small window that stays on top of other windows, with the time, your sound level, Pause and Stop">${this.monitorWin ? 'Close floating controls' : 'Float controls'}</button>` : ''}
            <button type="button" class="rec-btn danger" data-action="delete-take" data-tooltip="Stop and throw this take away">${icon('trash')} Delete</button>
          </div>
        </div>`;
    }
    // review
    const busy = this.stopping || this.combining || this.trimming || !this.recordedBlob;
    return `
      <div class="rec-bar">
        <div class="rec-bar-left">
          <button type="button" class="rec-btn" data-action="discard" ${busy ? 'disabled' : ''} data-tooltip="Throw this take away and record again">${icon('restart')} Retake</button>
        </div>
        <div class="rec-bar-center">
          <button type="button" class="rec-btn" data-action="save" ${busy ? 'disabled' : ''} data-tooltip="Download this take">${icon('download')} Download</button>
          <button type="button" class="rec-btn primary" data-action="use-recording" ${busy ? 'disabled' : ''} data-tooltip="Use this take">${icon('check')} Use this take</button>
        </div>
        <div class="rec-bar-right"><button type="button" class="rec-btn modal-cancel">Cancel</button></div>
      </div>`;
  }

  formatTime(seconds) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  renderEffectsPanel() {
    const fx = this.effects;
    const chip = (id, label, on) => `<button class="preview-toggle ${on ? 'active' : ''}" data-fx-bg="${id}">${label}</button>`;
    const bgOn = (id) => fx.mode === 'background' && fx.background === id;
    const video = fx.mode === 'background' && fx.bgKind === 'video';
    const custom = fx.mode === 'background' && !video && !BUILTIN_BACKGROUNDS.some((b) => b.id === fx.background);
    const slider = (label, key, min, max, step, attr) => `<label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${fx[key]}" ${attr} style="flex:1;"></label>`;
    return `
      <div class="recorder-effects" data-recorder-effects style="display:flex;flex-direction:column;gap:8px;margin-top:8px;padding:10px;border:1px solid rgba(255,255,255,.1);border-radius:12px;">
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span style="font-size:12px;opacity:.7;width:84px;">Background</span>
          ${chip('none', 'None', fx.mode === 'none')}
          ${chip('blur', 'Blur', fx.mode === 'blur')}
          ${BUILTIN_BACKGROUNDS.map((b) => chip(b.id, b.label, bgOn(b.id))).join('')}
          ${chip('upload', custom ? 'Your image ✓' : 'Upload image…', custom)}
          ${chip('upload-video', video ? 'Your video ✓' : 'Upload video…', video)}
          <input type="file" accept="image/*" data-fx-upload hidden>
          <input type="file" accept="video/*" data-fx-upload-video hidden>
        </div>
        ${[
    slider('Zoom in on me', 'zoom', 1, 2.5, 0.05, 'data-fx-zoom'),
    slider('My brightness', 'brightness', 0.5, 1.5, 0.05, 'data-fx-mebright'),
  ].join('')}
        ${fx.mode === 'background' ? [
    slider('Backdrop light', 'bgBrightness', 0.2, 1.8, 0.05, 'data-fx-bgbright'),
    slider('Zoom', 'bgScale', 1, 3, 0.05, 'data-fx-bgscale'),
    slider('Slide left/right', 'bgX', -1, 1, 0.05, 'data-fx-bgx'),
    slider('Slide up/down', 'bgY', -1, 1, 0.05, 'data-fx-bgy'),
  ].join('') : ''}
        ${fx.mode !== 'none' ? [
    slider('Shadow', 'shadow', 0, 1, 0.05, 'data-fx-shadow'),
    slider('Edge softness', 'edge', 0, 1, 0.05, 'data-fx-edge'),
    slider('Steady edges', 'smooth', 0, 0.9, 0.05, 'data-fx-smooth'),
  ].join('') : ''}
        ${fx.mode === 'blur' ? `<label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Blur amount</span><input type="range" min="0" max="1" step="0.05" value="${fx.blur}" data-fx-blur style="flex:1;"></label>` : ''}
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Touch-up</span><input type="range" min="0" max="1" step="0.05" value="${fx.touchUp}" data-fx-touchup style="flex:1;"></label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Mirror</span><input type="checkbox" ${fx.mirror ? 'checked' : ''} data-fx-mirror></label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Compare</span><input type="checkbox" ${fx.compare ? 'checked' : ''} data-fx-compare><span style="opacity:.55;">Original on the left, result on the right (preview and recording).</span></label>
        ${this.renderEyePanel()}
        <span style="font-size:11px;opacity:.5;">Effects run on your device, use no credits, and are recorded into the video.</span>
      </div>`;
  }

  renderDrawLayer() {
    return `
      <div class="draw-stage" style="background:#000;z-index:2;">
        <video class="screen-feed" autoplay muted playsinline style="width:100%;height:100%;object-fit:contain;"></video>
        <div class="draw-layer" data-draw-layer style="position:absolute;inset:0;cursor:crosshair;touch-action:none;"></div>
      </div>`;
  }

  renderDrawTools() {
    const tool = (id, label) => `<button class="preview-toggle ${this.drawTool === id ? 'active' : ''}" data-draw-tool="${id}">${label}</button>`;
    return `
      <div data-draw-tools style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px;">
        <span style="font-size:12px;opacity:.7;">Draw on the screen:</span>
        ${tool('pen', '✎ Pen')}${tool('arrow', '➜ Arrow')}${tool('box', '▭ Box')}
        ${DRAW_COLORS.map((c) => `<button data-draw-color="${c}" aria-label="Colour ${c}" style="width:20px;height:20px;border-radius:50%;background:${c};border:2px solid ${this.drawColor === c ? '#fff' : 'transparent'};cursor:pointer;"></button>`).join('')}
        <button class="preview-toggle" data-draw-clear>Clear</button>
        <span style="font-size:11px;opacity:.5;">Marks fade after a few seconds and are recorded.</span>
      </div>`;
  }

  // Seconds of the take so far (pauses excluded): the time a spotlight starts or ends at.
  takeSeconds() {
    return (this.activeMs + (this.activeSince == null ? 0 : performance.now() - this.activeSince)) / 1000;
  }

  spotlightOn() {
    const last = this.spotlights[this.spotlights.length - 1];
    return !!last && last.end == null;
  }

  toggleSpotlight() {
    if (this.spotlightOn()) this.spotlights[this.spotlights.length - 1].end = this.takeSeconds();
    else this.spotlights.push({ start: this.takeSeconds(), end: null });
    this.rerender();
  }

  // The live screen (with marks) shown while recording, and pointer drawing on it.
  attachDrawing() {
    // The live camera preview follows re-renders while recording (pause, spotlight, tools).
    const cam = this.overlay?.querySelector('.webcam-feed');
    if ((this.isRecording || this.counting) && cam && this.liveCam && cam.srcObject !== this.liveCam) cam.srcObject = this.liveCam;
    const a = this.annotator;
    const video = this.overlay?.querySelector('.screen-feed');
    const layer = this.overlay?.querySelector('[data-draw-layer]');
    if (!a || !video || !layer) return;
    if (video.srcObject !== a.stream) video.srcObject = a.stream;
    const at = (e) => pointOnPicture(e.clientX, e.clientY, layer.getBoundingClientRect(), a.width, a.height);
    layer.onpointerdown = (e) => { const pt = at(e); if (!pt) return; layer.setPointerCapture?.(e.pointerId); a.begin(this.drawTool, this.drawColor, pt); };
    layer.onpointermove = (e) => { const pt = at(e); if (pt) a.move(pt); };
    layer.onpointerup = () => a.end();
    layer.onpointercancel = () => a.end();
  }

  // Drag the presenter window (or its corner handle to resize) in the Both preview.
  attachCamWindowDrag() {
    const win = this.overlay?.querySelector('[data-cam-window]');
    const area = win?.parentElement;
    if (!win || !area || this.phase !== 'setup') return;
    let drag = null;
    win.onpointerdown = (e) => {
      const rect = area.getBoundingClientRect();
      if (!rect.width) return;
      drag = { x: e.clientX, y: e.clientY, rect, start: { ...this.camLayout }, resize: !!e.target.closest?.('[data-cam-resize]') };
      win.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    };
    win.onpointermove = (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.x) / drag.rect.width;
      const dy = (e.clientY - drag.y) / drag.rect.height;
      const aspect = drag.rect.width / drag.rect.height;
      this.camLayout = drag.resize ? resizeLayout(drag.start, dx, aspect) : dragLayout(drag.start, dx, dy, aspect);
      win.style.cssText = this.camWindowStyle();
      const range = this.overlay.querySelector('[data-cam-size]');
      if (range) range.value = String(this.camLayout.size);
    };
    const end = () => { if (drag) { drag = null; this.savePresenterLook(); this.rerender(); } };
    win.onpointerup = end;
    win.onpointercancel = end;
  }

  savePresenterLook() { savePresenter({ shape: this.camShape, layout: this.camLayout }, undefined, this.studio); }

  // Delete: stop and throw the take away. Restart: the same, then record again.
  async discardTake({ restart = false } = {}) {
    if (!this.session) return;
    this.closeMonitorWindow(); // its Stop would have nothing left to stop
    clearInterval(this.recordingInterval);
    const session = this.session;
    this.session = null;
    this.isRecording = false;
    this.isPaused = false;
    this.prompterClock.reset();
    this.prompterRunning = false;
    this.stopFollowing();
    try {
      const result = await session.stop();
      const { releaseTakes } = await import('../../lib/recorder/session.js');
      await releaseTakes(result);
    } catch { /* the take is being thrown away */ }
    this.stopAllStreams();
    this.annotator = null;
    this.spotlights = [];
    this.recordingTime = 0;
    this.notice = restart ? '' : 'Take deleted.';
    this.rerender();
    if (restart) await this.startRecording();
  }

  // The script as it will be read: with the chosen prospect's {{variables}} filled in (the stored script keeps the tokens).
  promptText() {
    const who = this.prospects?.[this.prospectIndex];
    return who ? personalizeScript(this.prompter.script, who, this.prospectFallbacks) : this.prompter.script;
  }

  // Which prospect's values fill the {{variables}} in the script, and which variables the script uses.
  renderProspectPicker() {
    const used = scriptVariables(this.prompter.script);
    if (!used.length && !this.prospects.length) return '';
    const name = (c) => [c.firstName ?? c.firstname, c.lastName ?? c.lastname].filter(Boolean).join(' ') || c.company || c.email || 'Prospect';
    return `<div data-tp-prospect-box style="display:flex;flex-direction:column;gap:4px;font-size:12px;">
      ${this.prospects.length ? `<label style="display:flex;gap:8px;align-items:center;"><span style="opacity:.7;width:84px;">Read as</span><select class="rec-select" data-tp-prospect style="flex:1;max-width:none;" aria-label="Fill the script with this prospect">${this.prospects.map((c, i) => `<option value="${i}" ${i === this.prospectIndex ? 'selected' : ''}>${escAttr(name(c))}${c.company ? ` (${escAttr(c.company)})` : ''}</option>`).join('')}</select></label>` : ''}
      <span style="font-size:11px;opacity:.6;">${used.length ? `Variables in this script: ${used.map((v) => `{{${v}}}`).join(' ')}. ${this.prospects.length ? 'They are filled in with the prospect above while you read; the recorded video is the same for everyone, so say the name out loud only in the personalised greeting.' : 'Add prospects to fill them in.'}` : 'Use {{firstname}} or {{company}} in the script to read a prospect\u2019s own details.'}</span>
    </div>`;
  }

  renderPrompterOverlay(floating = false) {
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const lines = scriptLines(this.promptText());
    return `
      <div class="tp-overlay" data-teleprompter data-tp-at="${this.prompter.position}" style="${floating ? 'inset:0;' : prompterBoxStyle(this.prompter.position, this.prompter.width)}overflow:hidden;background:linear-gradient(rgba(0,0,0,.78),rgba(0,0,0,.55));pointer-events:none;z-index:3;">
        <div class="tp-lines" style="position:absolute;left:6%;right:6%;top:${floating ? '38%' : '30%'};transition:transform .25s linear;font-size:${this.prompter.fontSize}px;line-height:1.35;font-weight:700;text-align:center;">
          ${lines.map((l, i) => `<div class="tp-line" data-tp-line="${i}" style="color:rgba(255,255,255,.45);">${esc(l)}</div>`).join('')}
        </div>
      </div>`;
  }

  renderPrompterPanel() {
    const p = this.prompter;
    return `
      <div data-teleprompter-panel style="display:flex;flex-direction:column;gap:8px;margin-top:8px;padding:10px;border:1px solid rgba(255,255,255,.1);border-radius:12px;">
        <textarea data-tp-script rows="5" placeholder="Paste or write your script. Start with [pause] where the personalized greeting goes." style="width:100%;padding:8px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;font:inherit;font-size:13px;">${String(p.script).replace(/</g, '&lt;')}</textarea>
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Speed</span><input type="range" min="60" max="260" step="10" value="${p.wpm}" data-tp-wpm style="flex:1;"><span data-tp-wpm-label style="width:70px;text-align:right;opacity:.7;">${p.wpm} wpm</span></label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Font size</span><input type="range" min="14" max="48" step="1" value="${p.fontSize}" data-tp-size style="flex:1;"><span style="width:70px;text-align:right;opacity:.7;">${p.fontSize}px</span></label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Position</span><select class="rec-select" data-tp-position style="flex:1;max-width:none;" aria-label="Where the script sits">${PROMPTER_POSITIONS.map((o) => `<option value="${o.id}" ${p.position === o.id ? 'selected' : ''}>${o.label}</option>`).join('')}</select></label>
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><span style="opacity:.7;width:84px;">Width</span><select class="rec-select" data-tp-width style="flex:1;max-width:none;" aria-label="How wide the script is">${PROMPTER_WIDTHS.map((o) => `<option value="${o.id}" ${p.width === o.id ? 'selected' : ''}>${o.label}</option>`).join('')}</select></label>
        ${this.renderProspectPicker()}
        <label style="display:flex;gap:8px;align-items:center;font-size:12px;"><input type="checkbox" data-tp-follow ${p.follow ? 'checked' : ''}> Follow my voice: scroll as I speak (speech is recognised on this device; the model downloads once, about 50 MB)</label>
        <span data-tp-follow-status style="font-size:11px;opacity:.6;">${this.followStatus || ''}</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;white-space:nowrap;">
          <button class="preview-toggle" data-tp-practice>${this.prompterRunning ? 'Pause script' : this.isRecording ? 'Resume script' : 'Practice'}</button>
          <button class="preview-toggle" data-tp-reset>Back to start</button>
          ${typeof window !== 'undefined' && 'documentPictureInPicture' in window ? `<button class="preview-toggle" data-tp-popout>${this.pipWin ? 'Close floating script' : 'Float over other windows'}</button>` : ''}
        </div>
        ${this.researchNotes.length ? `<details data-tp-research style="font-size:12px;border:1px solid rgba(255,255,255,.1);border-radius:9px;padding:6px 10px;"><summary style="cursor:pointer;opacity:.8;">Notes about this business (not shown on screen or recorded)</summary><ul style="margin:6px 0 0 16px;padding:0;">${this.researchNotes.map((n) => `<li>${escAttr(n)}</li>`).join('')}</ul></details>` : ''}
        <span style="font-size:11px;opacity:.5;">Scrolls on its own when you start recording; pauses with the recording.${this.recordingType === 'screen' || this.recordingType === 'both' ? ' Sharing another window? Float the script so it stays on top while you record.' : ''}</span>
      </div>`;
  }

  // The script in a small always-on-top window (Document Picture-in-Picture, Chrome and Edge), for recording
  // another window or the whole screen: it stays visible over whatever you are showing.
  async openPrompterWindow() {
    const api = globalThis.window?.documentPictureInPicture;
    if (!api || this.pipWin) return;
    this.closeMonitorWindow(); // one floating window per tab
    try {
      const w = await api.requestWindow({ width: 520, height: 240 });
      w.document.title = 'Teleprompter';
      w.document.body.style.cssText = 'margin:0;background:#000;color:#fff;font-family:Inter,Arial,sans-serif;overflow:hidden;';
      w.document.body.innerHTML = this.renderPrompterOverlay(true);
      w.document.body.firstElementChild?.setAttribute('data-teleprompter-window', '');
      w.addEventListener('pagehide', () => { this.pipWin = null; this.rerender(); });
      this.pipWin = w;
      this.paintPrompter(this.prompterClock.elapsed());
      this.rerender();
    } catch { /* the browser refused (no user gesture, or unsupported) */ }
  }

  closePrompterWindow() {
    try { this.pipWin?.close(); } catch { /* gone */ }
    this.pipWin = null;
    this.rerender();
  }

  // Highlight and scroll to the line being read.
  paintPrompter(ms) {
    // The overlay on the preview and, when floated, the same script in its own window.
    const boxes = [this.overlay?.querySelector('.tp-lines'), this.pipWin?.document?.querySelector('.tp-lines')].filter(Boolean);
    boxes.forEach((box) => this.paintPrompterBox(box, ms));
  }

  paintPrompterBox(box, ms) {
    const lines = scriptLines(this.promptText());
    let { index, progress } = readingPosition(lines, ms, this.prompter.wpm);
    if (this.prompter.follow) {
      // Follow my voice: the line you are reading, from what the microphone heard.
      if (!this.followWords) import('../../lib/recorder/voiceFollow.js').then((m) => { this.followMod = m; this.followWords = m.scriptWords(lines); });
      index = this.followMod && this.followWords ? this.followMod.lineForWord(this.followWords, this.followAt || 0) : 0;
      progress = 0;
    }
    const els = box.querySelectorAll('.tp-line');
    // Measured, so a line the box wraps onto two rows still scrolls right.
    const cur = els[Math.min(index, els.length - 1)];
    if (cur) box.style.transform = `translateY(${-(cur.offsetTop + (index < els.length ? progress : 1) * cur.offsetHeight)}px)`;
    els.forEach((el, i) => { el.style.color = i === index ? '#fff' : 'rgba(255,255,255,.45)'; });
  }

  // Follow my voice: listen to the microphone (the take's own mic while recording).
  async startFollowing() {
    if (!this.prompter.follow || this.follower) return;
    try {
      let track = this.liveStreams?.flatMap((st) => st.getAudioTracks())[0] || null;
      if (!track) { this.followMic = await navigator.mediaDevices.getUserMedia({ audio: true }); track = this.followMic.getAudioTracks()[0]; }
      const { listen, advance, scriptWords } = await import('../../lib/recorder/voiceFollow.js');
      const words = scriptWords(scriptLines(this.promptText()));
      this.followWords = words;
      this.follower = await listen(track, {
        onHeard: (text) => { this.followAt = advance(words, this.followAt || 0, text); this.paintPrompter(this.prompterClock.elapsed()); },
        onStatus: (st) => {
          this.followStatus = st.stage === 'download' ? `Loading speech recognition… ${Math.round((st.progress || 0) * 100)}%` : st.stage === 'error' ? `Follow my voice is unavailable: ${st.message}` : '';
          const el = this.overlay?.querySelector('[data-tp-follow-status]');
          if (el && this.followStatus) el.textContent = this.followStatus;
        },
      });
    } catch (err) {
      this.followStatus = `Follow my voice is unavailable: ${err?.message || err}`;
    }
  }

  stopFollowing() {
    this.follower?.stop();
    this.follower = null;
    this.followMic?.getTracks().forEach((t) => t.stop());
    this.followMic = null;
  }

  setPrompter(patch, { rerender = false } = {}) {
    this.prompter = teleprompterSettings({ ...this.prompter, ...patch });
    saveTeleprompter(this.prompter);
    if ('script' in patch) { this.onScriptChange?.(this.prompter.script); this.followWords = null; this.followAt = 0; }
    if (rerender) this.rerender();
    this.paintPrompter(this.prompterClock.elapsed());
  }

  async setEffects(patch, { rerender = true } = {}) {
    this.effects = { ...this.effects, ...patch };
    saveEffects(this.effects);
    if (rerender) this.rerender();
    await this.refreshPreviewEffects();
  }

  /**
   * The review player is the shared media viewer. It renders into a host and keeps the old element's class, so the trim
   * controls (seek, play inside the kept part) keep working on the very same <video>. The recorder redraws often, so
   * the previous viewer is always released before a new one is made.
   */
  mountReviewViewer() {
    this.unmountReviewViewer();
    const host = this.overlay?.querySelector('[data-review-host]');
    if (!host) return;
    this.reviewViewer = new EmbeddedMediaViewer({ mediaUrl: host.dataset.src, mediaType: 'video', mediaClass: 'recorded-playback', compact: true, ...(this.reviewTranscript ? { transcript: this.reviewTranscript } : null) });
    this.reviewViewer.mount(host);
  }

  unmountReviewViewer() {
    try { this.reviewViewer?.unmount(); } catch { /* host already gone with the redraw */ }
    this.reviewViewer = null;
  }

  setTranscribeStatus(message) {
    this.transcribeStatus = message;
    const el = this.overlay?.querySelector('[data-transcribe-status]');
    if (el) el.textContent = message;
  }

  /** Stops a running transcription and forgets any transcript: used when the take goes away or the recorder closes. */
  cancelTranscribe() {
    try { this.transcribeAbort?.abort(); } catch { /* already stopped */ }
    this.transcribeAbort = null;
  }

  /**
   * Transcribes the take with Whisper in this browser (src/lib/captionStudio/transcribeClient.js, which asks before
   * downloading the speech model). Nothing is uploaded, nothing is saved, and the server transcriber is never used.
   * The whole take is transcribed, because the viewer's timeline is the untrimmed take.
   */
  async transcribeTake() {
    if (this.transcribeAbort || !this.recordedBlob) return;
    const controller = new AbortController();
    this.transcribeAbort = controller;
    this.rerender();
    this.setTranscribeStatus('Starting on this device…');
    try {
      const [{ transcribeInBrowser }, { transcriptLines }] = await Promise.all([
        import('../../lib/captionStudio/transcribeClient.js'),
        import('../../lib/outreach/transcript.js'),
      ]);
      const { captions } = await transcribeInBrowser(this.getPreviewUrl(), {
        signal: controller.signal,
        onProgress: (p) => this.setTranscribeStatus(p?.stage === 'download' ? `Downloading the speech model… ${Math.round((p.progress || 0) * 100)}%` : 'Transcribing on this device…'),
      });
      if (this.destroyed || this.transcribeAbort !== controller) return; // closed, retaken or stopped while it ran
      const lines = transcriptLines(captions);
      if (!lines.length) { this.transcribeAbort = null; this.rerender(); this.setTranscribeStatus('No speech was found in this take.'); return; }
      this.reviewTranscript = { lang: 'en', lines, translations: {} };
      this.transcribeAbort = null;
      this.rerenderKeepingPlace();
      this.setTranscribeStatus(`Transcript ready: ${lines.length} lines. Open Chapters in the viewer to search or jump.`);
    } catch (err) {
      if (this.destroyed || (this.transcribeAbort && this.transcribeAbort !== controller)) return;
      this.transcribeAbort = null;
      const msg = String(err?.message || '');
      const text = err?.name === 'AbortError'
        ? (/declined/i.test(msg) ? 'The speech model was not downloaded, so nothing was transcribed. You can try again any time.' : 'Stopped.')
        : /no audio/i.test(msg) ? 'This take has no audio to transcribe.' : "Couldn't transcribe this take on this device.";
      this.rerender();
      this.setTranscribeStatus(text);
    }
  }

  /** Redraws the review (which re-binds the trim controls to the new viewer) and puts playback back where it was. */
  rerenderKeepingPlace() {
    const old = this.overlay?.querySelector('video.recorded-playback');
    const t = old ? old.currentTime : 0;
    this.rerender();
    const next = this.overlay?.querySelector('video.recorded-playback');
    if (next && t > 0) next.addEventListener('loadedmetadata', () => { try { next.currentTime = t; } catch { /* not seekable yet */ } }, { once: true });
  }

  setupEventListeners() {
    super.setupEventListeners();
    const on = (sel, ev, fn) => this.overlay.querySelector(sel)?.addEventListener(ev, fn);
    const onAll = (sel, ev, fn) => this.overlay.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));

    on('[data-action="transcribe"]', 'click', () => this.transcribeTake());
    on('[data-action="transcribe-cancel"]', 'click', () => this.transcribeAbort?.abort());
    on('[data-action="delete-take"]', 'click', () => this.discardTake());
    on('[data-action="restart-take"]', 'click', () => this.discardTake({ restart: true }));
    on('[data-action="spotlight"]', 'click', () => this.toggleSpotlight());
    onAll('[data-draw-tool]', 'click', (b) => { this.drawTool = b.dataset.drawTool; this.rerender(); });
    onAll('[data-draw-color]', 'click', (b) => { this.drawColor = b.dataset.drawColor; this.rerender(); });
    on('[data-draw-clear]', 'click', () => this.annotator?.clear());

    on('[data-action="toggle-prompter"]', 'click', () => {
      // First click opens the script panel; with a script, the button shows or hides the prompter.
      if (!this.prompter.script.trim() || !this.showPrompterPanel) { this.showPrompterPanel = true; this.prompter.on = true; } else { this.prompter.on = !this.prompter.on; this.showPrompterPanel = this.prompter.on; }
      if (this.showPrompterPanel) { this.showEffects = false; this.showSettings = false; }
      saveTeleprompter(this.prompter);
      this.rerender();
    });
    on('[data-tp-script]', 'input', (e) => this.setPrompter({ script: e.target.value }));
    on('[data-tp-script]', 'change', () => this.rerender());
    on('[data-tp-wpm]', 'input', (e) => {
      this.setPrompter({ wpm: Number(e.target.value) });
      const l = this.overlay.querySelector('[data-tp-wpm-label]'); if (l) l.textContent = `${this.prompter.wpm} wpm`;
    });
    on('[data-tp-follow]', 'change', (e) => {
      this.setPrompter({ follow: e.target.checked }, { rerender: true });
      if (e.target.checked) import('../../lib/recorder/voiceFollow.js').then((m) => m.preloadFollow()).catch(() => {});
    });
    on('[data-tp-position]', 'change', (e) => this.setPrompter({ position: e.target.value }, { rerender: true }));
    on('[data-tp-width]', 'change', (e) => this.setPrompter({ width: e.target.value }, { rerender: true }));
    on('[data-tp-prospect]', 'change', (e) => { this.prospectIndex = Number(e.target.value) || 0; this.followWords = null; this.followAt = 0; this.rerender(); });
    on('[data-tp-size]', 'change', (e) => this.setPrompter({ fontSize: Number(e.target.value) }, { rerender: true }));
    on('[data-tp-practice]', 'click', () => {
      if (this.prompterRunning) { this.prompterClock.pause(); this.prompterRunning = false; this.stopFollowing(); } else { this.prompterClock.start(); this.prompterRunning = true; this.startFollowing(); }
      this.syncWakeLock();
      this.rerender();
    });
    on('[data-tp-popout]', 'click', () => (this.pipWin ? this.closePrompterWindow() : this.openPrompterWindow()));
    on('[data-tp-reset]', 'click', () => {
      this.prompterClock.reset(); this.prompterRunning = false; this.followAt = 0; this.stopFollowing();
      if (this.isRecording && !this.isPaused) { this.prompterClock.start(); this.prompterRunning = true; this.startFollowing(); } // back to the start while recording: keep reading from there
      this.syncWakeLock(); this.rerender();
    });

    on('[data-action="toggle-effects"]', 'click', () => {
      this.showEffects = !this.showEffects;
      if (this.showEffects) { this.showSettings = false; this.showPrompterPanel = false; }
      this.rerender();
    });
    onAll('[data-fx-bg]', 'click', (btn) => {
      const id = btn.dataset.fxBg;
      if (id === 'upload') { this.overlay.querySelector('[data-fx-upload]')?.click(); return; }
      if (id === 'upload-video') { this.overlay.querySelector('[data-fx-upload-video]')?.click(); return; }
      if (id === 'none' || id === 'blur') this.setEffects({ mode: id });
      else this.setEffects({ mode: 'background', bgKind: 'image', background: id });
    });
    on('[data-fx-upload]', 'change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => this.setEffects({ mode: 'background', bgKind: 'image', background: String(reader.result) });
      reader.readAsDataURL(file);
    });
    on('[data-fx-upload-video]', 'change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      // A looping video background: kept in memory as an object URL (not saved between sessions).
      if (this.fxVideoUrl) { try { URL.revokeObjectURL(this.fxVideoUrl); } catch { /* already gone */ } }
      this.fxVideoUrl = URL.createObjectURL(file);
      this.setEffects({ mode: 'background', bgKind: 'video', background: this.fxVideoUrl });
    });
    [['zoom', 'zoom'], ['mebright', 'brightness'], ['bgbright', 'bgBrightness'], ['bgscale', 'bgScale'], ['bgx', 'bgX'], ['bgy', 'bgY'], ['shadow', 'shadow'], ['edge', 'edge'], ['smooth', 'smooth']]
      .forEach(([attr, key]) => on(`[data-fx-${attr}]`, 'input', (e) => this.setEffects({ [key]: Number(e.target.value) }, { rerender: false })));
    on('[data-fx-compare]', 'change', (e) => this.setEffects({ compare: e.target.checked }));
    on('[data-fx-blur]', 'input', (e) => this.setEffects({ blur: Number(e.target.value) }, { rerender: false }));
    on('[data-fx-touchup]', 'input', (e) => this.setEffects({ touchUp: Number(e.target.value) }, { rerender: false }));
    on('[data-fx-mirror]', 'change', (e) => this.setEffects({ mirror: e.target.checked }));
    // Eye adjustment: switching it on asks first, every time; switching it off is immediate.
    on('[data-fx-eye]', 'change', (e) => {
      if (e.target.checked) { e.target.checked = false; this.eyeOptIn = true; this.rerender(); } else { this.eyeStatusText = ''; this.setEffects({ eyeCorrect: false }); }
    });
    on('[data-eye-optin-yes]', 'click', () => { this.eyeOptIn = false; this.eyeStatusText = ''; this.setEffects({ eyeCorrect: true }); });
    on('[data-eye-optin-no]', 'click', () => { this.eyeOptIn = false; this.rerender(); });
    on('[data-fx-eyestrength]', 'input', (e) => this.setEffects({ eyeStrength: Number(e.target.value) }, { rerender: false }));
    const cmp = this.overlay.querySelector('[data-eye-compare]');
    if (cmp) {
      const hold = (v) => () => this.holdEyeCompare(v);
      cmp.addEventListener('pointerdown', hold(true));
      ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((ev) => cmp.addEventListener(ev, hold(false)));
      cmp.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.holdEyeCompare(true); } });
      cmp.addEventListener('keyup', () => this.holdEyeCompare(false));
    }


    on('[data-action="toggle-settings"]', 'click', () => {
      this.showSettings = !this.showSettings;
      if (this.showSettings) { this.showEffects = false; this.showPrompterPanel = false; }
      this.rerender();
    });
    onAll('[data-audio-setting]', 'change', async (el) => {
      const key = el.dataset.audioSetting;
      if (key === 'rnnoise' && el.checked) {
        // Ask before the one-time download (the size is stated), and keep the answer so a take never starts with a surprise download.
        const rn = await import('../../lib/outreach/rnnoise.js');
        if (!rn.agreedToDownload() && !(await rn.isCached())) {
          if (!globalThis.confirm?.(`${rn.sizeNote()} Download it and turn this on?`)) { el.checked = false; return; }
          rn.rememberAgreement();
        }
      }
      this.setAudio({ [key]: el.checked });
    });
    onAll('[data-audio-gain]', 'change', (el) => this.setAudio({ micGain: clampGain(10 ** (Number(el.value) / 20)) }));
    onAll('[data-audio-amount]', 'change', (el) => this.setAudio({ [el.dataset.audioAmount]: Math.min(1, Math.max(0, Number(el.value) / 100)) }));
    onAll('[data-assist]', 'change', (el) => this.setAssist(el.dataset.assist, el.checked));
    onAll('[data-gaze-sensitivity]', 'change', (el) => this.setGazeSensitivity(el.value));
    on('[data-gaze-calibrate]', 'click', () => this.startGazeCalibration());
    on('[data-gaze-reset]', 'click', () => this.resetGazeCalibration());
    // The one-click teleprompter buttons live in the live strip, which is redrawn often: one listener on the overlay, set once.
    if (this.overlay && !this.overlay.dataset.gazeDelegated) { this.overlay.dataset.gazeDelegated = '1'; this.overlay.addEventListener('click', (e) => { const b = e.target?.closest?.('[data-gaze-apply]'); if (b) this.applyGazeAdvice(b.dataset.gazeApply); }); }
    onAll('[data-gesture-map]', 'change', (el) => this.setGestureMap(el.dataset.gestureMap, el.value));
    on('[data-action="mic-test"]', 'click', () => this.testMic());
    onAll('[data-countdown-set]', 'click', (b) => {
      this.countdownSeconds = Number(b.dataset.countdownSet);
      try { localStorage.setItem(COUNTDOWN_KEY, String(this.countdownSeconds)); } catch { /* private mode */ }
      this.rerender();
    });

    onAll('.type-btn', 'click', (btn) => {
      if (this.phase !== 'setup' || btn.dataset.type === this.recordingType) return;
      this.setRecordingType(btn.dataset.type);
    });
    onAll('[data-shape]', 'click', (btn) => { this.camShape = shapeId(btn.dataset.shape); this.savePresenterLook(); this.rerender(); });
    on('[data-cam-pos]', 'change', (e) => { if (e.target.value) { this.camLayout = presetLayout(e.target.value, this.camLayout.size); this.savePresenterLook(); this.rerender(); } });
    on('[data-cam-size]', 'input', (e) => {
      this.camLayout = clampLayout({ ...this.camLayout, size: Number(e.target.value) });
      const w = this.overlay.querySelector('[data-cam-window]');
      if (w) w.style.cssText = this.camWindowStyle();
    });
    on('[data-cam-size]', 'change', () => this.savePresenterLook()); // the size slider is saved when released, like a drag or a shape change
    this.attachCamWindowDrag();
    onAll('[data-fps]', 'click', (btn) => { this.selectedFps = Number(btn.dataset.fps); this.rerender(); });
    onAll('.quality-btn', 'click', (btn) => { this.selectedQuality = btn.dataset.quality; this.rerender(); });

    onAll('.mic-select', 'change', (el) => { this.selectedMic = el.value; this.restartMeter(); this.rerender(); });
    on('[data-camera-select]', 'change', (e) => {
      this.selectedCamera = e.target.value;
      this.stopPreviewCamera({ force: true });
      this.syncCameraPreview();
    });

    on('[data-action="toggle-mic"]', 'click', () => {
      if (this.isRecording) return;
      this.micEnabled = !this.micEnabled;
      this.rerender();
    });
    on('[data-action="choose-screen"]', 'click', () => this.chooseScreen());

    on('[data-action="start"]', 'click', () => this.startRecording());
    on('[data-countdown]', 'click', () => this.counting?.skip());
    on('[data-action="skip-countdown"]', 'click', () => this.counting?.skip());
    on('[data-action="cancel-countdown"]', 'click', () => this.counting?.cancel());
    on('[data-action="pause"]', 'click', () => this.pauseRecording());
    on('[data-action="resume"]', 'click', () => this.resumeRecording());
    on('[data-action="stop"]', 'click', () => this.stopRecording());
    on('[data-action="monitor"]', 'click', () => this.toggleMonitorWindow());
    on('[data-action="discard"]', 'click', () => this.discardRecording());
    on('[data-action="save"]', 'click', () => this.saveRecording());
    on('[data-action="use-recording"]', 'click', () => this.useRecording());

    this.mountReviewViewer(); // creates the .recorded-playback <video> the trim controls below look for
    const trimStart = this.overlay.querySelector('[data-trim-start]');
    const trimEnd = this.overlay.querySelector('[data-trim-end]');
    const seek = (t) => { const v = this.overlay.querySelector('.recorded-playback'); if (v && Number.isFinite(t)) { try { v.currentTime = t; } catch { /* not ready */ } } };
    trimStart?.addEventListener('input', () => { this.setTrim({ start: Number(trimStart.value) }); seek(this.trim.start); });
    trimEnd?.addEventListener('input', () => { this.setTrim({ end: Number(trimEnd.value) }); seek(this.trim.end); });
    // Playback stays inside the trimmed part.
    const player = this.overlay.querySelector('.recorded-playback');
    player?.addEventListener('timeupdate', () => {
      const end = this.trim.end;
      if (end != null && player.currentTime > end + 0.05) { player.pause(); player.currentTime = end; }
    });
    player?.addEventListener('play', () => { if (player.currentTime < this.trim.start || (this.trim.end != null && player.currentTime >= this.trim.end - 0.05)) player.currentTime = this.trim.start; });
  }

  // BaseModal adds a document key listener (and moves focus to the first control) on every redraw; the
  // recorder redraws often, so keep exactly one listener and only move focus when it opens. Otherwise
  // one Space press would pause and resume again.
  setupAccessibility() {
    if (!this.content) return;
    this.focusableElements = Array.from(this.content.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(el => !el.disabled);
    if (!this.focusedOnce && this.focusableElements.length) {
      this.focusedOnce = true;
      setTimeout(() => (this.overlay?.querySelector('[data-action="start"]') || this.focusableElements[0])?.focus(), 50);
    }
    if (this.boundHandlers.keydown) document.removeEventListener('keydown', this.boundHandlers.keydown);
    this.boundHandlers.keydown = this.handleKeyDown.bind(this);
    document.addEventListener('keydown', this.boundHandlers.keydown);
  }

  // Space pauses or resumes, Esc stops (or cancels the countdown). Esc does not close the recorder mid-take.
  handleKeyDown(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') || e.target?.isContentEditable;
    if (this.counting && e.key === 'Escape') { e.preventDefault(); this.counting.cancel(); return; }
    if (this.isRecording) {
      if (e.key === 'Escape') { e.preventDefault(); this.stopRecording(); return; }
      if ((e.key === ' ' || e.code === 'Space') && !typing) {
        e.preventDefault();
        // A focused button would also be "clicked" by the Space key when it is released.
        if (e.target?.tagName === 'BUTTON') e.target.blur();
        if (this.isPaused) this.resumeRecording(); else this.pauseRecording();
        return;
      }
    }
    if (e.key === 'Escape' && (this.stopping || this.combining || this.trimming)) { e.preventDefault(); return; }
    super.handleKeyDown(e);
  }

  // updateBody() re-attaches the event listeners itself (BaseModal); attaching them again here would
  // make every button fire twice.
  rerender() {
    this.updateBody(this.renderBody());
    const mode = MODES.find((m) => m.id === this.recordingType);
    if (mode) this.setTitle(mode.title);
    this.syncCameraPreview();
    this.syncMeter();
    this.attachChosenDisplay();
    this.paintPrompter(this.prompterClock.elapsed());
    this.attachDrawing();
    this.paintEyeStatus();
  }

  getPreviewUrl() {
    if (!this.previewUrl && this.recordedBlob) this.previewUrl = URL.createObjectURL(this.recordedBlob);
    return this.previewUrl;
  }

  // Keeps a live camera preview running in Camera and Both modes, and stops it in
  // the others so the camera light is not left on.
  async syncCameraPreview() {
    if (this.phase !== 'setup') return;
    if (!this.usesCamera()) {
      this.stopPreviewCamera();
      return;
    }
    if (!this.webcamStream) {
      try {
        const video = this.selectedCamera && this.selectedCamera !== 'default' ? { deviceId: { exact: this.selectedCamera } } : true;
        this.webcamStream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
        this.previewCameraOnly = true;
        // Camera names are only shown once the browser has been allowed to use one.
        if (this.cameraList.every((c) => !c.label || /^Camera \d|^Default camera$/.test(c.label))) this.loadMicDevices();
      } catch (err) {
        console.error('Camera access denied:', err);
        this.notice = permissionMessage({ need: ['camera'], perms: await mediaPermissions(), err })
          || 'Camera access was blocked. Allow it in your browser settings to record with your camera.';
        this.watchPermissions();
        this.previewCameraOnly = false;
        this.updateBody(this.renderBody());
        return;
      }
      if (this.phase !== 'setup' || !this.usesCamera()) { this.stopPreviewCamera(); return; }
    }
    await this.refreshPreviewEffects();
  }

  // The preview shows the camera through the same effects the take will be recorded with.
  // One refresh at a time: a settings change and a redraw can both ask for one, and two pipelines made at once would leave one
  // running (holding the camera picture and, with the eye adjustment on, the face model) with nothing to stop it.
  refreshPreviewEffects() {
    this.fxChain = (this.fxChain || Promise.resolve()).then(() => this.applyPreviewEffects()).catch((err) => console.error('Camera effects failed:', err));
    return this.fxChain;
  }

  async applyPreviewEffects() {
    if (!this.webcamStream || this.destroyed) return;
    // Switching between "no effect" (camera as is) and "effects" rebuilds the preview; otherwise the
    // running preview just takes the new settings.
    if (this.previewFx && this.previewFx.passthrough !== !effectsActive(this.effects)) { this.previewFx.stop(); this.previewFx = null; }
    if (this.previewFx) await this.previewFx.update(this.effects);
    if (!this.previewFx) {
      try {
        this.previewFx = await applyCameraEffects(this.webcamStream, this.effects, { keepSource: true, onEyeStatus: (st) => this.onEyeStatus(st) });
      } catch (err) {
        console.error('Camera effects failed:', err);
        this.notice = 'Camera effects are not available in this browser, so the camera is shown as it is.';
        this.previewFx = { stream: this.webcamStream, update: () => {}, stop: () => {}, passthrough: true };
      }
    }
    if (this.destroyed) { this.previewFx.stop(); this.previewFx = null; return; } // closed while the pipeline was starting
    const el = this.overlay?.querySelector('.webcam-feed');
    if (el && el.srcObject !== this.previewFx.stream) el.srcObject = this.previewFx.stream;
  }

  stopPreviewCamera({ force = false } = {}) {
    this.previewFx?.stop();
    this.previewFx = null;
    if (this.webcamStream && (this.previewCameraOnly || force)) {
      this.webcamStream.getTracks().forEach(t => t.stop());
      this.webcamStream = null;
    }
  }

  // --- Microphone level meter -------------------------------------------------------------------
  // Before recording it listens to its own microphone stream (with the chosen device and switches);
  // while recording it listens to the take's own sound.
  paintMeter(level, peak, clipped = false) {
    if (this.monitor) this.paintMonitor(level, clipped);
    this.overlay?.querySelectorAll('[data-mic-level]').forEach((el) => {
      el.style.width = `${Math.round(level * 100)}%`;
      el.style.background = clipped ? '#ef4444' : level > 0.85 ? '#f5a524' : '#2fb344';
    });
    const hint = levelHint(peak, clipped);
    this.overlay?.querySelectorAll('.rec-hint[data-mic-hint]').forEach((el) => { if (el.textContent !== hint) el.textContent = hint; });
  }

  async syncMeter() {
    const canMeter = !!(globalThis.AudioContext || globalThis.webkitAudioContext);
    const phase = this.phase;
    const want = canMeter && this.usesMic() && (phase === 'setup' || phase === 'countdown' || phase === 'recording');
    if (!want) { this.releaseMeter(); return; }
    if (phase !== 'setup') {
      const stream = this.liveStreams?.find((s) => s.getAudioTracks().length);
      if (stream && this.meterSource !== stream) { this.releaseMeter(); this.meterSource = stream; this.stopMeter = createLevelMeter(stream, (l, p, c) => this.paintMeter(l, p, c)); }
      return;
    }
    if (this.meterStream || this.meterStarting) return;
    this.meterStarting = true;
    try {
      const { getMicStream } = await import('../../lib/recorder/streams.js');
      const stream = await getMicStream({ selectedAudioSource: this.selectedMic, audioSettings: this.audio });
      if (this.phase !== 'setup' || !this.usesMic() || this.destroyed) { stream.getTracks().forEach((t) => t.stop()); return; }
      this.meterStream = stream;
      this.meterSource = stream;
      this.stopMeter = createLevelMeter(stream, (l, p, c) => this.paintMeter(l, p, c));
      if (this.micOptions.every((m) => m.id === 'default' || /^Microphone \d/.test(m.label))) this.loadMicDevices();
    } catch (err) {
      if (!this.notice) this.notice = permissionMessage({ need: ['microphone'], perms: await mediaPermissions(), err }) || '';
      if (this.notice) { this.watchPermissions(); this.updateBody(this.renderBody()); }
    } finally {
      this.meterStarting = false;
    }
  }

  releaseMeter() {
    this.stopMeter?.();
    this.stopMeter = null;
    this.meterSource = null;
    this.meterStream?.getTracks().forEach((t) => t.stop());
    this.meterStream = null;
  }

  restartMeter() { this.releaseMeter(); }

  setAudio(patch) {
    this.audio = { ...this.audio, ...patch };
    saveAudioSettings(this.audio);
    // A screen chosen without its sound has to be chosen again to include it.
    if ('systemAudio' in patch && this.chosenDisplay) {
      this.releaseChosenDisplay();
      if (patch.systemAudio) this.notice = 'Choose what to share again so its sound can be included.';
    }
    this.releaseMeter();
    if (this.micTestUrl) { URL.revokeObjectURL(this.micTestUrl); this.micTestUrl = null; } if (this.micTestRawUrl) { URL.revokeObjectURL(this.micTestRawUrl); this.micTestRawUrl = null; }
    this.rerender();
  }

  // Record four seconds with the current microphone and switches, then play it back.
  async testMic() {
    if (this.micTesting) return;
    this.micTesting = true;
    if (this.micTestUrl) { URL.revokeObjectURL(this.micTestUrl); this.micTestUrl = null; } if (this.micTestRawUrl) { URL.revokeObjectURL(this.micTestRawUrl); this.micTestRawUrl = null; }
    this.rerender();
    let own = null;
    try {
      let stream = this.meterStream;
      if (!stream) {
        const { getMicStream } = await import('../../lib/recorder/streams.js');
        stream = own = await getMicStream({ selectedAudioSource: this.selectedMic, audioSettings: this.audio });
      }
      // Original vs enhanced: the same microphone is recorded twice at once, plain and through the take's chain (gain, noise removal,
      // voice leveler), so the two can be compared by ear. When no stage is on (or none can run) only the plain clip is made.
      const wantsChain = Math.abs((this.audio.micGain ?? 1) - 1) >= 0.01 || this.audio.rnnoise || this.audio.voiceLeveler;
      let chain = null; let spare = null;
      if (wantsChain && stream.getAudioTracks()[0]) {
        try {
          const { buildMicChain } = await import('../../lib/recorder/micChain.js');
          spare = stream.getAudioTracks()[0].clone();
          const { agreedToDownload, isCached } = await import('../../lib/outreach/rnnoise.js');
          const agreed = this.audio.rnnoise ? (agreedToDownload() || await isCached()) : undefined;
          chain = await buildMicChain(new globalThis.MediaStream([spare]), this.audio, agreed === undefined ? {} : { agreed });
        } catch { chain = null; }
      }
      try {
        if (chain?.applied.length) {
          const [raw, enhanced] = await Promise.all([recordMicTest(stream, 4000), recordMicTest(chain.stream, 4000)]);
          this.micTestRawUrl = URL.createObjectURL(raw); this.micTestUrl = URL.createObjectURL(enhanced);
          this.micTestApplied = chain.applied; this.micTestSkipped = chain.skipped;
        } else {
          this.micTestUrl = URL.createObjectURL(await recordMicTest(stream, 4000));
          this.micTestApplied = []; this.micTestSkipped = chain?.skipped || [];
        }
      } finally { chain?.stop(); spare?.stop(); }
    } catch (err) {
      this.notice = permissionMessage({ need: ['microphone'], perms: await mediaPermissions(), err }) || `The microphone test failed: ${err?.message || err}`;
    } finally {
      own?.getTracks().forEach((t) => t.stop());
      this.micTesting = false;
      if (!this.destroyed) this.rerender();
    }
  }

  // --- Choosing the screen before recording -----------------------------------------------------
  async chooseScreen() {
    try {
      const { getDisplayStream } = await import('../../lib/recorder/streams.js');
      const display = await getDisplayStream({ withAudio: !!this.audio.systemAudio, fps: this.selectedFps });
      this.releaseChosenDisplay();
      this.chosenDisplay = display;
      display.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.chosenDisplay === display) { this.chosenDisplay = null; if (this.phase === 'setup') this.rerender(); } }, { once: true });
      this.notice = '';
      this.rerender();
    } catch (err) {
      if (err?.name !== 'NotAllowedError') { this.notice = `The screen could not be shared: ${err?.message || err}`; this.rerender(); }
    }
  }

  attachChosenDisplay() {
    const el = this.overlay?.querySelector('.screen-choice');
    if (el && this.chosenDisplay && el.srcObject !== this.chosenDisplay) el.srcObject = this.chosenDisplay;
  }

  // Hand the chosen screen to the take (once), if it is still being shared.
  takeChosenDisplay() {
    const d = this.chosenDisplay;
    this.chosenDisplay = null;
    return d && d.getVideoTracks().some((t) => t.readyState !== 'ended') ? d : null;
  }

  releaseChosenDisplay() {
    this.chosenDisplay?.getTracks().forEach((t) => t.stop());
    this.chosenDisplay = null;
  }

  open() {
    super.open();
    this.content?.classList.add('rec-modal');
    const mode = MODES.find((m) => m.id === this.recordingType);
    if (mode) this.setTitle(mode.title);
    this.syncCameraPreview();
    this.syncMeter();
    this.syncAssist();
    if (navigator.mediaDevices?.addEventListener) {
      this.onDeviceChange = () => this.loadMicDevices();
      navigator.mediaDevices.addEventListener('devicechange', this.onDeviceChange);
    }
    // Follow my voice: have the speech model ready by the time recording starts.
    if (this.prompter.on && this.prompter.follow) import('../../lib/recorder/voiceFollow.js').then((m) => m.preloadFollow()).catch(() => {});
  }

  // Recording uses the engine ported from Remotion Recorder (src/lib/recorder): every source is
  // recorded to its own file, in sync, and saved to the browser's private file storage as it goes.
  // Both = the camera (with the microphone) and the screen as two files; they are combined into one
  // video afterwards, in the browser (src/lib/recorder/composeBoth.jsx).
  cameraOptions() {
    const quality = QUALITY_OPTIONS.find(q => q.id === this.selectedQuality);
    const [maxWidth, maxHeight] = quality?.resolution ? quality.resolution.split('x').map(Number) : [];
    return { deviceId: this.selectedCamera || 'default', maxWidth, maxHeight, fps: this.selectedFps };
  }

  async buildSources() {
    const streams = await import('../../lib/recorder/streams.js');
    const audio = { recordAudio: this.micEnabled, selectedAudioSource: this.selectedMic, audioSettings: this.audio };
    const type = this.recordingType;
    if (type === 'audio') {
      return [{ prefix: 'audio', stream: await streams.getMicStream({ selectedAudioSource: this.selectedMic, audioSettings: this.audio }), audioOnly: true }];
    }
    // The screen goes through the drawing layer, so marks you draw are in the recording.
    const withDrawing = async (display) => {
      try {
        const { createAnnotator } = await import('../../lib/recorder/annotate.js');
        this.annotator = await createAnnotator(display);
        return this.annotator.stream;
      } catch (err) {
        console.error('Drawing layer failed:', err);
        this.annotator = null;
        return display;
      }
    };
    if (type === 'screen') {
      const display = await streams.getDisplayStreamWithMic({ ...audio, fps: this.selectedFps, display: this.takeChosenDisplay(), mix: mixAudioTracks });
      this.extraStreams = [display];
      const drawn = await withDrawing(display);
      // The drawing layer only carries the picture: keep the sound.
      if (drawn !== display && display.getAudioTracks().length && !drawn.getAudioTracks().length) {
        return [{ prefix: 'display', stream: new globalThis.MediaStream([...drawn.getVideoTracks(), ...display.getAudioTracks()]) }];
      }
      return [{ prefix: 'display', stream: drawn }];
    }
    // The recorded camera goes through the chosen effects (the original stream passes through when none).
    const withEffects = async (cam) => {
      try { return (await applyCameraEffects(cam, this.effects, { onEyeStatus: (st) => this.onEyeStatus(st) })).stream; } catch (err) {
        console.error('Camera effects failed:', err);
        this.notice = 'Camera effects could not start, so this take is recorded without them.';
        return cam;
      }
    };
    if (type === 'camera') {
      return [{ prefix: 'webcam', stream: await withEffects(await streams.getCameraStream({ camera: this.cameraOptions(), ...audio })) }];
    }
    // Both: ask for the screen first (it is the dialog the user may cancel), then the camera.
    const display = this.takeChosenDisplay() || await streams.getDisplayStream({ withAudio: !!this.audio.systemAudio, fps: this.selectedFps });
    try {
      let webcam = await withEffects(await streams.getCameraStream({ camera: this.cameraOptions(), ...audio }));
      // The computer's sound rides with the voice on the camera file.
      const system = this.audio.systemAudio ? display.getAudioTracks()[0] : null;
      if (system) {
        const voice = webcam.getAudioTracks()[0];
        const mixed = voice ? mixAudioTracks([voice, system]) : { track: system, stop: () => {} };
        const out = new globalThis.MediaStream([...webcam.getVideoTracks(), mixed.track]);
        out.stopMix = mixed.stop;
        out.sourceTracks = webcam.getTracks();
        webcam = out;
      }
      return [{ prefix: 'webcam', stream: webcam }, { prefix: 'display', stream: await withDrawing(display) }];
    } catch (err) {
      display.getTracks().forEach(t => t.stop());
      throw err;
    }
  }

  // Once the user allows the camera or mic in the browser, clear the "blocked" message.
  async watchPermissions() {
    if (this.stopPermWatch) return;
    this.stopPermWatch = await watchMediaPermissions((name, state) => {
      if (state !== 'granted' || !this.notice) return;
      this.notice = '';
      this.rerender();
    });
  }

  // Keep the screen awake while a take is running or the teleprompter is scrolling (Screen Wake Lock).
  syncWakeLock() {
    const want = !!(this.isRecording || this.prompterRunning || this.counting);
    if (want && !this.releaseWake) this.releaseWake = keepAwake();
    if (!want && this.releaseWake) { this.releaseWake(); this.releaseWake = null; }
  }

  // Shows each number of the countdown (without rebuilding the page).
  paintCount(n) {
    this.countValue = n;
    const el = this.overlay?.querySelector('[data-count-value]');
    if (el) el.textContent = String(n);
  }

  async startRecording() {
    // One take at a time: a second start (double click, or a second click handler) would leave an
    // orphaned recorder holding the camera and its file.
    if (this.isRecording || this.starting) return;
    this.starting = true;
    this.notice = '';
    let lowStorageWarning = '';
    if (this.recovery) {
      // Check the room first: stop here, in plain words, instead of failing half way through a take.
      try {
        const room = await (await import('../../lib/outreach/storageGuard.js')).checkBeforeRecording();
        if (!room.allow) { this.notice = room.text; this.starting = false; this.rerender(); return; }
        lowStorageWarning = room.warn;
      } catch { /* no estimate: record anyway */ }
      // One recording at a time across this site's tabs (Web Locks): two takes at once would fight over the camera and the recovery copies.
      try {
        const lock = await (await import('../../lib/outreach/recordingRecovery.js')).acquireRecordingSession();
        if (!lock.ok) { this.notice = 'Another tab of this site is recording right now. Finish or stop that recording first, then start here.'; this.starting = false; this.rerender(); return; }
        this.sessionLock = lock;
      } catch { /* no Web Locks: carry on */ }
    }
    this.stopPreviewCamera();
    this.releaseMeter();
    if (this.micTestUrl) { URL.revokeObjectURL(this.micTestUrl); this.micTestUrl = null; } if (this.micTestRawUrl) { URL.revokeObjectURL(this.micTestRawUrl); this.micTestRawUrl = null; }
    try {
      let sources = await this.buildSources();
      // Register what was acquired first, so closing the window during any later step can still release the camera and microphone.
      this.liveStreams = sources.map(s => s.stream);
      this.levelerStops?.forEach((f) => f()); this.levelerStops = [];
      this.rnnoiseStops?.forEach((f) => f()); this.rnnoiseStops = [];
      this.gainStops?.forEach((f) => f()); this.gainStops = [];
      // Gain (with a limiter), noise removal and the voice leveler run in ONE audio context (liveChain.js), so sound and picture stay together:
      // the chain's own delay is told, and the picture is held back by that much (delayVideo.js) where the browser can do it.
      const wantsChain = (Math.abs((this.audio.micGain ?? 1) - 1) >= 0.01 || this.audio.rnnoise || this.audio.voiceLeveler) && sources.some((s) => s.stream?.getAudioTracks?.().length);
      if (wantsChain) {
        try {
          const { buildLiveChains } = await import('../../lib/recorder/liveChain.js');
          let agreed;
          if (this.audio.rnnoise) { const { agreedToDownload, isCached } = await import('../../lib/outreach/rnnoise.js'); agreed = agreedToDownload() || await isCached(); }
          const chain = await buildLiveChains(sources, this.audio, agreed === undefined ? {} : { agreed });
          if (this.destroyed) { chain.stops.forEach((f) => f()); this.stopAllStreams(); return; }
          sources = chain.sources; this.gainStops = chain.stops;
          this.liveStreams = sources.map(s => s.stream);
          if (this.audio.rnnoise && chain.skipped.some((k) => k.startsWith('noise removal'))) this.notice = `Background noise removal is not available (${chain.denoiseReason || 'this browser cannot run it'}), so this take uses your normal sound.`;
          else if (chain.levelFailed) this.notice = 'Even out my voice is not available in this browser, so this take uses your normal sound.';
          if (chain.applied && chain.latencyMs >= 1) {
            const { delayStreamVideo } = await import('../../lib/recorder/delayVideo.js');
            const delayed = [];
            sources = sources.map((src) => {
              if (!src.stream?.getVideoTracks?.().length || !src.stream?.getAudioTracks?.().length) return src;
              const d = delayStreamVideo(src.stream, chain.latencyMs);
              if (!d.delayed) return src;
              delayed.push(d.stop); return { ...src, stream: d.stream };
            });
            this.gainStops = [...this.gainStops, ...delayed];
            this.liveStreams = sources.map(s => s.stream);
            this.audioDelayMs = Math.round(chain.latencyMs); this.pictureDelayed = delayed.length > 0;
          }
        } catch {
          // The chain would not load: carry on with the normal sound rather than lose the take.
          this.notice = this.audio.rnnoise ? 'Background noise removal is not available right now, so this take uses your normal sound.'
            : this.audio.voiceLeveler ? 'Even out my voice is not available right now, so this take uses your normal sound.'
              : 'Sound processing is not available right now, so this take uses your normal sound.';
        }
      }
      if (this.destroyed) { this.stopAllStreams(); return; }
      this.hasAudio = sources.some(s => s.stream.getAudioTracks().length > 0);
      if (this.micEnabled && !this.hasAudio) this.notice = 'Microphone was unavailable, so this take has no sound.';
      this.liveCam = sources.find(s => s.prefix === 'webcam')?.stream || null;

      // 3-2-1 on the live picture, after any share dialog, so the take starts when you are ready.
      if (this.countdownSeconds > 0) {
        this.counting = createCountdown(this.countdownSeconds, { onTick: (n) => this.paintCount(n) });
        this.countValue = this.countdownSeconds;
        this.syncWakeLock();
        this.rerender();
        const go = await this.counting.promise;
        this.counting = null;
        if (!go || this.destroyed) {
          this.stopAllStreams();
          this.syncWakeLock();
          if (!this.destroyed) this.rerender();
          return;
        }
      }

      const { startSession } = await import('../../lib/recorder/session.js');
      if (this.destroyed) { this.stopAllStreams(); return; }
      this.session = await startSession(sources, this.recovery ? { journal: this.recoveryJournal(), sliceMs: (await import('../../lib/outreach/recordingRecovery.js')).JOURNAL_SLICE_MS } : undefined);
      if (lowStorageWarning) this.notice = lowStorageWarning;
      // Hidden, frozen, closed or crashing page: save what is recorded so far now, instead of waiting for the next piece.
      if (this.recovery) this.stopCheckpointEvents = (await import('../../lib/outreach/recordingRecovery.js')).onCheckpointEvents(() => this.session?.checkpoint?.());
      // Like Recorder: when any track ends (e.g. the browser's "Stop sharing" button), stop everything.
      // A leveled stream has a processed track, so also watch the original microphone: if it is unplugged, the take stops instead of recording silence.
      for (const s of this.liveStreams) for (const t of [...s.getTracks(), ...(s.sourceTracks || [])]) t.addEventListener('ended', () => { if (this.isRecording) this.stopRecording(); }, { once: true });

      this.isRecording = true;
      this.isPaused = false;
      this.spotlights = [];
      this.activeMs = 0;
      this.activeSince = performance.now();
      this.prompterClock.reset();
      this.prompterClock.start();
      this.prompterRunning = true;
      this.syncWakeLock();
      this.followAt = 0;
      this.stopFollowing();
      this.startFollowing();
      this.recordingTime = 0;
      this.marks = [];
      this.recordingInterval = setInterval(() => {
        if (!this.isPaused) {
          this.recordingTime++;
          this.overlay?.querySelectorAll('.rec-time').forEach((el) => { el.textContent = this.formatTime(this.recordingTime); });
          this.paintMonitor();
        }
      }, 1000);
      this.rerender();
    } catch (err) {
      console.error('Recording failed:', err);
      this.counting = null;
      this.stopAllStreams();
      this.isRecording = false;
      this.prompterRunning = false;
      this.syncWakeLock();
      const need = [...(this.usesCamera() ? ['camera'] : []), ...(this.micEnabled || this.recordingType === 'audio' ? ['microphone'] : [])];
      // A refused screen share is also NotAllowedError: only explain the camera/mic when they are
      // actually blocked, missing or busy.
      const perms = need.length ? await mediaPermissions() : {};
      const blocked = need.some((n) => perms[n] === 'denied');
      const help = need.length && (blocked || err?.name !== 'NotAllowedError') ? permissionMessage({ need, perms, err }) : '';
      if (help) this.watchPermissions();
      this.notice = help || (err?.name === 'NotAllowedError'
        ? 'Permission was denied. Allow screen, camera and microphone access to record.'
        : `Recording could not start: ${err?.message || err}`);
      this.rerender();
    } finally {
      this.starting = false;
    }
  }

  // The floating recording controls (src/lib/recorder/monitorWindow.js). One floating window per tab, so opening these
  // closes the floating script, and the other way round.
  async toggleMonitorWindow() {
    if (this.monitorWin) { this.closeMonitorWindow(); this.rerender(); return; }
    if (this.pipWin) this.closePrompterWindow();
    const opened = await openMonitorWindow({ onStop: () => this.stopRecording(), onPause: () => this.pauseRecording(), onResume: () => this.resumeRecording() });
    if (!opened) return;
    this.monitorWin = opened.win; this.monitor = opened.monitor;
    opened.win.addEventListener('pagehide', () => { this.monitorWin = null; this.monitor = null; if (!this.destroyed) this.rerender(); });
    this.paintMonitor();
    this.rerender();
  }

  closeMonitorWindow() {
    try { this.monitorWin?.close(); } catch { /* gone */ }
    this.monitorWin = null; this.monitor = null;
  }

  paintMonitor(level = this.lastLevel || 0, clipped = this.lastClipped || false) {
    this.lastLevel = level; this.lastClipped = clipped;
    this.monitor?.update({ seconds: this.recordingTime || 0, level, clipped, paused: !!this.isPaused });
  }

  pauseRecording() {
    if (!this.session || this.isPaused) return;
    this.session.pause();
    this.isPaused = true;
    this.activeMs += performance.now() - (this.activeSince ?? performance.now());
    this.activeSince = null;
    this.prompterClock.pause();
    this.prompterRunning = false;
    this.paintMonitor();
    this.rerender();
  }

  resumeRecording() {
    if (!this.session || !this.isPaused) return;
    this.session.resume();
    this.isPaused = false;
    this.activeSince = performance.now();
    this.prompterClock.start();
    this.prompterRunning = true;
    this.paintMonitor();
    this.rerender();
  }

  async stopRecording() {
    if (!this.session || this.stopping) return;
    this.stopping = true;
    this.closeMonitorWindow();
    this.stopFollowing();
    if (this.spotlightOn()) this.spotlights[this.spotlights.length - 1].end = this.takeSeconds();
    this.takeLength = this.takeSeconds();
    this.trim = { start: 0, end: null };
    this.prompterClock.pause();
    this.prompterRunning = false;
    clearInterval(this.recordingInterval);
    const session = this.session;
    this.releaseWake?.(); // the take is over: the screen may sleep again
    this.releaseWake = null;
    this.releaseMeter();
    this.isRecording = false;
    this.updateBody(this.renderBody()); // "Saving your take…"
    try {
      const result = await session.stop();
      this.stopAllStreams();
      const { takeBlobs, releaseTakes } = await import('../../lib/recorder/session.js');
      const blobs = await takeBlobs(result);
      await releaseTakes(result);
      if (this.recordingType === 'both') {
        this.trackBlobs = { screen: blobs.display, camera: blobs.webcam };
        await this.combineBoth(result);
      } else {
        this.trackBlobs = {};
        this.recordedBlob = blobs.audio || blobs.webcam || blobs.display || null;
      }
      // MediaRecorder leaves the length out of WebM files: write it in, so a downloaded take seeks
      // and shows its length everywhere (unchanged for MP4 or a file that cannot be patched safely).
      if (this.recordedBlob) {
        const { withWebmDuration } = await import('../../lib/recorder/webmDuration.js');
        this.recordedBlob = await withWebmDuration(this.recordedBlob, (this.recordingTime || 0) * 1000);
      }
    } catch (err) {
      console.error('Stopping the recording failed:', err);
      this.notice = `The recording could not be saved: ${err?.message || err}`;
      this.stopAllStreams();
    } finally {
      this.session = null;
      this.stopping = false;
      this.previewUrl = null;
      if (!this.destroyed) this.rerender();
    }
  }

  // One video from the two Both files. If the browser cannot render it, keep the camera file and say so.
  async combineBoth(result) {
    this.combining = true;
    this.notice = 'Combining screen and camera…';
    this.updateBody(this.renderBody());
    try {
      const { composeBoth } = await import('../../lib/recorder/composeBoth.jsx');
      const seconds = (result.endDate - result.startDate) / 1000;
      const { screen, camera } = this.trackBlobs;
      const out = await composeBoth({
        screen,
        camera,
        shape: this.camShape,
        layout: this.camLayout,
        spotlights: this.spotlights,
        seconds,
        onProgress: (p) => {
          const el = this.overlay?.querySelector('.recorder-notice');
          if (el) el.textContent = `Combining screen and camera… ${Math.round(p * 100)}%`;
        },
      });
      this.recordedBlob = out.blob;
      this.notice = '';
    } catch (err) {
      console.error('Combining failed:', err);
      // The microphone is on the camera file, so that one is the usable video on its own.
      this.recordedBlob = this.trackBlobs.camera;
      this.notice = `${err?.message || 'Screen and camera could not be combined.'} The camera recording (with your voice) is used; the screen file is kept separately.`;
    } finally {
      this.combining = false;
    }
  }

  stopAllStreams() {
    this.liveCam = null;
    this.levelerStops?.forEach((f) => f());
    this.levelerStops = [];
    this.rnnoiseStops?.forEach((f) => f());
    this.rnnoiseStops = [];
    this.gainStops?.forEach((f) => f());
    this.gainStops = [];
    this.stopCheckpointEvents?.(); this.stopCheckpointEvents = null;
    this.sessionLock?.release(); this.sessionLock = null;
    this.annotator?.stop();
    this.annotator = null;
    [...(this.liveStreams || []), ...(this.extraStreams || []), this.webcamStream].forEach((s) => {
      if (!s) return;
      s.getTracks().forEach(track => track.stop());
      s.sourceTracks?.forEach((t) => t.stop());
      s.stopMix?.();
    });
    this.liveStreams = [];
    this.extraStreams = [];
    this.webcamStream = null;
  }

  // Closing the modal mid-take (or after a preview) must release camera, mic and
  // screen capture, otherwise the browser's recording indicators stay on.
  destroy() {
    if (this.fxVideoUrl) { try { URL.revokeObjectURL(this.fxVideoUrl); } catch { /* already gone */ } this.fxVideoUrl = null; }
    this.destroyed = true;
    this.assist?.stop(); this.assist = null;
    this.gazeCoach?.reset(); this.gazeCoach = null; this.gazeView = null;
    if (this.gaze.on || this.coachOn) import('../../lib/outreach/vision/loader.js').then(({ vision }) => vision.close('face', 'VIDEO')).catch(() => {});
    this.cancelTranscribe();
    this.reviewTranscript = null;
    this.unmountReviewViewer();
    this.closeMonitorWindow();
    this.counting?.cancel();
    clearInterval(this.recordingInterval);
    this.releaseWake?.();
    this.releaseWake = null;
    this.stopPermWatch?.();
    this.stopPermWatch = null;
    if (this.onDeviceChange) navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDeviceChange);
    try { this.pipWin?.close(); } catch { /* gone */ }
    this.pipWin = null;
    this.prompterClock.reset();
    this.stopFollowing();
    this.releaseMeter();
    this.releaseChosenDisplay();
    const session = this.session;
    this.session = null;
    if (session) {
      session.stop()
        .then(async (result) => (await import('../../lib/recorder/session.js')).releaseTakes(result))
        .catch(() => {});
    }
    this.stopAllStreams();
    if (this.recovery && !this.recoveryHandedOff) this.dropRecovery(); // closed on purpose; a crash never gets here, which is what recovery is for
    this.previewFx?.stop();
    this.previewFx = null;
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
    if (this.micTestUrl) { URL.revokeObjectURL(this.micTestUrl); this.micTestUrl = null; } if (this.micTestRawUrl) { URL.revokeObjectURL(this.micTestRawUrl); this.micTestRawUrl = null; }
    super.destroy();
  }

  // The keeper of each recorded file's pieces (see recovery above).
  recoveryJournal() {
    this.recoveryJournals = [];
    return {
      open: async (info) => {
        const m = await import('../../lib/outreach/recordingRecovery.js');
        const j = await m.openJournal({ ...info, onProblem: (p) => this.onRecoveryProblem(p) });
        this.recoveryJournals.push(j);
        return j;
      },
    };
  }

  // Out of room: keep what is recorded and say so, instead of failing silently. Other problems only lose the recovery copy.
  onRecoveryProblem(p) {
    if (this.destroyed) return;
    if (p.kind === 'low-storage' && this.isRecording) {
      this.stopRecording().then(() => { this.notice = p.text; this.rerender(); });
      return;
    }
    this.notice = p.kind === 'low-storage' ? p.text : `${p.text} The recording itself goes on.`;
    this.rerender();
  }

  /** The take was used elsewhere or thrown away: the recovery copy is no longer needed. */
  async dropRecovery() {
    const js = this.recoveryJournals; this.recoveryJournals = [];
    await Promise.all(js.map((j) => j.discard().catch(() => {})));
  }

  // Retake: back to the camera, ready to record again.
  discardRecording() {
    if (this.recovery) this.dropRecovery();
    this.cancelTranscribe();
    this.reviewTranscript = null;
    this.transcribeStatus = '';
    this.recordedBlob = null;
    this.trackBlobs = {};
    this.trim = { start: 0, end: null };
    this.takeLength = 0;
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
    this.recordingTime = 0;
    this.notice = '';
    this.rerender();
  }

  // --- Trim -------------------------------------------------------------------------------------
  setTrim(patch) {
    const len = this.takeLength || this.recordingTime || 0;
    let start = 'start' in patch ? patch.start : this.trim.start;
    let end = 'end' in patch ? patch.end : (this.trim.end ?? len);
    const gap = Math.min(0.5, len / 4);
    if ('start' in patch) start = Math.max(0, Math.min(start, end - gap));
    if ('end' in patch) end = Math.min(len, Math.max(end, start + gap));
    this.trim = { start, end: end >= len - 0.05 ? null : end };
    const s = this.overlay?.querySelector('[data-trim-start]');
    const e = this.overlay?.querySelector('[data-trim-end]');
    if (s && Number(s.value) !== start) s.value = String(start);
    if (e && Number(e.value) !== end) e.value = String(end);
    const kept = this.overlay?.querySelector('[data-trim-kept]');
    if (kept && len) { kept.style.left = `${(start / len) * 100}%`; kept.style.width = `${((end - start) / len) * 100}%`; }
    const label = this.overlay?.querySelector('[data-trim-label]');
    if (label) label.textContent = `${this.formatTime(Math.round(start))} – ${this.formatTime(Math.round(end))}`;
  }

  /** The marks made while recording, moved to match a trimmed take and dropped when they fall outside it. */
  takeMarks() {
    const from = this.isTrimmed() ? this.trim.start : 0;
    const to = this.isTrimmed() ? this.trimmedSeconds() + from : Infinity;
    return (this.marks || []).filter((m) => m.t >= from && m.t <= to).map((m) => ({ kind: m.kind, t: Math.max(0, Math.round((m.t - from) * 10) / 10) }));
  }

  isTrimmed() { return this.trim.start > 0.05 || this.trim.end != null; }

  // The take as it will be used: cut to the trim handles when they were moved.
  async finalBlob() {
    if (!this.isTrimmed() || !this.recordedBlob) return this.recordedBlob;
    this.trimming = true;
    this.notice = 'Trimming…';
    this.rerender();
    try {
      const { trimTake } = await import('../../lib/recorder/convert.js');
      const out = await trimTake(this.recordedBlob, {
        start: this.trim.start,
        end: this.trim.end ?? undefined,
        onProgress: (p) => { const el = this.overlay?.querySelector('.recorder-notice'); if (el) el.textContent = `Trimming… ${Math.round(p * 100)}%`; },
      });
      this.notice = '';
      return out;
    } finally {
      this.trimming = false;
    }
  }

  trimmedSeconds() {
    const len = this.takeLength || this.recordingTime || 0;
    return Math.max(0, (this.trim.end ?? len) - this.trim.start);
  }

  async saveRecording() {
    if (!this.recordedBlob) return;
    let blob;
    try { blob = await this.finalBlob(); } catch (err) {
      this.notice = `This take could not be trimmed: ${err?.message || err}. Move the handles back to download the full take.`;
      this.rerender();
      return;
    }
    const ext = /mp4/.test(blob.type) ? (/^audio/.test(blob.type) ? 'm4a' : 'mp4') : 'webm';
    // Where the browser has the File System Access picker (Chrome, Edge) the person picks the place and the bytes are streamed to the file; else a normal download.
    const { saveBlobToDevice } = await import('../../lib/recorder/saveFile.js');
    try {
      const how = await saveBlobToDevice(blob, `recording-${Date.now()}.${ext}`);
      if (how === 'picker') this.notice = 'Saved to the place you chose.';
    } catch (err) {
      // The write failed part-way: nothing was left at the chosen place and the take is still here to save again.
      this.notice = `The take could not be saved: ${err?.message || err}. It is still here, so you can try again.`;
    }
    this.rerender();
  }

  async useRecording() {
    if (!this.recordedBlob || this.trimming) return;
    let blob;
    try { blob = await this.finalBlob(); } catch (err) {
      this.notice = `This take could not be trimmed: ${err?.message || err}. Move the handles back to use the full take.`;
      this.rerender();
      return;
    }
    const labels = { screen: 'Screen recording', camera: 'Camera recording', both: 'Screen + camera recording', audio: 'Audio recording' };
    this.onConfirm({
      action: 'recordingComplete',
      name: labels[this.recordingType] || 'Recording',
      blob,
      duration: this.isTrimmed() ? Math.round(this.trimmedSeconds()) : this.recordingTime,
      type: this.recordingType,
      quality: this.selectedQuality,
      hasAudio: this.hasAudio,
      // Parts marked by gesture while recording (seconds into the finished video), if any.
      marks: this.takeMarks(),
      // Present only for Both: the untouched screen and camera files.
      tracks: { ...this.trackBlobs },
      // The studio deletes the recovery copy once it has saved the take; until then a failed save can still be recovered.
      recoveryIds: this.recovery ? this.recoveryJournals.map((j) => j.id) : [],
    });
    this.recoveryHandedOff = this.recovery;
    this.close();
  }
}

function readCountdown() {
  try {
    const v = globalThis.localStorage?.getItem(COUNTDOWN_KEY);
    return v == null ? 3 : Math.max(0, Math.min(10, Number(v) || 0));
  } catch { return 3; }
}

export default RecorderModal;
