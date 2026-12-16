import { mountModelSelector } from '../../lib/modelSelectorUI.js';

// Above the Thumbnail drawer's backdrop (10040) and panel (10041).
const POPOVER_Z_INDEX = 10060;

export class ModelSelectorDropdown {
  constructor(anchorBtn, { models = [], selectedModel = null, onSelect = () => {} } = {}) {
    this.anchorBtn = anchorBtn;
    this.models = this._normalizeModels(models);
    this.selectedModel = selectedModel;
    this.onSelect = onSelect;
    this.selectedProvider = 'all';
    this.searchQuery = '';
    this._popover = null;
    this._isOpen = false;
    this._onDocClick = this._handleDocClick.bind(this);
    this._onKeydown = this._handleKeydown.bind(this);
  }

  _normalizeModels(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map(m => {
      if (typeof m === 'string') {
        return { id: m, name: m, provider: 'openai', provider_name: 'OpenAI' };
      }
      return {
        id: m.id || m.name || '',
        name: m.name || m.id || '',
        provider: m.provider || 'openai',
        provider_name: m.provider_name || 'OpenAI',
      };
    });
  }



  open() {
    if (this._isOpen) return;
    this._isOpen = true;
    this._popover = this._createPopover();
    document.body.appendChild(this._popover);
    this._positionPopover();
    document.addEventListener('click', this._onDocClick);
    document.addEventListener('keydown', this._onKeydown);
    requestAnimationFrame(() => {
      const selected = this._popover.querySelector(`[data-model-id="${this.selectedModel}"]`);
      if (selected) selected.scrollIntoView({ block: 'nearest' });
    });
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    if (this._popover) {
      this._popover.remove();
      this._popover = null;
    }
    document.removeEventListener('click', this._onDocClick);
    document.removeEventListener('keydown', this._onKeydown);
  }

  destroy() {
    this.close();
  }

  _createPopover() {
    const popover = document.createElement('div');
    popover.className = 'model-selector-dropdown';
    popover.style.cssText = `
      display: flex;
      width: min(600px, calc(100vw - 16px));
      max-height: 70vh;
      background: #0a0a0b;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 16px;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.05);
      overflow: hidden;
    `;
    // The Thumbnail drawer is layered at 10040/10041 (thumbnail-studio.css).
    // Without this the popover was appended to <body> underneath it, so the
    // "Image model" button looked dead: the list opened behind the drawer.
    popover.style.zIndex = String(POPOVER_Z_INDEX);

    mountModelSelector(popover, {
      models: this.models,
      selectedModelId: this.selectedModel,
      showProviderName: true,
      onSelectModel: (model) => {
        if (model) {
          this.onSelect(model);
          this.close();
        }
      },
    });

    return popover;
  }




  _positionPopover() {
    if (!this._popover || !this.anchorBtn) return;
    const rect = this.anchorBtn.getBoundingClientRect();
    const popoverWidth = Math.min(600, window.innerWidth - 16);
    const popoverHeight = this._popover.offsetHeight || 400;
    const gap = 8;
    const margin = 8;
    const viewportHeight = window.innerHeight;

    const spaceAbove = rect.top - gap - margin;
    const spaceBelow = viewportHeight - rect.bottom - gap - margin;
    // Prefer opening upward (shrinking to fit); only drop down when there's
    // less than ~240px above the trigger.
    const openAbove = spaceAbove >= popoverHeight || spaceAbove >= 240 || spaceAbove >= spaceBelow;

    this._popover.style.position = 'fixed';
    if (openAbove) {
      this._popover.style.top = 'auto';
      this._popover.style.bottom = `${viewportHeight - rect.top + gap}px`;
    } else {
      this._popover.style.top = `${rect.bottom + gap}px`;
      this._popover.style.bottom = 'auto';
    }
    this._popover.style.maxHeight = `${Math.max(200, Math.min(viewportHeight * 0.7, openAbove ? spaceAbove : spaceBelow))}px`;
    // When the cap is smaller than the content, scroll instead of clipping
    // the inner model list.
    this._popover.style.overflowY = 'auto';

    // Horizontal positioning: align with anchor left edge, clamped to viewport
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popoverWidth - 8));
    this._popover.style.left = `${left}px`;
  }

  _handleDocClick(e) {
    if (this._popover && !this._popover.contains(e.target) && e.target !== this.anchorBtn) {
      this.close();
    }
  }

  _handleKeydown(e) {
    if (e.key === 'Escape') {
      this.close();
    }
  }
}
