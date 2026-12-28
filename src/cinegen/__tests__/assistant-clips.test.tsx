// [remix] The editor assistant shows the matching demo clip under an answer (fixture message, no LLM call).
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AssistantMessageView } from '../components/assistant/assistant-message';
import { clipsForAssistantQuestion, demoClipsKnowledge } from '../lib/help/assistant-clips';
import manifest from '../../data/timelineClips.json';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); host?.remove(); root = null; host = null; });

function render(question: string, content = 'Use the Lower Thirds tool on the Overlays lane.') {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const state = { spaces: [], activeSpaceId: null, timelines: [], activeTimelineId: null, nodes: [], elements: [], assets: [], director: {} } as never;
  act(() => {
    root!.render(<AssistantMessageView message={{ role: 'assistant', content }} priorUser={question} state={state} dispatch={(() => {}) as never} onApplied={() => {}} />);
  });
  return host;
}

describe('assistant demo clips', () => {
  it('maps a known topic to a clip that exists in the manifest and on disk', () => {
    const clips = clipsForAssistantQuestion('How do I add lower thirds?');
    expect(clips.length).toBeGreaterThan(0);
    for (const c of clips) {
      const entry = manifest.clips.find((m) => m.id === c.id)!;
      expect(entry).toBeTruthy();
      expect(existsSync(resolve(__dirname, '../../../public/timeline-demo', entry.file))).toBe(true);
      expect(existsSync(resolve(__dirname, '../../../public/timeline-demo', entry.poster))).toBe(true);
    }
  });

  it('gives nothing for an unrelated question', () => {
    expect(clipsForAssistantQuestion('zzzz qqqq')).toEqual([]);
    expect(clipsForAssistantQuestion(undefined)).toEqual([]);
  });

  it('renders the clip under the answer: lazy, muted, with controls, caption and a text fallback', () => {
    const el = render('How do I add lower thirds?');
    const v = el.querySelector('video') as HTMLVideoElement;
    expect(v).toBeTruthy();
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.muted).toBe(true);
    expect(v.controls).toBe(true);
    expect(v.autoplay).toBe(false);
    expect(v.getAttribute('aria-label')).toMatch(/demo video$/);
    expect(v.querySelector('a')?.textContent).toMatch(/^Watch:/);
    expect(el.querySelector('figcaption')?.textContent).toMatch(/\d:\d\d$/);
  });

  it('shows no clip when the question matches none', () => {
    expect(render('zzzz qqqq').querySelector('video')).toBeNull();
  });

  it('puts every clip title into the assistant knowledge', () => {
    const text = demoClipsKnowledge();
    for (const c of manifest.clips) expect(text).toContain(c.title);
  });
});
