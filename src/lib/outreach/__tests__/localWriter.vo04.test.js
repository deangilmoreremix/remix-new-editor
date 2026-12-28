import { describe, it, expect, vi } from 'vitest';
import { LOCAL_TASKS, collectFacts, buildLocalMessages, cleanReply, groundingCheck, writeLocalDraft, fitText, spokenScript, tokenizeCompany } from '../localWriter.js';
import { templateDraft } from '../localWriterFallback.js';
import { makeGenerator, assessDevice } from '../localLlm.js';
import { probeEnvironment, describeCapabilities } from '../../../cinegen/lib/local-ai/capabilities';
import { modelById } from '../../../cinegen/lib/local-ai/catalog';

const contact = { id: 7, firstName: 'Dana', lastName: 'Reed', company: 'Harbor Dental' };
// Approved research with NO price, NO offer and NO customer quote: anything of that kind in a draft was made up.
const research = { approved: { businessName: 'Harbor Dental', service: 'family dentistry', city: 'Tampa', industry: 'dental clinic' }, overrides: {} };
const { facts } = collectFacts({ contact, research, now: Date.parse('2026-12-01T12:00:00Z') });
const notes = 'I make short personal videos for local businesses and I want to ask for a 15 minute call.';
const check = (text) => groundingCheck(text, { facts, userText: notes });

describe('fitText: a field limit never cuts a word, a {{token}} or half a sentence', () => {
  it('leaves text that fits alone', () => { expect(fitText('Hi {{firstname}}!', 70)).toBe('Hi {{firstname}}!'); });
  it('keeps the whole sentences that fit', () => {
    expect(fitText('Hi {{firstname}}, I made this short video for Harbor Dental. I would like to ask you for a call about it next week.', 70)).toBe('Hi {{firstname}}, I made this short video for Harbor Dental.');
  });
  it('cuts at a word when no sentence fits, and never inside a {{token}}', () => {
    const out = fitText('Hello there and welcome to a very long greeting that keeps going and going with {{firstname}} inside it', 60);
    expect(out.length).toBeLessThanOrEqual(60); expect(out).not.toMatch(/\{\{[^}]*$/); expect(out.endsWith(' ')).toBe(false); expect(out).toMatch(/\w$/);
    expect('Hello there and welcome to a very long greeting that keeps going and going with {{firstname}} inside it').toContain(out);
  });
  it('drops a half-open {{token}} at the cut', () => { expect(fitText('Dear friend, please say hello to {{firstname}} today', 36)).toBe('Dear friend, please say hello to'); });
});

describe('spokenScript: what the free local voice is given', () => {
  it('drops [pause] and {{link}}, fills the name, joins the lines', () => {
    expect(spokenScript('[pause]\nHi {{firstname}}.\nPick a time.\n{{link}}', contact, { firstname: 'there' })).toBe('Hi Dana. Pick a time.');
  });
  it('uses the campaign fallback word when the prospect has no first name', () => {
    expect(spokenScript('Hi {{firstname}}, welcome.', {}, { firstname: 'there' })).toBe('Hi there, welcome.');
  });
});

describe('tasks added or changed for VO-04', () => {
  it('the intro fits the 70 character greeting field; the CTA the 40 character button', () => {
    expect(LOCAL_TASKS.intro.limit).toBe(70); expect(LOCAL_TASKS.cta.limit).toBe(40);
  });
  it('the promotion task is a script that fills the teleprompter and is built from the facts', () => {
    expect(LOCAL_TASKS.promo.fills).toBe('script');
    const m = buildLocalMessages('promo', { facts, userText: notes });
    expect(m[3].content).toMatch(/promotes the product or service/); expect(m[3].content).toMatch(/Service: family dentistry/); expect(m[2].content).toMatch(/^\[pause\]/);
  });
  it('the worked example for every task fits the task’s own limit', () => {
    for (const id of ['intro', 'cta']) { const ex = buildLocalMessages(id, { facts })[2].content.replace(/\{\{firstname\}\}/g, 'Sam'); expect(ex.length).toBeLessThanOrEqual(LOCAL_TASKS[id].limit); }
  });
  it('a template promo script is written with no model', async () => {
    const t = await templateDraft('promo', { contact, research, now: Date.parse('2026-12-01T12:00:00Z') });
    expect(t.text).toMatch(/^\[pause\]/);
  });
});

describe('brand tone', () => {
  it('is a tone line in the real request only, clipped to 120 characters, and never a fact', () => {
    const m = buildLocalMessages('script', { facts, userText: notes, tone: `friendly and calm ${'x'.repeat(200)}` });
    expect(m[3].content).toMatch(/Tone of voice: friendly and calm x+\. This changes only how it sounds/);
    expect(m[3].content.match(/Tone of voice: ([^\n]*?)\. This/)[1].length).toBeLessThanOrEqual(120);
    expect(m.slice(0, 3).map((x) => x.content).join('')).not.toMatch(/Tone of voice/);
  });
  it('is absent when empty', () => { expect(buildLocalMessages('script', { facts, tone: '  ' })[3].content).not.toMatch(/Tone of voice/); });
  it('a tone cannot smuggle a price past the check: the price is still flagged', () => {
    const g = groundingCheck('Pick a time. It is only $49 a month.', { facts, userText: notes }); // tone is not part of the corpus
    expect(g.flags.some((f) => f.kind === 'price' && /49/.test(f.text))).toBe(true);
  });
});

describe('cleanReply: a reply that runs on into the request is cut where it starts repeating it', () => {
  it('drops a repeated tone line and anything after it (seen in the real model output)', () => {
    expect(cleanReply("[pause]\nI made this for Harbor Dental.\nPick a time.\n\nTone of voice: friendly, straightforward. No details.", 'script')).toBe('[pause]\nI made this for Harbor Dental.\nPick a time.');
  });
  it('drops repeated Length / Task / Facts labels', () => {
    for (const label of ['Length: about 90 words at most.', 'Task: Write a short script', 'Facts you may use about the prospect:', 'What the sender wants to say:']) expect(cleanReply(`Hello there.\n${label}\n- x`, 'script')).toBe('Hello there.');
  });
  it('keeps a script line that merely starts with the same word', () => {
    expect(cleanReply('Length of time matters.\nTask lists help too.', 'script')).toBe('Length of time matters.\nTask lists help too.');
  });
});

describe('cleanReply: a looping or cut-off reply ends on a whole sentence (real SmolLM2 output looped for 218 tokens)', () => {
  const looped = "[pause]\nI'm here to help you.\nI've made a short video.\nI'd love to offer a call.\nI'm here to help you.\nI've made a short video.\nI'd love to offer a call.\nI'm here to";
  it('cuts at the first repeated line', () => { expect(cleanReply(looped, 'script')).toBe("[pause]\nI'm here to help you.\nI've made a short video.\nI'd love to offer a call."); });
  it('drops a last script line that ran out of room', () => { expect(cleanReply('[pause]\nI made this for you.\nPick a time for a short', 'script')).toBe('[pause]\nI made this for you.'); });
  it('keeps a short reply and a message that ends in {{link}}', () => {
    expect(cleanReply('Book a call', 'cta')).toBe('Book a call');
    expect(cleanReply('Hi {{firstname}},\n\nI made a video.\n\n{{link}}', 'emailIntro')).toBe('Hi {{firstname}},\n\nI made a video.\n\n{{link}}');
  });
  it('asks for no more tokens than the draft needs', async () => {
    const generate = vi.fn(async () => '[pause]\nHi there.');
    await writeLocalDraft('script', { facts }, { generate });
    expect(generate.mock.calls[0][1].maxNewTokens).toBeLessThanOrEqual(151);
  });
});

describe('write again', () => {
  it('passes the variant to the generator (0 the first time)', async () => {
    const generate = vi.fn(async () => 'Book a call');
    await writeLocalDraft('cta', { facts, userText: notes }, { generate });
    await writeLocalDraft('cta', { facts, userText: notes, variant: 2 }, { generate });
    expect(generate.mock.calls[0][1].variant).toBe(0); expect(generate.mock.calls[1][1].variant).toBe(2);
  });
  it('makeGenerator forwards it to the worker request and still refuses to download', async () => {
    const request = vi.fn(async () => ({ text: 'ok' }));
    const rt = { manager: { requireInstalled: vi.fn(), state: () => ({ backend: 'wasm' }) }, client: { request } };
    await makeGenerator({ rt, model: { id: 'm' }, refOf: (m, b) => ({ id: m.id, backend: b }) })([{ role: 'user', content: 'x' }], { maxNewTokens: 5, variant: 3 });
    expect(request.mock.calls[0][0]).toMatchObject({ type: 'generate', maxNewTokens: 5, variant: 3 });
    const notInstalled = { manager: { requireInstalled: () => { throw new Error('not installed'); }, state: () => null }, client: { request } };
    await expect(makeGenerator({ rt: notInstalled, model: { id: 'm' }, refOf: () => ({}) })([])).rejects.toThrow(/not installed/);
  });
});

describe('invented facts are caught: prices, testimonials, financial results (approved research has none of them)', () => {
  const caught = (text) => { const g = check(text); expect(g.ok).toBe(false); return g.flags; };
  it('a price', () => { expect(caught('Our cleaning is only $79 and the first visit is free.').map((f) => f.kind)).toEqual(expect.arrayContaining(['price'])); });
  it('a spelled-out or per-month price', () => { expect(caught('Plans start at twenty dollars a month, with a discount for families.').length).toBeGreaterThan(0); });
  it('a percentage result', () => { expect(caught('We helped clinics increase bookings by 40%.').map((f) => f.kind)).toEqual(expect.arrayContaining(['price'])); });
  it('a financial result with no digits', () => { expect(caught('Our clients doubled their revenue and saved thousands.').some((f) => f.kind === 'claim')).toBe(true); });
  it('grew / earned / generated', () => { for (const w of ['grew their sales', 'earned more money', 'generated new patients']) expect(caught(`Practices like yours ${w}.`).some((f) => f.kind === 'claim')).toBe(true); });
  it('a made-up customer quote', () => { expect(caught('One patient told us, "The team made my first visit completely painless and I would never go anywhere else."').some((f) => /quotation/.test(f.why))).toBe(true); });
  it('a made-up customer opinion without quote marks', () => { expect(caught('Patients say it is the friendliest clinic in Tampa.').some((f) => /testimonial|opinion/.test(f.why))).toBe(true); });
  it('a made-up rating or review', () => {
    expect(caught('We have a five-star rating from happy patients.').some((f) => /rating or review/.test(f.why))).toBe(true);
    expect(caught('Read our reviews on the page.').some((f) => /rating or review/.test(f.why))).toBe(true);
  });
  it('an invented guarantee, award or ranking', () => { expect(caught('We are the best, award-winning dentist and it is guaranteed.').length).toBeGreaterThan(1); });
  it('still passes text built only from the facts and the notes', () => {
    expect(check('Hi {{firstname}}, I made a short video for Harbor Dental. Pick a time for a 15 minute call: {{link}}').flags).toEqual([]);
  });
  it('an approved, permitted customer quote may be repeated word for word', () => {
    const quote = 'The whole team was kind and gentle';
    const f2 = [...facts, { key: 'testimonial', label: 'Customer quote (permission given)', value: quote, from: 'research' }];
    expect(groundingCheck(`A patient said: "${quote}"`, { facts: f2, userText: notes }).flags.filter((f) => /quotation/.test(f.why))).toEqual([]);
    expect(groundingCheck('A patient said: "The whole team was rude and slow"', { facts: f2, userText: notes }).flags.some((f) => /quotation/.test(f.why))).toBe(true);
  });
});

describe('the SmolLM2 catalogue entry', () => {
  const m = modelById('smollm2-360m-instruct');
  it('declares exact byte sizes (not rounded MB) so the shown size matches what is stored', () => {
    expect(m.sizeBytes.wasm).toBeGreaterThan(385_000_000); expect(m.sizeBytes.wasm).toBeLessThan(395_000_000);
    expect(m.sizeBytes.webgpu).toBeGreaterThan(270_000_000); expect(m.sizeBytes.webgpu).toBeLessThan(280_000_000);
    expect(Math.round(m.sizeBytes.wasm / 1048576)).toBe(372); expect(Math.round(m.sizeBytes.webgpu / 1048576)).toBe(262);
  });
  it('keeps its Apache-2.0 licence record and the q4 (wasm) / q4f16 (webgpu) files', () => {
    expect(m.licence.spdx).toBe('Apache-2.0'); expect(m.dtype).toEqual({ wasm: 'q4', webgpu: 'q4f16' });
  });
});

describe('which backend the writer offers', () => {
  const model = modelById('smollm2-360m-instruct');
  const base = { hasWasm: true, hasIndexedDb: true };
  it('WebGPU with shader-f16: the model is the default and the 262 MB fp16 file is offered', () => {
    const a = assessDevice({ ...base, hasWebGpu: true, hasShaderF16: true }, {}, model); expect(a).toMatchObject({ mode: 'model', backend: 'webgpu' }); expect(a.bytes).toBe(model.sizeBytes.webgpu);
  });
  it('a capability report from before shader-f16 was probed behaves as before', () => { expect(assessDevice({ ...base, hasWebGpu: true }, {}, model).mode).toBe('model'); });
  it('WebGPU without shader-f16 is treated as processor-only: templates by default, the 372 MB WASM file if the person tries it, and the reason is stated', () => {
    const a = assessDevice({ ...base, hasWebGpu: true, hasShaderF16: false }, {}, model);
    expect(a).toMatchObject({ mode: 'templates', canTry: true, backend: 'wasm', bytes: model.sizeBytes.wasm }); expect(a.message).toMatch(/16-bit shader/); expect(a.message).toMatch(/372 MB/);
  });
  it('no WebGPU at all says so', () => { expect(assessDevice({ ...base, hasWebGpu: false, hasShaderF16: false }, {}, model).message).toMatch(/no WebGPU/); });
  it('the probe reads shader-f16 from the adapter', async () => {
    const g = (f16) => ({ navigator: { gpu: { requestAdapter: async () => ({ features: new Set(f16 ? ['shader-f16'] : []) }) } }, WebAssembly: { validate: () => true }, indexedDB: {} });
    expect(await probeEnvironment(g(true))).toMatchObject({ hasWebGpu: true, hasShaderF16: true });
    expect(await probeEnvironment(g(false))).toMatchObject({ hasWebGpu: true, hasShaderF16: false });
    expect(describeCapabilities(await probeEnvironment(g(false))).backends).toContain('webgpu'); // other models (Whisper) still use WebGPU
  });
});

describe('tokenizeCompany: the greeting is one template for every prospect', () => {
  const contact = { firstName: 'Dana', company: 'Harbor Dental' };
  const facts = [{ key: 'businessname', value: 'Harbor Dental Group' }, { key: 'city', value: 'Tampa' }];
  it('swaps the prospect\'s own business name (longest first, any case) for {{company}}', () => {
    expect(tokenizeCompany('Hi {{firstname}}, I made this for Harbor Dental Group and harbor dental.', { contact, facts })).toBe('Hi {{firstname}}, I made this for {{company}} and {{company}}.');
  });
  it('leaves other words, other places and words that merely contain the name alone', () => {
    expect(tokenizeCompany('In Tampa, Harbor Dentalcare is not it.', { contact, facts })).toBe('In Tampa, Harbor Dentalcare is not it.');
    expect(tokenizeCompany('Hi there', { contact: {}, facts: [] })).toBe('Hi there');
  });
  it('escapes regex characters in a business name', () => {
    expect(tokenizeCompany('Visit A+B (Pty) Ltd today', { contact: { company: 'A+B (Pty) Ltd' } })).toBe('Visit {{company}} today');
  });
});
