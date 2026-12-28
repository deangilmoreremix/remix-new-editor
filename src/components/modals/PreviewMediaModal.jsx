import { BaseModal } from './BaseModal.jsx';
import { addVideoErrorRecovery } from '../../lib/videoPlayer.js';
import {
  PLAYBACK_SPEEDS, ASPECT_OPTIONS, clamp, formatTime, progressPercent, timeFromPointer,
  validateRange, loopSeekTarget, describeMetadata, aspectCss, describeMediaError,
  escapeAttr, isEditableTarget, loadPrefs, savePrefs, clearPrefs, parseTimestamp,
} from '../../lib/playback/playbackCore.js';
import {
  mediaKeyFromUrl, loadMarks, addBookmark, renameBookmark, deleteBookmark, saveResume, clearResume,
  shouldOfferResume, markerPercents, clearAllHistory,
} from '../../lib/playback/bookmarks.js';
import { createThumbnailProvider } from '../../lib/playback/thumbnails.js';
import {
  captureVideoFrame, captureFileName, copyImageToClipboard, canCopyImage, downloadBlob, CaptureError,
} from '../../lib/playback/capture.js';
import { timestampUrl } from '../../lib/playback/playbackCore.js';
import { gifFromVideo, gifFileName, GifError } from '../../lib/playback/gifPreview.js';
import {
  parseSubtitles, cueAt, captionCss, normalizeCaptionStyle, CAPTION_COLORS, MAX_SUBTITLE_BYTES, trackLabel,
  loadCaptionPrefs, saveCaptionPrefs, clearCaptionPrefs,
} from '../../lib/playback/captions.js';
import { createTapDetector } from '../../lib/playback/gestures.js';
import { attachMediaSession } from '../../lib/playback/mediaSession.js';
import { SHORTCUTS, filterShortcuts } from '../../lib/playback/shortcuts.js';
import { AUDIO_PRESETS, VOLUME_PRESETS, resolveAudio, canProcessAudio, levelFromSamples } from '../../lib/playback/audioPresets.js';
import { nearestCorner, cornerPosition, clampPosition, clampMiniWidth } from '../../lib/playback/miniPlayer.js';
import { normalizeChapters, activeChapterIndex, previousChapterIndex, nextChapterIndex, searchChapters } from '../../lib/playback/chapters.js';
import { cleanTranscript, clock } from '../../lib/outreach/transcript.js';
import { searchLines, highlightPieces } from '../../lib/outreach/transcriptSearch.js';

import {
  PICTURE_PRESETS, PICTURE_CONTROLS, ZOOM_STEPS, normalizePicture, normalizeView, buildFilter, buildTransform,
  isPictureDefault, activePictureCount, matchingPreset, nextZoomStep, actualSizeZoom, pinchZoom, clampPan,
  loadPicture, savePicture, clearPicture,
} from '../../lib/playback/viewAdjust.js';

const SEARCH_LIMIT = 200; // transcript search results shown (the count label says "200+" when capped)
const SKIP_SECONDS = 10;
const ARROW_SECONDS = 5;
const clerkUserId = () => { try { return globalThis.window?.Clerk?.user?.id || null; } catch { return null; } };

/**
 * Media preview with custom controls.
 *
 * Rendering contract: renderBody() runs once. Every later state change patches
 * the specific node it affects, so the <video>/<audio> element is never
 * recreated (no reloads, no lost position/speed/volume/fullscreen/PiP) and
 * listeners are registered exactly once per overlay.
 */
export class PreviewMediaModal extends BaseModal {
  constructor(options = {}) {
    super({ title: 'Media Preview', size: 'full', showFooter: false, ...options });

    this.mediaUrl = options.mediaUrl || '';
    this.mediaType = options.mediaType || 'video';
    this.userId = options.userId ?? clerkUserId();
    this.embedded = !!options.embedded; // mounted inside another component instead of opening as a modal
    this.compact = !!options.compact;   // smaller chrome for narrow spaces (no file name or info row)
    this.poster = options.poster || '';
    this.mediaClass = String(options.mediaClass || '').replace(/[^\w\s-]/g, ''); // lets a host keep finding the element by its own class
    // A throwaway blob: URL (a fresh recording) has no 'same video next time', so nothing is remembered for it.
    this.remember = options.remember !== false && !/^blob:/i.test(this.mediaUrl);
    this.showActions = options.showActions !== false; // hosts that only play (no Add/Use) hide the footer buttons
    this.autoplay = !!options.autoplay;

    const prefs = loadPrefs(this.userId);
    this.volume = options.volume ?? prefs.volume ?? 100;
    this.isMuted = options.isMuted ?? prefs.muted ?? false;
    this.playbackSpeed = options.playbackSpeed ?? prefs.speed ?? 1;

    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = 0;
    this.loopEnabled = !!options.loop;
    this.showWaveform = false;
    this.aspectRatio = 'Auto';
    this.section = { start: null, end: null, enabled: false };

    // Viewing-only adjustments: never saved to the project or applied to exports.
    const savedPicture = loadPicture(this.userId);
    // Navigation state. mediaKey is an app-supplied stable id, else a hash of origin+path (never the URL itself).
    this.mediaKey = options.mediaKey || mediaKeyFromUrl(this.mediaUrl);
    this.shareUrl = options.shareUrl || null; // only set by callers whose destination supports ?t=
    this.onUseFrame = typeof options.onUseFrame === 'function' ? options.onUseFrame : null;
    // Optional project data handed in by the host app (chapters and transcript are reused, never generated here).
    this.chapters = normalizeChapters(options.chapters);
    this.transcript = cleanTranscript(options.transcript);
    this.transcriptLang = this.transcript?.lang || '';
    this.uiMode = prefs.view === 'advanced' ? 'advanced' : 'simple'; // Simple is the default; Advanced reveals the extra tools
    this.ambient = false;
    this.audioPreset = 'off';
    this.balance = 0;
    this.loudness = 1;
    this.minimized = false;
    this.miniCorner = prefs.miniCorner || 'br';
    this.miniWidth = prefs.miniWidth || 320;
    this.frameRate = null;
    this._lastResumeSave = 0;
    // Playback-only captions (optional SRT/VTT chosen by the viewer). Never touches the project or exports.
    const capPrefs = loadCaptionPrefs(this.userId);
    this.captionStyle = capPrefs.style;
    this.captionsOn = capPrefs.enabled;
    this.captionLang = capPrefs.lang;
    this.tracks = [];
    this.activeTrack = null;
    this._lastCue = undefined;
    this.taps = createTapDetector();
    this.rememberPicture = !!savedPicture;
    this.picture = normalizePicture(savedPicture);
    this.view = normalizeView({});
    this.compare = false;
    this.box = { width: 0, height: 0 };
    this._pointers = new Map();

    this._boundOverlay = null; // overlay we already attached listeners to
    this._scrubbing = false;
    this._raf = 0;
    this._wavesurfer = null;
  }

  /* ---------------- markup (rendered once) ---------------- */

  renderBody() {
    const url = escapeAttr(this.mediaUrl);
    const isVideo = this.mediaType === 'video';
    const isAudio = this.mediaType === 'audio';
    const isImage = !isVideo && !isAudio;
    const speeds = PLAYBACK_SPEEDS.map((s) => `<button type="button" class="pm-menu-item" role="menuitemradio" data-speed="${s}" aria-checked="${s === this.playbackSpeed}">${s}x</button>`).join('');
    const aspects = ASPECT_OPTIONS.map((a) => `<button type="button" class="pm-menu-item" role="menuitemradio" data-aspect="${a}" aria-checked="${a === this.aspectRatio}">${a}</button>`).join('');

    return `
      <div class="previewmedia-container pm-root ${this.uiMode === 'advanced' ? '' : 'pm-simple'} ${this.compact ? 'pm-compact' : ''}">
        <div class="previewmedia-header">
          <div class="media-info">
            <span class="media-type-badge">${escapeAttr(this.mediaType.toUpperCase())}</span>
            <span class="media-name">${escapeAttr(this.getFileName())}</span>
          </div>
          <div class="header-controls">
            <button type="button" class="control-btn" data-action="loop" aria-label="Loop whole video" aria-pressed="false" title="Loop whole video">🔁</button>
            ${isVideo ? `<button type="button" class="control-btn pm-tool" data-panel="picture" aria-expanded="false" aria-controls="pm-panel-picture" title="Improve Picture">🎨 <span class="pm-tool-label">Improve Picture</span><span class="pm-badge" hidden></span></button>
            <button type="button" class="control-btn pm-tool" data-adv data-panel="audio" aria-expanded="false" aria-controls="pm-panel-audio" title="Sound">🎧 <span class="pm-tool-label">Sound</span></button>
            ${this.chapters.length || this.transcript ? '<button type="button" class="control-btn pm-tool" data-panel="contents" aria-expanded="false" aria-controls="pm-panel-contents" title="Chapters and transcript">📑 <span class="pm-tool-label">Chapters</span></button>' : ''}
            <button type="button" class="control-btn pm-tool" data-panel="info" aria-expanded="false" aria-controls="pm-panel-info" title="Playback information and shortcuts">ℹ️ <span class="pm-tool-label">Info</span></button>
            <button type="button" class="control-btn" data-action="mini" aria-label="Mini player" title="Keep watching in a small floating player">🗗</button>
            ${isVideo ? `<button type="button" class="control-btn" data-action="ui-mode" aria-pressed="${this.uiMode === 'advanced'}" title="${this.uiMode === 'advanced' ? 'Simple view' : 'Advanced view: navigation, capture, sound and loop tools'}">${this.uiMode === 'advanced' ? 'Simple' : 'Advanced'}</button>` : ''}
            <button type="button" class="control-btn pm-tool" data-panel="captions" aria-expanded="false" aria-controls="pm-panel-captions" title="Captions">💬 <span class="pm-tool-label">Captions</span></button>
            <button type="button" class="control-btn pm-tool" data-adv data-panel="navigate" aria-expanded="false" aria-controls="pm-panel-navigate" title="Navigate Video">🔖 <span class="pm-tool-label">Navigate</span></button>
            <button type="button" class="control-btn pm-tool" data-adv data-panel="capture" aria-expanded="false" aria-controls="pm-panel-capture" title="Capture &amp; Share">📸 <span class="pm-tool-label">Capture &amp; Share</span></button>
            <button type="button" class="control-btn pm-tool" data-panel="view" aria-expanded="false" aria-controls="pm-panel-view" title="Zoom &amp; View">🔍 <span class="pm-tool-label">Zoom &amp; View</span></button>` : ''}
            ${isVideo ? '<button type="button" class="control-btn" data-action="pip" aria-label="Picture in picture" title="Picture in picture">⊟</button>' : ''}
            <button type="button" class="control-btn" data-action="fullscreen" aria-label="Fullscreen" title="Fullscreen (F)">⛶</button>
          </div>
        </div>

        <div class="pm-status" role="status" aria-live="polite" hidden></div>
        <div class="pm-resume" role="group" aria-label="Continue watching" hidden>
          <span class="pm-resume-text"></span>
          <button type="button" class="modal-btn modal-btn-primary" data-resume="continue">Continue</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-resume="restart">Start over</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-resume="dismiss" aria-label="Dismiss">✕</button>
        </div>

        <div class="previewmedia-viewport">
          <div class="viewport-wrapper" style="aspect-ratio: ${aspectCss(this.aspectRatio)};">
            ${isVideo && this.mediaUrl ? '<canvas class="pm-ambient" width="64" height="36" aria-hidden="true" hidden></canvas>' : ''}
            ${!this.mediaUrl ? '<div class="media-placeholder"><span>No media loaded</span></div>'
              : isVideo ? `<video class="media-video media-el ${this.mediaClass}" src="${url}" ${this.poster ? `poster="${escapeAttr(this.poster)}"` : ''} playsinline preload="metadata" tabindex="-1">Your browser does not support video playback.</video>
                <div class="pm-caption" aria-live="off" hidden></div>
                <div class="pm-ripple" aria-hidden="true" hidden></div>`
              : isAudio ? `<div class="audio-visualizer"><div class="audio-icon">🎵</div><audio class="media-el" src="${url}" preload="metadata"></audio></div>`
              : `<img class="media-image" src="${url}" alt="Preview" />`}
          </div>
          ${!isImage && this.mediaUrl ? '<div class="pm-waveform" hidden aria-label="Audio waveform"></div>' : ''}
        </div>

        ${isImage ? '' : `
        <div class="previewmedia-controls">
          <div class="timeline-scrubber">
            <div class="scrubber-track" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" aria-valuetext="0:00 of 0:00">
              <div class="pm-section" hidden><span class="pm-handle" data-adv data-handle="start" role="slider" tabindex="0" aria-label="Loop start"></span><span class="pm-handle" data-adv data-handle="end" role="slider" tabindex="0" aria-label="Loop end"></span></div>
              <div class="pm-markers" aria-hidden="true"></div>
              <div class="pm-hover" hidden><canvas class="pm-hover-thumb" width="160" height="90" hidden></canvas><span class="pm-hover-time">0:00</span></div>
              <div class="scrubber-progress"></div>
              <div class="scrubber-handle"></div>
            </div>
            <div class="time-display">
              <span class="current-time">0:00</span><span class="time-separator">/</span><span class="total-time">0:00</span>
            </div>
          </div>

          <div class="control-bar">
            <div class="control-group main-controls">
              <button type="button" class="control-btn skip-btn" data-action="skip-back" aria-label="Back ${SKIP_SECONDS} seconds" title="Back ${SKIP_SECONDS}s (J)">⏪</button>
              <button type="button" class="control-btn play-btn" data-action="play-pause" aria-label="Play" title="Play / pause (Space)">▶</button>
              <button type="button" class="control-btn skip-btn" data-action="skip-forward" aria-label="Forward ${SKIP_SECONDS} seconds" title="Forward ${SKIP_SECONDS}s (L)">⏩</button>
            </div>

            <div class="control-group volume-controls">
              <button type="button" class="control-btn volume-btn" data-action="toggle-mute" aria-label="Mute" title="Mute (M)">🔊</button>
              <input type="range" class="volume-input" min="0" max="100" value="${this.isMuted ? 0 : this.volume}" aria-label="Volume" />
              <span class="volume-value">${this.isMuted ? 0 : this.volume}%</span>
            </div>

            <div class="control-group playback-controls">
              <div class="pm-menu-wrap">
                <button type="button" class="speed-btn" data-menu="speed" aria-haspopup="menu" aria-expanded="false" title="Playback speed">${this.playbackSpeed}x</button>
                <div class="pm-menu" data-menu-for="speed" role="menu" hidden>${speeds}</div>
              </div>
              <div class="pm-menu-wrap">
                <button type="button" class="aspect-btn" data-menu="aspect" aria-haspopup="menu" aria-expanded="false" title="Change frame shape">${this.aspectRatio}</button>
                <div class="pm-menu" data-menu-for="aspect" role="menu" hidden>${aspects}</div>
              </div>
              ${isVideo ? '<button type="button" class="control-btn" data-action="toggle-captions" aria-pressed="false" aria-label="Captions" title="Captions (C)" hidden>CC</button>' : ''}
              <button type="button" class="control-btn" data-action="toggle-waveform" aria-label="Show waveform" aria-pressed="false" title="Show waveform">∿</button>
            </div>
          </div>

          <div class="pm-section-bar" data-adv>
            <span class="pm-section-label">Loop section</span>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-start">Set start</button>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-end">Set end</button>
            <label class="pm-check">Start <input class="pm-time-input" data-section-input="start" placeholder="0:00" size="7" aria-label="Loop start time" /></label>
            <label class="pm-check">End <input class="pm-time-input" data-section-input="end" placeholder="0:00" size="7" aria-label="Loop end time" /></label>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-toggle" aria-pressed="false" disabled>Loop section</button>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-replay" disabled>Replay section</button>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-clear" disabled>Clear</button>
            <span class="pm-section-readout" aria-live="polite"></span>
          </div>
        </div>`}

        ${isVideo && this.mediaUrl ? this.renderPanels() : ''}

        <div class="previewmedia-info">
          <div class="info-section"><span class="info-label">Duration</span><span class="info-value" data-info="duration">Not Available</span></div>
          <div class="info-section"><span class="info-label">Resolution</span><span class="info-value" data-info="resolution">Not Available</span></div>
          <div class="info-section"><span class="info-label">Frame Rate</span><span class="info-value" data-info="frameRate">Not Available</span></div>
        </div>
      </div>

      ${this.embedded ? '' : `<div class="modal-footer previewmedia-footer">
        <div class="footer-left">
          ${this.showActions ? '<button type="button" class="modal-btn modal-btn-secondary" data-action="add-to-timeline">Add to Timeline</button>' : ''}
        </div>
        <div class="footer-right">
          <button type="button" class="modal-btn modal-btn-secondary modal-cancel">Close</button>
          ${this.showActions ? '<button type="button" class="modal-btn modal-btn-primary" data-action="use-media">Use Media</button>' : ''}
        </div>
      </div>`}
    `;
  }

  renderPanels() {
    const presets = Object.entries(PICTURE_PRESETS).map(([id, p]) => `<button type="button" class="pm-chip" data-picture-preset="${id}" aria-pressed="false">${escapeAttr(p.label)}</button>`).join('');
    const sliders = PICTURE_CONTROLS.map((c) => `
      <label class="pm-slider"><span class="pm-slider-name">${c.label}</span>
        <input type="range" min="${c.min}" max="${c.max}" step="${c.key === 'blur' ? 0.5 : 1}" value="${this.picture[c.key]}" data-picture-key="${c.key}" aria-label="${c.label}" />
        <output data-picture-out="${c.key}">${this.picture[c.key]}${c.unit}</output>
        <button type="button" class="pm-reset-one" data-picture-reset="${c.key}" aria-label="Reset ${c.label}" title="Reset ${c.label}">↺</button>
      </label>`).join('');
    const zooms = ZOOM_STEPS.map((z) => `<button type="button" class="pm-chip" data-zoom="${z}" aria-pressed="false">${Math.round(z * 100)}%</button>`).join('');
    return `
      <div class="pm-panel" id="pm-panel-picture" data-panel-body="picture" hidden>
        <p class="pm-note">Viewing adjustments only. Your original video and exports are not changed.</p>
        <div class="pm-chips" role="group" aria-label="Picture presets">${presets}</div>
        <div class="pm-sliders">${sliders}</div>
        <div class="pm-row">
          <button type="button" class="modal-btn modal-btn-secondary" data-picture-compare aria-pressed="false">Compare with original</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-picture-reset-all>Reset all</button>
          <label class="pm-check"><input type="checkbox" data-picture-remember ${this.rememberPicture ? 'checked' : ''} /> Remember my picture settings</label>
        </div>
      </div>
      <div class="pm-panel" id="pm-panel-audio" data-adv data-panel-body="audio" hidden>
        <p class="pm-note">Listening adjustments for you only. The video's audio file is never changed. Not available for videos hosted on another site that doesn't allow it.</p>
        <div class="pm-chips" role="group" aria-label="Sound presets">
          ${Object.entries(AUDIO_PRESETS).map(([id, p]) => `<button type="button" class="pm-chip" data-audio-preset="${id}" aria-pressed="${id === 'off'}">${escapeAttr(p.label)}</button>`).join('')}
        </div>
        <div class="pm-sliders">
          <label class="pm-slider"><span class="pm-slider-name">Balance</span><input type="range" min="-100" max="100" step="5" value="0" data-audio-balance aria-label="Stereo balance" /><output data-audio-balance-out>Center</output><span></span></label>
          <label class="pm-slider"><span class="pm-slider-name">Loudness</span><input type="range" min="50" max="150" step="5" value="100" data-audio-loudness aria-label="Loudness" /><output data-audio-loudness-out>100%</output><span></span></label>
        </div>
        <div class="pm-row" role="group" aria-label="Volume presets">
          <span class="pm-note">Volume</span>
          ${VOLUME_PRESETS.map((v) => `<button type="button" class="pm-chip" data-volume-preset="${v}">${v === 0 ? 'Mute' : `${v}%`}</button>`).join('')}
          <label class="pm-check"><input type="checkbox" data-audio-meter /> Level meter</label>
          <span class="pm-meter" hidden><span class="pm-meter-fill"></span></span>
        </div>
      </div>
      <div class="pm-panel" id="pm-panel-info" data-panel-body="info" hidden>
        <div class="pm-row"><input type="search" class="pm-search" data-shortcut-q placeholder="Search keyboard shortcuts" aria-label="Search keyboard shortcuts" /></div>
        <ul class="pm-shortcuts" aria-label="Keyboard shortcuts"></ul>
        <div class="pm-row">
          <button type="button" class="pm-chip" data-reset="playback">Reset playback preferences</button>
          <button type="button" class="pm-chip" data-reset="picture">Reset picture preferences</button>
          <button type="button" class="pm-chip" data-reset="history">Clear saved viewing history</button>
        </div>
        <p class="pm-note">Preferences, bookmarks and resume points are stored in this browser only, for your account.</p>
      </div>
      <div class="pm-panel" id="pm-panel-contents" data-panel-body="contents" hidden>
        <div class="pm-row">
          <button type="button" class="pm-chip" data-chapter-step="-1">⏮ Previous chapter</button>
          <button type="button" class="pm-chip" data-chapter-step="1">Next chapter ⏭</button>
          <input type="search" class="pm-search" data-chapter-q placeholder="Search chapters" aria-label="Search chapters" />
        </div>
        <ol class="pm-chapters" aria-label="Chapters"></ol>
        <div class="pm-row">
          <input type="search" class="pm-search" data-transcript-q placeholder="Search the transcript" aria-label="Search the transcript" />
          <select data-transcript-lang aria-label="Transcript language" hidden></select>
          <button type="button" class="pm-chip" data-transcript-copy>Copy transcript</button>
          <span class="pm-note" data-transcript-count role="status" aria-live="polite"></span>
        </div>
        <ol class="pm-transcript" aria-label="Transcript"></ol>
      </div>
      <div class="pm-panel" id="pm-panel-captions" data-panel-body="captions" hidden>
        <p class="pm-note">Optional. Add an SRT or VTT subtitle file from your device to show captions while you watch. Captions already burned into a video can't be turned off here.</p>
        <div class="pm-row">
          <label class="modal-btn modal-btn-secondary pm-file">Add subtitle file<input type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" data-cap-file hidden /></label>
          <select data-cap-track aria-label="Caption language" hidden></select>
          <button type="button" class="pm-chip" data-cap-remove disabled>Remove subtitles</button>
        </div>
        <div class="pm-row" data-cap-options>
          <label class="pm-check"><input type="checkbox" data-cap-enabled checked /> Show captions</label>
          <label class="pm-check"><input type="checkbox" data-cap-hc /> High contrast</label>
          <span class="pm-note">Position</span>
          <button type="button" class="pm-chip" data-cap-pos="bottom" aria-pressed="true">Bottom</button>
          <button type="button" class="pm-chip" data-cap-pos="top" aria-pressed="false">Top</button>
        </div>
        <div class="pm-sliders">
          <label class="pm-slider"><span class="pm-slider-name">Text size</span><input type="range" min="60" max="220" step="10" data-cap-size aria-label="Caption text size" /><output data-cap-size-out></output><span></span></label>
          <label class="pm-slider"><span class="pm-slider-name">Background</span><input type="range" min="0" max="100" step="5" data-cap-opacity aria-label="Caption background opacity" /><output data-cap-opacity-out></output><span></span></label>
        </div>
        <div class="pm-row" role="group" aria-label="Caption text color">
          ${Object.keys(CAPTION_COLORS).map((c) => `<button type="button" class="pm-chip pm-swatch" data-cap-color="${c}" aria-pressed="false" aria-label="${c} text" style="background:${CAPTION_COLORS[c]}"></button>`).join('')}
          <button type="button" class="pm-chip" data-cap-bg="none" aria-pressed="false">No background</button>
          <button type="button" class="pm-chip" data-cap-bg="dark" aria-pressed="true">Dark</button>
          <button type="button" class="pm-chip" data-cap-bg="light" aria-pressed="false">Light</button>
          <button type="button" class="pm-chip" data-cap-reset>Reset appearance</button>
        </div>
      </div>
      <div class="pm-panel" id="pm-panel-navigate" data-adv data-panel-body="navigate" hidden>
        <div class="pm-row">
          <button type="button" class="modal-btn modal-btn-secondary" data-nav="add-bookmark" title="Bookmark this moment (B)">🔖 Bookmark this moment</button>
          <button type="button" class="pm-chip" data-nav="start">⏮ Start</button>
          <button type="button" class="pm-chip" data-nav="end">End ⏭</button>
          <button type="button" class="pm-chip" data-nav="prev-frame" disabled title="Frame stepping needs the video's frame rate">◀ Frame</button>
          <button type="button" class="pm-chip" data-nav="next-frame" disabled title="Frame stepping needs the video's frame rate">Frame ▶</button>
          <span class="pm-frame-readout" aria-live="polite"></span>
        </div>
        <p class="pm-note">Bookmarks are saved in this browser only, for your account.</p>
        <ul class="pm-bookmarks" aria-label="Bookmarks"></ul>
        <div class="pm-row"><button type="button" class="pm-chip" data-nav="clear-history">Clear saved bookmarks and resume point for this video</button></div>
      </div>
      <div class="pm-panel" id="pm-panel-capture" data-adv data-panel-body="capture" hidden>
        <p class="pm-note">Captures the source video frame at the current moment (no overlays or picture adjustments). Nothing is saved unless you choose to.</p>
        <div class="pm-row">
          <button type="button" class="modal-btn modal-btn-secondary" data-capture="copy">Copy frame</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-capture="png">Download PNG</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-capture="jpeg">Download JPEG</button>
          ${this.onUseFrame ? '<button type="button" class="modal-btn modal-btn-primary" data-capture="use">Use this frame</button>' : ''}
        </div>
        ${this.mediaType === 'video' ? `<div class="pm-row" data-gif-row>
          <button type="button" class="modal-btn modal-btn-secondary" data-capture="gif" title="Make a short animated GIF (up to 3 seconds) from here. It is made in your browser and saved only if you download it.">Make GIF (3 s from here)</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-capture="gif-cancel" hidden>Cancel GIF</button>
          <span class="pm-note" data-gif-status role="status" aria-live="polite"></span>
        </div>` : ''}
        <div class="pm-row">
          ${this.mediaUrl ? `<a class="modal-btn modal-btn-secondary" data-download href="${escapeAttr(this.mediaUrl)}" download rel="noopener" title="Save the original video file (your browser may open it instead if it is hosted elsewhere)">Download video</a>` : ''}
          <button type="button" class="modal-btn modal-btn-secondary" data-share="time">Copy timestamp</button>
          <button type="button" class="modal-btn modal-btn-secondary" data-share="link" ${this.shareUrl ? '' : 'disabled title="This video\'s page doesn\'t support links to a moment"'}>Copy link at this time</button>
          ${typeof navigator !== 'undefined' && navigator.share ? '<button type="button" class="modal-btn modal-btn-secondary" data-share="native">Share…</button>' : ''}
        </div>
      </div>
      <div class="pm-panel" id="pm-panel-view" data-panel-body="view" hidden>
        <p class="pm-note">Viewing only. Zoom, rotate and flip never change the video or exports. Drag to pan when zoomed; pinch on touch screens.</p>
        <div class="pm-row" role="group" aria-label="Fit">
          <button type="button" class="pm-chip" data-fit="contain" aria-pressed="true">Fit to screen</button>
          <button type="button" class="pm-chip" data-fit="cover" aria-pressed="false">Fill screen</button>
          <button type="button" class="pm-chip" data-view="actual">Actual size</button>
        </div>
        <div class="pm-row" role="group" aria-label="Zoom">
          <button type="button" class="pm-chip" data-view="zoom-out" aria-label="Zoom out">−</button>
          ${zooms}
          <button type="button" class="pm-chip" data-view="zoom-in" aria-label="Zoom in">+</button>
          <span class="pm-zoom-readout" aria-live="polite">100%</span>
        </div>
        <div class="pm-row" role="group" aria-label="Orientation">
          <button type="button" class="pm-chip" data-view="rotate-ccw">⟲ Rotate left</button>
          <button type="button" class="pm-chip" data-view="rotate-cw">⟳ Rotate right</button>
          <button type="button" class="pm-chip" data-view="flip-h" aria-pressed="false">⇋ Flip horizontal</button>
          <button type="button" class="pm-chip" data-view="flip-v" aria-pressed="false">⇅ Flip vertical</button>
        </div>
        <div class="pm-row">
          <button type="button" class="pm-chip" data-view="center">Center</button>
          <button type="button" class="pm-chip" data-view="reset">Reset view</button>
          <button type="button" class="pm-chip" data-mode="cinema" aria-pressed="false">Cinema mode</button>
          <button type="button" class="pm-chip" data-mode="focus" aria-pressed="false">Distraction-free</button>
          <button type="button" class="pm-chip" data-ambient aria-pressed="false">Ambient background</button>
        </div>
      </div>`;
  }

  getFileName() {
    if (!this.mediaUrl) return 'No file selected';
    try {
      const parts = new URL(this.mediaUrl, globalThis.location?.href).pathname.split('/');
      return decodeURIComponent(parts[parts.length - 1]) || 'Untitled';
    } catch {
      return 'Preview';
    }
  }

  /* ---------------- lifecycle ---------------- */

  // BaseModal calls this on open and again after every updateBody(). It is
  // idempotent: listeners attach once per overlay element.
  setupEventListeners() {
    super.setupEventListeners();
    if (!this.overlay || this._boundOverlay === this.overlay) return;
    this._boundOverlay = this.overlay;

    this.media = this.overlay.querySelector('.media-el');
    const root = this.overlay.querySelector('.pm-root');
    if (!root) return;

    root.addEventListener('click', (e) => this.onClick(e));
    // The Add / Use footer sits outside .pm-root, so it needs its own delegation (it used to be bound per button).
    this.overlay.querySelector('.previewmedia-footer')?.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('input', (e) => {
      if (e.target.classList.contains('volume-input')) this.setVolume(parseInt(e.target.value, 10));
      else if (e.target.matches?.('[data-audio-balance]')) this.setAudio({ balance: parseInt(e.target.value, 10) / 100 });
      else if (e.target.matches?.('[data-audio-loudness]')) this.setAudio({ loudness: parseInt(e.target.value, 10) / 100 });
      else if (e.target.matches?.('[data-shortcut-q]')) this.renderShortcuts(e.target.value);
      else if (e.target.matches?.('[data-chapter-q]')) this.renderChapters(e.target.value);
      else if (e.target.matches?.('[data-transcript-q]')) this.renderTranscript(e.target.value);
      else if (e.target.matches?.('[data-cap-size]')) this.setCaptionStyle({ size: parseInt(e.target.value, 10) });
      else if (e.target.matches?.('[data-cap-opacity]')) this.setCaptionStyle({ bgOpacity: parseInt(e.target.value, 10) });
      else if (e.target.dataset?.pictureKey) this.setPicture({ [e.target.dataset.pictureKey]: parseFloat(e.target.value) });
    });
    root.addEventListener('change', (e) => {
      const el = e.target;
      if (el.matches?.('[data-section-input]')) this.onSectionInput(el);
      else if (el.matches?.('[data-picture-remember]')) this.setRemember(el.checked);
      else if (el.matches?.('[data-audio-meter]')) this.setMeter(el.checked);
      else if (el.matches?.('[data-transcript-lang]')) { this.transcriptLang = el.value; this.renderTranscript(this.q('[data-transcript-q]')?.value || ''); }
      else if (el.matches?.('[data-cap-file]')) this.importSubtitles(el.files?.[0]).finally(() => { el.value = ''; });
      else if (el.matches?.('[data-cap-track]')) this.selectTrack(el.value);
      else if (el.matches?.('[data-cap-enabled]')) this.setCaptionsOn(el.checked);
      else if (el.matches?.('[data-cap-hc]')) this.setCaptionStyle({ highContrast: el.checked });
    });
    root.addEventListener('keydown', (e) => {
      if (!e.target.matches?.('[data-bm-input]')) return;
      if (e.key === 'Enter') { renameBookmark(this.userId, this.mediaKey, e.target.dataset.bmInput, e.target.value); this.editingBm = null; this.renderBookmarks(); }
      if (e.key === 'Escape') { e.stopPropagation(); this.editingBm = null; this.renderBookmarks(); }
    });
    root.addEventListener('focusout', (e) => {
      if (e.target.matches?.('[data-bm-input]') && this.editingBm) { renameBookmark(this.userId, this.mediaKey, e.target.dataset.bmInput, e.target.value); this.editingBm = null; this.renderBookmarks(); }
    });
    this.bindViewport();
    ['pointermove', 'pointerdown', 'keydown', 'focusin'].forEach((ev) => root.addEventListener(ev, () => this.touchActivity(), { passive: true }));
    // Kept by reference: an embed's host outlives the viewer, so teardown() must take this off it.
    this._onHostKey = (e) => this.onKeyDown(e);
    this.overlay.addEventListener('keydown', this._onHostKey);
    this.bindScrubber();
    this.bindSectionHandles();
    this.bindMedia();

    this._onFsChange = () => this.syncFullscreen();
    document.addEventListener('fullscreenchange', this._onFsChange);
    document.addEventListener('webkitfullscreenchange', this._onFsChange);
    this._onDocClick = (e) => { if (!e.target.closest?.('.pm-menu-wrap')) this.closeMenus(); };
    document.addEventListener('pointerdown', this._onDocClick);

    this.applyInitialState();
  }

  /* ---------------- Simple / Advanced view ---------------- */

  setUiMode(mode) {
    this.uiMode = mode === 'advanced' ? 'advanced' : 'simple';
    this.q('.pm-root')?.classList.toggle('pm-simple', this.uiMode !== 'advanced');
    const btn = this.q('[data-action="ui-mode"]');
    if (btn) {
      btn.textContent = this.uiMode === 'advanced' ? 'Simple' : 'Advanced';
      btn.setAttribute('aria-pressed', String(this.uiMode === 'advanced'));
      btn.dataset.tooltip = this.uiMode === 'advanced' ? 'Simple view' : 'Advanced view: navigation, capture, sound and loop tools';
    }
    if (this.uiMode === 'simple') {
      // Don't leave an advanced panel open with nothing to reach it.
      ['navigate', 'capture', 'audio'].forEach((name) => { if (this.q(`[data-panel-body="${name}"]`)?.hidden === false) this.closePanels(); });
    }
    savePrefs(this.userId, { view: this.uiMode });
  }

  /* ---------------- Loop Section: drag handles and typed times ---------------- */

  bindSectionHandles() {
    const track = this.overlay.querySelector('.scrubber-track');
    if (!track) return;
    track.querySelectorAll('[data-handle]').forEach((handle) => {
      const edge = handle.dataset.handle;
      let dragging = false;
      const move = (e) => {
        if (!dragging) return;
        const t = timeFromPointer(e.clientX, track.getBoundingClientRect(), this.duration);
        this.setSectionEdge(edge, t);
      };
      handle.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); // dragging a handle must not also seek the video
        dragging = true;
        try { handle.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      });
      handle.addEventListener('pointermove', move);
      const end = () => { dragging = false; };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
      handle.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 5 : 0.5;
        const delta = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step }[e.key];
        if (delta === undefined) return;
        e.preventDefault(); e.stopPropagation();
        this.setSectionEdge(edge, (this.section[edge] ?? 0) + delta);
      });
    });
  }

  /** Move one edge, never letting the range invert or leave the video. */
  setSectionEdge(edge, time) {
    const gap = 0.2;
    const max = this.duration > 0 ? this.duration : Infinity;
    const { start, end } = this.section;
    let t = clamp(time, 0, max);
    if (edge === 'start' && end !== null) t = Math.min(t, end - gap);
    if (edge === 'end' && start !== null) t = Math.max(t, start + gap);
    this.section[edge] = Math.max(0, t);
    this.syncSection();
  }

  onSectionInput(input) {
    const edge = input.dataset.sectionInput;
    const value = input.value.trim();
    if (!value) { this.section[edge] = null; this.section.enabled = false; this.syncSection(); return; }
    const secs = parseTimestamp(value);
    const bad = secs === null || (this.duration > 0 && secs > this.duration);
    if (bad) {
      this.showStatus('Enter a time like 1:30 that is inside the video.', 'warn');
      input.value = this.section[edge] === null ? '' : formatTime(this.section[edge]);
      return;
    }
    const other = edge === 'start' ? this.section.end : this.section.start;
    const check = other === null ? { ok: true } : edge === 'start' ? validateRange(secs, other, this.duration) : validateRange(other, secs, this.duration);
    if (!check.ok) {
      this.showStatus(check.error, 'warn');
      input.value = this.section[edge] === null ? '' : formatTime(this.section[edge]);
      return;
    }
    this.section[edge] = secs;
    if (this.section.start !== null && this.section.end !== null) this.section.enabled = true;
    this.syncSection();
  }

  /* ---------------- Ambient background, orientation, chapter links ---------------- */

  setAmbient(on) {
    this.ambient = on;
    const canvas = this.q('.pm-ambient');
    if (canvas) canvas.hidden = !on;
    this.setPressed('[data-ambient]', on);
    clearInterval(this._ambientTimer);
    if (!on) return;
    this.drawAmbient();
    // A tiny 64x36 copy of the current frame, blurred by CSS behind the picture: cheap, and only while switched on.
    this._ambientTimer = setInterval(() => this.drawAmbient(), 500);
  }

  drawAmbient() {
    const canvas = this.q('.pm-ambient');
    const m = this.media;
    if (!canvas || !m || m.readyState < 2) return;
    try { canvas.getContext('2d').drawImage(m, 0, 0, canvas.width, canvas.height); } catch { /* frame not drawable yet */ }
  }

  /** On touch devices a landscape video goes landscape in fullscreen (where the browser allows it). */
  lockOrientation() {
    const o = globalThis.screen?.orientation;
    const coarse = globalThis.matchMedia?.('(pointer: coarse)')?.matches;
    const landscape = (this.media?.videoWidth || 0) > (this.media?.videoHeight || 0);
    if (!o?.lock || !coarse || !landscape) return;
    Promise.resolve(o.lock('landscape')).then(() => { this._orientationLocked = true; }).catch(() => { /* not allowed: leave rotation alone */ });
  }

  unlockOrientation() {
    if (!this._orientationLocked) return;
    this._orientationLocked = false;
    try { globalThis.screen.orientation.unlock(); } catch { /* ignore */ }
  }

  async copyChapterLink(ms) {
    const link = timestampUrl(this.shareUrl, ms / 1000);
    if (!link) { this.showStatus("This video's page doesn't support links to a chapter.", 'warn'); return; }
    try { await navigator.clipboard.writeText(link); this.showStatus('Chapter link copied.', 'info'); }
    catch { this.showStatus("Couldn't copy. Your browser blocked clipboard access.", 'warn'); }
  }

  /** The app shows hover tips from data-tooltip (see global.css); move any title there so there is one tooltip system, not two. */
  convertTitles(root) {
    root?.querySelectorAll('[title]').forEach((el) => {
      if (!el.dataset.tooltip) el.dataset.tooltip = el.getAttribute('title');
      el.removeAttribute('title');
    });
  }

  /* ---------------- Playback information, shortcuts, resets ---------------- */

  renderShortcuts(query) {
    const list = this.q('.pm-shortcuts');
    if (!list) return;
    const rows = filterShortcuts(query, SHORTCUTS);
    list.innerHTML = rows.length
      ? rows.map((s) => `<li><span class="pm-keys">${s.keys.map((k) => `<kbd>${escapeAttr(k)}</kbd>`).join(' ')}</span> ${escapeAttr(s.action)}</li>`).join('')
      : '<li class="pm-note">No shortcuts match.</li>';
  }

  onReset(kind) {
    if (kind === 'playback') {
      clearPrefs(this.userId);
      this.setVolume(100); this.setMuted(false); this.setSpeed(1);
      clearPrefs(this.userId); // the setters above re-saved the defaults; leave nothing stored
      this.showStatus('Playback preferences reset.', 'info');
    } else if (kind === 'picture') {
      clearPicture(this.userId); this.rememberPicture = false;
      const box = this.q('[data-picture-remember]'); if (box) box.checked = false;
      this.setPicture(normalizePicture({}));
      this.showStatus('Picture preferences reset.', 'info');
    } else if (kind === 'history') {
      clearAllHistory(this.userId);
      this.renderBookmarks();
      this.showStatus('Saved bookmarks and resume points cleared for all videos.', 'info');
    }
  }

  /* ---------------- Chapters and transcript (existing project data) ---------------- */

  syncContents() {
    if (!this.chapters.length && !this.transcript) return;
    const ms = (this.media?.currentTime || 0) * 1000;
    const idx = activeChapterIndex(this.chapters, ms);
    if (idx !== this._chapterIdx) {
      this._chapterIdx = idx;
      this.overlay?.querySelectorAll('[data-chapter-jump]').forEach((b) => b.closest('li')?.classList.toggle('active', Number(b.dataset.chapterIndex) === idx));
    }
    const lines = this.currentTranscriptLines();
    const active = lines.findIndex((l, i) => ms >= l.startMs && (i === lines.length - 1 || ms < lines[i + 1].startMs) && ms <= l.endMs + 1500);
    if (active !== this._lineIdx) {
      this._lineIdx = active;
      this.overlay?.querySelectorAll('.pm-transcript li').forEach((li) => li.classList.toggle('active', Number(li.dataset.line) === active));
    }
  }

  stepChapter(dir) {
    const ms = (this.media?.currentTime || 0) * 1000;
    const i = dir > 0 ? nextChapterIndex(this.chapters, ms) : previousChapterIndex(this.chapters, ms);
    if (i >= 0) this.seekTo(this.chapters[i].startMs / 1000);
  }

  /** A host can learn its link after the viewer is open (e.g. after "Get share link"): update in place, nothing restarts. */
  setShareUrl(url) {
    this.shareUrl = url || null;
    const btn = this.q('[data-share="link"]');
    if (btn) {
      btn.disabled = !this.shareUrl;
      if (this.shareUrl) btn.removeAttribute('title'); else btn.setAttribute('title', "This video's page doesn't support links to a moment");
    }
    if (this.chapters?.length) this.renderChapters(this.q('[data-chapter-q]')?.value || '');
  }

  renderChapters(query) {
    const list = this.q('.pm-chapters');
    if (!list) return;
    const shown = searchChapters(this.chapters, query);
    list.innerHTML = shown.length
      ? shown.map((c) => `<li><button type="button" class="pm-chip" data-chapter-jump="${c.startMs}" data-chapter-index="${this.chapters.indexOf(c)}"><span class="pm-time">${clock(c.startMs)}</span> ${escapeAttr(c.title)}</button>${this.shareUrl ? `<button type="button" class="pm-reset-one" data-chapter-link="${c.startMs}" aria-label="Copy link to this chapter" data-tooltip="Copy link to this chapter">🔗</button>` : ''}</li>`).join('')
      : `<li class="pm-note">${this.chapters.length ? 'No chapters match.' : 'No chapters have been added to this video.'}</li>`;
    this._chapterIdx = undefined;
    this.syncContents();
  }

  currentTranscriptLines() {
    const t = this.transcript;
    if (!t) return [];
    return this.transcriptLang && this.transcriptLang !== t.lang ? (t.translations[this.transcriptLang] || t.lines) : t.lines;
  }

  renderTranscript(query) {
    const list = this.q('.pm-transcript');
    if (!list) return;
    const select = this.q('[data-transcript-lang]');
    if (select && this.transcript) {
      const langs = [this.transcript.lang, ...Object.keys(this.transcript.translations)];
      select.hidden = langs.length < 2;
      select.innerHTML = langs.map((c) => `<option value="${escapeAttr(c)}">${escapeAttr(c)}</option>`).join('');
      select.value = this.transcriptLang;
    }
    const lines = this.currentTranscriptLines();
    if (!lines.length) { list.innerHTML = '<li class="pm-note">No transcript has been added to this video.</li>'; return; }
    const hits = query.trim() ? searchLines(lines, query, { limit: SEARCH_LIMIT }) : lines.map((l, index) => ({ index, startMs: l.startMs, text: l.text, ranges: [] }));
    const count = this.q('[data-transcript-count]');
    if (count) count.textContent = query.trim() ? (hits.length >= SEARCH_LIMIT ? `${SEARCH_LIMIT}+ matches` : `${hits.length} match${hits.length === 1 ? '' : 'es'}`) : '';
    list.innerHTML = hits.map((h) => `<li data-line="${h.index}"><button type="button" class="pm-line" data-transcript-jump="${h.startMs}"><span class="pm-time">${clock(h.startMs)}</span> ${highlightPieces(h.text, h.ranges).map((p) => (p.hit ? `<mark>${escapeAttr(p.text)}</mark>` : escapeAttr(p.text))).join('')}</button></li>`).join('');
    this._lineIdx = undefined;
    this.syncContents();
  }

  async copyTranscript() {
    const lines = this.currentTranscriptLines();
    if (!lines.length) { this.showStatus('No transcript has been added to this video.', 'info'); return; }
    try { await navigator.clipboard.writeText(lines.map((l) => `[${clock(l.startMs)}] ${l.text}`).join('\n')); this.showStatus('Transcript copied.', 'info'); }
    catch { this.showStatus("Couldn't copy. Your browser blocked clipboard access.", 'warn'); }
  }

  /* ---------------- Sound (Web Audio; same-origin or CORS-enabled media only) ---------------- */

  /** Builds the audio chain on first use. Returns false (with a message) if the media can't be processed safely. */
  ensureAudioGraph() {
    if (this._audio) return true;
    const m = this.media;
    if (!m) return false;
    if (!canProcessAudio(m.currentSrc || m.src, m.crossOrigin)) {
      this.showStatus("Sound adjustments aren't available: this video is hosted on another site that doesn't allow them.", 'warn');
      return false;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { this.showStatus("Sound adjustments aren't supported in this browser.", 'warn'); return false; }
    try {
      const ctx = new AC();
      const src = ctx.createMediaElementSource(m);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 10;
      const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 120;
      const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 3000; mid.Q.value = 1;
      const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 6000;
      const comp = ctx.createDynamicsCompressor();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const analyser = ctx.createAnalyser(); analyser.fftSize = 512;
      const chain = [src, hp, low, mid, high, comp, gain, ...(pan ? [pan] : []), analyser, ctx.destination];
      chain.reduce((a, b) => { a.connect(b); return b; });
      this._audio = { ctx, src, hp, low, mid, high, comp, gain, pan, analyser, samples: new Uint8Array(analyser.fftSize) };
      return true;
    } catch {
      this.showStatus("Sound adjustments couldn't start in this browser.", 'warn');
      return false;
    }
  }

  applyAudio() {
    const a = this._audio;
    if (!a) return;
    const r = resolveAudio(this.audioPreset, { balance: this.balance, loudness: this.loudness });
    a.hp.frequency.value = r.highpass ? 100 : 10;
    a.low.gain.value = r.lowShelf; a.mid.gain.value = r.mid; a.high.gain.value = r.highShelf;
    // A "bypassed" compressor is a ratio of 1 (no change), so the chain is never rewired mid-playback.
    a.comp.threshold.value = r.compressor ? -30 : 0;
    a.comp.ratio.value = r.compressor ? 6 : 1;
    a.gain.gain.value = r.gain;
    if (a.pan) a.pan.pan.value = r.pan;
    a.ctx.resume?.();
  }

  setAudioPreset(id) {
    if (!AUDIO_PRESETS[id]) return;
    if (id !== 'off' && !this.ensureAudioGraph()) return;
    this.audioPreset = id;
    this.applyAudio();
    this.syncAudioUi();
  }

  setAudio(patch) {
    if (!this.ensureAudioGraph()) { this.syncAudioUi(); return; }
    Object.assign(this, patch);
    this.applyAudio();
    this.syncAudioUi();
  }

  setMeter(on) {
    const meter = this.q('.pm-meter');
    if (on && !this.ensureAudioGraph()) { const box = this.q('[data-audio-meter]'); if (box) box.checked = false; return; }
    if (meter) meter.hidden = !on;
    cancelAnimationFrame(this._meterRaf);
    if (!on) return;
    this.applyAudio();
    const fill = this.q('.pm-meter-fill');
    const loop = () => {
      const a = this._audio;
      if (!a || !fill) return;
      a.analyser.getByteTimeDomainData(a.samples);
      fill.style.width = `${Math.round(levelFromSamples(a.samples) * 100)}%`;
      this._meterRaf = requestAnimationFrame(loop);
    };
    this._meterRaf = requestAnimationFrame(loop);
  }

  syncAudioUi() {
    this.overlay?.querySelectorAll('[data-audio-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.audioPreset === this.audioPreset)));
    const bal = this.q('[data-audio-balance]'); if (bal) bal.value = String(Math.round(this.balance * 100));
    const balOut = this.q('[data-audio-balance-out]'); if (balOut) balOut.textContent = this.balance === 0 ? 'Center' : `${this.balance < 0 ? 'L' : 'R'} ${Math.abs(Math.round(this.balance * 100))}`;
    const loud = this.q('[data-audio-loudness]'); if (loud) loud.value = String(Math.round(this.loudness * 100));
    const loudOut = this.q('[data-audio-loudness-out]'); if (loudOut) loudOut.textContent = `${Math.round(this.loudness * 100)}%`;
  }

  teardownAudio() {
    cancelAnimationFrame(this._meterRaf);
    try { this._audio?.ctx.close(); } catch { /* ignore */ }
    this._audio = null;
  }

  /* ---------------- Mini player (the same picture element moves, so position, speed, captions and filters carry over) ---------------- */

  enterMini() {
    const wrap = this.overlay?.querySelector('.viewport-wrapper');
    if (!wrap || !this.media || this.minimized) return;
    const wasPlaying = !this.media.paused;
    this.closePanels(); this.closeMenus();
    const mini = document.createElement('div');
    mini.className = 'pm-mini pm-root';
    mini.setAttribute('role', 'region');
    mini.setAttribute('aria-label', 'Mini player');
    mini.innerHTML = `
      <div class="pm-mini-bar" data-mini-drag>
        <span class="pm-mini-title">${escapeAttr(this.getFileName())}</span>
        <button type="button" class="control-btn" data-mini="smaller" aria-label="Smaller" title="Smaller">−</button>
        <button type="button" class="control-btn" data-mini="larger" aria-label="Larger" title="Larger">+</button>
        <button type="button" class="control-btn" data-mini="restore" aria-label="Return to full viewer" title="Return to full viewer">⤢</button>
        <button type="button" class="control-btn" data-mini="close" aria-label="Close" title="Close">✕</button>
      </div>
      <div class="pm-mini-body"></div>
      <div class="pm-mini-controls">
        <button type="button" class="control-btn" data-mini="play" aria-label="${wasPlaying ? 'Pause' : 'Play'}">${wasPlaying ? '⏸' : '▶'}</button>
        <button type="button" class="control-btn" data-mini="mute" aria-label="${this.isMuted ? 'Unmute' : 'Mute'}">${this.isMuted ? '🔇' : '🔊'}</button>
      </div>`;
    this.convertTitles(mini);
    mini.querySelector('.pm-mini-body').appendChild(wrap);
    document.body.appendChild(mini);
    this._mini = mini;
    this.minimized = true;
    if (this.embedded) {
      this.overlay.style.visibility = 'hidden'; // keep the host's size so the page doesn't jump
    } else {
      this.overlay.style.display = 'none';
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
    }
    this.placeMini(this.miniCorner);
    this.bindMini(mini);
    // Moving a media element in the DOM pauses it; carry on exactly where it was.
    if (wasPlaying) Promise.resolve(this.media.play()).catch(() => this.showStatus('Press play to continue.', 'info'));
    mini.querySelector('[data-mini="play"]').focus();
  }

  placeMini(corner) {
    const m = this._mini;
    if (!m) return;
    const vw = globalThis.innerWidth; const vh = globalThis.innerHeight;
    this.miniWidth = clampMiniWidth(this.miniWidth, vw);
    m.style.width = `${this.miniWidth}px`;
    const rect = m.getBoundingClientRect();
    const pos = cornerPosition(corner, rect.width, rect.height, vw, vh);
    m.style.left = `${pos.left}px`; m.style.top = `${pos.top}px`;
    this.miniCorner = corner;
    this.measure();
  }

  bindMini(mini) {
    const drag = mini.querySelector('[data-mini-drag]');
    let start = null;
    drag.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = mini.getBoundingClientRect();
      start = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      mini.classList.add('dragging');
      try { drag.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    });
    drag.addEventListener('pointermove', (e) => {
      if (!start) return;
      const r = mini.getBoundingClientRect();
      const p = clampPosition(e.clientX - start.dx, e.clientY - start.dy, r.width, r.height, globalThis.innerWidth, globalThis.innerHeight);
      mini.style.left = `${p.left}px`; mini.style.top = `${p.top}px`;
    });
    const end = () => {
      if (!start) return;
      start = null;
      mini.classList.remove('dragging');
      const r = mini.getBoundingClientRect();
      this.placeMini(nearestCorner(r.left, r.top, r.width, r.height, globalThis.innerWidth, globalThis.innerHeight));
      savePrefs(this.userId, { miniCorner: this.miniCorner, miniWidth: this.miniWidth });
    };
    drag.addEventListener('pointerup', end);
    drag.addEventListener('pointercancel', end);
    mini.addEventListener('click', (e) => { const b = e.target.closest('[data-mini]'); if (b) this.onMiniAction(b.dataset.mini); });
    mini.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation(); // the same key press must not also reach the modal's own Escape handler and close it
      this.exitMini();
    });
    this._onResizeMini = () => this.placeMini(this.miniCorner);
    globalThis.addEventListener('resize', this._onResizeMini);
  }

  onMiniAction(action) {
    switch (action) {
      case 'play': return this.togglePlay();
      case 'mute': {
        this.setMuted(!this.isMuted);
        const b = this.q('[data-mini="mute"]');
        if (b) { b.textContent = this.isMuted ? '🔇' : '🔊'; b.setAttribute('aria-label', this.isMuted ? 'Unmute' : 'Mute'); }
        return undefined;
      }
      case 'smaller': case 'larger':
        this.miniWidth = clampMiniWidth(this.miniWidth * (action === 'larger' ? 1.25 : 0.8), globalThis.innerWidth);
        this.placeMini(this.miniCorner);
        savePrefs(this.userId, { miniCorner: this.miniCorner, miniWidth: this.miniWidth });
        return undefined;
      case 'restore': return this.exitMini();
      case 'close': this.exitMini(); this.media?.pause(); this.close(); return undefined;
      default: return undefined;
    }
  }

  exitMini() {
    if (!this.minimized || !this._mini) return;
    const wasPlaying = !this.media.paused;
    const wrap = this._mini.querySelector('.viewport-wrapper');
    const viewport = this.overlay.querySelector('.previewmedia-viewport');
    viewport.insertBefore(wrap, viewport.firstChild);
    globalThis.removeEventListener('resize', this._onResizeMini);
    this._mini.remove();
    this._mini = null;
    this.minimized = false;
    if (this.embedded) {
      this.overlay.style.visibility = '';
    } else {
      this.overlay.style.display = '';
      document.body.classList.add('modal-open');
      document.body.style.overflow = 'hidden';
    }
    this.measure();
    if (wasPlaying) Promise.resolve(this.media.play()).catch(() => {});
    this.overlay.querySelector('[data-action="mini"]')?.focus();
  }

  // The full viewer is hidden while minimized: Escape and Tab belong to the page, not to it.
  handleKeyDown(e) { if (this.minimized) return; super.handleKeyDown(e); }

  /* ---------------- Captions ---------------- */

  async importSubtitles(file) {
    if (!file) return;
    if (file.size > MAX_SUBTITLE_BYTES) { this.showStatus('That subtitle file is too large (2 MB limit).', 'warn'); return; }
    if (!/\.(srt|vtt)$/i.test(file.name || '')) { this.showStatus('Choose an .srt or .vtt subtitle file.', 'warn'); return; }
    let text;
    try {
      text = typeof file.text === 'function' ? await file.text() : await new Promise((resolve, reject) => { // older Safari
        const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsText(file);
      });
    } catch { this.showStatus("That file couldn't be read.", 'warn'); return; }
    const { cues, skipped } = parseSubtitles(text);
    if (!cues.length) { this.showStatus('No captions were found in that file.', 'warn'); return; }
    const label = trackLabel(file.name);
    const track = { id: `t${this.tracks.length + 1}`, label, cues };
    this.tracks.push(track);
    this.activeTrack = track;
    this.captionsOn = true;
    this.captionLang = label;
    this.syncCaptionUi();
    this.syncCaption();
    this.showStatus(`Loaded ${cues.length} captions${skipped ? ` (${skipped} entries skipped)` : ''}.`, 'info');
    this.persistCaptions();
  }

  selectTrack(id) {
    this.activeTrack = this.tracks.find((t) => t.id === id) || this.activeTrack;
    this.captionLang = this.activeTrack?.label || '';
    this.syncCaptionUi();
    this.syncCaption();
    this.persistCaptions();
  }

  setCaptionsOn(on) {
    if (!this.tracks.length) { this.showStatus('No captions have been added. Open Captions to add a subtitle file.', 'info'); return; }
    this.captionsOn = on;
    this.syncCaptionUi();
    this.syncCaption();
    this.persistCaptions();
  }

  setCaptionStyle(patch) {
    this.captionStyle = normalizeCaptionStyle({ ...this.captionStyle, ...patch });
    this.syncCaptionUi();
    this.persistCaptions();
  }

  onCaptionClick(el) {
    const d = el.dataset;
    if (d.capPos) this.setCaptionStyle({ position: d.capPos });
    else if (d.capColor) this.setCaptionStyle({ color: d.capColor });
    else if (d.capBg) this.setCaptionStyle({ background: d.capBg });
    else if ('capReset' in d) { this.captionStyle = normalizeCaptionStyle({}); this.syncCaptionUi(); clearCaptionPrefs(this.userId); }
    else if ('capRemove' in d) {
      this.tracks = []; this.activeTrack = null; this._lastCue = undefined;
      this.syncCaptionUi(); this.syncCaption();
    }
  }

  persistCaptions() { saveCaptionPrefs(this.userId, { style: this.captionStyle, enabled: this.captionsOn, lang: this.captionLang }); }

  /** Shows the cue for the media's own clock; text goes in via textContent, never as HTML. */
  syncCaption() {
    const el = this.q('.pm-caption');
    if (!el) return;
    const cue = this.captionsOn && this.activeTrack && this.media ? cueAt(this.activeTrack.cues, this.media.currentTime) : null;
    if (cue === this._lastCue) return;
    this._lastCue = cue;
    el.textContent = cue ? cue.text : '';
    el.hidden = !cue;
  }

  syncCaptionUi() {
    const wrap = this.q('.viewport-wrapper');
    const st = this.captionStyle;
    if (wrap) {
      Object.entries(captionCss(st)).forEach(([k, v]) => wrap.style.setProperty(k, v));
      wrap.dataset.capPos = st.position;
    }
    const btn = this.q('[data-action="toggle-captions"]');
    if (btn) { btn.hidden = !this.tracks.length; this.setPressed('[data-action="toggle-captions"]', this.captionsOn); }
    const select = this.q('[data-cap-track]');
    if (select) {
      select.hidden = this.tracks.length < 2;
      select.innerHTML = this.tracks.map((t) => `<option value="${escapeAttr(t.id)}">${escapeAttr(t.label)}</option>`).join('');
      if (this.activeTrack) select.value = this.activeTrack.id;
    }
    const set = (sel, fn) => { const e = this.q(sel); if (e) fn(e); };
    set('[data-cap-remove]', (e) => { e.disabled = !this.tracks.length; });
    set('[data-cap-enabled]', (e) => { e.checked = this.captionsOn; });
    set('[data-cap-hc]', (e) => { e.checked = st.highContrast; });
    set('[data-cap-size]', (e) => { e.value = String(st.size); });
    set('[data-cap-size-out]', (e) => { e.textContent = `${st.size}%`; });
    set('[data-cap-opacity]', (e) => { e.value = String(st.bgOpacity); e.disabled = st.highContrast || st.background === 'none'; });
    set('[data-cap-opacity-out]', (e) => { e.textContent = `${st.bgOpacity}%`; });
    this.overlay.querySelectorAll('[data-cap-pos]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.capPos === st.position)));
    this.overlay.querySelectorAll('[data-cap-color]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.capColor === st.color)));
    this.overlay.querySelectorAll('[data-cap-bg]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.capBg === st.background)));
  }

  /* ---------------- Touch gestures and auto-hiding controls ---------------- */

  onGesture({ type, zone }) {
    this.touchActivity(true);
    if (type === 'double') {
      if (zone === 'left') { this.seekBy(-SKIP_SECONDS); this.ripple('left', `⏪ ${SKIP_SECONDS} s`); }
      else if (zone === 'right') { this.seekBy(SKIP_SECONDS); this.ripple('right', `${SKIP_SECONDS} s ⏩`); }
      else { this.togglePlay(); }
    }
  }

  ripple(side, text) {
    const el = this.q('.pm-ripple');
    if (!el) return;
    el.textContent = text;
    el.dataset.side = side;
    el.hidden = false;
    clearTimeout(this._rippleTimer);
    this._rippleTimer = setTimeout(() => { el.hidden = true; }, 600);
  }

  /** In fullscreen or distraction-free mode, controls fade after 3s of stillness while playing; any touch, key or pointer movement brings them back. */
  touchActivity(force = false) {
    const root = this.q('.pm-root');
    if (!root) return;
    root.classList.remove('pm-idle');
    clearTimeout(this._idleTimer);
    const eligible = (this.isFullscreen || this.mode === 'focus') && this.isPlaying;
    if (!eligible && !force) return;
    if (eligible) this._idleTimer = setTimeout(() => { if ((this.isFullscreen || this.mode === 'focus') && this.isPlaying) root.classList.add('pm-idle'); }, 3000);
  }

  /* ---------------- Navigate: bookmarks, resume, hover thumbnails ---------------- */

  onNav(action) {
    switch (action) {
      case 'add-bookmark':
        if (!this.media) return;
        if (!this.remember) { this.showStatus("Bookmarks are saved for videos with a permanent link, not for a new recording.", 'info'); return; }
        addBookmark(this.userId, this.mediaKey, this.media.currentTime, '');
        this.renderBookmarks();
        this.showStatus(`Bookmarked ${formatTime(this.media.currentTime)}. Open Navigate to rename it.`, 'info');
        return;
      case 'start': return this.seekTo(0);
      case 'end': return this.seekTo(this.duration);
      case 'prev-frame': return this.stepFrame(-1);
      case 'next-frame': return this.stepFrame(1);
      case 'clear-history':
        this.media?.pause();
        loadMarks(this.userId, this.mediaKey).bookmarks.forEach((b) => deleteBookmark(this.userId, this.mediaKey, b.id));
        clearResume(this.userId, this.mediaKey);
        this.renderBookmarks();
        this.showStatus('Saved bookmarks and resume point cleared for this video.', 'info');
    }
  }

  renderBookmarks() {
    const list = this.q('.pm-bookmarks');
    const { bookmarks } = loadMarks(this.userId, this.mediaKey);
    if (list) {
      list.innerHTML = bookmarks.length ? bookmarks.map((b) => `
        <li class="pm-bookmark">
          <button type="button" class="pm-chip" data-bm-jump="${b.t}">${formatTime(b.t)}</button>
          ${this.editingBm === b.id
            ? `<input class="pm-bm-input" data-bm-input="${escapeAttr(b.id)}" value="${escapeAttr(b.label)}" maxlength="60" aria-label="Bookmark name" />`
            : `<span class="pm-bm-label">${escapeAttr(b.label) || '<em>Untitled</em>'}</span>`}
          <button type="button" class="pm-reset-one" data-bm-edit="${escapeAttr(b.id)}" aria-label="Rename bookmark">✎</button>
          <button type="button" class="pm-reset-one" data-bm-delete="${escapeAttr(b.id)}" aria-label="Delete bookmark">🗑</button>
        </li>`).join('') : '<li class="pm-note">No bookmarks yet. Press B while watching to add one.</li>';
      list.querySelector('[data-bm-input]')?.focus();
    }
    this.renderMarkers();
  }

  renderMarkers() {
    const host = this.q('.pm-markers');
    if (!host) return;
    const { bookmarks } = loadMarks(this.userId, this.mediaKey);
    const ticks = this.duration > 0
      ? this.chapters.filter((c) => c.startMs > 0 && c.startMs / 1000 < this.duration)
        .map((c) => `<span class="pm-chapter-tick" data-chapter-tick style="left:${progressPercent(c.startMs / 1000, this.duration)}%"></span>`).join('')
      : '';
    host.innerHTML = ticks + markerPercents(bookmarks, this.duration).map((b) => `<span class="pm-marker" style="left:${b.pct}%"></span>`).join('');
  }

  offerResume() {
    if (this._resumeOffered) return;
    this._resumeOffered = true;
    const { resume } = this.remember ? loadMarks(this.userId, this.mediaKey) : { resume: null };
    if (!resume || !shouldOfferResume(resume.t, this.duration)) return;
    this._resumeAt = resume.t;
    const box = this.q('.pm-resume');
    if (!box) return;
    this.q('.pm-resume-text').textContent = `Continue watching from ${formatTime(resume.t)}?`;
    box.hidden = false;
  }

  onResume(choice) {
    if (choice === 'continue') this.seekTo(this._resumeAt || 0);
    if (choice === 'restart') clearResume(this.userId, this.mediaKey);
    const box = this.q('.pm-resume');
    if (box) box.hidden = true;
  }

  /** Frame stepping only when the file itself tells us its frame rate. */
  stepFrame(delta) {
    if (!this.frameRate || !this.media) return;
    this.media.pause();
    this.seekTo(this.media.currentTime + delta / this.frameRate);
    this.syncFrameReadout();
  }

  syncFrameReadout() {
    const el = this.q('.pm-frame-readout');
    if (el) el.textContent = this.frameRate && this.media ? `Frame ${Math.round(this.media.currentTime * this.frameRate) + 1}` : '';
  }

  thumbs() {
    if (!this._thumbs && this.mediaUrl && this.mediaType === 'video') this._thumbs = createThumbnailProvider(this.mediaUrl);
    return this._thumbs;
  }

  /** Frame rate is read from the file only once the viewer opens Navigate (on demand, no eager fetch). */
  async learnFrameRate() {
    if (this.frameRate || this._learningFps) return;
    this._learningFps = true;
    const fps = await this.thumbs()?.getFrameRate();
    this._learningFps = false;
    if (!fps) return;
    this.frameRate = fps;
    this.q('[data-nav="prev-frame"]')?.removeAttribute('disabled');
    this.q('[data-nav="next-frame"]')?.removeAttribute('disabled');
    const cell = this.q('[data-info="frameRate"]');
    if (cell) cell.textContent = describeMetadata({ frameRate: fps }).frameRate;
    this.syncFrameReadout();
  }

  bindHover() {
    const track = this.q('.scrubber-track');
    const tip = this.q('.pm-hover');
    if (!track || !tip) return;
    const canvas = tip.querySelector('canvas');
    const label = tip.querySelector('.pm-hover-time');
    track.addEventListener('pointermove', (e) => {
      if (!(this.duration > 0)) return;
      const rect = track.getBoundingClientRect();
      const t = timeFromPointer(e.clientX, rect, this.duration);
      tip.hidden = false;
      tip.style.left = `${clamp(((e.clientX - rect.left) / (rect.width || 1)) * 100, 8, 92)}%`;
      const ci = activeChapterIndex(this.chapters, t * 1000);
      label.textContent = ci >= 0 ? `${formatTime(t)} · ${this.chapters[ci].title}` : formatTime(t);
      if (this.mediaType !== 'video' || e.pointerType === 'touch') return;
      clearTimeout(this._hoverTimer);
      this._hoverTimer = setTimeout(async () => { // wait for the pointer to settle before fetching a frame
        try {
          const frame = await this.thumbs()?.getThumbnail(t);
          if (!frame) return;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
          canvas.hidden = false;
        } catch { canvas.hidden = true; /* unreadable or blocked: the time label still works */ }
      }, 120);
    });
    track.addEventListener('pointerleave', () => { clearTimeout(this._hoverTimer); tip.hidden = true; });
  }

  /* ---------------- Capture & Share ---------------- */

  async makeGif() {
    if (this._gifAbort) return;
    const status = this.q('[data-gif-status]');
    const go = this.q('[data-capture="gif"]');
    const cancel = this.q('[data-capture="gif-cancel"]');
    const setStatus = (text) => { if (status) status.textContent = text; };
    const controller = new AbortController();
    this._gifAbort = controller;
    if (go) go.disabled = true;
    if (cancel) cancel.hidden = false;
    setStatus('Making the GIF…');
    try {
      const start = this.media.currentTime;
      const { blob, seconds } = await gifFromVideo(this.media, { start, signal: controller.signal, onProgress: (p) => setStatus(`Making the GIF… ${Math.round(p * 100)}%`) });
      downloadBlob(blob, gifFileName(this.getFileName(), start));
      setStatus(`GIF saved (${seconds.toFixed(1)} s, ${(blob.size / 1024).toFixed(0)} KB).`);
    } catch (err) {
      setStatus(err instanceof GifError ? (err.reason === 'cancelled' ? 'GIF cancelled.' : err.message) : "The GIF couldn't be made.");
    } finally {
      this._gifAbort = null;
      if (go) go.disabled = false;
      if (cancel) cancel.hidden = true;
    }
  }

  async onCapture(kind) {
    if (kind === 'gif') { await this.makeGif(); return; }
    if (kind === 'gif-cancel') { this._gifAbort?.abort(); return; }
    const type = kind === 'jpeg' ? 'image/jpeg' : 'image/png';
    try {
      const time = this.media.currentTime; // read first: the frame is encoded asynchronously and the video may keep playing
      const blob = await captureVideoFrame(this.media, type);
      if (kind === 'copy') {
        if (!canCopyImage()) throw new CaptureError('unsupported', "Copying images isn't supported in this browser. Use Download instead.");
        await copyImageToClipboard(blob);
        this.showStatus('Frame copied to the clipboard.', 'info');
      } else if (kind === 'use') {
        const note = await this.onUseFrame?.({ blob, time, type });
        this.showStatus(typeof note === 'string' && note ? note : 'Frame sent.', 'info');
      } else {
        downloadBlob(blob, captureFileName(this.getFileName(), time, type));
      }
    } catch (err) {
      // A host's own message (e.g. "Sign in to save this frame") is shown for "Use this frame"; otherwise the generic text stays.
      const hostMessage = kind === 'use' && !(err instanceof CaptureError) && typeof err?.message === 'string' && err.message ? err.message : '';
      this.showStatus(err instanceof CaptureError ? err.message : hostMessage || "The frame couldn't be captured.", 'warn');
    }
  }

  async onShare(kind) {
    const t = this.media ? this.media.currentTime : 0;
    try {
      if (kind === 'time') {
        await navigator.clipboard.writeText(formatTime(t));
        this.showStatus(`Copied ${formatTime(t)}.`, 'info');
      } else if (kind === 'native' && !this.shareUrl) {
        // No supporting destination: share the moment as text rather than a link that can't seek.
        await navigator.share({ title: this.getFileName(), text: `${this.getFileName()} at ${formatTime(t)}` });
      } else {
        const link = timestampUrl(this.shareUrl, t);
        if (!link) throw new Error('bad-url');
        if (kind === 'native') await navigator.share({ title: this.getFileName(), url: link });
        else { await navigator.clipboard.writeText(link); this.showStatus(`Link copied (starts at ${formatTime(t)}).`, 'info'); }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') this.showStatus("Couldn't copy. Your browser blocked clipboard access.", 'warn');
    }
  }

  /* ---------------- Improve Picture / Zoom & View ---------------- */

  /** @returns {boolean} true if the click belonged to the picture/view tools */
  onToolClick(e) {
    const t = e.target;
    const amb = t.closest?.('[data-ambient]');
    if (amb) { this.setAmbient(!this.ambient); return true; }
    const chLink = t.closest?.('[data-chapter-link]');
    if (chLink) { this.copyChapterLink(parseFloat(chLink.dataset.chapterLink)); return true; }
    const panelBtn = t.closest?.('[data-panel]');
    if (panelBtn) { this.togglePanel(panelBtn.dataset.panel); return true; }
    const preset = t.closest?.('[data-picture-preset]');
    if (preset) { this.setPicture(PICTURE_PRESETS[preset.dataset.picturePreset].values, true); return true; }
    const one = t.closest?.('[data-picture-reset]');
    if (one) { this.setPicture({ [one.dataset.pictureReset]: normalizePicture({})[one.dataset.pictureReset] }); return true; }
    if (t.closest?.('[data-picture-reset-all]')) { this.setPicture(normalizePicture({}), true); return true; }
    if (t.closest?.('[data-picture-compare]')) { this.setCompare(!this.compare); return true; }
    const ap = t.closest?.('[data-audio-preset]');
    if (ap) { this.setAudioPreset(ap.dataset.audioPreset); return true; }
    const vp = t.closest?.('[data-volume-preset]');
    if (vp) { this.setVolume(parseInt(vp.dataset.volumePreset, 10)); return true; }
    const rs = t.closest?.('[data-reset]');
    if (rs) { this.onReset(rs.dataset.reset); return true; }
    const chStep = t.closest?.('[data-chapter-step]');
    if (chStep) { this.stepChapter(parseInt(chStep.dataset.chapterStep, 10)); return true; }
    const chJump = t.closest?.('[data-chapter-jump]');
    if (chJump) { this.seekTo(parseFloat(chJump.dataset.chapterJump) / 1000); return true; }
    const trJump = t.closest?.('[data-transcript-jump]');
    if (trJump) { this.seekTo(parseFloat(trJump.dataset.transcriptJump) / 1000); return true; }
    if (t.closest?.('[data-transcript-copy]')) { this.copyTranscript(); return true; }
    const mini = t.closest?.('[data-mini]');
    if (mini) { this.onMiniAction(mini.dataset.mini); return true; }
    const capEl = t.closest?.('[data-cap-pos],[data-cap-color],[data-cap-bg],[data-cap-reset],[data-cap-remove]');
    if (capEl) { this.onCaptionClick(capEl); return true; }
    const nav = t.closest?.('[data-nav]');
    if (nav && !nav.disabled) { this.onNav(nav.dataset.nav); return true; }
    const bmJump = t.closest?.('[data-bm-jump]');
    if (bmJump) { this.seekTo(parseFloat(bmJump.dataset.bmJump)); return true; }
    const bmDel = t.closest?.('[data-bm-delete]');
    if (bmDel) { deleteBookmark(this.userId, this.mediaKey, bmDel.dataset.bmDelete); this.renderBookmarks(); return true; }
    const bmEdit = t.closest?.('[data-bm-edit]');
    if (bmEdit) { this.editingBm = bmEdit.dataset.bmEdit; this.renderBookmarks(); return true; }
    const resume = t.closest?.('[data-resume]');
    if (resume) { this.onResume(resume.dataset.resume); return true; }
    const cap = t.closest?.('[data-capture]');
    if (cap) { this.onCapture(cap.dataset.capture); return true; }
    const share = t.closest?.('[data-share]');
    if (share && !share.disabled) { this.onShare(share.dataset.share); return true; }
    const fit = t.closest?.('[data-fit]');
    if (fit) { this.setView({ fit: fit.dataset.fit }); return true; }
    const zoom = t.closest?.('[data-zoom]');
    if (zoom) { this.setView({ zoom: parseFloat(zoom.dataset.zoom) }); return true; }
    const mode = t.closest?.('[data-mode]');
    if (mode) { this.toggleMode(mode.dataset.mode); return true; }
    const v = t.closest?.('[data-view]')?.dataset.view;
    if (!v) return false;
    const cur = this.view;
    const actions = {
      'zoom-in': () => this.setView({ zoom: nextZoomStep(cur.zoom, 1) }),
      'zoom-out': () => this.setView({ zoom: nextZoomStep(cur.zoom, -1) }),
      actual: () => {
        const z = actualSizeZoom(this.media?.videoWidth, this.media?.videoHeight, this.box);
        if (z === null) this.showStatus('Actual size needs the video to finish loading first.', 'warn');
        else this.setView({ zoom: z });
      },
      'rotate-cw': () => this.setView({ rotate: cur.rotate + 90 }),
      'rotate-ccw': () => this.setView({ rotate: cur.rotate - 90 }),
      'flip-h': () => this.setView({ flipH: !cur.flipH }),
      'flip-v': () => this.setView({ flipV: !cur.flipV }),
      center: () => this.setView({ panX: 0, panY: 0 }),
      reset: () => { this.setView(normalizeView({})); this.setMode(null); },
    };
    actions[v]?.();
    return true;
  }

  togglePanel(name) {
    const open = this.q(`[data-panel-body="${name}"]`)?.hidden !== false;
    this.closePanels();
    if (!open) return;
    const body = this.q(`[data-panel-body="${name}"]`);
    if (body) body.hidden = false;
    this.q(`[data-panel="${name}"]`)?.setAttribute('aria-expanded', 'true');
    this.q('.pm-root')?.classList.add('pm-panel-open');
    if (name === 'navigate') this.learnFrameRate();
    if (name === 'info') this.renderShortcuts(this.q('[data-shortcut-q]')?.value || '');
    if (name === 'contents') { this.renderChapters(''); this.renderTranscript(''); }
    if (name === 'audio') this.syncAudioUi();
  }

  /** @returns {boolean} true if a panel was open */
  closePanels() {
    let was = false;
    this.overlay?.querySelectorAll('.pm-panel').forEach((p) => { if (!p.hidden) was = true; p.hidden = true; });
    this.overlay?.querySelectorAll('[data-panel]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    this.q('.pm-root')?.classList.remove('pm-panel-open');
    return was;
  }

  setPicture(patch) {
    this.picture = normalizePicture({ ...this.picture, ...patch });
    if (this.compare) this.compare = false;
    this.applyPicture();
    if (this.rememberPicture) savePicture(this.userId, this.picture);
  }

  setRemember(on) {
    this.rememberPicture = on;
    if (on) savePicture(this.userId, this.picture); else clearPicture(this.userId);
  }

  setCompare(on) {
    this.compare = on;
    this.applyPicture();
  }

  applyPicture() {
    const video = this.q('.media-video');
    if (video) video.style.filter = this.compare ? 'none' : buildFilter(this.picture);
    PICTURE_CONTROLS.forEach((c) => {
      const input = this.q(`[data-picture-key="${c.key}"]`);
      if (input && String(input.value) !== String(this.picture[c.key])) input.value = String(this.picture[c.key]);
      const out = this.q(`[data-picture-out="${c.key}"]`);
      if (out) out.textContent = `${this.picture[c.key]}${c.unit}`;
    });
    const current = matchingPreset(this.picture);
    this.overlay?.querySelectorAll('[data-picture-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.picturePreset === current)));
    this.setPressed('[data-picture-compare]', this.compare);
    const n = activePictureCount(this.picture);
    const badge = this.q('[data-panel="picture"] .pm-badge');
    if (badge) { badge.hidden = n === 0; badge.textContent = String(n); }
    this.q('[data-panel="picture"]')?.classList.toggle('active', !isPictureDefault(this.picture));
  }

  setView(patch) {
    this.view = normalizeView({ ...this.view, ...patch });
    const c = clampPan(this.view.panX, this.view.panY, this.view.zoom, this.box);
    this.view.panX = c.panX; this.view.panY = c.panY;
    this.applyView();
  }

  applyView() {
    const video = this.q('.media-video');
    if (!video) return;
    video.style.transform = buildTransform(this.view, this.box);
    video.style.objectFit = this.view.fit;
    this.q('.viewport-wrapper')?.classList.toggle('pm-pannable', this.view.zoom > 1);
    this.overlay.querySelectorAll('[data-zoom]').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(parseFloat(b.dataset.zoom) - this.view.zoom) < 0.01)));
    this.overlay.querySelectorAll('[data-fit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fit === this.view.fit)));
    this.setPressed('[data-view="flip-h"]', this.view.flipH);
    this.setPressed('[data-view="flip-v"]', this.view.flipV);
    const readout = this.q('.pm-zoom-readout');
    if (readout) readout.textContent = `${Math.round(this.view.zoom * 100)}%`;
  }

  toggleMode(mode) { this.setMode(this.mode === mode ? null : mode); }

  setMode(mode) {
    this.mode = mode;
    const root = this.q('.pm-root');
    root?.classList.toggle('pm-cinema', mode === 'cinema');
    root?.classList.toggle('pm-focus', mode === 'focus');
    this.setPressed('[data-mode="cinema"]', mode === 'cinema');
    this.setPressed('[data-mode="focus"]', mode === 'focus');
    if (mode === 'focus') this.closePanels();
  }

  /** Drag to pan and pinch to zoom, on the picture only; the controls are separate elements. */
  bindViewport() {
    const wrap = this.q('.viewport-wrapper');
    if (!wrap || this.mediaType !== 'video') return;
    if (typeof globalThis.ResizeObserver !== 'undefined') {
      this._ro = new globalThis.ResizeObserver(() => { this.measure(); this.setView({}); });
      this._ro.observe(wrap);
    }
    this.measure();
    const dist = () => { const [a, b] = [...this._pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    wrap.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType !== 'mouse') this.taps.pointerDown(e, wrap.getBoundingClientRect());
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { wrap.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      if (this._pointers.size === 2) this._pinch = { zoom: this.view.zoom, d: dist() };
    });
    wrap.addEventListener('pointermove', (e) => {
      const prev = this._pointers.get(e.pointerId);
      if (!prev) return;
      if (this._pointers.size === 2 && this._pinch) {
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.setView({ zoom: pinchZoom(this._pinch.zoom, this._pinch.d, dist()) });
      } else if (this._pointers.size === 1 && this.view.zoom > 1) {
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.setView({ panX: this.view.panX + (e.clientX - prev.x), panY: this.view.panY + (e.clientY - prev.y) });
      }
    });
    const up = (e) => {
      this._pointers.delete(e.pointerId);
      if (this._pointers.size < 2) this._pinch = null;
      if (e.pointerType === 'mouse' || e.type === 'pointercancel') { this.taps.cancel(); return; }
      const gesture = this.taps.pointerUp(e);
      if (gesture && this.view.zoom === 1) this.onGesture(gesture);
    };
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', up);
  }

  measure() {
    const wrap = this.q('.viewport-wrapper');
    if (wrap) this.box = { width: wrap.clientWidth, height: wrap.clientHeight };
  }

  destroy() {
    this.teardown();
    super.destroy();
  }

  /** Releases everything the viewer owns (timers, audio, mini-player, media keys) without touching the DOM it was given. */
  teardown() {
    this._gifAbort?.abort();
    this.stopWatch();
    this._detachSession?.();
    this._detachSession = null;
    clearInterval(this._ambientTimer);
    this.unlockOrientation();
    this.teardownAudio();
    globalThis.removeEventListener('resize', this._onResizeMini);
    this._mini?.remove();
    this._mini = null;
    // A viewer released while minimized must give its host back (enterMini hid it to keep the page from jumping).
    if (this.minimized && this.embedded && this.overlay) this.overlay.style.visibility = '';
    this.minimized = false;
    this._disposeMediaRecovery?.();
    this._disposeMediaRecovery = null;
    clearTimeout(this._idleTimer); clearTimeout(this._rippleTimer); clearTimeout(this._hoverTimer);
    this._ro?.disconnect();
    this._thumbs?.dispose();
    this._thumbs = null;
    if (this.remember && this.media && this.duration > 0) saveResume(this.userId, this.mediaKey, this.media.currentTime, this.duration);
    try { this._wavesurfer?.destroy(); } catch { /* already gone */ }
    this._wavesurfer = null;
    this._waveGen = (this._waveGen || 0) + 1; // drops a load still waiting on its import
    this._waveLoading = false; // destroy() mid-load emits neither ready nor error, so the wait never ends
    try { this.media?.pause(); } catch { /* ignore */ }
    document.removeEventListener('fullscreenchange', this._onFsChange);
    document.removeEventListener('webkitfullscreenchange', this._onFsChange);
    document.removeEventListener('pointerdown', this._onDocClick);
    if (this._onHostKey) this.overlay?.removeEventListener('keydown', this._onHostKey);
    this._onHostKey = null;
    if (this._pipActive) { try { document.exitPictureInPicture?.(); } catch { /* ignore */ } }
    this._boundOverlay = null;
  }

  applyInitialState() {
    const m = this.media;
    if (m) {
      m.volume = this.volume / 100;
      m.muted = this.isMuted;
      m.playbackRate = this.playbackSpeed;
      m.loop = this.loopEnabled;
      this.setPressed('[data-action="loop"]', this.loopEnabled);
      // Keep pitch natural when speed changes (default in modern browsers; explicit for older ones).
      if ('preservesPitch' in m) m.preservesPitch = true;
    }
    this.syncVolumeUi();
    this.syncMetadata();
    this.syncTransport();
    this.syncSection();
    this.syncPip();
    this.applyPicture();
    this.applyView();
    this.renderBookmarks();
    this.bindHover();
    this.syncCaptionUi();
    this.renderShortcuts('');
    this.convertTitles(this.overlay);
    if (this.autoplay && m) { m.muted = true; this.isMuted = true; this.syncVolumeUi(); this.togglePlay(); } // browsers only allow muted autoplay
  }

  /* ---------------- media events ---------------- */

  bindMedia() {
    const m = this.media;
    if (!m) return;
    m.addEventListener('loadedmetadata', () => { this.duration = m.duration; this.syncMetadata(); this.syncProgress(); this.syncAspect(); this.offerResume(); this.renderMarkers(); });
    m.addEventListener('durationchange', () => { this.duration = m.duration; this.syncMetadata(); });
    m.addEventListener('timeupdate', () => {
      this.currentTime = m.currentTime; this.syncProgress(); this.syncContents();
      if (this.remember && Date.now() - this._lastResumeSave > 5000 && this.duration > 0) { this._lastResumeSave = Date.now(); saveResume(this.userId, this.mediaKey, m.currentTime, this.duration); }
    });
    m.addEventListener('ended', () => clearResume(this.userId, this.mediaKey));
    m.addEventListener('seeked', () => { this.syncCaption(); this.syncContents(); });
    m.addEventListener('timeupdate', () => this.syncCaption());
    m.addEventListener('play', () => { this.isPlaying = true; this.syncTransport(); this.startSectionWatch(); this.touchActivity(); this.claimMediaSession(); });
    m.addEventListener('pause', () => { this.isPlaying = false; this.syncTransport(); this.touchActivity(); });
    m.addEventListener('ended', () => { this.isPlaying = false; this.syncTransport(); });
    m.addEventListener('error', () => this.showStatus(describeMediaError(m.error), 'error'));
    // Existing recovery helper: retries a source that failed to attach and resumes after a stall.
    this._disposeMediaRecovery?.();
    this._disposeMediaRecovery = addVideoErrorRecovery(m, { onError: () => {} });
    m.addEventListener('enterpictureinpicture', () => { this._pipActive = true; this.syncPip(); });
    m.addEventListener('leavepictureinpicture', () => { this._pipActive = false; this.syncPip(); });
  }

  /** Loop Section is enforced from the same media clock, checked every frame while playing. */
  /**
   * Per-frame work while playing (caption sync, Loop Section, frame readout). Uses requestVideoFrameCallback where the
   * browser has it, so it runs exactly once per presented frame with the frame's own media time; otherwise rAF.
   */
  startSectionWatch() {
    this.stopWatch();
    const m = this.media;
    if (!m) return;
    const useVfc = this.mediaType === 'video' && typeof m.requestVideoFrameCallback === 'function';
    const step = (_now, meta) => {
      if (!this.isPlaying || !this.media) return;
      this.syncCaption();
      this.syncFrameReadout();
      const t = meta && Number.isFinite(meta.mediaTime) ? meta.mediaTime : this.media.currentTime;
      const target = loopSeekTarget(t, this.activeRange());
      if (target !== null) this.media.currentTime = target;
      schedule();
    };
    const schedule = () => {
      if (useVfc) this._vfc = m.requestVideoFrameCallback(step);
      else this._raf = requestAnimationFrame(step);
    };
    schedule();
  }

  stopWatch() {
    cancelAnimationFrame(this._raf);
    if (this._vfc && this.media?.cancelVideoFrameCallback) this.media.cancelVideoFrameCallback(this._vfc);
    this._vfc = 0;
  }

  /** Hardware/OS media keys go to this viewer only while it is the one that last played. */
  claimMediaSession() {
    // Re-attach on every play: another viewer may have taken the keys since this one last played. The old detach is
    // token-guarded, so calling it for a session this viewer no longer owns is harmless.
    this._detachSession?.();
    this._detachSession = attachMediaSession({
      title: this.getFileName(),
      onPlay: () => this.media?.play?.(),
      onPause: () => this.media?.pause?.(),
      onSeekBy: (sec) => this.seekBy(sec),
    });
  }

  togglePlayIfPaused() { if (this.media?.paused) this.togglePlay(); }

  activeRange() {
    if (!this.section.enabled) return null;
    return validateRange(this.section.start, this.section.end, this.duration);
  }

  /* ---------------- input ---------------- */

  onClick(e) {
    if (this.onToolClick(e)) return;
    const speedBtn = e.target.closest('[data-speed]');
    if (speedBtn) return this.setSpeed(parseFloat(speedBtn.dataset.speed));
    const aspectBtn = e.target.closest('[data-aspect]');
    if (aspectBtn) return this.setAspect(aspectBtn.dataset.aspect);
    const menuBtn = e.target.closest('[data-menu]');
    if (menuBtn) return this.toggleMenu(menuBtn.dataset.menu);
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    this.closeMenus();
    this.handleControlAction(btn.dataset.action);
  }

  handleControlAction(action) {
    const m = this.media;
    switch (action) {
      case 'play-pause': return this.togglePlay();
      case 'skip-back': return this.seekBy(-SKIP_SECONDS);
      case 'skip-forward': return this.seekBy(SKIP_SECONDS);
      case 'toggle-mute': return this.setMuted(!this.isMuted);
      case 'loop':
        this.loopEnabled = !this.loopEnabled;
        if (m) m.loop = this.loopEnabled; // native looping restarts playback by itself
        this.setPressed('[data-action="loop"]', this.loopEnabled);
        return;
      case 'pip': return this.togglePip();
      case 'fullscreen': return this.toggleFullscreen();
      case 'toggle-waveform': return this.toggleWaveform();
      case 'toggle-captions': return this.setCaptionsOn(!this.captionsOn);
      case 'mini': return this.enterMini();
      case 'ui-mode': return this.setUiMode(this.uiMode === 'advanced' ? 'simple' : 'advanced');
      case 'section-replay': {
        const r = this.activeRange() || validateRange(this.section.start, this.section.end, this.duration);
        if (r.ok && m) { m.currentTime = r.start; this.togglePlayIfPaused(); }
        return undefined;
      }
      case 'section-start': this.section.start = m ? m.currentTime : 0; return this.afterSectionEdit();
      case 'section-end': this.section.end = m ? m.currentTime : 0; return this.afterSectionEdit();
      case 'section-toggle': this.section.enabled = !this.section.enabled; return this.afterSectionEdit(true);
      case 'section-clear': this.section = { start: null, end: null, enabled: false }; return this.syncSection();
      case 'add-to-timeline': return this.onConfirm({ action: 'addToTimeline', mediaUrl: this.mediaUrl, mediaType: this.mediaType });
      case 'use-media': return this.onConfirm({ action: 'useMedia', mediaUrl: this.mediaUrl, mediaType: this.mediaType });
    }
  }

  onKeyDown(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target)) return;
    if (e.key === 'Escape') {
      // Close the innermost thing first: menu, then panel, then a viewing mode.
      if (this.closeMenus() || this.closePanels() || (this.mode && (this.setMode(null), true))) e.stopPropagation();
      return;
    }
    // Buttons and the seek slider handle Space/Enter/arrows themselves.
    const onButton = e.target.closest?.('button');
    const onSlider = e.target.classList?.contains('scrubber-track');
    const handled = (() => {
      switch (e.key) {
        case ' ': if (onButton) return false; this.togglePlay(); return true;
        case 'k': case 'K': this.togglePlay(); return true;
        case 'j': case 'J': this.seekBy(-SKIP_SECONDS); return true;
        case 'l': case 'L': this.seekBy(SKIP_SECONDS); return true;
        case 'ArrowLeft': if (onSlider || e.target.type === 'range') return false; this.seekBy(-ARROW_SECONDS); return true;
        case 'ArrowRight': if (onSlider || e.target.type === 'range') return false; this.seekBy(ARROW_SECONDS); return true;
        case 'ArrowUp': if (e.target.classList?.contains('volume-input')) return false; this.setVolume(this.volume + 5); return true;
        case 'ArrowDown': if (e.target.classList?.contains('volume-input')) return false; this.setVolume(this.volume - 5); return true;
        case 'c': case 'C': if (!this.tracks.length) return false; this.setCaptionsOn(!this.captionsOn); return true;
        case 'b': case 'B': if (this.mediaType === 'image') return false; this.onNav('add-bookmark'); return true;
        case ',': if (!this.frameRate) return false; this.stepFrame(-1); return true;
        case '.': if (!this.frameRate) return false; this.stepFrame(1); return true;
        case 'm': case 'M': this.setMuted(!this.isMuted); return true;
        case 'f': case 'F': this.toggleFullscreen(); return true;
        default: return false;
      }
    })();
    if (handled && this.media) e.preventDefault();
  }

  bindScrubber() {
    const track = this.overlay.querySelector('.scrubber-track');
    if (!track) return;
    const seekFromEvent = (e) => this.seekTo(timeFromPointer(e.clientX, track.getBoundingClientRect(), this.duration));
    track.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      this._scrubbing = true;
      try { track.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      track.classList.add('scrubbing');
      seekFromEvent(e);
    });
    track.addEventListener('pointermove', (e) => { if (this._scrubbing) seekFromEvent(e); });
    const end = (e) => {
      if (!this._scrubbing) return;
      this._scrubbing = false;
      track.classList.remove('scrubbing');
      try { track.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? SKIP_SECONDS : ARROW_SECONDS;
      const next = {
        ArrowLeft: this.currentTime - step, ArrowDown: this.currentTime - step,
        ArrowRight: this.currentTime + step, ArrowUp: this.currentTime + step,
        Home: 0, End: this.duration, PageDown: this.currentTime - SKIP_SECONDS, PageUp: this.currentTime + SKIP_SECONDS,
      }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      this.seekTo(next);
    });
  }

  /* ---------------- actions ---------------- */

  togglePlay() {
    const m = this.media;
    if (!m) return;
    if (!m.paused && !m.ended) { m.pause(); return; }
    // Autoplay/permission rules can reject play(): tell the user instead of failing silently.
    Promise.resolve(m.play()).catch((err) => {
      if (err?.name === 'NotAllowedError') this.showStatus('Your browser blocked playback. Press play again to start.', 'warn');
      else if (err?.name === 'NotSupportedError') this.showStatus(describeMediaError({ code: 4 }), 'error');
      else if (err?.name !== 'AbortError') this.showStatus(describeMediaError(m.error), 'error');
    });
  }

  seekTo(time) {
    if (!this.media || !(this.duration > 0)) return;
    const t = clamp(time, 0, this.duration);
    this.media.currentTime = t;
    this.currentTime = t;
    this.syncProgress();
  }

  seekBy(delta) { this.seekTo((this.media ? this.media.currentTime : 0) + delta); }

  setVolume(value) {
    this.volume = clamp(Math.round(value) || 0, 0, 100);
    this.isMuted = this.volume === 0;
    if (this.media) { this.media.volume = this.volume / 100; this.media.muted = this.isMuted; }
    this.syncVolumeUi();
    savePrefs(this.userId, { volume: this.volume, muted: this.isMuted });
  }

  setMuted(muted) {
    this.isMuted = muted;
    if (!muted && this.volume === 0) this.volume = 50;
    if (this.media) { this.media.muted = muted; this.media.volume = this.volume / 100; }
    this.syncVolumeUi();
    savePrefs(this.userId, { volume: this.volume, muted });
  }

  setSpeed(speed) {
    if (!PLAYBACK_SPEEDS.includes(speed)) return;
    this.playbackSpeed = speed;
    if (this.media) this.media.playbackRate = speed;
    this.overlay.querySelector('.speed-btn').textContent = `${speed}x`;
    this.overlay.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-checked', String(parseFloat(b.dataset.speed) === speed)));
    this.closeMenus();
    savePrefs(this.userId, { speed });
  }

  setAspect(option) {
    if (!ASPECT_OPTIONS.includes(option)) return;
    this.aspectRatio = option;
    this.overlay.querySelector('.aspect-btn').textContent = option;
    this.overlay.querySelectorAll('[data-aspect]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.aspect === option)));
    this.syncAspect();
    this.closeMenus();
  }

  toggleMenu(name) {
    const menu = this.overlay.querySelector(`[data-menu-for="${name}"]`);
    if (!menu) return;
    const open = menu.hidden;
    this.closeMenus();
    menu.hidden = !open;
    this.overlay.querySelector(`[data-menu="${name}"]`)?.setAttribute('aria-expanded', String(open));
  }

  /** @returns {boolean} true if a menu was open */
  closeMenus() {
    let was = false;
    this.overlay?.querySelectorAll('.pm-menu').forEach((menu) => { if (!menu.hidden) was = true; menu.hidden = true; });
    this.overlay?.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    return was;
  }

  fullscreenTarget() { return this.overlay?.querySelector('.previewmedia-container'); }

  toggleFullscreen() {
    const el = this.fullscreenTarget();
    const request = el?.requestFullscreen || el?.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const current = document.fullscreenElement || document.webkitFullscreenElement;
    if (!request) {
      // iOS Safari only fullscreens the video element itself.
      if (this.media?.webkitEnterFullscreen) { try { this.media.webkitEnterFullscreen(); return; } catch { /* fall through */ } }
      this.showStatus("Fullscreen isn't available in this browser.", 'warn');
      return;
    }
    const result = current ? exit.call(document) : request.call(el);
    Promise.resolve(result).catch(() => this.showStatus('Fullscreen was blocked by the browser.', 'warn'));
  }

  syncFullscreen() {
    const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
    this.isFullscreen = on;
    if (on) this.lockOrientation(); else this.unlockOrientation();
    this.touchActivity();
    this.setPressed('[data-action="fullscreen"]', on);
  }

  async togglePip() {
    const m = this.media;
    if (!m || !document.pictureInPictureEnabled || m.disablePictureInPicture) {
      this.showStatus("Picture-in-picture isn't available for this video in your browser.", 'warn');
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await m.requestPictureInPicture();
    } catch (err) {
      this.showStatus(err?.name === 'InvalidStateError' ? 'Wait for the video to load, then try picture-in-picture again.' : "Picture-in-picture couldn't start.", 'warn');
    }
  }

  syncPip() {
    const btn = this.overlay?.querySelector('[data-action="pip"]');
    if (!btn) return;
    const supported = !!document.pictureInPictureEnabled && !this.media?.disablePictureInPicture;
    btn.classList.toggle('is-unsupported', !supported);
    btn.dataset.tooltip = supported ? 'Picture in picture' : "Picture-in-picture isn't supported here";
    btn.setAttribute('aria-pressed', String(!!this._pipActive));
  }

  /** Waveform is drawn from the real audio only when asked for; WaveSurfer shares our media element, so nothing plays twice. */
  async toggleWaveform() {
    const host = this.overlay.querySelector('.pm-waveform');
    if (!host || !this.media) return;
    this.showWaveform = !this.showWaveform;
    host.hidden = !this.showWaveform;
    this.setPressed('[data-action="toggle-waveform"]', this.showWaveform);
    if (!this.showWaveform || this._wavesurfer || this._waveLoading) return;

    this._waveLoading = true;
    const gen = this._waveGen;
    host.dataset.state = 'loading';
    host.textContent = 'Reading audio…';
    try {
      const { default: WaveSurfer } = await import('wavesurfer.js');
      if (gen !== this._waveGen) return;
      host.textContent = '';
      // create() starts the load itself; a second ws.load() would abort it and fail the waveform.
      const ws = WaveSurfer.create({
        container: host, media: this.media, url: this.media.currentSrc || this.media.src, height: 56, normalize: true,
        waveColor: 'rgba(255,255,255,0.35)', progressColor: '#d9ff00', cursorColor: '#d9ff00', barWidth: 2, barGap: 1, barRadius: 2,
      });
      this._wavesurfer = ws;
      await new Promise((resolve, reject) => { ws.once('ready', resolve); ws.once('error', reject); });
      host.dataset.state = 'ready';
    } catch (err) {
      if (gen !== this._waveGen) return;
      try { this._wavesurfer?.destroy(); } catch { /* ignore */ }
      this._wavesurfer = null;
      host.dataset.state = 'error';
      host.textContent = '';
      this.showWaveform = false;
      host.hidden = true;
      this.setPressed('[data-action="toggle-waveform"]', false);
      this.showStatus(
        err?.name === 'EncodingError' || /decode/i.test(err?.message || '')
          ? "This file's audio couldn't be read for a waveform."
          : "The waveform couldn't be loaded. The video host may not allow it.",
        'warn');
    } finally {
      if (gen === this._waveGen) this._waveLoading = false;
    }
  }

  afterSectionEdit(toggled = false) {
    const { start, end } = this.section;
    if (start !== null && end !== null) {
      const check = validateRange(start, end, this.duration);
      if (!check.ok) {
        this.section.enabled = false;
        this.showStatus(check.error, 'warn');
      } else if (!toggled) {
        this.section.enabled = true; // setting both ends turns the section on
      }
    } else if (toggled) {
      this.section.enabled = false;
    }
    if (this.section.enabled && this.media) {
      const r = this.activeRange();
      if (r?.ok && (this.media.currentTime < r.start || this.media.currentTime > r.end)) this.media.currentTime = r.start;
    }
    this.syncSection();
  }

  /* ---------------- DOM patches (never re-render) ---------------- */

  q(sel) { return this.overlay?.querySelector(sel) || this._mini?.querySelector(sel) || null; }

  setPressed(sel, on) {
    const el = this.q(sel);
    if (!el) return;
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('active', on);
  }

  syncTransport() {
    const mini = this.q('[data-mini="play"]');
    if (mini) { mini.textContent = this.isPlaying ? '⏸' : '▶'; mini.setAttribute('aria-label', this.isPlaying ? 'Pause' : 'Play'); }
    const btn = this.q('.play-btn');
    if (!btn) return;
    btn.textContent = this.isPlaying ? '⏸' : '▶';
    btn.setAttribute('aria-label', this.isPlaying ? 'Pause' : 'Play');
    btn.classList.toggle('playing', this.isPlaying);
  }

  syncProgress() {
    const pct = progressPercent(this.currentTime, this.duration);
    const progress = this.q('.scrubber-progress');
    const handle = this.q('.scrubber-handle');
    const track = this.q('.scrubber-track');
    if (progress) progress.style.width = `${pct}%`;
    if (handle) handle.style.left = `${pct}%`;
    const cur = this.q('.current-time');
    if (cur) cur.textContent = formatTime(this.currentTime);
    const total = this.q('.total-time');
    if (total) total.textContent = formatTime(this.duration);
    if (track) {
      track.setAttribute('aria-valuemax', String(Math.floor(this.duration || 0)));
      track.setAttribute('aria-valuenow', String(Math.floor(this.currentTime || 0)));
      track.setAttribute('aria-valuetext', `${formatTime(this.currentTime)} of ${formatTime(this.duration)}`);
    }
  }

  syncVolumeUi() {
    const shown = this.isMuted ? 0 : this.volume;
    const input = this.q('.volume-input');
    if (input && String(input.value) !== String(shown)) input.value = String(shown);
    const label = this.q('.volume-value');
    if (label) label.textContent = `${shown}%`;
    const btn = this.q('.volume-btn');
    if (btn) {
      btn.textContent = shown === 0 ? '🔇' : shown < 33 ? '🔈' : shown < 66 ? '🔉' : '🔊';
      btn.setAttribute('aria-label', this.isMuted ? 'Unmute' : 'Mute');
      btn.classList.toggle('muted', this.isMuted);
    }
  }

  syncMetadata() {
    const info = describeMetadata({
      videoWidth: this.media?.videoWidth, videoHeight: this.media?.videoHeight, duration: this.duration,
    });
    Object.entries(info).forEach(([key, value]) => {
      const el = this.q(`[data-info="${key}"]`);
      if (el) el.textContent = value;
    });
    // Audio and images have no frame rate or picture size.
    if (this.mediaType !== 'video') {
      this.q('[data-info="resolution"]')?.closest('.info-section')?.setAttribute('hidden', '');
      this.q('[data-info="frameRate"]')?.closest('.info-section')?.setAttribute('hidden', '');
    }
  }

  syncAspect() {
    const wrapper = this.q('.viewport-wrapper');
    if (wrapper) wrapper.style.aspectRatio = aspectCss(this.aspectRatio, this.media?.videoWidth, this.media?.videoHeight);
  }

  syncSection() {
    const { start, end, enabled } = this.section;
    const bar = this.q('.pm-section');
    const both = start !== null && end !== null && validateRange(start, end, this.duration).ok;
    if (bar) {
      bar.hidden = !both || !(this.duration > 0);
      if (!bar.hidden) {
        bar.style.left = `${progressPercent(start, this.duration)}%`;
        bar.style.width = `${progressPercent(end, this.duration) - progressPercent(start, this.duration)}%`;
      }
      bar.classList.toggle('active', enabled);
    }
    const toggle = this.q('[data-action="section-toggle"]');
    if (toggle) { toggle.disabled = !both; toggle.setAttribute('aria-pressed', String(enabled && both)); toggle.classList.toggle('active', enabled && both); }
    const clear = this.q('[data-action="section-clear"]');
    if (clear) clear.disabled = start === null && end === null;
    const replay = this.q('[data-action="section-replay"]');
    if (replay) replay.disabled = !both;
    ['start', 'end'].forEach((edge) => {
      const input = this.q(`[data-section-input="${edge}"]`);
      if (input && input !== document.activeElement) input.value = this.section[edge] === null ? '' : formatTime(this.section[edge]);
    });
    ['start', 'end'].forEach((edge) => {
      const h = this.q(`[data-handle="${edge}"]`);
      if (h) { h.setAttribute('aria-valuenow', String(Math.round(this.section[edge] ?? 0))); h.setAttribute('aria-valuetext', formatTime(this.section[edge] ?? 0)); }
    });
    const readout = this.q('.pm-section-readout');
    if (readout) {
      readout.textContent = both
        ? `${formatTime(start)} – ${formatTime(end)} (${formatTime(end - start)})${enabled ? ' · looping' : ''}`
        : start !== null ? `Start ${formatTime(start)} — now set an end` : end !== null ? `End ${formatTime(end)} — now set a start` : '';
    }
  }

  showStatus(message, tone = 'info') {
    const el = this.q('.pm-status');
    if (!el) return;
    el.textContent = message;
    el.dataset.tone = tone;
    el.hidden = !message;
    clearTimeout(this._statusTimer);
    if (tone !== 'error') this._statusTimer = setTimeout(() => { el.hidden = true; }, 6000);
  }

  /* Back-compat for callers of the old API. */
  getProgressPercent() { return progressPercent(this.currentTime, this.duration); }
  formatTime(seconds) { return formatTime(seconds); }
  updateProgress() { this.syncProgress(); }
}

export default PreviewMediaModal;
