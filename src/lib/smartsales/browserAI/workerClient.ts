/** Small generic request/response plumbing shared by the LLM, Kokoro and Whisper clients. */

export interface WorkerLike {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((ev: { data: any }) => void) | null;
  onerror: ((ev: any) => void) | null;
}
export type WorkerFactory = () => WorkerLike;

export class CancelledError extends Error {
  constructor(msg = 'Cancelled.') { super(msg); this.name = 'CancelledError'; }
}

interface Pending { resolve(v: any): void; reject(e: Error): void; onEvent?(m: any): void }

/** Owns one worker, routes replies by request id, and can terminate it (which is how a download is cancelled for certain). */
export class WorkerChannel {
  private worker: WorkerLike | null = null;
  private pending = new Map<number, Pending>();
  private seq = 0;
  constructor(private factory: WorkerFactory, private initMsg?: unknown) {}

  private ensure(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.factory();
    w.onmessage = (ev) => {
      const m = ev.data;
      const p = this.pending.get(m.id);
      if (!p) return;
      if (m.type === 'error') { this.pending.delete(m.id); p.reject(new Error(m.message)); return; }
      if (p.onEvent) p.onEvent(m);
      if (this.isFinal(m)) { this.pending.delete(m.id); p.resolve(m); }
    };
    w.onerror = (ev) => {
      const err = new Error(ev?.message || 'The model worker crashed.');
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
      this.worker = null;
    };
    this.worker = w;
    if (this.initMsg) w.postMessage(this.initMsg);
    return w;
  }
  private isFinal(m: { type: string }) { return m.type === 'ready' || m.type === 'done' || m.type === 'audio' || m.type === 'text' || m.type === 'unloaded'; }

  request<T>(build: (id: number) => unknown, onEvent?: (m: any) => void, transfer?: Transferable[]): { id: number; promise: Promise<T> } {
    const id = ++this.seq;
    const w = this.ensure();
    const promise = new Promise<T>((resolve, reject) => { this.pending.set(id, { resolve, reject, onEvent }); });
    w.postMessage(build(id), transfer);
    return { id, promise };
  }
  post(msg: unknown) { this.ensure().postMessage(msg); }
  /** Kill the worker and reject everything in flight. */
  terminate(reason = new CancelledError()) {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(reason);
    this.pending.clear();
  }
  get alive() { return !!this.worker; }
}
