// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const caps = { value: {} as Record<string, unknown> };
const supportedCaps = { gpu: { present: false, adapter: false, fp16: false, maxBufferSize: null, maxStorageBufferBindingSize: null, description: null }, wasm: true, simd: true, threads: false, crossOriginIsolated: false, deviceMemoryGB: 8, cores: 8, storage: { quota: 1e11, usage: 0 }, cacheApi: true, indexedDb: true, worker: true, speechSynthesis: false, mediaDevices: false, mediaRecorder: false };
vi.mock('../../../../lib/smartsales/browserAI/capabilities', async (orig) => ({ ...(await orig<object>()), detectBrowserCapabilities: async () => caps.value }));
const cacheState = { cached: false };
vi.mock('../../../../lib/smartsales/browserAI/cache', async (orig) => ({ ...(await orig<object>()), isCached: vi.fn(async () => cacheState.cached), deleteCached: vi.fn(async () => 1) }));

const failOn = { device: null as string | null };
const load = vi.fn();
const generate = vi.fn();
vi.mock('../../../../lib/smartsales/browserAI/llmClient', () => ({
  LlmClient: class {
    ready: unknown = null;
    async load(spec: any, c: any, device: any, o: any) { load(spec.id, o, device); if (failOn.device === device) throw new Error('Failed to create WebGPU device');  if (o.consent === null && !o.cached) throw new Error('no consent'); o.onProgress?.({ fraction: 0.5, bytesDownloaded: 1e6, file: 'f' }); this.ready = { modelId: spec.id }; return this.ready; }
    async generate(messages: any, o: any) { generate(messages); for (const p of ['We ', 'have ', 'no budget.']) o.onToken?.(p); return { text: 'We have no budget.', tokens: 3, ms: 100, tokensPerSec: 30 }; }
    interrupt() {}
    cancelLoad() {}
    dispose() {}
  },
}));
import { LocalAI } from '../../LocalAI';

beforeEach(() => { failOn.device = null; load.mockClear(); generate.mockClear(); cacheState.cached = false; localStorage.clear(); vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network must not be used'); })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = async () => { await act(async () => { render(<LocalAI customerId="c1" />); await new Promise((r) => setTimeout(r, 30)); }); };
const say = async (text: string) => {
  fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: text } });
  await act(async () => { fireEvent.click(screen.getByText('Send')); await new Promise((r) => setTimeout(r, 20)); });
};

describe('LocalAI', () => {
  it('always shows the no-credits banner', async () => {
    caps.value = supportedCaps;
    await mount();
    expect(screen.getByTestId('local-ai-banner').textContent).toBe('Runs on this device — no AI credits used');
  });

  it('unsupported device: shows why, practises with the scripted customer, and never touches the network', async () => {
    caps.value = { ...supportedCaps, wasm: false };
    await mount();
    expect((await screen.findByTestId('compat-verdict')).textContent).toBe('unsupported');
    expect(screen.queryByText('Download and load model')).toBeNull();
    expect(screen.getByTestId('engine-status').textContent).toMatch(/built-in scripted customer/);
    fireEvent.click(screen.getByText('Start call'));
    expect((await screen.findAllByTestId('turn-customer')).length).toBe(1);
    await say('Hi, how much budget do you have for this?');
    await waitFor(() => expect(screen.getAllByTestId('turn-customer').length).toBe(2));
    expect(generate).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('supported device: nothing downloads until the user confirms the size; then the model loads and streams the reply', async () => {
    caps.value = supportedCaps;
    await mount();
    await screen.findByTestId('compat-verdict');
    expect(screen.getByTestId('engine-status').textContent).toMatch(/scripted/);
    fireEvent.click(await screen.findByText('Download and load model'));
    const dlg = await screen.findByTestId('consent-dialog');
    expect(dlg.textContent).toMatch(/Download SmolLM2 135M Instruct \(133 MB, q8\)/);
    expect(dlg.textContent).toMatch(/huggingface\.co/);
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Download 133 MB'));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(load.mock.calls[0][1].consent).toMatchObject({ modelId: 'smollm2-135m', dtype: 'q8' });
    await waitFor(() => expect(screen.getByTestId('engine-status').textContent).toMatch(/on-device AI/));
    fireEvent.click(screen.getByText('Start call'));
    await screen.findAllByTestId('turn-customer');
    await say('Our plan saves you five hours a week.');
    await waitFor(() => expect(screen.getAllByTestId('turn-customer').length).toBe(2));
    expect(screen.getAllByTestId('turn-customer')[1].textContent).toBe('We have no budget.');
    const prompt = generate.mock.calls[0][0];
    expect(prompt[0].role).toBe('system');
    expect(prompt[0].content).toMatch(/too expensive/i);
    expect(prompt.at(-1)).toEqual({ role: 'user', content: 'Our plan saves you five hours a week.' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('offers the 25 industries and 12 objections, and the chosen industry changes what the model is told and what the scripted customer says', async () => {
    caps.value = supportedCaps;
    cacheState.cached = true;
    await mount();
    const industry = screen.getByLabelText('Industry') as HTMLSelectElement;
    const objection = screen.getByLabelText('Main objection') as HTMLSelectElement;
    expect(industry.options.length).toBe(25);
    expect(objection.options.length).toBe(12);
    fireEvent.click(await screen.findByText('Load model'));
    await waitFor(() => expect(screen.getByTestId('engine-status').textContent).toMatch(/on-device AI/));

    const opening: string[] = [];
    const prompts: string[] = [];
    for (const id of ['dentists', 'hotels']) {
      fireEvent.change(industry, { target: { value: id } });
      fireEvent.click(screen.getByRole('button', { name: /^(Start|Restart) call$/ }));
      opening.push((await screen.findAllByTestId('turn-customer')).at(-1)!.textContent || '');
      await say('I understand. What are you doing today to bring in new customers?');
      prompts.push(generate.mock.calls.at(-1)![0][0].content);
    }
    expect(opening[0]).not.toBe(opening[1]);
    expect(prompts[0]).toMatch(/dental|dentist|patient/i);
    expect(prompts[1]).toMatch(/hotel|guest|booking|OTA/i);
    expect(prompts[0]).not.toBe(prompts[1]);
    // nothing earned yet on the first question of a fresh call beyond what the director allows: the budget is never in the first prompt
    expect(prompts[1]).toMatch(/Never mention a budget/);
  });

  it('offers the 40 sales scenarios, and the chosen scenario changes the opening, what the model is told and what it may reveal', async () => {
    caps.value = supportedCaps;
    cacheState.cached = true;
    await mount();
    const picker = screen.getByLabelText('Sales scenario') as HTMLSelectElement;
    expect(picker.querySelectorAll('optgroup option').length).toBe(40);
    expect(picker.value).toBe('');
    fireEvent.click(await screen.findByText('Load model'));
    await waitFor(() => expect(screen.getByTestId('engine-status').textContent).toMatch(/on-device AI/));
    const opening: string[] = [];
    const prompts: string[] = [];
    for (const id of ['gatekeeper', 'renewal-and-referrals']) {
      fireEvent.change(picker, { target: { value: id } });
      expect((screen.getByLabelText('Main objection').closest('label') as HTMLElement).hidden).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: /^(Start|Restart) call$/ }));
      opening.push((await screen.findAllByTestId('turn-customer')).at(-1)!.textContent || '');
      await say('Hello, my name is Sam and I am calling about a short video I made for your business.');
      prompts.push(generate.mock.calls.at(-1)![0][0].content);
    }
    expect(opening[0]).not.toBe(opening[1]);
    expect(prompts[0]).toMatch(/Getting past a gatekeeper/);
    expect(prompts[0]).toMatch(/Receptionist or assistant/);
    expect(prompts[1]).toMatch(/Renewing contracts and securing referrals/);
    expect(prompts[0]).not.toBe(prompts[1]);
    // the first gate was earned by that opening reply, so only now may the matching concern be shown
    expect(prompts[0]).toMatch(/you may now show the matching concern/);
    expect(prompts[0]).toMatch(/Never agree to buy or to a meeting just because they ask/);
  });

  it('declining the consent falls back to scripted practice and downloads nothing', async () => {
    caps.value = supportedCaps;
    await mount();
    fireEvent.click(await screen.findByText('Download and load model'));
    fireEvent.click(await screen.findByText('Use scripted practice instead'));
    expect(load).not.toHaveBeenCalled();
    expect(screen.getByTestId('engine-status').textContent).toMatch(/No model downloaded/);
  });

  it('a cached model loads without a consent dialog', async () => {
    caps.value = supportedCaps;
    cacheState.cached = true;
    await mount();
    fireEvent.click(await screen.findByText('Load model'));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('consent-dialog')).toBeNull();
  });

  it('end call produces coaching (built-in rules when the on-device model is not loaded)', async () => {
    caps.value = { ...supportedCaps, wasm: false };
    await mount();
    await screen.findByTestId('compat-verdict');
    fireEvent.click(screen.getByText('Start call'));
    await screen.findAllByTestId('turn-customer');
    await say('Buy it now.');
    await waitFor(() => expect(screen.getAllByTestId('turn-customer').length).toBe(2));
    await act(async () => { fireEvent.click(screen.getByText('End call and get coaching')); await new Promise((r) => setTimeout(r, 50)); });
    await waitFor(() => expect(screen.getByTestId('coaching').textContent).toMatch(/built-in rules/));
    expect(screen.getByTestId('coaching').textContent).toMatch(/no questions/);
    const d = screen.getByTestId('local-debrief');
    expect(d.querySelectorAll('ul > li')).toHaveLength(3);
    expect(d.textContent).toMatch(/The three objectives/);
    expect(d.textContent).toMatch(/Discovery/);
    expect(d.textContent).toMatch(/Simulated training material/);
  });

  it('software WebGPU adapter is declined up front: CPU path, q8 weights, no WebGPU attempt', async () => {
    caps.value = { ...supportedCaps, gpu: { ...supportedCaps.gpu, present: true, adapter: true, fallback: true, description: 'google swiftshader' } };
    await mount();
    await screen.findByTestId('compat-verdict');
    expect(screen.getByTestId('compat-report').textContent).toMatch(/software renderer/);
    fireEvent.click(screen.getByText('Download and load model'));
    expect((await screen.findByTestId('consent-dialog')).textContent).toMatch(/q8/);
  });

  it('WebGPU that fails to start: clear message, then the CPU (WASM) path is offered with its own consent', async () => {
    caps.value = { ...supportedCaps, gpu: { present: true, adapter: true, fallback: false, fp16: true, maxBufferSize: 1e9, maxStorageBufferBindingSize: 1e9, description: 'real gpu' } };
    failOn.device = 'webgpu';
    await mount();
    await screen.findByTestId('compat-verdict');
    fireEvent.click(screen.getByText('Download and load model'));
    fireEvent.click(await screen.findByText(/^Download \d/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/WebGPU could not start/);
    expect(alert.textContent).toMatch(/CPU/);
    expect(screen.getByTestId('engine-status').textContent).toMatch(/built-in scripted customer/);
    // the retry uses wasm and asks again (different weights than the q4f16 download)
    fireEvent.click(screen.getByText('Download and load model'));
    expect((await screen.findByTestId('consent-dialog')).textContent).toMatch(/q8/);
    fireEvent.click(screen.getByText(/^Download \d/));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), 'wasm'));
    await waitFor(() => expect(screen.getByTestId('engine-status').textContent).toMatch(/on-device AI/));
  });
});
