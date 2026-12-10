import { describe, test, expect, vi, beforeEach } from 'vitest';

global.apiKeyManager = {
    getOpenAIKey: () => 'test-openai-key',
    getVideoDBKey: () => 'test-videodb-key',
    getMuapiKey: () => 'test-muapi-key',
    getKey: () => 'test-key',
};

vi.mock('../lib/router.js', () => ({ navigate: vi.fn() }));
vi.mock('../lib/loading.js', () => ({ showToast: vi.fn() }));
vi.mock('../lib/security.js', () => ({ escapeHtml: (s) => s }));
vi.mock('../lib/clerkEntitlements.js', () => ({ requireEntitlement: vi.fn() }));
// The videoagent backend takes buyers only; the page sends the Director pass (src/lib/directorPass.js) on every call.
vi.mock('../lib/directorPass.js', () => ({
    directorPassHeaders: vi.fn(async () => ({ Authorization: 'Bearer test-pass' })),
    clearDirectorPass: vi.fn(),
}));

import { runAgentById, DIRECTOR_AGENTS, inferAgentId, KEYWORD_TO_AGENT, agentNeedsVideo } from '../components/DirectorPage.js';

beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
});

describe('runAgentById: buyers only', () => {
    test('every call to the videoagent backend carries the Director pass', async () => {
        const seen = [];
        global.fetch = vi.fn().mockImplementation((url, init = {}) => {
            seen.push({ url: String(url), auth: init.headers?.Authorization });
            if (String(url).includes('/videoagent/process')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ jobId: 'j1' }) });
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'completed', result: {} }) });
        });
        await runAgentById('summarizer', { videoId: 'v1', videoUrl: 'https://example.com/a.mp4' }).catch(() => {});
        expect(seen.length).toBeGreaterThan(0);
        for (const call of seen) expect(call.auth).toBe('Bearer test-pass');
    });
});

describe('runAgentById', () => {
    test('unknown agent ID throws', async () => {
        await expect(runAgentById('foo')).rejects.toThrow("Unknown agent: foo");
    });

    test('each of the 45 agent IDs maps to a tool in the switch statement', async () => {
        global.fetch = vi.fn().mockImplementation((url) => {
            const u = String(url);
            if (u.includes('/videoagent/process')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({ jobId: 'test-job', status: 'processing' }),
                });
            }
            if (u.includes('/videoagent/job/')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({ status: 'completed', result: {}, source: 'test' }),
                });
            }
            if (u.includes('/api/agents/agent/')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({ success: true, action: 'speed', source: 'ffmpeg', base64: 'test', format: 'mp4' }),
                });
            }
            if (u.includes('/api/videodb/proxy')) {
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({ data: {} }),
                });
            }
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({}),
            });
        });
        window.__BACKEND_URL__ = 'http://localhost:3001';

        const seen = new Set();
        for (const agent of DIRECTOR_AGENTS) {
            if (seen.has(agent.id)) continue;
            seen.add(agent.id);
            if (agent.tool === 'compile-timeline') {
                const err = await runAgentById(agent.id, { prompt: 'test' }).catch(e => e);
                expect(String(err)).not.toContain('has no tool mapping');
                continue;
            }
            const err = await runAgentById(agent.id).catch(e => e);
            expect(String(err)).not.toContain('has no tool mapping');
        }
        expect(seen.size).toBe(DIRECTOR_AGENTS.length);
    });

    test('function signature accepts expected parameters', async () => {
        global.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ success: true, action: 'speed', source: 'ffmpeg', base64: 'test', format: 'mp4' }),
        });
        window.__BACKEND_URL__ = 'http://localhost:3001';

        const signal = new AbortController().signal;
        const onProgress = vi.fn();
        const result = await runAgentById('speed', { videoUrl: 'http://test.com/v.mp4', prompt: '2x' }, { onProgress, signal });
        expect(result).toBeDefined();
        expect(result.action).toBe('speed');
        expect(result.source).toBe('ffmpeg');
    });
});

describe('inferAgentId (chat command → agent)', () => {
    test.each([
        ['make a trailer narration', 'trailer_narration'],
        ['add an ai voiceover', 'ai_voiceovers'],
        ['auto highlight reel', 'auto_highlights'],
        ['run the subtitle agent', 'subtitle_agent'],
        ['keyword search for pricing', 'keyword_search'],
        ['visual search for a red car', 'visual_search'],
        ['kids story about a fox', 'kids_storyteller'],
        ['tiktok lyric video', 'tiktok_lyric_video'],
        ['year in frames recap', 'year_in_frames'],
        ['summarize this video', 'summarizer'],
        ['color correct', 'color'],
    ])('"%s" runs %s', (text, agentId) => {
        expect(inferAgentId(text)).toBe(agentId);
    });

    test.each(['credit roll please', 'introduce my channel', 'what happens next'])('"%s" matches no agent (keywords must be whole words)', (text) => {
        expect(inferAgentId(text)).toBeNull();
    });

    test('every quick-action phrase resolves to its own agent', () => {
        const map = { 'summarize this video': 'summarizer', 'extract the best highlights': 'highlighter', 'detect all scenes': 'scenes', 'add subtitles': 'subtitler', 'dub to Spanish': 'dubbing', 'add B-roll': 'broll', 'add voiceover': 'voiceover', 'create shorts for social media': 'social', 'color correct': 'color', stabilize: 'stabilize' };
        for (const [phrase, id] of Object.entries(map)) expect(inferAgentId(phrase)).toBe(id);
    });

    test('every agent id has keywords, so every agent can be reached by typing', () => {
        for (const a of DIRECTOR_AGENTS) expect(KEYWORD_TO_AGENT[a.id]?.length, a.id).toBeGreaterThan(0);
    });
});

describe('agentNeedsVideo', () => {
    test('video agents need a video; text and collection agents do not', () => {
        for (const id of ['summarizer', 'clipper', 'subtitler', 'dubbing', 'color', 'speed']) expect(agentNeedsVideo(id)).toBe(true);
        for (const id of ['text_to_movie', 'voice_cloning', 'compiler', 'kids_storyteller']) expect(agentNeedsVideo(id)).toBe(false);
    });
    test('every id in the no-video set is a real agent', () => {
        const ids = new Set(DIRECTOR_AGENTS.map((a) => a.id));
        for (const id of ['compiler', 'meme', 'slack_agent', 'dynamic_ads']) expect(ids.has(id)).toBe(true);
    });
});

describe('DirectorPage commands while Clerk is still loading', () => {
    const mount = async () => {
        const { DirectorPage } = await import('../components/DirectorPage.js');
        const page = DirectorPage();
        document.body.appendChild(page);
        const input = page.querySelector('#command-input');
        const send = page.querySelector('#send-command-btn');
        return { page, run: (text) => { input.value = text; send.click(); } };
    };

    test('a second click while the first waits for Clerk starts nothing', async () => {
        const { requireEntitlement } = await import('../lib/clerkEntitlements.js');
        let release;
        requireEntitlement.mockImplementation(() => new Promise((r) => { release = r; }));
        const { page, run } = await mount();
        run('summarize this video');
        run('summarize this video');
        expect(requireEntitlement).toHaveBeenCalledTimes(1);
        release(false);
        await new Promise((r) => setTimeout(r, 0));
        page.remove();
    });

    test('a command is dropped when the user left Director during the wait', async () => {
        const { requireEntitlement } = await import('../lib/clerkEntitlements.js');
        let release;
        requireEntitlement.mockImplementation(() => new Promise((r) => { release = r; }));
        const { page, run } = await mount();
        run('summarize this video');
        page.remove();
        release(true);
        await new Promise((r) => setTimeout(r, 0));
        expect(global.fetch).not.toHaveBeenCalled();
        // Without the check the command would carry on and answer in the page it left (here: "needs a video").
        expect(page.textContent).not.toContain('works on a video');
    });
});
