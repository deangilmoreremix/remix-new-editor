// [remix] Notifications for one timeline export. The job state machine in adapters/web-api.ts keeps running when the person
// leaves the Export tab (the tab's own progress view unmounts, the job does not), so it reports from there.
//
//   progress : one toast that updates (at most once a second) and closes by itself; shown only when the person is NOT on the
//              timeline (the Export tab already shows the progress itself)
//   complete : recorded in the notification center; the toast/sound/desktop alert follows the same "only when away" rule
//   failed   : recorded as high priority, closes the progress toast
// The export is auto-downloaded, so a finished export says "downloaded". There is no link to the file (it is a blob: URL that
// lives only in this browser tab), only to the project.
import { notify as busNotify } from '../../../lib/notifications/index.js';

type Notify = (event: Record<string, unknown>) => unknown;
export type ExportOutcome = { done?: number; total?: number; failures?: string[]; fileSize?: number };

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function exportNotifier(jobId: string, opts: { projectId?: string | null; label?: string; notify?: Notify } = {}) {
  const notify = opts.notify ?? (busNotify as unknown as Notify);
  const key = `cinegen.export:${jobId}`;
  const url = opts.projectId ? `/timeline?project=${encodeURIComponent(String(opts.projectId))}&storage=db` : '/timeline';
  const base = { category: 'video_production', route: '/timeline', resourceType: 'export', resourceId: jobId, url };
  const safe = (fn: () => unknown) => { try { fn(); } catch { /* a notification problem never reaches the export */ } };
  return {
    key,
    /** 0-100. Cheap to call on every renderer tick: the bus shows at most one update a second. */
    progress(pct: number, label?: string) {
      safe(() => notify({ ...base, type: 'studio.export.progress', title: 'Exporting video', message: clip(label, 80), progress: Math.min(0.99, Math.max(0, Number(pct) / 100 || 0)), awayOnly: true, dedupe: key }));
    },
    complete(out: ExportOutcome = {}) {
      safe(() => {
        const total = Number(out.total) || 0; const done = Number(out.done) || 0; const failed = out.failures?.length || 0;
        const batch = total > 1 || (total === 1 && done !== 1);
        const message = batch
          ? `${done} of ${total} videos were made and downloaded${failed ? `; ${failed} failed` : ''}.`
          : 'Your export finished and was downloaded.';
        notify({ ...base, type: 'studio.export.completed', title: batch && failed ? 'Export finished with errors' : 'Export ready', message, priority: batch && failed ? 'high' : 'normal', progress: 1, awayOnly: true, dedupe: key });
      });
    },
    /** `silent` when another message already tells the person (e.g. the HyperFrames notice), so it is recorded but not shown twice. */
    fail(error: unknown, { silent = false, showHere = false }: { silent?: boolean; showHere?: boolean } = {}) {
      safe(() => notify({ ...base, type: 'studio.export.failed', title: 'Export failed', message: clip((error as { notifyMessage?: string })?.notifyMessage ?? (error as { message?: string })?.message ?? error, 140) || 'The export did not finish.', priority: 'high', awayOnly: !showHere, silent, replaces: key, dedupe: `${key}:failed` }));
    },
  };
}
