// Voice-over for the Timeline Editor demo clips: tests/e2e/timeline-demo/narration.json holds one line per step.
// Every key must be a real step in the recorder spec, so a renamed step cannot silently lose its narration.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import narration from '../../tests/e2e/timeline-demo/narration.json';
import helpNarration from '../../tests/e2e/help-videos/narration.json';
import manifest from '../data/timelineClips.json';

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
    // The Timeline demo script and the production help-video script (Analytics, Publish, Leads, Alerts) together cover every clip.
    expect([...Object.keys(narration), ...Object.keys(helpNarration)].sort()).toEqual(manifest.clips.map((c) => c.id).sort());
    expect(Object.keys(narration).filter((id) => id in helpNarration)).toEqual([]);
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
