// Voice-over for the Timeline Editor demo clips: tests/e2e/timeline-demo/narration.json holds one line per step.
// Every key must be a real step in the recorder spec, so a renamed step cannot silently lose its narration.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import narration from '../../tests/e2e/timeline-demo/narration.json';
import helpNarration from '../../tests/e2e/help-videos/narration.json';
import captions from '../../tests/e2e/help-videos/captions.json';
import manifest from '../data/timelineClips.json';
import { captionHold, MIN_HOLD_S, MS_PER_CHAR } from '../../tests/e2e/help-videos/hold.mjs';

const spec = fs.readFileSync(path.resolve(__dirname, '../../tests/e2e/timeline-demo/timeline-demo.spec.js'), 'utf8');
// Static names: step('name', ...). Names built in a loop are matched as quoted strings elsewhere in the spec,
// or by the prefix before ${ in a template literal.
const literal = new Set([...spec.matchAll(/step\(\s*'([^']+)'/g)].map((m) => m[1]));
const dynamic = [...spec.matchAll(/step\(\s*`([^`]*)`/g)].map((m) => m[1]);
const quoted = new Set([...spec.matchAll(/'([a-z0-9][A-Za-z0-9-]*)'/g)].map((m) => m[1])); // names passed through a variable
const dynamicOk = (name) => dynamic.some((d) => name.startsWith(d.split('${')[0]));
const chapterIds = [...spec.matchAll(/chapter\(\s*'([^']+)'/g)].map((m) => m[1]);

describe('narration script', () => {
  it('has a chapter for every clip and none that is not a clip', () => {
    // The Timeline demo script, the production help-video script (Analytics, Publish, Leads, Alerts) and the silent caption script
    // (tests/e2e/help-videos/captions.json) together cover every clip, and no clip is in two of them.
    expect([...Object.keys(narration), ...Object.keys(helpNarration), ...Object.keys(captions)].sort()).toEqual(manifest.clips.map((c) => c.id).sort());
    expect(Object.keys(narration).filter((id) => id in helpNarration || id in captions)).toEqual([]);
    expect(Object.keys(helpNarration).filter((id) => id in captions)).toEqual([]);
  });

  it('only narrates chapters and steps that exist in the recorder spec', () => {
    for (const [chapter, lines] of Object.entries(narration)) {
      expect(chapterIds, chapter).toContain(chapter);
      for (const step of Object.keys(lines)) expect(literal.has(step) || quoted.has(step) || dynamicOk(step), `${chapter}/${step}`).toBe(true);
    }
  });

  it('has short, non-empty lines', () => {
    for (const [chapter, lines] of Object.entries(narration)) {
      expect(Object.keys(lines).length, chapter).toBeGreaterThan(0);
      for (const [step, line] of Object.entries(lines)) {
        expect(line.trim().length, `${chapter}/${step}`).toBeGreaterThan(3);
        expect(line.length, `${chapter}/${step}`).toBeLessThan(300);
      }
    }
  });

  it('says the Frame Chat and Assistant demos need your own OpenAI key', () => {
    const lines = Object.values(narration['frame-chat-and-assistant']).join(' ');
    expect(lines).toMatch(/OpenAI key/i);
  });
});

// Voice-over for the 12 production help videos: tests/e2e/help-videos/narration.json, recorded by tests/e2e/help-videos/record.mjs.
describe('help-video narration script', () => {
  const recorder = fs.readFileSync(path.resolve(__dirname, '../../tests/e2e/help-videos/record.mjs'), 'utf8');
  const recorderChapters = [...recorder.matchAll(/^\s*\{ id: '([^']+)'/gm)].map((m) => m[1]);
  // Steps are written as step('name', ...) or listed by name in an array the recorder loops over (the overview tiles).
  const recorderSteps = new Set([...recorder.matchAll(/'([a-z0-9][a-z0-9-]*)'/g)].map((m) => m[1]));

  it('has one script per chapter the recorder films, in the same names', () => {
    expect(Object.keys(helpNarration).sort()).toEqual([...recorderChapters].sort());
    expect(recorderChapters).toHaveLength(12);
  });

  it('only narrates steps the recorder really performs, with short non-empty lines', () => {
    for (const [chapter, lines] of Object.entries(helpNarration)) {
      expect(Object.keys(lines).length, chapter).toBeGreaterThan(0);
      for (const [step, line] of Object.entries(lines)) {
        expect(recorderSteps.has(step), `${chapter}/${step}`).toBe(true);
        expect(line.trim().length, `${chapter}/${step}`).toBeGreaterThan(3);
        expect(line.length, `${chapter}/${step}`).toBeLessThan(300);
      }
    }
  });

  it('does not narrate the steps the production recording could not show', () => {
    expect(helpNarration['publish-share-leads']).not.toHaveProperty('custom-domain');
    expect(helpNarration['leads-table']).not.toHaveProperty('merge-repeats');
    expect(helpNarration['analytics-views']).not.toHaveProperty('back-to-retarget');
  });
});

// Silent help clips (no voice-over): tests/e2e/help-videos/captions.json holds the on-screen caption per step, recorded by record2.mjs.
describe('silent help-video captions', () => {
  const recorder = fs.readFileSync(path.resolve(__dirname, '../../tests/e2e/help-videos/record2.mjs'), 'utf8');
  const recorderChapters = [...recorder.matchAll(/^\s*\{ id: '([^']+)'/gm)].map((m) => m[1]);
  const recorderSteps = new Set([...recorder.matchAll(/step\(\s*'([^']+)'/g)].map((m) => m[1]));

  it('has one caption script per chapter the silent recorder films, in the same names', () => {
    expect(Object.keys(captions).sort()).toEqual([...recorderChapters].sort());
  });

  it('only captions steps the recorder really performs, with readable non-empty lines', () => {
    for (const [chapter, lines] of Object.entries(captions)) {
      expect(Object.keys(lines).length, chapter).toBeGreaterThan(0);
      for (const [step, line] of Object.entries(lines)) {
        expect(recorderSteps.has(step), `${chapter}/${step}`).toBe(true);
        expect(line.trim().length, `${chapter}/${step}`).toBeGreaterThan(3);
        expect(line.length, `${chapter}/${step}`).toBeLessThan(160);
      }
    }
  });

  it('holds every caption about 60 ms per character and never under 2.5 s', () => {
    expect(MS_PER_CHAR).toBe(60);
    expect(MIN_HOLD_S).toBe(2.5);
    for (const [chapter, lines] of Object.entries(captions)) {
      for (const [step, line] of Object.entries(lines)) {
        const hold = captionHold(line);
        expect(hold, `${chapter}/${step}`).toBeGreaterThanOrEqual(2.5);
        expect(hold, `${chapter}/${step}`).toBeGreaterThanOrEqual((line.length * 60) / 1000 - 0.001);
      }
    }
  });

  it('is silent: the silent clips have no voice-over line', () => {
    for (const id of Object.keys(captions)) {
      expect(id in narration || id in helpNarration, id).toBe(false);
    }
  });
});
