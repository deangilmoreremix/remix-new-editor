// Unit tests for the shared studio workbench shell and its helpers
// (src/components/studio/studioWorkbench.js, segmentedSelect.js, studioSections.js).
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { arrangeWorkbench } from '../../src/components/studio/studioWorkbench.js';
import { segmentizeSelect, segmentizeAll, isSegmentable } from '../../src/components/studio/segmentedSelect.js';
import { buildAiEnhancerSection, buildCreativeIntelligenceSection, buildSavedToLibraryNote } from '../../src/components/studio/studioSections.js';
import { resolveStudioHelp } from '../../src/lib/help/studioHelp.js';
import { findHelp } from '../../src/components/studio/tooltipLayer.js';
import { saveGeneration, loadGenerationHistory } from '../../src/lib/generationHistory.js';

const node = (tag: string, id: string, tab?: string) => {
  const el = document.createElement(tag);
  el.id = id;
  if (tab) el.dataset.wsTab = tab;
  return el;
};

function build() {
  const leftPanel = document.createElement('div');
  const rightPanel = document.createElement('div');
  [
    node('div', 'essential'),
    node('div', 'model-section', 'model'),
    node('textarea', 'intel-input', 'intelligence'),
    node('button', 'gen', 'bar'),
  ].forEach((n) => leftPanel.appendChild(n));
  const wb = arrangeWorkbench({
    leftPanel,
    rightPanel,
    storageKey: `test_mode_${Math.random()}`,
    tabs: [{ id: 'model', label: 'Model' }, { id: 'media', label: 'Media' }, { id: 'intelligence', label: 'Intelligence' }],
  });
  document.body.appendChild(wb.grid);
  document.body.appendChild(wb.actionBar);
  return { wb, leftPanel, rightPanel };
}

describe('arrangeWorkbench', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('routes untagged nodes to Inputs, tagged nodes to tabs, and bar nodes to the action bar', () => {
    const { wb } = build();
    expect(wb.inputsZone.querySelector('#essential')).not.toBeNull();
    expect(wb.tabsZone.querySelector('[data-ws-panel="model"] #model-section')).not.toBeNull();
    expect(wb.tabsZone.querySelector('[data-ws-panel="intelligence"] #intel-input')).not.toBeNull();
    expect(wb.actionBar.querySelector('#gen')).not.toBeNull();
  });

  it('only creates tabs that have content', () => {
    const { wb } = build();
    const tabs = [...wb.tabsZone.querySelectorAll('[data-ws-tab-btn]')].map((b) => (b as HTMLElement).dataset.wsTabBtn);
    expect(tabs).toEqual(['model', 'intelligence']);
  });

  it('shows one panel at a time but keeps hidden panels in the DOM', () => {
    const { wb } = build();
    const model = wb.tabsZone.querySelector('[data-ws-panel="model"]') as HTMLElement;
    const intel = wb.tabsZone.querySelector('[data-ws-panel="intelligence"]') as HTMLElement;
    expect(model.classList.contains('hidden')).toBe(false);
    expect(intel.classList.contains('hidden')).toBe(true);
    (wb.tabsZone.querySelector('[data-ws-tab-btn="intelligence"]') as HTMLElement).click();
    expect(model.classList.contains('hidden')).toBe(true);
    expect(intel.classList.contains('hidden')).toBe(false);
    expect(wb.tabsZone.contains(model)).toBe(true);
    wb.openTab('model');
    expect(model.classList.contains('hidden')).toBe(false);
  });

  it('shows a dot on a tab once the user edits something inside it', () => {
    const { wb } = build();
    const dot = wb.tabsZone.querySelector('[data-ws-tab-btn="intelligence"] [data-ws-dot]') as HTMLElement;
    expect(dot.classList.contains('hidden')).toBe(true);
    const ta = wb.tabsZone.querySelector('#intel-input') as HTMLElement;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    expect(dot.classList.contains('hidden')).toBe(false);
  });

  it('Quick mode hides the Advanced zone, Advanced restores it, and the choice is remembered', () => {
    const { wb } = build();
    wb.setMode('quick');
    expect(wb.getMode()).toBe('quick');
    expect(wb.tabsZone.style.display).toBe('none');
    wb.setMode('advanced');
    expect(wb.tabsZone.style.display).toBe('');
  });

  it('keeps the form wired: nodes stay inside leftPanel so its listeners still fire', () => {
    const { leftPanel } = build();
    let fired = 0;
    leftPanel.addEventListener('input', () => { fired++; });
    document.querySelector('#intel-input')!.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fired).toBe(1);
  });

  describe('reveals a field that fails validation', () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const showOutput = (wb: ReturnType<typeof build>['wb']) => {
      const btn = [...wb.mobileNav.querySelectorAll('button')].find((b) => b.textContent === 'Output') as HTMLElement;
      btn.click();
    };

    it('brings the Inputs zone back when a required Input is flagged (phones show one zone at a time)', async () => {
      const { wb } = build();
      const field = document.createElement('input');
      wb.inputsZone.appendChild(field);
      showOutput(wb);
      expect(wb.inputsZone.classList.contains('hidden')).toBe(true);
      field.setAttribute('aria-invalid', 'true');
      await tick();
      expect(wb.inputsZone.classList.contains('hidden')).toBe(false);
    });

    it('opens the right Advanced tab (and leaves Quick mode) when the flagged field lives in a tab', async () => {
      const { wb } = build();
      wb.setMode('quick');
      showOutput(wb);
      const field = wb.tabsZone.querySelector('#intel-input') as HTMLElement;
      field.setAttribute('aria-invalid', 'true');
      await tick();
      expect(wb.getMode()).toBe('advanced');
      expect(wb.tabsZone.style.display).toBe('');
      expect(wb.tabsZone.classList.contains('hidden')).toBe(false);
      expect(wb.tabsZone.querySelector('[data-ws-panel="intelligence"]')!.classList.contains('hidden')).toBe(false);
    });

    it('ignores aria-invalid="false"', async () => {
      const { wb } = build();
      const field = document.createElement('input');
      wb.inputsZone.appendChild(field);
      showOutput(wb);
      field.setAttribute('aria-invalid', 'false');
      await tick();
      expect(wb.inputsZone.classList.contains('hidden')).toBe(true);
    });
  });

  it('the action bar is sticky (the studios add scroll padding so controls clear it)', () => {
    const { wb } = build();
    expect(wb.actionBar.className).toContain('sticky');
  });
});

describe('studios size to their parent, not the viewport', () => {
  // The app shell puts the studio under a top bar, so viewport units (h-screen /
  // min-h-screen) make it taller than its box and push the sticky Generate bar
  // out of view. jsdom has no layout, so guard the class strings directly.
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('Template Studio container, shell row and main column use h-full / min-h-0, never screen units', () => {
    const src = read('src/components/TemplateStudio.js');
    const lines = ['container.className = ', 'appShell.className = ', 'main.className = ']
      .map((needle) => src.split('\n').find((l) => l.includes(needle)) || '');
    lines.forEach((line) => {
      expect(line).not.toBe('');
      expect(line).not.toMatch(/(^|[\s'"])(xl:|max-xl:)?(min-)?h-screen/);
    });
    expect(lines[0]).toContain('h-full');
    expect(lines[1]).toContain('h-full');
  });

  it('Template Studio: the workbench column (not the studio) scrolls below xl, so the sticky Generate bar stays pinned', () => {
    // The bar is the last child of the scrolling column, so its containing block
    // spans all the content. If the studio container scrolled instead, the bar's
    // column would stay one screen tall and the bar would scroll away with the form.
    const src = read('src/components/TemplateStudio.js');
    const line = (needle: string) => src.split('\n').find((l) => l.includes(needle)) || '';
    const studio = line('container.className = \'template-studio');
    const column = line('centeredContainer.className = ');
    expect(studio).toContain('overflow-hidden');
    expect(studio).not.toContain('overflow-y-auto');
    expect(column).toContain('overflow-y-auto');
    expect(column).toContain('scroll-pb-28');
  });
});

describe('segmentizeSelect', () => {
  const makeSelect = (options: string[], id = 'sel') => {
    const wrap = document.createElement('div');
    const s = document.createElement('select');
    s.id = id;
    options.forEach((o) => { const opt = document.createElement('option'); opt.value = o; opt.textContent = o; s.appendChild(opt); });
    wrap.appendChild(s);
    document.body.appendChild(wrap);
    return s;
  };
  beforeEach(() => { document.body.innerHTML = ''; });

  it('only handles short lists', () => {
    expect(isSegmentable(makeSelect(['9:16', '16:9', '1:1']))).toBe(true);
    expect(isSegmentable(makeSelect(['a', 'b', 'c', 'd', 'e', 'f']))).toBe(false);
    expect(isSegmentable(makeSelect(['a very long option label', 'b']))).toBe(false);
    expect(isSegmentable(makeSelect(['only']))).toBe(false);
  });

  it('clicking a segment updates the select and fires input + change', () => {
    const s = makeSelect(['9:16', '16:9', '1:1']);
    const events: string[] = [];
    s.addEventListener('input', () => events.push('input'));
    s.addEventListener('change', () => events.push('change'));
    expect(segmentizeSelect(s)).toBe(true);
    (document.querySelector('[data-value="1:1"]') as HTMLElement).click();
    expect(s.value).toBe('1:1');
    expect(events).toEqual(['input', 'change']);
    expect(document.querySelector('[aria-checked="true"]')!.textContent).toBe('1:1');
  });

  it('highlights the right segment when code sets select.value (presets, examples, share links)', () => {
    const s = makeSelect(['9:16', '16:9', '1:1']);
    segmentizeSelect(s);
    s.value = '16:9';
    expect(document.querySelector('[aria-checked="true"]')!.textContent).toBe('16:9');
  });

  it('follows the radiogroup keyboard pattern: one tab stop, arrows move + select, Home/End jump', () => {
    const s = makeSelect(['9:16', '16:9', '1:1']);
    segmentizeSelect(s);
    const buttons = [...document.querySelectorAll('[role="radio"]')] as HTMLButtonElement[];
    const press = (target: HTMLElement, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    // Single tab stop on the checked segment.
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    press(buttons[0], 'ArrowRight');
    expect(s.value).toBe('16:9');
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons.map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
    press(buttons[1], 'ArrowDown');
    expect(s.value).toBe('1:1');
    press(buttons[2], 'ArrowRight'); // wraps
    expect(s.value).toBe('9:16');
    press(buttons[0], 'ArrowLeft'); // wraps back
    expect(s.value).toBe('1:1');
    press(buttons[2], 'Home');
    expect(s.value).toBe('9:16');
    press(buttons[0], 'End');
    expect(s.value).toBe('1:1');
  });

  it('keeps the first segment reachable by keyboard when no option matches the value', () => {
    const s = makeSelect(['a', 'b']);
    segmentizeSelect(s);
    s.selectedIndex = -1;
    s.value = 'zzz'; // nothing matches
    const buttons = [...document.querySelectorAll('[role="radio"]')] as HTMLButtonElement[];
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, -1]);
  });

  it('is idempotent and leaves long lists as native selects', () => {
    const short = makeSelect(['a', 'b'], 'short');
    const long = makeSelect(['1', '2', '3', '4', '5', '6', '7'], 'long');
    expect(segmentizeAll(document.body, 'select')).toBe(1);
    expect(segmentizeAll(document.body, 'select')).toBe(0);
    expect(short.dataset.segmented).toBe('true');
    expect(long.dataset.segmented).toBeUndefined();
    expect(document.querySelectorAll('[role="radiogroup"]').length).toBe(1);
  });
});

describe('shared sections', () => {
  it('AI Enhancer keeps the DOM hooks the studios and tests rely on', () => {
    const { element, advancedControls } = buildAiEnhancerSection({ enabled: true });
    expect(element.querySelector('#enhancerToggle')).not.toBeNull();
    expect(element.querySelector('#enhancerToggleKnob')).not.toBeNull();
    expect(advancedControls.id).toBe('advancedControls');
    const names = [...advancedControls.querySelectorAll('[data-advanced-field]')].map((e) => (e as HTMLElement).dataset.advancedField);
    expect(names).toEqual(['templateType', 'niche', 'businessType', 'audience', 'subject', 'setting', 'visualStyle', 'cta', 'extraInstructions']);
    expect(element.querySelectorAll('.enhancer-btn').length).toBe(6);
  });

  it('AI Enhancer drops Template Type for image templates and reflects the off state', () => {
    const { element, advancedControls } = buildAiEnhancerSection({ enabled: false, isImage: true });
    expect(advancedControls.querySelector('[data-advanced-field="templateType"]')).toBeNull();
    expect(element.querySelector('#enhancerToggle')!.className).toContain('bg-white/10');
  });

  it('Creative Intelligence renders 5 tiles with values set verbatim (no HTML injection)', () => {
    const evil = '<img id="injected" src=x onerror=alert(1)>';
    const { element } = buildCreativeIntelligenceSection({
      intro: 'intro text',
      values: { niche: evil, scene: 'a → b', cinematic: 'c', style: 's', keywords: 'k' },
    });
    const tiles = element.querySelectorAll('textarea[data-tile]');
    expect(tiles.length).toBe(5);
    expect((element.querySelector('[data-tile="niche"]') as HTMLTextAreaElement).value).toBe(evil);
    expect(element.querySelector('#injected')).toBeNull();
  });

  it('tiles are collapsible chips whose preview follows the text', () => {
    const { element } = buildCreativeIntelligenceSection({ intro: '', values: { niche: 'one', scene: '', cinematic: '', style: '', keywords: '' } });
    const toggle = element.querySelector('[data-tile-toggle="niche"]') as HTMLElement;
    const body = element.querySelector('[data-tile="niche"]')!.closest('[data-tile-body]') as HTMLElement;
    const preview = toggle.querySelector('[data-tile-preview]') as HTMLElement;
    expect(preview.textContent).toBe('one');
    expect(body.classList.contains('hidden')).toBe(true);
    toggle.click();
    expect(body.classList.contains('hidden')).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const ta = element.querySelector('[data-tile="niche"]') as HTMLTextAreaElement;
    ta.value = 'two   words';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    toggle.click();
    expect(preview.textContent).toBe('two words');
    // An empty tile invites the user to add content.
    expect((element.querySelector('[data-tile-toggle="scene"] [data-tile-preview]') as HTMLElement).textContent).toContain('Empty');
  });

  it('previews re-read values set from code when the tab is shown', () => {
    const { element } = buildCreativeIntelligenceSection({ intro: '', values: { niche: 'old', scene: '', cinematic: '', style: '', keywords: '' } });
    (element.querySelector('[data-tile="niche"]') as HTMLTextAreaElement).value = 'set from code';
    element.dispatchEvent(new Event('ws:refresh'));
    expect((element.querySelector('[data-tile-toggle="niche"] [data-tile-preview]') as HTMLElement).textContent).toBe('set from code');
  });
});

describe('finished results: preview + Library', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('showOutput() brings the Output zone to the front below xl and leaves Inputs/Advanced for the nav', () => {
    const { wb, rightPanel } = build();
    expect(rightPanel.classList.contains('hidden')).toBe(true); // phones start on Inputs
    wb.showOutput();
    expect(rightPanel.classList.contains('hidden')).toBe(false);
    expect(wb.inputsZone.classList.contains('hidden')).toBe(true);
    expect(wb.tabsZone.classList.contains('hidden')).toBe(true);
    // Every zone keeps xl:block, so on desktop all three stay visible.
    expect([wb.inputsZone, wb.tabsZone, rightPanel].every((z) => z.classList.contains('xl:block'))).toBe(true);
  });

  it('both studios bring a finished result into view and tell the user it is saved to the Library', () => {
    const tpl = readFileSync(resolve(__dirname, '../../src/components/TemplateStudio.js'), 'utf8');
    const cin = readFileSync(resolve(__dirname, '../../src/components/CinemaTemplateStudio.js'), 'utf8');
    expect(tpl).toMatch(/workbench\.showOutput\(\)/);
    expect(tpl).toMatch(/buildSavedToLibraryNote\(\{ onOpen: \(\) => navigate\('library'\)/);
    expect(cin).toMatch(/buildSavedToLibraryNote\(\{ onOpen: \(\) => navigate\('library'\)/);
  });

  it('the saved note links to the Library', () => {
    const onOpen = (() => { let n = 0; const f = () => { n++; }; (f as any).count = () => n; return f; })();
    const note = buildSavedToLibraryNote({ onOpen });
    expect(note.textContent).toContain('Saved to your Library');
    (note.querySelector('button') as HTMLButtonElement).click();
    expect((onOpen as any).count()).toBe(1);
  });

  it('a completed generation is saved to history and listed for the Library (images and videos)', async () => {
    localStorage.clear();
    saveGeneration({ studio: 'template', type: 'video', url: 'https://cdn.example/v.mp4', prompt: 'p', model: 'm', parameters: { template_id: 't' } });
    saveGeneration({ studio: 'cinema', type: 'image', url: 'https://cdn.example/i.png', prompt: 'q', model: 'm', parameters: { template_id: 'c' } });
    const all = await loadGenerationHistory();
    const byUrl = Object.fromEntries(all.map((i: any) => [i.url, i]));
    expect(byUrl['https://cdn.example/v.mp4']?.type).toBe('video');
    expect(byUrl['https://cdn.example/i.png']?.type).toBe('image');
  });
});

describe('hover help (tooltips) on the workbench controls', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('every tab, mode and zone control resolves to written help', () => {
    const { wb } = build();
    document.body.appendChild(wb.mobileNav);
    document.body.appendChild(wb.modeToggle);
    const controls = [
      ...wb.tabsZone.querySelectorAll('[data-ws-tab-btn]'),
      ...wb.modeToggle.querySelectorAll('[data-ws-mode]'),
      ...wb.mobileNav.querySelectorAll('button'),
    ] as HTMLElement[];
    expect(controls.length).toBeGreaterThanOrEqual(7);
    controls.forEach((c) => {
      const found = findHelp(c);
      expect(found?.entry.summary, c.textContent || c.dataset.help).toBeTruthy();
    });
  });

  it('every workbench tab the studios use has help copy', () => {
    ['intent', 'model', 'media', 'enhancer', 'intelligence', 'timeline'].forEach((id) => {
      expect(resolveStudioHelp(`workbench tab ${id}`)?.summary).toBeTruthy();
    });
  });

  it('the action-bar and form buttons the studios label resolve to help', () => {
    ['✨ Try an example', '🔗 Copy link with these inputs', '💬 Add AI Captions', 'Save as…', 'Generate', 'Enhance'].forEach((label) => {
      expect(resolveStudioHelp(label)?.summary, label).toBeTruthy();
    });
  });

  it('segmented controls get help: the shared copy for known fields, a generic line otherwise', () => {
    const mk = (id: string) => {
      const s = document.createElement('select');
      s.id = id;
      ['a', 'b'].forEach((v) => s.add(new Option(v, v)));
      document.body.appendChild(s);
      segmentizeSelect(s);
      return document.querySelector(`[role="radiogroup"][aria-label="${id}"] button`) as HTMLElement;
    };
    expect(findHelp(mk('ts-field-aspect_ratio'))?.entry.name).toBe('Aspect Ratio');
    expect(findHelp(mk('vi-tone'))?.entry.summary).toBeTruthy();
  });
});

describe('generation toast + result row layout classes', () => {
  it('toast wraps its buttons and keeps a minimum text width', async () => {
    const m = await import('../../src/components/studio/generationNotifications.js');
    m.__resetGenerationNotifications();
    m.mountGenerationNotifications(() => {});
    window.dispatchEvent(new CustomEvent('generation:saved', { detail: { studio: 'template', entry: { type: 'image', url: 'https://x.test/a.png', prompt: 'p', id: '1' } } }));
    const card = document.querySelector('[data-notification]') as HTMLElement;
    expect(card.className).toContain('flex-wrap');
    expect(card.querySelector('.truncate')!.parentElement!.className).toContain('basis-32');
    m.__resetGenerationNotifications();
  });
});
