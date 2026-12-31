// @vitest-environment jsdom
/**
 * Renders the PATCHED upstream Bulk Create dialog (upstream's bulk-create-dialog.tsx + patch 0002) in jsdom, wired to the real
 * bridge host with a fake exporter. Postmill's other modules are stubbed (see test/stubs), so this proves the dialog's behaviour
 * and its use of the bridge, not upstream's design store or backend. Skipped where the vendored snapshot or `patch` is missing.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH_FILE } from '../scripts/patchSync.mjs';
import { HOST_ORIGIN, POSTMILL, envelope, fakeExporter, makeRig, startPayload, type Rig } from './helpers';
import { fetchMock } from './stubs/fetch';

const testDir = dirname(fileURLToPath(import.meta.url));
const repo = resolve(testDir, '..', '..', '..', '..');
const upstream = 'apps/frontend/src/components/media-tools/designer';
const vendorDir = join(repo, 'vendor/postmill', upstream);
const available = existsSync(join(vendorDir, 'bulk-create-dialog.tsx')) && spawnSync('patch', ['--version']).status === 0;

let work = '';
let Dialog: React.FC<{ store: unknown; onClose: () => void }>;

beforeAll(async () => {
  if (!available) return;
  for (const stale of readdirSync(testDir).filter((n) => n.startsWith('.work-dialog-'))) rmSync(join(testDir, stale), { recursive: true, force: true });
  // Inside the bridge dir (not os.tmpdir) so vite is allowed to transform it; removed in afterAll.
  work = mkdtempSync(join(testDir, '.work-dialog-'));
  mkdirSync(join(work, upstream), { recursive: true });
  for (const f of ['bulk-create-dialog.tsx', 'bulk-create-template.ts', 'read-error-message.ts']) cpSync(join(vendorDir, f), join(work, upstream, f));
  execFileSync('patch', ['-p1', '--silent', '-i', PATCH_FILE], { cwd: work });
  Dialog = (await import(/* @vite-ignore */ join(work, upstream, 'bulk-create-dialog.tsx'))).BulkCreateDialog;
});
afterAll(() => { if (work) rmSync(work, { recursive: true, force: true }); });

const makeStore = () => {
  const state = { doc: { vars: [{ name: 'headline', kind: 'text' }] }, designName: 'Campaign', selectedIds: [] as string[], setDoc: () => true, pushHistory: () => {} };
  const store = Object.assign((select: (s: typeof state) => unknown) => select(state), { getState: () => state });
  return store;
};
const upload = async (csv: string, rows: number) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([csv], 'rows.csv', { type: 'text/csv' })] } });
  await waitFor(() => expect(screen.getByText(`${rows} data rows loaded`)).toBeTruthy());
};
const CSV = 'name,headline,logo\nAcme,Hi,https://cdn.example.com/a.png\nZed,Yo,';

/** The dialog's window <-> a host window running the real bridge host, joined the way a browser joins them. */
function mountHost(rig: Rig) {
  const hostWindow = {
    postMessage(data: unknown, targetOrigin: string) {
      if (targetOrigin !== HOST_ORIGIN) return;
      void rig.host.handleEvent({ origin: POSTMILL, data: structuredClone(data), source: window });
    },
  };
  const push = rig.posted.push.bind(rig.posted);
  rig.posted.push = ((...items: typeof rig.posted) => {
    for (const item of items) {
      const ev = new Event('message');
      Object.assign(ev, { origin: HOST_ORIGIN, data: structuredClone(item.message), source: hostWindow });
      setTimeout(() => window.dispatchEvent(ev), 0);
    }
    return push(...items);
  }) as never;
  Object.defineProperty(window, 'opener', { value: hostWindow, configurable: true });
  return hostWindow;
}

describe.skipIf(!available)('patched Bulk Create dialog', () => {
  beforeEach(() => { fetchMock.mockReset(); });
  afterEach(() => { cleanup(); Object.defineProperty(window, 'opener', { value: null, configurable: true }); });

  it('defaults to Static PNG and its request path is the original one', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'job-1', status: 'pending' }) })
      .mockResolvedValue({ ok: true, json: async () => ({ id: 'job-1', status: 'processing', progress: { done: 0, total: 2 } }) });
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    expect((screen.getByLabelText('Static PNG (original)') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Personalized video (SmartVideo)') as HTMLInputElement).checked).toBe(false);
    await upload(CSV, 2);
    expect(screen.queryByText('Personalized video options')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 variations' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/media/designs/bulk-create', expect.objectContaining({ method: 'POST' })));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ nameBase: 'Campaign', rows: [{ headline: 'Hi' }, { headline: 'Yo' }] });
  });

  it('says so when it is not embedded in SmartVideo', async () => {
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/SmartVideo is not connected/));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('video output: maps columns, keeps Hybrid/Full disabled without a spend authorization, renders via the host, never calls the PNG backend', async () => {
    const rig = await makeRig({ upload: true });
    mountHost(rig);
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    await upload(CSV, 2);

    expect((screen.getByLabelText('Free') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Hybrid') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Full') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Hybrid and Full unlock when SmartVideo provides a spend authorization/)).toBeTruthy();
    expect((screen.getByLabelText('16:9') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Column for Business name') as HTMLSelectElement).value).toBe('name');
    expect((screen.getByLabelText('Column for Headline') as HTMLSelectElement).value).toBe('headline');
    expect((screen.getByLabelText('Column for Logo image') as HTMLSelectElement).value).toBe('logo');
    expect(screen.queryByRole('button', { name: 'Preview first row' })).toBeNull(); // the PNG preview calls the PNG backend

    fireEvent.click(screen.getByLabelText('9:16'));
    fireEvent.click(screen.getByRole('button', { name: 'Create 4 videos' }));
    await screen.findByText('Videos rendered', undefined, { timeout: 4000 });

    expect(rig.exporter.calls.map((c) => `${c.label}@${c.aspect}`)).toEqual(['Acme@16:9', 'Acme@9:16', 'Zed@16:9', 'Zed@9:16']);
    expect(rig.exporter.peak()).toBe(1);
    const links = screen.getAllByRole('link', { name: 'Open video' });
    expect(links).toHaveLength(4);
    expect(links.every((a) => a.getAttribute('href')?.startsWith('https://'))).toBe(true);
    expect(screen.getByText('4 rendered · 0 failed · 0 waiting')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks Start until the required business-name column is mapped', async () => {
    mountHost(await makeRig());
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    await upload('a,b\nx,y\nz,w', 2);
    const start = screen.getByRole('button', { name: 'Create 2 videos' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(screen.getByText('Map a column to "Business name".')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Column for Business name'), { target: { value: 'a' } });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Create 2 videos' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('enables Hybrid and Full only when the host provides a spend authorization and paid generation', async () => {
    const rig = await makeRig({ spend: true, generate: async (c) => ({ ok: true, rows: c.rows, fieldMap: c.fieldMap }) });
    mountHost(rig);
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    expect((screen.getByLabelText('Hybrid') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Full') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Free') as HTMLInputElement).checked).toBe(true); // Free stays the default
  });

  it('shows a failed row with Retry, and retrying renders only that row', async () => {
    let failZed = true;
    const rig = await makeRig({ exporter: fakeExporter({ fail: (l) => (l === 'Zed' && failZed ? 'encoder crashed' : null) }) });
    mountHost(rig);
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    await upload(CSV, 2);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 videos' }));
    await screen.findByText('encoder crashed', undefined, { timeout: 4000 });
    failZed = false;
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByText('encoder crashed')).toBeNull(), { timeout: 4000 });
    await waitFor(() => expect(screen.getAllByText('Rendered in SmartVideo').length).toBe(2), { timeout: 4000 });
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Acme', 'Zed', 'Zed']);
  });

  it('cancels the render in flight when the dialog closes', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const rig = await makeRig({ exporter: fakeExporter({ hold: (signal) => Promise.race([gate, new Promise<void>((r) => signal.addEventListener('abort', () => r()))]) }) });
    mountHost(rig);
    const view = render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    await upload(CSV, 2);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 videos' }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    view.unmount();
    await vi.waitFor(() => expect(rig.of('progress').at(-1)?.payload.state).toBe('cancelled'));
    release();
    await rig.host.whenIdle();
    expect(rig.exporter.calls).toHaveLength(1);
  });

  const CSV3 = 'name,headline,logo\nAcme,Hi,\nZed,Yo,\nQuark,Hey,';
  const aborted = (signal: AbortSignal) => new Promise<void>((r) => { if (signal.aborted) r(); else signal.addEventListener('abort', () => r()); });

  it('shows Retry on cancelled rows too, retries one row, then retries all the rest; finished rows are never rendered again', async () => {
    let n = 0;
    const rig = await makeRig({ exporter: fakeExporter({ hold: (signal) => (++n === 2 ? aborted(signal) : Promise.resolve()) }) });
    mountHost(rig);
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    await upload(CSV3, 3);
    fireEvent.click(screen.getByRole('button', { name: 'Create 3 videos' }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(2)); // Acme done, Zed in flight (held)
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await screen.findByText('Rendering cancelled', undefined, { timeout: 4000 });
    expect(screen.getAllByText('Cancelled')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Retry all failed or cancelled (2)' }) as HTMLButtonElement, { detail: 0 });
    await screen.findByText('Videos rendered', undefined, { timeout: 4000 });
    expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Acme', 'Zed', 'Zed', 'Quark']);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getByText('3 rendered · 0 failed · 0 waiting')).toBeTruthy();
  });

  it('retrying one cancelled row renders only that row and leaves the others cancelled with their own Retry', async () => {
    let n = 0;
    const rig = await makeRig({ exporter: fakeExporter({ hold: (signal) => (++n === 1 ? aborted(signal) : Promise.resolve()) }) });
    mountHost(rig);
    render(<Dialog store={makeStore()} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
    await screen.findByLabelText('Master video');
    await upload(CSV3, 3);
    fireEvent.click(screen.getByRole('button', { name: 'Create 3 videos' }));
    await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await screen.findByText('Rendering cancelled', undefined, { timeout: 4000 });
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[1]); // Zed
    await screen.findByText('Videos rendered', undefined, { timeout: 4000 }).catch(() => null);
    await vi.waitFor(() => expect(rig.exporter.calls.map((c) => c.label)).toEqual(['Acme', 'Zed']));
    await waitFor(() => expect(screen.getAllByText('Cancelled')).toHaveLength(2), { timeout: 4000 });
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(2);
    expect(screen.getAllByText('Rendered in SmartVideo')).toHaveLength(1);
  });

  describe('a SmartVideo window that was reloaded', () => {
    afterEach(() => { vi.useRealTimers(); });
    const advance = async (ms: number, rig: Rig) => {
      for (let left = ms; left > 0; left -= 1000) {
        rig.clock.advance(Math.min(1000, left));
        await act(async () => { vi.advanceTimersByTime(Math.min(1000, left)); await new Promise((r) => setTimeout(r, 15)); });
      }
    };

    it('never hangs: reconnecting, then a clear message and a way to start a new batch', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      let n = 0;
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      const rig = await makeRig({ upload: true, exporter: fakeExporter({ hold: () => (++n === 1 ? Promise.resolve() : gate) }) });
      mountHost(rig);
      render(<Dialog store={makeStore()} onClose={() => {}} />);
      fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
      await screen.findByLabelText('Master video');
      await upload(CSV3, 3);
      fireEvent.click(screen.getByRole('button', { name: 'Create 3 videos' }));
      await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(2)); // Acme done, Zed rendering
      await screen.findByText('Open video');
      // The host window reloads: a fresh host with no batches answers from now on.
      const fresh = await makeRig({ keys: rig.keys, upload: true, clock: rig.clock });
      fresh.posted.push = rig.posted.push.bind(rig.posted) as never;
      rig.host = fresh.host;
      await advance(5000, rig);
      expect(await screen.findByText('Reconnecting to SmartVideo…')).toBeTruthy();
      expect(screen.getByText(/Checking whether it resumed this batch/)).toBeTruthy();
      expect(screen.queryByText('No such batch.')).toBeNull();
      expect(screen.getByText('Interrupted')).toBeTruthy(); // the frozen row says so instead of a stale percentage
      await advance(26_000, rig);
      expect(await screen.findByText('This batch stopped')).toBeTruthy();
      expect(screen.getByText('The SmartVideo window restarted; this batch is no longer running there.')).toBeTruthy();
      expect(screen.getByText('Open video')).toBeTruthy(); // the finished row keeps its link
      expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Start a new batch' }));
      await advance(1000, rig);
      await waitFor(() => expect((screen.getByRole('button', { name: 'Create 3 videos' }) as HTMLButtonElement).disabled).toBe(false));
      release();
    });

    it('reattaches and keeps updating when the reloaded host resumes the same batch', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      let n = 0;
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      const rig = await makeRig({ upload: true, exporter: fakeExporter({ hold: () => (++n === 2 ? gate : Promise.resolve()) }) });
      mountHost(rig);
      render(<Dialog store={makeStore()} onClose={() => {}} />);
      fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
      await screen.findByLabelText('Master video');
      await upload(CSV3, 3);
      fireEvent.click(screen.getByRole('button', { name: 'Create 3 videos' }));
      await vi.waitFor(() => expect(rig.exporter.calls).toHaveLength(2));
      const fresh = await makeRig({ keys: rig.keys, upload: true, clock: rig.clock });
      fresh.posted.push = rig.posted.push.bind(rig.posted) as never;
      rig.host = fresh.host;
      await advance(5000, rig);
      await screen.findByText('Reconnecting to SmartVideo…');
      // resume: the reloaded host starts the same batch id for the same rows (the dialog keeps its token)
      const batchId = rig.of('capabilities')[0].batchId;
      await fresh.send(envelope('start-batch', startPayload({ rows: [{ businessName: 'Acme' }, { businessName: 'Zed' }, { businessName: 'Quark' }] }), { batchId, now: fresh.clock.t, token: await fresh.token({ batchId }) }));
      await advance(1000, rig);
      await screen.findByText('Videos rendered');
      expect(screen.queryByText('This batch stopped')).toBeNull();
      release();
    });
  });

  describe('Download', () => {
    const supa = (n: number) => ({ url: `https://abc.supabase.co/storage/v1/object/public/personalization-assets/ws/a/file-${n}.mp4` });
    const run = async (upload: Parameters<typeof makeRig>[0] extends infer O ? NonNullable<O>['upload'] : never) => {
      const rig = await makeRig({ upload });
      mountHost(rig);
      render(<Dialog store={makeStore()} onClose={() => {}} />);
      fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
      await screen.findByLabelText('Master video');
      await upload_(CSV, 2);
      fireEvent.click(screen.getByRole('button', { name: 'Create 2 videos' }));
      await screen.findByText('Videos rendered', undefined, { timeout: 4000 });
      return rig;
    };
    const upload_ = upload;

    it('a storage server that serves attachments gets a plain Download link next to Open video (no CORS, no script)', async () => {
      await run(supa);
      const links = screen.getAllByRole('link', { name: 'Download' });
      expect(links).toHaveLength(2);
      expect(links[0].getAttribute('href')).toBe('https://abc.supabase.co/storage/v1/object/public/personalization-assets/ws/a/file-1.mp4?download=Acme-16x9.mp4');
      expect(links[0].getAttribute('target')).toBe('_blank');
      expect(links[0].getAttribute('rel')).toContain('noreferrer');
      expect(screen.getAllByRole('link', { name: 'Open video' })).toHaveLength(2);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('without a download URL, Download fetches the file (if the server allows it) and saves it under the row name', async () => {
      await run((n) => ({ url: `https://cdn.smartvid.app/v/${n}.mp4` }));
      const bytes = 'video:Acme:16:9'.length; // what fakeExporter renders for row 1
      const globalFetch = vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob(['x'.repeat(bytes)], { type: 'video/mp4' }) }));
      vi.stubGlobal('fetch', globalFetch);
      const created: string[] = [];
      Object.assign(URL, { createObjectURL: (b: Blob) => { created.push(`blob:${b.size}`); return 'blob:https://postmill.test/1'; }, revokeObjectURL: () => {} });
      const clicked: Array<{ href: string; download: string }> = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push({ href: this.href, download: this.download }); });
      fireEvent.click(screen.getAllByRole('button', { name: 'Download' })[0]);
      await vi.waitFor(() => expect(clicked).toHaveLength(1));
      expect(globalFetch).toHaveBeenCalledWith('https://cdn.smartvid.app/v/1.mp4', expect.objectContaining({ mode: 'cors', credentials: 'omit' }));
      expect(clicked[0]).toEqual({ href: 'blob:https://postmill.test/1', download: 'Acme-16x9.mp4' });
      expect(created).toEqual([`blob:${bytes}`]);
      click.mockRestore();
      vi.unstubAllGlobals();
    });

    it('when the storage server refuses the cross-origin fetch, it says so and Open video still works', async () => {
      await run((n) => ({ url: `https://cdn.smartvid.app/v/${n}.mp4` }));
      vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
      fireEvent.click(screen.getAllByRole('button', { name: 'Download' })[0]);
      expect(await screen.findByText(/blocked this download/)).toBeTruthy();
      expect(screen.getAllByRole('link', { name: 'Open video' })).toHaveLength(2);
      expect(screen.getAllByRole('link', { name: 'Open video' })[0].getAttribute('href')).toBe('https://cdn.smartvid.app/v/1.mp4');
      // the refusal belongs to that row of that batch: a new batch starts with no stale message on row 1
      fireEvent.click(screen.getByRole('button', { name: 'Start another batch' }));
      await screen.findByLabelText('Master video');
      await upload_(CSV, 2);
      fireEvent.click(screen.getByRole('button', { name: 'Create 2 videos' }));
      await screen.findByText('Videos rendered', undefined, { timeout: 4000 });
      expect(screen.queryByText(/blocked this download/)).toBeNull();
      vi.unstubAllGlobals();
    });

    it('a blob-only delivery (host without an uploader) offers no Download', async () => {
      const rig = await makeRig();
      mountHost(rig);
      render(<Dialog store={makeStore()} onClose={() => {}} />);
      fireEvent.click(screen.getByLabelText('Personalized video (SmartVideo)'));
      await screen.findByLabelText('Master video');
      await upload(CSV, 2);
      fireEvent.click(screen.getByRole('button', { name: 'Create 2 videos' }));
      await screen.findByText('Videos rendered', undefined, { timeout: 4000 });
      expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Download' })).toBeNull();
    });
  });
});
