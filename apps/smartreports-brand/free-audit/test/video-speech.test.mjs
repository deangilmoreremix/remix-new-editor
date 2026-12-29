// The keyless voice options for the video report: timing, captions and the script text, all built from the same script the video shows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { videoScript } from '../src/video-script.mjs';
import { captionCues, pickVoices, sceneAt, sceneTimes, speechRate, toScriptText, toSrt, toVtt } from '../src/video-speech.mjs';

const report = {
  host: 'acme.test', overall: 71, grade: 'C', categories: [{ id: 'seo' }],
  summary: { strengths: [{ title: 'Search basics', score: 88 }], opportunities: [{ service: 'Mobile site fixes' }, { service: 'Service explainer videos' }] },
  priorityFixes: [{ text: 'Add a clear call to action above the fold of the home page.' }, { text: 'Compress the large images, which slow the page.' }],
};

describe('scene timing', () => {
  it('turns frame counts into start and end seconds, with no gaps', () => {
    const t = sceneTimes([90, 120, 150], 30);
    assert.deepEqual(t, [{ start: 0, end: 3 }, { start: 3, end: 7 }, { start: 7, end: 12 }]);
    assert.deepEqual(sceneTimes([], 30), []); assert.deepEqual(sceneTimes(null), []);
    assert.deepEqual(sceneTimes([30, NaN, -4, 60], 30).map((x) => x.end - x.start), [1, 0, 0, 2], 'a bad count is a zero-length scene, not a crash');
  });
  it('finds the scene on screen at a time, and the last one past the end', () => {
    const t = sceneTimes([90, 120, 150], 30);
    assert.equal(sceneAt(t, 0), 0); assert.equal(sceneAt(t, 2.99), 0); assert.equal(sceneAt(t, 3), 1); assert.equal(sceneAt(t, 11.9), 2);
    assert.equal(sceneAt(t, 99), 2); assert.equal(sceneAt(t, -1), 0); assert.equal(sceneAt(t, NaN), 0); assert.equal(sceneAt([], 3), -1);
  });
});

describe('speech rate', () => {
  it('speaks a long line a little faster and a short line at normal speed, never outside an understandable range', () => {
    const long = Array(40).fill('word').join(' ');
    assert.equal(speechRate(long, 8), 1.3, 'capped');
    assert.equal(speechRate('Hello there.', 20), 0.9, 'floored');
    assert.equal(speechRate('', 5), 1); assert.equal(speechRate('Hi', 0), 1); assert.equal(speechRate('Hi', NaN), 1);
    const r = speechRate(Array(24).fill('word').join(' '), 10.6); assert.ok(r >= 0.9 && r <= 1.3);
  });
});

describe('captions from the real script', () => {
  const script = videoScript(report);
  const frames = script.scenes.map((s) => Math.round(s.seconds * 30));
  const times = sceneTimes(frames, 30);
  const cues = captionCues(script.scenes, times);

  it('has one run of cues per scene, in time order, inside that scene, with text taken only from the narration', () => {
    assert.ok(cues.length >= script.scenes.length);
    let prev = 0;
    for (const c of cues) { assert.ok(c.start >= prev - 1e-9 && c.end > c.start, `${c.start}-${c.end}`); prev = c.start; assert.ok(c.text.length > 0 && c.text.length <= 84, c.text); }
    const said = script.scenes.map((s) => s.narration).join(' ').replace(/\s+/g, ' ');
    for (const c of cues) assert.ok(said.includes(c.text), `“${c.text}” is not in the narration`);
    assert.ok(cues.at(-1).end <= times.at(-1).end);
    script.scenes.forEach((s, i) => {
      const inside = cues.filter((c) => c.start >= times[i].start - 1e-9 && c.end <= times[i].end + 1e-9).map((c) => c.text).join(' ');
      assert.equal(inside, s.narration.replace(/\s+/g, ' ').trim(), `scene ${i + 1} is fully captioned inside its own time`);
    });
  });

  it('writes valid SubRip and WebVTT', () => {
    const srt = toSrt(cues); const vtt = toVtt(cues);
    assert.match(srt, /^1\n00:00:00,\d{3} --> 00:00:\d{2},\d{3}\n/);
    assert.equal((srt.match(/ --> /g) || []).length, cues.length);
    assert.ok(!/\d\.\d{3} -->/.test(srt), 'SubRip uses a comma before the milliseconds');
    assert.match(vtt, /^WEBVTT\n\n00:00:00\.\d{3} --> /);
    assert.ok(!/\d,\d{3} -->/.test(vtt), 'WebVTT uses a full stop');
    assert.match(toSrt([{ start: 3725.5, end: 3726, text: 'x' }]), /01:02:05,500 --> 01:02:06,000/);
  });

  it('does not produce captions for a scene with no length or no words', () => {
    const none = captionCues([{ narration: '' }, { narration: 'Hello.' }, { narration: 'Skipped.' }], [{ start: 0, end: 4 }, { start: 4, end: 4 }]);
    assert.deepEqual(none, []);
    assert.deepEqual(captionCues(null, []), []);
  });

  it('splits one very long sentence into cues of at most two short lines', () => {
    const text = Array(60).fill('observation').join(' ') + '.';
    const out = captionCues([{ narration: text }], [{ start: 0, end: 20 }]);
    assert.ok(out.length >= 6); for (const c of out) assert.ok(c.text.length <= 84);
  });

  it('writes the script as plain text with each scene’s time range', () => {
    const t = toScriptText(script, times);
    assert.match(t, /^Video report script: acme\.test/);
    assert.match(t, /Scene 1: acme\.test \(00:00 to 00:0\d\)/);
    for (const s of script.scenes) assert.ok(t.includes(s.narration));
    assert.ok(!/[\u0000-\u0008]/.test(toScriptText({ host: 'a\u0001b', scenes: [{ heading: 'h\u0007', narration: 'n\u0002' }] }, [])), 'control characters are removed');
  });
});

describe('browser voices', () => {
  it('keeps the person’s language first and on-device voices before online ones, and drops junk', () => {
    const v = pickVoices([
      { name: 'Zed', lang: 'fr-FR', localService: true }, { name: 'Online US', lang: 'en-US', localService: false }, { name: 'Local US', lang: 'en-US', localService: true },
      { name: 'Alba', lang: 'en-GB', localService: true }, null, { name: 7, lang: 'en' }, { name: 'No lang' },
    ], 'en-US');
    assert.deepEqual(v.map((x) => x.name), ['Alba', 'Local US', 'Online US', 'Zed']);
    assert.deepEqual(v.map((x) => x.local), [true, true, false, true]);
    assert.deepEqual(pickVoices(undefined), []);
  });
});

describe('the page', () => {
  const src = readFileSync(new URL('../../studio/video-app.jsx', import.meta.url), 'utf8');
  it('offers the free browser voice without touching the OpenAI voiceover, and says plainly that it is not in the video file', () => {
    assert.match(src, /Free browser voice \(no key\)/);
    assert.match(src, /a web page cannot record it into the video file/);
    assert.match(src, /Add a spoken voiceover/, 'the OpenAI option is still there');
    assert.match(src, /api\/jobs.*voiceover|\/voiceover`/s);
    assert.match(src, /may send the words to the browser maker’s speech service/, 'online voices are flagged');
    assert.ok(!/MediaRecorder|captureStream|createMediaStreamDestination/.test(src), 'no pretend recording of the speech');
  });
});
