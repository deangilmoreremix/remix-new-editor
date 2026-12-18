/**
 * Personalizer
 *
 * A visual canvas-based editor for building personalized web pages/domains.
 * Users drag DOM elements onto a canvas, personalize them with tokens,
 * and preview how the page renders for different contacts.
 *
 * Architecture:
 *  - Canvas: free-form DOM canvas with absolute positioning
 *  - Elements: text, image, button, form, video, spacer
 *  - Personalization: token-aware bindings per element
 *  - Preview: live contact switching with token resolution
 */

import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner } from '../lib/thumbnails.js';
import { showToast } from '../lib/loading.js';
import { navigate } from '../lib/router.js';
import { escapeHtml } from '../lib/security.js';
import { mountPersonalizeTrigger, replaceTokensInPrompt, inspectPromptTokens, getSelectedContactId, setSelectedContactId } from './personalize/personalizePopover.js';
import { mountPersonalizationHub, unmountPersonalizationHub } from './personalize/PersonalizationHubPanel.js';
import { createFreeAiSection } from './freeAI/FreeAiSection.js';
import { TOKEN_KEYS, TOKEN_LABELS, buildVariables } from './personalize/tokenSchema.js';
import { getActiveProfile, listProfiles } from '../lib/contactStore.js';
import { getSocialProfiles } from '../lib/socialIdentity.js';
import { consumePersonalizerHandoff, clearPersonalizerHandoff } from '../lib/personalizerHandoff.js';

// ─── Canvas / element types ────────────────────────────────────────────────

const ELEMENT_TYPES = {
  TEXT: 'text',
  HEADING: 'heading',
  IMAGE: 'image',
  BUTTON: 'button',
  FORM: 'form',
  VIDEO: 'video',
  SPACER: 'spacer',
  CONTAINER: 'container',
};

const DEFAULT_ELEMENT_STYLES = {
  [ELEMENT_TYPES.TEXT]: {
    width: 300,
    height: 80,
    fontSize: 16,
    fontFamily: 'Inter, sans-serif',
    color: '#ffffff',
    backgroundColor: 'transparent',
    padding: 8,
    borderRadius: 0,
    text: 'Double-click to edit text. Use {{token}} for personalization.',
  },
  [ELEMENT_TYPES.HEADING]: {
    width: 400,
    height: 60,
    fontSize: 32,
    fontFamily: 'Inter, sans-serif',
    fontWeight: 700,
    color: '#ffffff',
    backgroundColor: 'transparent',
    padding: 8,
    borderRadius: 0,
    text: 'Welcome, {{firstName}}!',
  },
  [ELEMENT_TYPES.IMAGE]: {
    width: 240,
    height: 160,
    src: '',
    alt: 'Personalized image',
    objectFit: 'cover',
    borderRadius: 8,
  },
  [ELEMENT_TYPES.BUTTON]: {
    width: 160,
    height: 44,
    text: 'Click Me',
    backgroundColor: '#d9ff00',
    color: '#000000',
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 600,
    href: 'https://example.com',
  },
  [ELEMENT_TYPES.FORM]: {
    width: 320,
    height: 200,
    fields: 'name,email,company',
    submitText: 'Submit',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    padding: 16,
  },
  [ELEMENT_TYPES.VIDEO]: {
    width: 480,
    height: 270,
    src: '',
    poster: '',
    autoplay: false,
    controls: true,
    borderRadius: 8,
  },
  [ELEMENT_TYPES.SPACER]: {
    width: 200,
    height: 40,
    backgroundColor: 'transparent',
  },
  [ELEMENT_TYPES.CONTAINER]: {
    width: 600,
    height: 400,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
};

const CANVAS_PRESETS = [
  { label: 'Blank', width: 1280, height: 720 },
  { label: 'Landing Page', width: 1280, height: 800 },
  { label: 'Email', width: 600, height: 800 },
  { label: 'Social Post', width: 1080, height: 1080 },
  { label: 'Story', width: 1080, height: 1920 },
  { label: 'Banner', width: 728, height: 90 },
];

// ─── Helpers ──────────────────────────────────────────────────────────────

function generateId() {
  return `${Date.now()}/${Math.random().toString(36).slice(2, 9)}`;
}

function _quickChecksum(value) {
  // Simple integrity hash for localStorage data tampering detection.
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return String(Math.abs(h) || 0);
}

function clamp(value, min, max) {
  if (typeof value !== 'number' || Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function createDeleteButton(onDelete) {
  const btn = document.createElement('button');
  btn.className = 'dom-delete-btn';
  btn.innerHTML = '&times;';
  btn.style.cssText = `
    position: absolute;
    top: -8px;
    right: -8px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 1px solid rgba(0,0,0,0.2);
    background: rgba(239, 68, 68, 0.9);
    color: white;
    font-size: 12px;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    z-index: 5;
    display: none;
    padding: 0;
  `;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onDelete();
  });
  return btn;
}

// ─── Element renderers ─────────────────────────────────────────────────────

function renderTextElement(options, onChange) {
  const el = document.createElement('div');
  el.contentEditable = 'true';
  el.innerText = options.text || '';
  el.style.cssText = `
    width: 100%;
    height: 100%;
    font-size: ${options.fontSize || 16}px;
    font-family: ${options.fontFamily || 'Inter, sans-serif'};
    font-weight: ${options.fontWeight || 400};
    color: ${options.color || '#ffffff'};
    background-color: ${options.backgroundColor || 'transparent'};
    padding: ${options.padding || 8}px;
    border-radius: ${options.borderRadius || 0}px;
    overflow: hidden;
    outline: none;
    word-break: break-word;
    line-height: 1.4;
  `;
  el.addEventListener('input', () => {
    if (typeof onChange === 'function') onChange(el.innerText);
  });
  el.addEventListener('blur', () => {
    if (typeof onChange === 'function') onChange(el.innerText);
  });
  return el;
}

function renderImageElement(options) {
  const el = document.createElement('img');
  el.src = options.src || '';
  el.alt = options.alt || '';
  el.onerror = () => {
    el.style.opacity = '0.25';
    el.style.border = '1px dashed rgba(255,255,255,0.15)';
  };
  el.style.cssText = `
    width: 100%;
    height: 100%;
    object-fit: ${options.objectFit || 'cover'};
    border-radius: ${options.borderRadius || 0}px;
    background: rgba(255,255,255,0.05);
    display: block;
  `;
  return el;
}

function renderButtonElement(options) {
  const el = document.createElement('a');
  el.href = options.href || '#';
  el.innerText = options.text || 'Button';
  el.style.cssText = `
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    background-color: ${options.backgroundColor || '#d9ff00'};
    color: ${options.color || '#000000'};
    border-radius: ${options.borderRadius || 8}px;
    font-size: ${options.fontSize || 14}px;
    font-weight: ${options.fontWeight || 600};
    text-decoration: none;
    padding: 0 16px;
    box-sizing: border-box;
  `;
  return el;
}

function renderFormElement(options) {
  const el = document.createElement('div');
  el.style.cssText = `
    width: 100%;
    height: 100%;
    background-color: ${options.backgroundColor || 'rgba(255,255,255,0.05)'};
    border-radius: ${options.borderRadius || 12}px;
    padding: ${options.padding || 16}px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: #ffffff;
    font-family: Inter, sans-serif;
    font-size: 14px;
  `;

  const fields = (options.fields || 'name,email').split(',').map((f) => f.trim()).filter(Boolean);
  fields.forEach((field) => {
    const input = document.createElement('input');
    input.type = field === 'email' ? 'email' : 'text';
    input.placeholder = field.charAt(0).toUpperCase() + field.slice(1);
    input.style.cssText = `
      width: 100%;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.12);
      background: rgba(0,0,0,0.25);
      color: #fff;
      font-size: 13px;
      outline: none;
      box-sizing: border-box;
    `;
    el.appendChild(input);
  });

  const submit = document.createElement('button');
  submit.type = 'button';
  submit.innerText = options.submitText || 'Submit';
  submit.style.cssText = `
    margin-top: 4px;
    padding: 8px 12px;
    border-radius: 6px;
    border: none;
    background: #d9ff00;
    color: #000;
    font-weight: 600;
    font-size: 13px;
    cursor: pointer;
  `;
  el.appendChild(submit);

  return el;
}

function renderVideoElement(options) {
  const el = document.createElement('video');
  el.src = options.src || '';
  el.controls = !!options.controls;
  el.style.cssText = `
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: ${options.borderRadius || 0}px;
    background: #000;
    display: block;
  `;
  return el;
}

function renderSpacerElement(options) {
  const el = document.createElement('div');
  el.style.cssText = `
    width: 100%;
    height: 100%;
    background-color: ${options.backgroundColor || 'transparent'};
    border: 1px dashed rgba(255,255,255,0.08);
    border-radius: 4px;
  `;
  return el;
}

function renderContainerElement(options) {
  const el = document.createElement('div');
  el.style.cssText = `
    width: 100%;
    height: 100%;
    background-color: ${options.backgroundColor || 'rgba(255,255,255,0.03)'};
    border-radius: ${options.borderRadius || 12}px;
    padding: ${options.padding || 16}px;
    box-sizing: border-box;
    border: ${options.borderWidth || 1}px solid ${options.borderColor || 'rgba(255,255,255,0.08)'};
  `;
  el.innerText = 'Container';
  el.style.color = 'rgba(255,255,255,0.4)';
  el.style.fontSize = '12px';
  return el;
}

// ─── Main Studio ───────────────────────────────────────────────────────────

export function Personalizer() {
  const container = document.createElement('div');
  container.className = 'personalizer-studio studio-short-scroll w-full h-full flex flex-col bg-app-bg overflow-hidden';

  // Top bar + drawer
  const chromeContainer = document.createElement('div');
  chromeContainer.style.cssText = 'flex: 0 0 auto;';
  mountStudioChrome(chromeContainer, { currentRoute: 'personalizer', title: 'Personalizer' });
  // The banner carries the page title, so the bar below it keeps only the controls.
  chromeContainer.querySelector('.studio-topbar__title')?.remove();
  container.appendChild(createEditorBanner('personalizer', 'Personalizer', 'Design one video or page, then personalise it for every viewer'));
  container.appendChild(chromeContainer);

  // Recorder is a feature of the apps that need a video, not a side-menu app: open it from here (Video Outreach
  // has its own Record step). Same outline-button recipe as the rest of the app.
  const recordBtn = document.createElement('button');
  recordBtn.type = 'button';
  recordBtn.dataset.testid = 'personalizer-record';
  recordBtn.className = 'px-4 py-1.5 rounded-full text-xs font-bold border border-white/10 text-secondary hover:text-white hover:border-primary/60 transition-colors';
  recordBtn.textContent = 'Record a video';
  recordBtn.title = 'Open the Recorder to record your screen and camera';
  recordBtn.onclick = () => navigate('recorder');
  const topbarEl = chromeContainer.querySelector('.studio-topbar');
  if (topbarEl) {
    topbarEl.appendChild(recordBtn);
  } else {
    const row = document.createElement('div');
    row.className = 'flex justify-end px-4 py-2';
    row.appendChild(recordBtn);
    chromeContainer.appendChild(row);
  }

  // Main layout: sidebar + canvas
  const main = document.createElement('div');
  main.style.cssText = `
    flex: 1;
    display: flex;
    min-height: 0;
    overflow: hidden;
  `;

  // ─── Left Sidebar ───────────────────────────────────────────────────────
  const sidebar = document.createElement('aside');
  sidebar.className = 'dom-sidebar';
  sidebar.style.cssText = `
    width: 260px;
    background: rgba(0,0,0,0.25);
    border-right: 1px solid rgba(255,255,255,0.06);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    flex-shrink: 0;
  `;

  // Sidebar: Elements palette
  const paletteTitle = document.createElement('div');
  paletteTitle.className = 'dom-sidebar-title';
  paletteTitle.innerText = 'Elements';
  paletteTitle.style.cssText = `
    padding: 16px 16px 8px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: rgba(255,255,255,0.5);
  `;
  sidebar.appendChild(paletteTitle);

  const paletteGrid = document.createElement('div');
  paletteGrid.className = 'dom-palette-grid';
  paletteGrid.style.cssText = `
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding: 0 12px 12px;
  `;

  const paletteItems = [
    { type: ELEMENT_TYPES.HEADING, label: 'Heading', icon: 'H' },
    { type: ELEMENT_TYPES.TEXT, label: 'Text', icon: 'T' },
    { type: ELEMENT_TYPES.IMAGE, label: 'Image', icon: '🖼' },
    { type: ELEMENT_TYPES.BUTTON, label: 'Button', icon: '⬚' },
    { type: ELEMENT_TYPES.FORM, label: 'Form', icon: '☰' },
    { type: ELEMENT_TYPES.VIDEO, label: 'Video', icon: '▶' },
    { type: ELEMENT_TYPES.SPACER, label: 'Spacer', icon: '—' },
    { type: ELEMENT_TYPES.CONTAINER, label: 'Container', icon: '▢' },
  ];

  paletteItems.forEach(({ type, label, icon }) => {
    const btn = document.createElement('button');
    btn.className = 'dom-palette-item';
    btn.dataset.type = type;
    btn.innerHTML = `<span style="font-size:18px;">${icon}</span><span style="font-size:11px;">${label}</span>`;
    btn.style.cssText = `
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 10px 6px;
      border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.08);
      background: transparent;
      color: rgba(255,255,255,0.8);
      cursor: grab;
      transition: all 0.15s ease;
      font-family: inherit;
    `;
    btn.addEventListener('mouseenter', () => {
      btn.style.background = 'transparent';
      btn.style.borderColor = 'rgba(255,255,255,0.32)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'transparent';
      btn.style.borderColor = 'rgba(255,255,255,0.08)';
    });
    btn.draggable = true;
    btn.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-dom-element', type);
      e.dataTransfer.effectAllowed = 'copy';
    });
    btn.addEventListener('click', () => {
      addElement(type);
      showToast(`Added ${label}`);
    });
    paletteGrid.appendChild(btn);
  });
  sidebar.appendChild(paletteGrid);

  // Sidebar: Canvas settings
  const canvasTitle = document.createElement('div');
  canvasTitle.className = 'dom-sidebar-title';
  canvasTitle.innerText = 'Canvas';
  canvasTitle.style.cssText = `
    padding: 16px 16px 8px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: rgba(255,255,255,0.5);
  `;
  sidebar.appendChild(canvasTitle);

  const presetRow = document.createElement('div');
  presetRow.style.cssText = `
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0 12px 12px;
  `;
  CANVAS_PRESETS.forEach((preset) => {
    const btn = document.createElement('button');
    btn.className = 'dom-preset-btn';
    btn.innerText = preset.label;
    btn.style.cssText = `
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.08);
      background: transparent;
      color: rgba(255,255,255,0.7);
      font-size: 11px;
      cursor: pointer;
      font-family: inherit;
    `;
    btn.addEventListener('click', () => {
      setCanvasSize(preset.width, preset.height);
    });
    presetRow.appendChild(btn);
  });
  sidebar.appendChild(presetRow);

  const sizeRow = document.createElement('div');
  sizeRow.style.cssText = `
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 0 12px 12px;
    font-size: 12px;
    color: rgba(255,255,255,0.6);
  `;
  const wLabel = document.createElement('span');
  wLabel.innerText = 'W';
  const wInput = document.createElement('input');
  wInput.type = 'number';
  wInput.value = 1280;
  wInput.style.cssText = `
    width: 70px;
    padding: 4px 8px;
    border-radius: 4px;
    border: 1px solid rgba(255,255,255,0.1);
    background: rgba(0,0,0,0.3);
    color: #fff;
    font-size: 12px;
  `;
  const hLabel = document.createElement('span');
  hLabel.innerText = 'H';
  const hInput = document.createElement('input');
  hInput.type = 'number';
  hInput.value = 720;
  hInput.style.cssText = wInput.style.cssText;
  sizeRow.append(wLabel, wInput, hLabel, hInput);
  sidebar.appendChild(sizeRow);

  const applySizeBtn = document.createElement('button');
  applySizeBtn.innerText = 'Apply Size';
  applySizeBtn.style.cssText = `
    margin: 0 12px 12px;
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.12);
    background: transparent;
    color: #fff;
    font-size: 12px;
    cursor: pointer;
    font-family: inherit;
  `;
  applySizeBtn.addEventListener('click', () => {
    const w = parseInt(wInput.value, 10) || 1280;
    const h = parseInt(hInput.value, 10) || 720;
    setCanvasSize(w, h);
  });
  sidebar.appendChild(applySizeBtn);

  const saveBtn = document.createElement('button');
  saveBtn.innerText = 'Save Canvas';
  saveBtn.style.cssText = `
    margin: 0 12px 12px;
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.12);
    background: transparent;
    color: #fff;
    font-size: 12px;
    cursor: pointer;
    font-family: inherit;
  `;
  saveBtn.addEventListener('click', () => {
    try {
      const payload = JSON.stringify({ elements, canvasWidth, canvasHeight, checksum: _quickChecksum([...elements, canvasWidth, canvasHeight]) });
      localStorage.setItem('personalizer-canvas', payload);
      showToast('Canvas saved');
    } catch {
      showToast('Save failed — storage may be full');
    }
  });
  sidebar.appendChild(saveBtn);

  const loadBtn = document.createElement('button');
  loadBtn.innerText = 'Load Canvas';
  loadBtn.style.cssText = `
    margin: 0 12px 12px;
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.12);
    background: transparent;
    color: #fff;
    font-size: 12px;
    cursor: pointer;
    font-family: inherit;
  `;
  loadBtn.addEventListener('click', () => {
    const raw = localStorage.getItem('personalizer-canvas');
    if (!raw) {
      showToast('No saved canvas found');
      return;
    }
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || typeof data.checksum !== 'string') {
        showToast('Saved canvas appears corrupted');
        return;
      }
      const expected = _quickChecksum([...(data.elements || []), data.canvasWidth, data.canvasHeight]);
      if (data.checksum !== expected) {
        showToast('Saved canvas integrity check failed');
        return;
      }
      elements = data.elements || [];
      canvasWidth = data.canvasWidth || 1280;
      canvasHeight = data.canvasHeight || 720;
      setCanvasSize(canvasWidth, canvasHeight);
      selectedElementId = null;
      renderCanvas();
      renderPropertiesPanel();
      showToast('Canvas loaded');
    } catch {
      showToast('Failed to load canvas');
    }
  });
  sidebar.appendChild(loadBtn);

  // Sidebar: Personalization
  const personalizeTitle = document.createElement('div');
  personalizeTitle.className = 'dom-sidebar-title';
  personalizeTitle.innerText = 'Personalization';
  personalizeTitle.style.cssText = `
    padding: 16px 16px 8px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: rgba(255,255,255,0.5);
  `;
  sidebar.appendChild(personalizeTitle);

  const contactRow = document.createElement('div');
  contactRow.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 12px 12px;
  `;
  const contactLabel = document.createElement('label');
  contactLabel.innerText = 'Active Contact';
  contactLabel.style.cssText = 'font-size: 11px; color: rgba(255,255,255,0.5);';
  const contactSelect = document.createElement('select');
  contactSelect.style.cssText = `
    width: 100%;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.1);
    background: rgba(0,0,0,0.3);
    color: #fff;
    font-size: 12px;
    font-family: inherit;
  `;
  const profiles = listProfiles();
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.innerText = '— None —';
  contactSelect.appendChild(defaultOption);
  profiles.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.innerText = p.contact?.name || p.id;
    contactSelect.appendChild(opt);
  });
  contactSelect.addEventListener('change', () => {
    const id = contactSelect.value || null;
    setSelectedContactId(id);
    renderCanvasPreview();
  });
  contactRow.append(contactLabel, contactSelect);
  sidebar.appendChild(contactRow);

  // Quick token list
  const tokenList = document.createElement('div');
  tokenList.style.cssText = `
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 12px 12px;
  `;
  TOKEN_KEYS.forEach((key) => {
    const chip = document.createElement('button');
    chip.className = 'dom-token-chip';
    chip.innerText = `{{${key}}}`;
    chip.title = TOKEN_LABELS[key] || key;
    chip.style.cssText = `
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.12);
      background: transparent;
      color: rgba(255,255,255,0.8);
      font-size: 10px;
      font-family: 'SF Mono', Monaco, Menlo, Consolas, monospace;
      cursor: pointer;
    `;
    chip.addEventListener('click', () => {
      insertTokenIntoSelectedElement(key);
    });
    tokenList.appendChild(chip);
  });

  // Dynamic social tokens from the active profile's socialProfiles.
  const activeProfileForTokens = (() => { try { return getActiveProfile(); } catch { return null; } })();
  const socialProfiles = getSocialProfiles(activeProfileForTokens);
  if (socialProfiles.length > 0) {
    const socialDivider = document.createElement('div');
    socialDivider.style.cssText = 'width: 100%; height: 1px; background: rgba(255,255,255,0.08); margin: 4px 0;';
    tokenList.appendChild(socialDivider);

    socialProfiles.forEach((identity) => {
      const platform = identity.platform || 'social';
      ['username', 'url'].forEach((field) => {
        const tokenKey = `social.${platform}.${field}`;
        const chip = document.createElement('button');
        chip.className = 'dom-token-chip';
        chip.innerText = `{{${tokenKey}}}`;
        chip.title = `${platform.charAt(0).toUpperCase() + platform.slice(1)} ${field}`;
        chip.style.cssText = `
          padding: 3px 8px;
          border-radius: 999px;
          border: 1px solid rgba(217,255,0,0.2);
          background: rgba(217,255,0,0.06);
          color: rgba(255,255,255,0.8);
          font-size: 10px;
          font-family: 'SF Mono', Monaco, Menlo, Consolas, monospace;
          cursor: pointer;
        `;
        chip.addEventListener('click', () => {
          insertTokenIntoSelectedElement(tokenKey);
        });
        tokenList.appendChild(chip);
      });
    });
  }
  sidebar.appendChild(tokenList);

  // Personalization Hub: client profiles, asset library, AI Assist, website
  // discovery and the studio handoff summary — the user-reachable surface for
  // the personalization subsystem, rendered from the existing stores.
  const hubHost = document.createElement('div');
  hubHost.className = 'dom-hub-host';
  hubHost.style.cssText = 'border-top: 1px solid rgba(255,255,255,0.06); margin-top: 4px;';
  sidebar.appendChild(hubHost);
  mountPersonalizationHub(hubHost);
  const freeAiSection = createFreeAiSection(sidebar);

  // Sidebar: Actions
  const actionsTitle = document.createElement('div');
  actionsTitle.className = 'dom-sidebar-title';
  actionsTitle.innerText = 'Actions';
  actionsTitle.style.cssText = `
    padding: 16px 16px 8px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: rgba(255,255,255,0.5);
  `;
  sidebar.appendChild(actionsTitle);

  const actionRow = document.createElement('div');
  actionRow.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 12px 16px;
  `;

  const previewBtn = document.createElement('button');
  previewBtn.innerText = 'Preview Personalized';
  previewBtn.style.cssText = `
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid rgba(217,255,0,0.55);
    background: transparent;
    color: #d9ff00;
    font-weight: 600;
    font-size: 12px;
    cursor: pointer;
    font-family: inherit;
  `;
  previewBtn.addEventListener('click', () => {
    renderCanvasPreview();
    showToast('Preview updated');
  });
  actionRow.appendChild(previewBtn);

  const exportBtn = document.createElement('button');
  exportBtn.innerText = 'Export HTML';
  exportBtn.style.cssText = `
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.12);
    background: transparent;
    color: #fff;
    font-size: 12px;
    cursor: pointer;
    font-family: inherit;
  `;
  exportBtn.addEventListener('click', exportCanvasHtml);
  actionRow.appendChild(exportBtn);

  const clearBtn = document.createElement('button');
  clearBtn.innerText = 'Clear Canvas';
  clearBtn.style.cssText = `
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid rgba(239,68,68,0.45);
    background: transparent;
    color: #fca5a5;
    font-size: 12px;
    cursor: pointer;
    font-family: inherit;
  `;
  clearBtn.addEventListener('click', () => {
    if (confirm('Clear all elements from the canvas?')) {
      elements.length = 0;
      renderCanvas();
    }
  });
  actionRow.appendChild(clearBtn);
  sidebar.appendChild(actionRow);

  main.appendChild(sidebar);

  // ─── Canvas Area ────────────────────────────────────────────────────────
  const canvasWrapper = document.createElement('div');
  canvasWrapper.className = 'dom-canvas-wrapper';
  canvasWrapper.style.cssText = `
    flex: 1;
    overflow: auto;
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    padding: 24px;
    background:
      radial-gradient(circle at 20px 20px, rgba(255,255,255,0.03) 1px, transparent 1px);
    background-size: 20px 20px;
  `;

  const canvasFrame = document.createElement('div');
  canvasFrame.className = 'dom-canvas-frame';
  canvasFrame.style.cssText = `
    position: relative;
    box-shadow: 0 25px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.08);
    border-radius: 4px;
    overflow: hidden;
    flex-shrink: 0;
    background: #0b0f17;
  `;

  const canvasEl = document.createElement('div');
  canvasEl.className = 'dom-canvas';
  canvasEl.style.cssText = `
    position: relative;
    width: 1280px;
    height: 720px;
    background: linear-gradient(180deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.005) 100%);
    overflow: hidden;
  `;

  // Drop handling
  canvasFrame.addEventListener('dragover', (e) => {
    e.preventDefault();
    canvasFrame.style.outline = '2px dashed rgba(255,255,255,0.25)';
  });
  canvasFrame.addEventListener('dragleave', () => {
    canvasFrame.style.outline = '';
  });
  canvasFrame.addEventListener('drop', (e) => {
    e.preventDefault();
    canvasFrame.style.outline = '';
    const type = e.dataTransfer.getData('application/x-dom-element');
    if (!type) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    addElement(type, x, y);
  });

  canvasFrame.appendChild(canvasEl);
  canvasWrapper.appendChild(canvasFrame);
  main.appendChild(canvasWrapper);

  // ─── Right Properties Panel ─────────────────────────────────────────────
  const propertiesPanel = document.createElement('aside');
  propertiesPanel.className = 'dom-properties-panel';
  propertiesPanel.style.cssText = `
    width: 280px;
    background: rgba(0,0,0,0.25);
    border-left: 1px solid rgba(255,255,255,0.06);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    flex-shrink: 0;
  `;
  main.appendChild(propertiesPanel);

  container.appendChild(main);

  // ─── State ──────────────────────────────────────────────────────────────
  let elements = [];
  let selectedElementId = null;
  let canvasWidth = 1280;
  let canvasHeight = 720;
  let personalizeReady = false;

  // Handoff state from source studio
  let sourceHandoff = null;

  // Best-effort personalization bootstrap; the studio must remain usable even
  // if the shared personalization stack is unavailable in this runtime.
  try {
    if (typeof getActiveProfile === 'function' && typeof listProfiles === 'function') {
      const profiles = listProfiles();
      const active = getActiveProfile();
      personalizeReady = true;
      if (contactSelect && profiles.length > 0) {
        contactSelect.value = active?.id || '';
      }
    }
  } catch (err) {
    // personalization stack unavailable; studio remains usable
  }

  if (!personalizeReady && contactSelect) {
    contactSelect.disabled = true;
    contactSelect.value = '';
  }

  // Load handoff from source studio if present
  try {
    const handoff = consumePersonalizerHandoff();
    if (handoff && handoff.asset) {
      sourceHandoff = handoff;
      if (handoff.selectedProfileId && contactSelect) {
        contactSelect.value = handoff.selectedProfileId;
        setSelectedContactId(handoff.selectedProfileId);
      }
    }
  } catch {
    // malformed handoff must not crash Personalizer
  }

  // Source content panel (shown when a handoff from a studio is present)
  if (sourceHandoff) {
    const sourceSection = document.createElement('div');
    sourceSection.style.cssText = `
      padding: 0 12px 12px;
      border-top: 1px solid rgba(255,255,255,0.08);
      margin-top: 4px;
      padding-top: 12px;
    `;

    const sourceTitle = document.createElement('div');
    sourceTitle.className = 'dom-sidebar-title';
    sourceTitle.innerText = 'Source Content';
    sourceTitle.style.cssText = `
      padding: 0 0 8px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: rgba(255,255,255,0.5);
    `;
    sourceSection.appendChild(sourceTitle);

    const sourceMeta = document.createElement('div');
    sourceMeta.style.cssText = `
      font-size: 11px;
      color: rgba(255,255,255,0.7);
      line-height: 1.5;
    `;

    const studioName = sourceHandoff.source.studioName || sourceHandoff.source.studioId;
    const projectTitle = sourceHandoff.project?.title || '';
    const assetType = sourceHandoff.asset?.type || 'other';
    const fieldCount = Array.isArray(sourceHandoff.asset?.fields) ? sourceHandoff.asset.fields.length : 0;

    let metaHtml = `<div><strong>Studio:</strong> ${escapeHtml(studioName)}</div>`;
    if (projectTitle) {
      metaHtml += `<div><strong>Project:</strong> ${escapeHtml(projectTitle)}</div>`;
    }
    metaHtml += `<div><strong>Type:</strong> ${escapeHtml(assetType)}</div>`;
    metaHtml += `<div><strong>Fields:</strong> ${fieldCount}</div>`;

    if (sourceHandoff.asset?.previewUrl) {
      metaHtml += `<div style="margin-top:6px;"><img src="${escapeHtml(sourceHandoff.asset.previewUrl)}" style="max-width:100%;border-radius:6px;border:1px solid rgba(255,255,255,0.1);" /></div>`;
    }

    sourceMeta.innerHTML = metaHtml;
    sourceSection.appendChild(sourceMeta);

    // Personalizable fields list
    if (fieldCount > 0) {
      const fieldsTitle = document.createElement('div');
      fieldsTitle.innerText = 'Personalizable Fields';
      fieldsTitle.style.cssText = `
        padding: 8px 0 4px;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: rgba(255,255,255,0.5);
      `;
      sourceSection.appendChild(fieldsTitle);

      const fieldsList = document.createElement('div');
      fieldsList.style.cssText = `
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 180px;
        overflow-y: auto;
      `;

      (sourceHandoff.asset.fields || []).forEach((f) => {
        const row = document.createElement('div');
        row.style.cssText = `
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 4px 6px;
          border-radius: 4px;
          background: rgba(255,255,255,0.03);
          font-size: 11px;
        `;
        const label = document.createElement('span');
        label.innerText = f.label || f.id;
        label.style.cssText = 'color: rgba(255,255,255,0.8);';
        const value = document.createElement('span');
        value.innerText = f.value !== null && f.value !== undefined ? String(f.value).slice(0, 40) : '—';
        value.style.cssText = 'color: rgba(255,255,255,0.5); font-size: 10px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
        row.append(label, value);
        fieldsList.appendChild(row);
      });

      sourceSection.appendChild(fieldsList);
    }

    // Return to studio button
    if (sourceHandoff.returnRoute) {
      const returnBtn = document.createElement('button');
      returnBtn.innerText = `← Return to ${escapeHtml(studioName)}`;
      returnBtn.style.cssText = `
        margin-top: 8px;
        padding: 6px 10px;
        border-radius: 6px;
        border: 1px solid rgba(255,255,255,0.12);
        background: rgba(255,255,255,0.04);
        color: #fff;
        font-size: 11px;
        cursor: pointer;
        font-family: inherit;
        width: 100%;
      `;

      returnBtn.addEventListener('click', () => {
        try {
          const safe = _safeReturnRoute(sourceHandoff.returnRoute);
          if (safe) {
            navigate(safe);
          } else {
            showToast('Invalid return route');
          }
        } catch {
          showToast('Unable to return to source studio');
        }
      });
      sourceSection.appendChild(returnBtn);
    }

    // Clear handoff button
    const clearBtn = document.createElement('button');
    clearBtn.innerText = 'Dismiss Source';
    clearBtn.style.cssText = `
      margin-top: 4px;
      padding: 4px 10px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: rgba(255,255,255,0.4);
      font-size: 10px;
      cursor: pointer;
      font-family: inherit;
      width: 100%;
    `;
    clearBtn.addEventListener('click', () => {
      sourceHandoff = null;
      clearPersonalizerHandoff();
      renderCanvas();
      renderPropertiesPanel();
      showToast('Source content dismissed');
    });
    sourceSection.appendChild(clearBtn);

    sidebar.appendChild(sourceSection);
  }

  // ─── Element management ─────────────────────────────────────────────────
  function addElement(type, x = 20, y = 20) {
    const id = generateId();
    const defaults = DEFAULT_ELEMENT_STYLES[type] || {};
    const el = {
      id,
      type,
      x: clamp(x, 0, 95),
      y: clamp(y, 0, 95),
      width: defaults.width || 200,
      height: defaults.height || 100,
      ...defaults,
    };
    elements.push(el);
    selectedElementId = id;
    appendElementNode(el);
    renderPropertiesPanel();
  }

  function removeElement(id) {
    elements = elements.filter((e) => e.id !== id);
    if (selectedElementId === id) selectedElementId = null;
    const existing = canvasEl.querySelector(`[data-id="${id}"]`);
    if (existing) existing.remove();
    renderPropertiesPanel();
  }

  function updateElement(id, patch) {
    const el = elements.find((e) => e.id === id);
    if (!el) return;
    Object.assign(el, patch);
    updateElementDOM(id);
    renderPropertiesPanel();
  }

  function getElementById(id) {
    return elements.find((e) => e.id === id) || null;
  }

  // ─── Canvas rendering ────────────────────────────────────────────────────
  function renderCanvas() {
    canvasEl.innerHTML = '';
    elements.forEach((el) => appendElementNode(el));
  }

  function appendElementNode(el) {
    const wrapper = document.createElement('div');
    wrapper.className = 'dom-element-wrapper';
    wrapper.dataset.id = el.id;
    applyElementWrapperStyle(wrapper, el);

    const contentEl = renderElementContent(el);
    wrapper.appendChild(contentEl);

    const deleteBtn = createDeleteButton(() => removeElement(el.id));
    wrapper.appendChild(deleteBtn);

    wrapper.addEventListener('mouseenter', () => {
      deleteBtn.style.display = 'block';
    });
    wrapper.addEventListener('mouseleave', () => {
      if (selectedElementId !== el.id) deleteBtn.style.display = 'none';
    });

    wrapper.addEventListener('mousedown', (e) => {
      if (e.target === deleteBtn) return;
      selectElement(el.id, wrapper);
    });

    if (el.type === ELEMENT_TYPES.TEXT || el.type === ELEMENT_TYPES.HEADING) {
      wrapper.addEventListener('dblclick', () => {
        const editable = wrapper.querySelector('[contenteditable]');
        if (editable) editable.focus();
      });
    }

    canvasEl.appendChild(wrapper);
  }

  function renderElementContent(el) {
    let contentEl;
    switch (el.type) {
      case ELEMENT_TYPES.HEADING:
      case ELEMENT_TYPES.TEXT:
        contentEl = renderTextElement(el, (text) => updateElement(el.id, { text }));
        break;
      case ELEMENT_TYPES.IMAGE:
        contentEl = renderImageElement(el);
        break;
      case ELEMENT_TYPES.BUTTON:
        contentEl = renderButtonElement(el);
        break;
      case ELEMENT_TYPES.FORM:
        contentEl = renderFormElement(el);
        break;
      case ELEMENT_TYPES.VIDEO:
        contentEl = renderVideoElement(el);
        break;
      case ELEMENT_TYPES.SPACER:
        contentEl = renderSpacerElement(el);
        break;
      case ELEMENT_TYPES.CONTAINER:
        contentEl = renderContainerElement(el);
        break;
      default:
        contentEl = document.createElement('div');
        contentEl.innerText = el.type;
    }

    if (el.type !== ELEMENT_TYPES.TEXT && el.type !== ELEMENT_TYPES.HEADING) {
      contentEl.style.pointerEvents = 'none';
    }
    return contentEl;
  }

  function applyElementWrapperStyle(wrapper, el) {
    wrapper.style.cssText = `
      position: absolute;
      left: ${el.x}%;
      top: ${el.y}%;
      width: ${el.width}px;
      height: ${el.height}px;
      cursor: move;
      user-select: none;
      outline: ${selectedElementId === el.id ? '2px solid rgba(217,255,0,0.6)' : '1px solid rgba(255,255,255,0.08)'};
      outline-offset: 2px;
      z-index: ${selectedElementId === el.id ? 100 : 1};
    `;
  }

  function updateElementDOM(id) {
    const el = elements.find((e) => e.id === id);
    const wrapper = canvasEl.querySelector(`[data-id="${id}"]`);
    if (!el || !wrapper) return;

    applyElementWrapperStyle(wrapper, el);
    wrapper.style.left = `${el.x}%`;
    wrapper.style.top = `${el.y}%`;
    wrapper.style.width = `${el.width}px`;
    wrapper.style.height = `${el.height}px`;

    const contentEl = wrapper.firstElementChild;
    if (!contentEl) return;

    if (el.type === ELEMENT_TYPES.TEXT || el.type === ELEMENT_TYPES.HEADING) {
      if (contentEl.innerText !== el.text) contentEl.innerText = el.text || '';
      contentEl.style.fontSize = `${el.fontSize || 16}px`;
      contentEl.style.fontFamily = `${el.fontFamily || 'Inter, sans-serif'}`;
      contentEl.style.fontWeight = `${el.fontWeight || 400}`;
      contentEl.style.color = `${el.color || '#ffffff'}`;
      contentEl.style.backgroundColor = `${el.backgroundColor || 'transparent'}`;
      contentEl.style.padding = `${el.padding || 8}px`;
      contentEl.style.borderRadius = `${el.borderRadius || 0}px`;
    } else if (el.type === ELEMENT_TYPES.IMAGE) {
      contentEl.src = el.src || '';
      contentEl.style.borderRadius = `${el.borderRadius || 0}px`;
    } else if (el.type === ELEMENT_TYPES.BUTTON) {
      contentEl.innerText = el.text || 'Button';
      contentEl.href = el.href || '#';
      contentEl.style.background = el.backgroundColor;
      contentEl.style.color = el.color;
      contentEl.style.borderRadius = `${el.borderRadius || 8}px`;
      contentEl.style.fontSize = `${el.fontSize || 14}px`;
      contentEl.style.fontWeight = `${el.fontWeight || 600}`;
    }
  }

  function selectElement(id, wrapper) {
    selectedElementId = id;
    document.querySelectorAll('.dom-element-wrapper').forEach((w) => {
      w.style.outline = '1px solid rgba(255,255,255,0.08)';
      w.style.zIndex = '1';
    });
    if (wrapper) {
      wrapper.style.outline = '2px solid rgba(217,255,0,0.6)';
      wrapper.style.zIndex = '100';
      if (wrapper._previewOriginalText !== undefined) {
        const contentEl = wrapper.firstElementChild;
        if (contentEl) {
          contentEl.contentEditable = 'true';
          contentEl.innerText = wrapper._previewOriginalText;
        }
        const el = getElementById(id);
        if (el) {
          el.text = wrapper._previewOriginalText;
        }
        delete wrapper._previewOriginalText;
      }
    }
    renderPropertiesPanel();
  }

  function setCanvasSize(width, height) {
    canvasWidth = width;
    canvasHeight = height;
    canvasEl.style.width = `${width}px`;
    canvasEl.style.height = `${height}px`;
    canvasFrame.style.width = `${width}px`;
    canvasFrame.style.height = `${height}px`;
  }

  // ─── Properties panel ────────────────────────────────────────────────────
  function renderPropertiesPanel() {
    propertiesPanel.innerHTML = '';
    if (!selectedElementId) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding: 24px 16px; color: rgba(255,255,255,0.4); font-size: 13px; text-align: center;';
      empty.innerText = 'Select an element to edit its properties.';
      propertiesPanel.appendChild(empty);
      return;
    }

    const el = getElementById(selectedElementId);
    if (!el) return;

    const title = document.createElement('div');
    title.style.cssText = `
      padding: 16px 16px 8px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: rgba(255,255,255,0.5);
    `;
    title.innerText = `${el.type} Properties`;
    propertiesPanel.appendChild(title);

    const form = document.createElement('div');
    form.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 0 12px 16px;
    `;

    const addField = (label, value, onChange, inputType = 'text') => {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';
      const lbl = document.createElement('label');
      lbl.innerText = label;
      lbl.style.cssText = 'font-size: 11px; color: rgba(255,255,255,0.5);';
      const input = document.createElement('input');
      input.type = inputType;
      input.value = value ?? '';
      Object.assign(input.style, {
        width: '100%',
        padding: '6px 8px',
        borderRadius: '6px',
        border: '1px solid rgba(255,255,255,0.1)',
        background: 'rgba(0,0,0,0.3)',
        color: '#fff',
        fontSize: '12px',
        fontFamily: 'inherit',
      });
      input.addEventListener('input', () => {
        const v = inputType === 'number' ? parseFloat(input.value) : input.value;
        onChange(v);
      });
      row.append(lbl, input);
      form.appendChild(row);
    };

    addField('X (%)', el.x, (v) => updateElement(el.id, { x: clamp(v, 0, 95) }), 'number');
    addField('Y (%)', el.y, (v) => updateElement(el.id, { y: clamp(v, 0, 95) }), 'number');
    addField('Width (px)', el.width, (v) => updateElement(el.id, { width: Math.max(40, v) }), 'number');
    addField('Height (px)', el.height, (v) => updateElement(el.id, { height: Math.max(40, v) }), 'number');

    if (el.text !== undefined) {
      addField('Text', el.text, (v) => updateElement(el.id, { text: String(v) }));
    }
    if (el.src !== undefined) {
      addField('Source URL', el.src, (v) => updateElement(el.id, { src: String(v) }));
    }

    // MuAPI-bound personalization media: instead of pasting an external URL
    // (which expires, or leaks someone else's bucket), store the file once in
    // the permanent Asset Library through the shared adapter and keep the
    // asset reference on the element. Studios then resolve a fresh MuAPI URL
    // from that id.
    if (el.type === ELEMENT_TYPES.IMAGE) {
      const uploadRow = document.createElement('div');
      uploadRow.style.cssText = 'display: flex; align-items: center; gap: 8px;';

      const uploadBtn = document.createElement('button');
      uploadBtn.type = 'button';
      uploadBtn.innerText = el.assetId ? 'Replace asset…' : 'Upload image…';
      Object.assign(uploadBtn.style, {
        flex: '1',
        padding: '7px 10px',
        borderRadius: '6px',
        border: '1px solid rgba(217,255,0,0.35)',
        background: 'rgba(217,255,0,0.12)',
        color: '#d9ff00',
        fontSize: '11px',
        fontWeight: '700',
        cursor: 'pointer',
      });

      const hiddenInput = document.createElement('input');
      hiddenInput.type = 'file';
      hiddenInput.accept = 'image/*';
      hiddenInput.style.display = 'none';

      uploadBtn.addEventListener('click', () => hiddenInput.click());

      hiddenInput.addEventListener('change', async () => {
        const file = hiddenInput.files && hiddenInput.files[0];
        hiddenInput.value = '';
        if (!file) return;
        uploadBtn.innerText = 'Uploading…';
        uploadBtn.disabled = true;
        try {
          // Validate + store durably + upload fresh bytes, all through the
          // shared MuAPI studio media bridge.
          const { ingestStudioUpload } = await import('../lib/muapiStudioMedia.js');
          const stored = await ingestStudioUpload(file, { studioId: 'personalizer' });
          updateElement(el.id, { src: stored.url, assetId: stored.assetId });
          uploadBtn.innerText = 'Replace asset…';
        } catch (err) {
          const { describeMuapiUploadError } = await import('../lib/muapiStudioMedia.js');
          uploadBtn.innerText = await describeMuapiUploadError(err) || 'Upload failed';
        } finally {
          uploadBtn.disabled = false;
        }
      });

      uploadRow.append(uploadBtn, hiddenInput);
      form.appendChild(uploadRow);

      if (el.assetId) {
        const assetHint = document.createElement('div');
        assetHint.style.cssText = 'font-size: 10px; color: rgba(255,255,255,0.35);';
        assetHint.innerText = 'Stored in your Asset Library — reused across studios without re-uploading.';
        form.appendChild(assetHint);
      }
    }
    if (el.href !== undefined) {
      addField('Link URL', el.href, (v) => updateElement(el.id, { href: String(v) }));
    }
    if (el.backgroundColor !== undefined) {
      addField('Background', el.backgroundColor, (v) => updateElement(el.id, { backgroundColor: String(v) }));
    }
    if (el.color !== undefined) {
      addField('Color', el.color, (v) => updateElement(el.id, { color: String(v) }));
    }
    if (el.fontSize !== undefined) {
      addField('Font Size', el.fontSize, (v) => updateElement(el.id, { fontSize: v }), 'number');
    }
    if (el.fontFamily !== undefined) {
      addField('Font Family', el.fontFamily, (v) => updateElement(el.id, { fontFamily: String(v) }));
    }
    if (el.fontWeight !== undefined) {
      addField('Font Weight', el.fontWeight, (v) => updateElement(el.id, { fontWeight: v }), 'number');
    }

    // Personalization section
    const personalizeSection = document.createElement('div');
    personalizeSection.style.cssText = `
      margin-top: 8px;
      padding-top: 12px;
      border-top: 1px solid rgba(255,255,255,0.08);
    `;
    const ptTitle = document.createElement('div');
    ptTitle.style.cssText = 'font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(255,255,255,0.5); margin-bottom: 8px;';
    ptTitle.innerText = 'Tokens in this element';
    personalizeSection.appendChild(ptTitle);

    const tokenInfo = document.createElement('div');
    tokenInfo.style.cssText = 'font-size: 12px; color: rgba(255,255,255,0.7); line-height: 1.5;';
    const textContent = [el.text, el.href, el.src].filter(Boolean).join(' ');
    const tokens = inspectPromptTokens(textContent, getActiveProfile());
    if (tokens.resolved.length === 0 && tokens.unresolved.length === 0) {
      tokenInfo.innerText = 'No tokens detected. Insert {{token}} in text or URL fields.';
    } else {
      const lines = [];
      tokens.resolved.forEach(({ token, value }) => {
        lines.push(`✅ ${token} → ${value}`);
      });
      tokens.unresolved.forEach((token) => {
        lines.push(`⚠️ ${token} (unresolved)`);
      });
      tokenInfo.innerText = lines.join('\n');
    }
    personalizeSection.appendChild(tokenInfo);
    form.appendChild(personalizeSection);

    propertiesPanel.appendChild(form);
  }

  function _safeUrl(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    // Only allow safe schemes; block javascript/data/file.
    const lower = trimmed.toLowerCase();
    if (/^[a-zA-Z][a-zA-Z0-9+\-.]*:/.test(lower)) {
      if (!['http://', 'https://', 'mailto:', 'tel:'].some(p => lower.startsWith(p))) return null;
    }
    return trimmed;
  }

  function _safeReturnRoute(route) {
    if (typeof route !== 'string') return null;
    const trimmed = route.trim();
    if (!trimmed) return null;
    // Only allow relative studio routes; block absolute URLs and schemes.
    if (/^[a-zA-Z][a-zA-Z0-9+\-.]*:/.test(trimmed)) return null;
    if (trimmed.startsWith('//')) return null;
    return trimmed.replace(/^\/+/, '').replace(/^#\/?/, '');
  }

  // ─── Token insertion into selected element ───────────────────────────────
  function insertTokenIntoSelectedElement(tokenKey) {
    if (!selectedElementId) {
      showToast('Select an element first');
      return;
    }
    const el = getElementById(selectedElementId);
    if (!el) return;
    const token = `{{${tokenKey}}}`;
    if (el.text !== undefined) {
      updateElement(el.id, { text: `${el.text || ''} ${token}` });
    } else if (el.href !== undefined) {
      const current = _safeUrl(el.href) || '';
      updateElement(el.id, { href: `${current}${token}` });
    } else if (el.src !== undefined) {
      const current = _safeUrl(el.src) || '';
      updateElement(el.id, { src: `${current}${token}` });
    } else {
      showToast('This element type does not support tokens');
    }
  }

  // ─── Preview rendering ───────────────────────────────────────────────────
  function renderCanvasPreview() {
    const profile = getActiveProfile();
    if (!profile) {
      showToast('No contact selected — showing base content');
    }
    const variables = buildVariables(profile || {});

    elements.forEach((el) => {
      const wrapper = canvasEl.querySelector(`[data-id="${el.id}"]`);
      if (!wrapper) return;

      // Resolve text content
      if (el.text !== undefined) {
        const resolved = replaceTokensInPrompt(el.text, { variables });
        const contentEl = wrapper.firstElementChild;
        if (contentEl) {
          wrapper._previewOriginalText = el.text || '';
          contentEl.contentEditable = 'false';
          contentEl.innerText = resolved;
        }
      }
      // Resolve href
      if (el.href !== undefined) {
        const resolved = replaceTokensInPrompt(el.href, { variables });
        const safe = _safeUrl(resolved);
        const anchor = wrapper.querySelector('a');
        if (anchor) anchor.href = safe || '#';
      }
      // Resolve image src
      if (el.src !== undefined && el.type === ELEMENT_TYPES.IMAGE) {
        const resolved = replaceTokensInPrompt(el.src, { variables });
        const safe = _safeUrl(resolved);
        const imgEl = wrapper.querySelector('img');
        if (imgEl && safe) imgEl.src = safe;
      }
    });
  }

  // ─── Export ──────────────────────────────────────────────────────────────
  function exportCanvasHtml() {
    const profile = getActiveProfile();
    const variables = buildVariables(profile || {});
    const canvasStyle = `
      position: relative;
      width: ${canvasWidth}px;
      height: ${canvasHeight}px;
      background: #0b0f17;
      overflow: hidden;
      margin: 0 auto;
      font-family: Inter, sans-serif;
    `;

    let body = '';
    elements.forEach((el) => {
      const resolvedText = el.text !== undefined ? replaceTokensInPrompt(el.text, { variables }) : '';
      const resolvedHref = el.href !== undefined ? replaceTokensInPrompt(el.href, { variables }) : '';
      const resolvedSrc = el.src !== undefined ? replaceTokensInPrompt(el.src, { variables }) : '';
      const safeHref = _safeUrl(resolvedHref) || '#';
      const safeSrc = _safeUrl(resolvedSrc) || '';

      switch (el.type) {
        case ELEMENT_TYPES.HEADING:
          body += `<h1 style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;font-size:${el.fontSize}px;font-weight:${el.fontWeight || 700};color:${escapeHtml(el.color)};background:${escapeHtml(el.backgroundColor)};padding:${el.padding}px;border-radius:${el.borderRadius}px;margin:0;">${escapeHtml(resolvedText)}</h1>`;
          break;
        case ELEMENT_TYPES.TEXT:
          body += `<p style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;font-size:${el.fontSize}px;font-family:${escapeHtml(el.fontFamily)};color:${escapeHtml(el.color)};background:${escapeHtml(el.backgroundColor)};padding:${el.padding}px;border-radius:${el.borderRadius}px;margin:0;line-height:1.4;">${escapeHtml(resolvedText)}</p>`;
          break;
        case ELEMENT_TYPES.IMAGE:
          if (safeSrc) body += `<img src="${escapeHtml(safeSrc)}" style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;object-fit:${el.objectFit};border-radius:${el.borderRadius}px;" />`;
          break;
        case ELEMENT_TYPES.BUTTON:
          body += `<a href="${escapeHtml(safeHref)}" style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;display:inline-flex;align-items:center;justify-content:center;background:${escapeHtml(el.backgroundColor)};color:${escapeHtml(el.color)};border-radius:${el.borderRadius}px;text-decoration:none;font-size:${el.fontSize}px;font-weight:${el.fontWeight || 600};">${escapeHtml(resolvedText || el.text)}</a>`;
          break;
        case ELEMENT_TYPES.FORM: {
          const fields = (el.fields || '').split(',').map((f) => f.trim()).filter(Boolean);
          let formHtml = `<div style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;background:${escapeHtml(el.backgroundColor)};border-radius:${el.borderRadius}px;padding:${el.padding}px;display:flex;flex-direction:column;gap:8px;">`;
          fields.forEach((field) => {
            const inputType = field === 'email' ? 'email' : 'text';
            formHtml += `<input type="${inputType}" placeholder="${escapeHtml(field)}" style="width:100%;padding:8px;border-radius:6px;border:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.25);color:#fff;font-size:13px;box-sizing:border-box;" />`;
          });
          formHtml += `<button type="button" style="margin-top:4px;padding:8px;border-radius:6px;border:none;background:#d9ff00;color:#000;font-weight:600;cursor:pointer;">${escapeHtml(el.submitText || 'Submit')}</button></div>`;
          body += formHtml;
          break;
        }
        case ELEMENT_TYPES.VIDEO:
          if (safeSrc) body += `<video src="${escapeHtml(safeSrc)}" controls style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;object-fit:cover;border-radius:${el.borderRadius}px;background:#000;" />`;
          break;
        case ELEMENT_TYPES.SPACER:
          body += `<div style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;background:${escapeHtml(el.backgroundColor || 'transparent')};"></div>`;
          break;
        case ELEMENT_TYPES.CONTAINER:
          body += `<div style="position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}px;height:${el.height}px;background:${escapeHtml(el.backgroundColor)};border-radius:${el.borderRadius}px;padding:${el.padding}px;border:${el.borderWidth || 1}px solid ${escapeHtml(el.borderColor)};box-sizing:border-box;"></div>`;
          break;
        default:
          break;
      }
    });

    const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Personalized Page</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #000; display: flex; justify-content: center; padding: 24px; }
    .dom-canvas { ${canvasStyle} }
  </style>
</head>
<body>
  <div class="dom-canvas">${body || '<div style="color:rgba(255,255,255,0.4);padding:40px;">No elements yet</div>'}</div>
</body>
</html>`;

    const blob = new Blob([fullHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank');
    if (!win) {
      showToast('Popup blocked — please allow popups for this site');
    }
    // Revoke the blob URL after the window has had a chance to load it.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ─── Keyboard shortcuts ──────────────────────────────────────────────────
  const onKeyDown = (e) => {
    if (!selectedElementId) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      removeElement(selectedElementId);
      showToast('Element deleted');
    }
  };
  document.addEventListener('keydown', onKeyDown);

  // ─── Mount Personalize Trigger ───────────────────────────────────────────
  let triggerDestroy = null;
  try {
    const trigger = mountPersonalizeTrigger({
      controlsContainer: chromeContainer,
      appId: 'personalizer',
      appTheme: 'personalizer',
      getTextarea: () => null,
      onApply: (detail) => {
        const profile = detail?.profile;
        if (!profile) return;
        const activeId = getSelectedContactId();
        if (contactSelect) {
          contactSelect.value = activeId || '';
        }
        renderCanvasPreview();
      },
    });
    triggerDestroy = typeof trigger.destroy === 'function' ? trigger.destroy : null;
  } catch {
    // personalize trigger unavailable; studio remains usable
  }

  // Initialize canvas
  renderCanvas();

  // Initialize interactjs drag/resize if available. The library is loaded as a
  // global in production; guard here so the studio remains usable (elements
  // can still be placed and edited) if it fails to load.
  try {
    // interactjs is loaded as a global script in production; resolve it through
    // globalThis so the studio stays usable when the script is absent.
    const interact = typeof globalThis.interact === 'function' ? globalThis.interact : null;
    if (interact) {
      interact('.dom-element-wrapper')
        .draggable({
          inertia: true,
          modifiers: [
            interact.modifiers.restrictRect({ restriction: canvasEl })
          ]
        })
        .resizable({
          edges: { right: true, bottom: true },
          restrictEdges: { outer: canvasEl },
          modifiers: []
        })
        .on('dragmove', (e) => {
          const wrapper = e.target;
          const id = wrapper.dataset.id;
          const el = getElementById(id);
          if (!el) return;
          const rect = canvasEl.getBoundingClientRect();
          const x = clamp(((e.clientX - rect.left) / rect.width) * 100, 0, 95);
          const y = clamp(((e.clientY - rect.top) / rect.height) * 100, 0, 95);
          updateElement(id, { x, y });
        })
        .on('resizemove', (e) => {
          const wrapper = e.target;
          const id = wrapper.dataset.id;
          const el = getElementById(id);
          if (!el) return;
          updateElement(id, {
            width: Math.max(40, e.rect.width),
            height: Math.max(40, e.rect.height)
          });
        });
    }
  } catch {
    // interactjs unavailable; drag/resize remain disabled but studio is usable
  }

  renderPropertiesPanel();

  // Expose cleanup so the router can remove global listeners when navigating
  // away from this studio.
  container.cleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
    unmountPersonalizationHub();
    freeAiSection.cleanup();
    if (triggerDestroy) triggerDestroy();
  };

  return container;
}

export default Personalizer;
