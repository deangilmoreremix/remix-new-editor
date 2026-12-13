import { describe, it, expect, vi } from 'vitest';
import { installMuapiNotifications, jobEvents, notifyResumedJob, notifyResumedFailure, STUDIO_NOTICES } from '../muapiHooks.js';
import { STUDIO_ROUTES } from '../../studioRoutes.js';
import { createNotifier } from '../bus.js';

// A stand-in with the same method shapes as src/lib/muapi.js: each method reports its request id, then resolves or throws.
function fakeMuapi(script = {}) {
  const calls = [];
  const m = {
    calls,
    async generateImage(params, signal) { calls.push(['generateImage', params, signal]); params.onRequestId?.('rq1'); if (script.err) throw script.err; return { id: 'rq1', url: script.url ?? 'https://cdn/x.png' }; },
    async generateVideo(params) { params.onRequestId?.('rq2'); return { request_id: 'rq2', url: 'https://cdn/v.mp4' }; },
    async generateAudio(params) { params.onRequestId?.('rq3'); return { id: 'rq3', url: 'https://cdn/a.mp3' }; },
    async processLipSync(params) { params.onRequestId?.('rq4'); return { id: 'rq4', url: 'https://cdn/l.mp4' }; },
    async _submitAndPoll(endpoint, payload, params = {}, signal, opts = {}) { params.onRequestId?.('rq5'); if (script.err) throw script.err; return { id: 'rq5', url: 'https://cdn/r.mp4', opts }; },
    async generateI2I() { return { id: 'noid', url: 'https://cdn/i.png' }; },
    notAJob() { return 1; },
  };
  return m;
}

describe('installMuapiNotifications', () => {
  it('reports a finished job once, with a real studio route and no prompt text', async () => {
    const notify = vi.fn(); const m = fakeMuapi(); installMuapiNotifications({ muapi: m, notify });
    const out = await m.generateImage({ prompt: 'my secret product launch', model: 'x' }, undefined);
    expect(out).toEqual({ id: 'rq1', url: 'https://cdn/x.png' });
    expect(notify).toHaveBeenCalledTimes(1);
    const ev = notify.mock.calls[0][0];
    expect(ev).toMatchObject({ type: 'studio.image.completed', category: 'image_production', title: 'Image ready', url: '/library', route: '/image', awayOnly: true, dedupe: 'job:rq1' });
    expect(JSON.stringify(ev)).not.toContain('secret');
  });
  it('keeps the studio\'s own onRequestId working and does not change arguments the studio sees', async () => {
    const m = fakeMuapi(); installMuapiNotifications({ muapi: m, notify: vi.fn() });
    const own = vi.fn(); const signal = new AbortController().signal;
    await m.generateImage({ prompt: 'p', onRequestId: own }, signal);
    expect(own).toHaveBeenCalledWith('rq1'); expect(m.calls[0][2]).toBe(signal); expect(m.calls[0][1].prompt).toBe('p');
  });
  it('reports a failure only for a job that really started, with a high priority and the studio route', async () => {
    const notify = vi.fn(); const m = fakeMuapi({ err: new Error('Generation failed: content policy') }); installMuapiNotifications({ muapi: m, notify });
    await expect(m.generateImage({ prompt: 'p' })).rejects.toThrow('Generation failed: content policy');
    expect(notify.mock.calls[0][0]).toMatchObject({ type: 'studio.image.failed', priority: 'high', url: '/image', dedupe: 'job:rq1:failed', message: 'The generation did not finish. Open the studio for details.' });
  });
  it('says nothing for a cancellation, and nothing for an error before the job started', async () => {
    const notify = vi.fn();
    const a = fakeMuapi({ err: new Error('Request cancelled by user') }); installMuapiNotifications({ muapi: a, notify });
    await expect(a.generateImage({})).rejects.toThrow('cancelled');
    const ac = new AbortController(); ac.abort(); const b = fakeMuapi({ err: new Error('The operation was aborted') }); installMuapiNotifications({ muapi: b, notify });
    await expect(b.generateImage({}, ac.signal)).rejects.toThrow();
    const c = fakeMuapi(); c.generateImage = async () => { throw new Error('Muapi API key required'); }; installMuapiNotifications({ muapi: c, notify });
    await expect(c.generateImage({})).rejects.toThrow('key required');
    expect(notify).not.toHaveBeenCalled();
  });
  it('covers audio, lip-sync and the shared submit-and-poll path (Recast, motion control) by studio type', async () => {
    const notify = vi.fn(); const m = fakeMuapi(); installMuapiNotifications({ muapi: m, notify });
    await m.generateAudio({}); await m.processLipSync({}); await m._submitAndPoll('ep', {}, {}, undefined, { studioType: 'personalize-recast' });
    expect(notify.mock.calls.map((c) => [c[0].type, c[0].route])).toEqual([['studio.audio.completed', '/audio'], ['studio.lipsync.completed', '/lipsync'], ['studio.personalize_recast.completed', '/personalizer']]);
  });
  it('does not announce a studio type it does not know (chat, validation, training...) or a result with no output or no request id', async () => {
    const notify = vi.fn(); const m = fakeMuapi({ url: '' }); installMuapiNotifications({ muapi: m, notify });
    await m.generateImage({});                                                   // no url
    await m._submitAndPoll('ep', {}, {}, undefined, { studioType: 'chat' });     // not a studio we announce
    await m.generateI2I({});                                                     // no request id from the provider callback...
    expect(notify.mock.calls.map((c) => c[0].dedupe)).toEqual(['job:noid']);     // ...but the result carries its own id
  });
  it('never lets a notification problem reach the studio', async () => {
    const m = fakeMuapi(); installMuapiNotifications({ muapi: m, notify: () => { throw new Error('boom'); } });
    await expect(m.generateImage({})).resolves.toMatchObject({ url: 'https://cdn/x.png' });
    const f = fakeMuapi({ err: new Error('Generation failed: x') }); installMuapiNotifications({ muapi: f, notify: () => { throw new Error('boom'); } });
    await expect(f.generateImage({})).rejects.toThrow('Generation failed: x');
  });
  it('installs once per client, leaves other methods alone, and can be removed', async () => {
    const notify = vi.fn(); const m = fakeMuapi(); const before = m.generateImage;
    const off = installMuapiNotifications({ muapi: m, notify }); installMuapiNotifications({ muapi: m, notify });
    await m.generateImage({}); expect(notify).toHaveBeenCalledTimes(1); expect(m.notAJob()).toBe(1);
    off(); expect(m.generateImage).toBe(before); expect(m.__notifyInstalled).toBeUndefined();
    expect(() => installMuapiNotifications({ muapi: null, notify })).not.toThrow(); expect(() => installMuapiNotifications({ muapi: {}, notify: null })).not.toThrow();
  });
});

describe('every announced studio points at a real page', () => {
  it('routes exist in STUDIO_ROUTES and use the safe same-site form', () => {
    for (const [type, info] of Object.entries(STUDIO_NOTICES)) {
      expect(info.route, type).toMatch(/^\/[^/\\]/);
      expect(Object.keys(STUDIO_ROUTES), type).toContain(info.route.slice(1));
    }
    expect(Object.keys(STUDIO_ROUTES)).toContain('library');
  });
  it('Template Studio and AI VFX jobs are announced (live and recovered)', () => {
    expect(jobEvents('template-studio', { rid: 'r', url: 'u' })).toMatchObject({ type: 'studio.template_studio.completed', route: '/templates' });
    expect(jobEvents('effects-image', { rid: 'r', url: 'u' })).toMatchObject({ type: 'studio.effects_image.completed', category: 'image_production', title: 'Effects image ready' });
    expect(jobEvents('ai-vfx', { rid: 'r', error: 'x' })).toMatchObject({ type: 'studio.ai_vfx.failed', route: '/ai-vfx' });
  });
  it('failure and success events share the one job key family used by resumed jobs', () => {
    expect(jobEvents('image', { rid: 'r', url: 'u' }).dedupe).toBe('job:r'); expect(jobEvents('image', { rid: 'r', error: 'e' }).dedupe).toBe('job:r:failed');
    expect(jobEvents('nope', { rid: 'r', url: 'u' })).toBeNull();
    expect(jobEvents('image', { rid: 'r', error: 'x'.repeat(500) }).message.length).toBeLessThanOrEqual(140);
    expect(jobEvents('image', { rid: 'r', error: 'Could not crawl prospect.example/about' }).message).not.toMatch(/prospect|crawl/);
  });
});

describe('resumed jobs', () => {
  it('a recovered job is recorded under the same key; a recovered failure is recorded; cancelled and unknown are not', () => {
    const notify = vi.fn(); const job = { requestId: 'rq9', studioType: 'video' };
    notifyResumedJob(notify, job, 'https://cdn/v.mp4'); expect(notify.mock.calls[0][0]).toMatchObject({ dedupe: 'job:rq9', type: 'studio.video.completed' });
    notifyResumedFailure(notify, job, new Error('Generation failed: x')); expect(notify.mock.calls[1][0]).toMatchObject({ dedupe: 'job:rq9:failed' });
    notifyResumedFailure(notify, job, new Error('Request cancelled')); notifyResumedJob(notify, { requestId: 'z', studioType: 'chat' }, 'u'); notifyResumedJob(notify, job, '');
    expect(notify).toHaveBeenCalledTimes(2);
    expect(() => notifyResumedJob(() => { throw new Error('x'); }, job, 'u')).not.toThrow();
  });
});

describe('every announced studio produces an event the REAL bus accepts', () => {
  // The bus and the database only allow lowercase letters, digits, "_" and "." in a type. A studio id with a hyphen
  // (video-tools, cinema-template, personalize-recast ...) used to produce a type that was silently rejected.
  it('success and failure events for every studio pass the bus validation and keep their hyphen-free types', () => {
    const accepted = [];
    const n = createNotifier({ env: { document: { visibilityState: 'hidden' }, navigator: { onLine: true } }, getClient: async () => ({ rpc: async () => ({ error: null }) }), getUserId: () => '', showToast: null, getPrefs: () => ({}), crossTab: null, now: (() => { let t = 0; return () => (t += 10000); })() });
    for (const type of Object.keys(STUDIO_NOTICES)) {
      for (const ev of [jobEvents(type, { rid: `r-${type}`, url: 'https://cdn/x' }), jobEvents(type, { rid: `r-${type}`, error: 'boom' })]) {
        expect(ev.type, type).toMatch(/^[a-z][a-z0-9_.]{0,63}$/);
        const r = n.notify(ev);
        expect(r, `${ev.type} was rejected by the bus`).not.toBeNull();
        accepted.push(ev.type);
      }
    }
    expect(accepted).toContain('studio.video_tools.completed'); expect(accepted).toContain('studio.cinema_template.failed'); expect(accepted).toContain('studio.personalize_faceswap.completed');
    expect(new Set(accepted).size).toBe(accepted.length);
  });
});

describe('studios name themselves so their alerts use their own notice and link', () => {
  it('Edit and Commercial studio generation calls carry their studioType', async () => {
    const fs = await import('node:fs');
    const edit = fs.readFileSync('src/components/EditStudio.js', 'utf8');
    const commercial = fs.readFileSync('src/components/CommercialStudio.js', 'utf8');
    expect(edit).toMatch(/const params = \{ model: modelId, studioType: 'edit' \}/);
    expect(edit).toMatch(/const params = \{ model: tool\.model, \.\.\.controlParams, studioType: 'edit' \}/);
    expect(commercial).toMatch(/image_url: uploadedUrl,\s*studioType: 'commercial'/);
    expect(STUDIO_NOTICES.edit.route).toBe('/edit');
    expect(STUDIO_NOTICES.commercial.route).toBe('/commercial');
  });
  it('Template Studio generation params carry their studioType, so alerts link to /templates and stay quiet while the studio is open', async () => {
    const fs = await import('node:fs');
    const tpl = fs.readFileSync('src/components/TemplateStudio.js', 'utf8');
    expect(tpl).toMatch(/const params = \{ \.\.\.\(template\.defaultParams \|\| \{\}\), model: [^;]*studioType: 'template-studio' \};/);
    expect(STUDIO_NOTICES['template-studio'].route).toBe('/templates');
    expect(jobEvents('template-studio', { rid: 'r1', url: 'https://cdn/v.mp4' })).toMatchObject({ type: 'studio.template_studio.completed' });
    expect(jobEvents('template-studio', { rid: 'r1', error: 'x' })).toMatchObject({ type: 'studio.template_studio.failed', url: '/templates' });
  });
});
